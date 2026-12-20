// Sound: sampled SFX + music, plus code-made sounds for things the packs don't cover
// (bow, fireball, explosions, coins, UI).
// Two sample sets with the same event names:
//   audio/  - Minifantasy Dungeon Audio Pack (Leohpaz). Local only, never committed.
//   sounds/ - CC0 files (Kenney, OpenGameArt; see sounds/CREDITS.md). Committed.
// audio/ is used when it exists on the server, otherwise sounds/.
// Sound.play(name, { x, y }) - x/y optional; sounds pan and fade with distance.
// Sound.music("explore" | "battle") - what is happening; Sound.level({ boss }) - a new level starts.
// The music itself (playlists, ambience breaks, boss track, volume matching) is js/music.js + the music section below.
// Browsers only allow audio after a key press or click; press M to mute.
const Sound = (() => {
  const AC = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
  let ac = null, master = null, buffers = {}, muted = false, listener = { x: 0, y: 0 }, last = {};
  const n = (base, count, ext = "wav", start = 1, pad = 0) =>
    Array.from({ length: count }, (_, i) => `${base}${String(i + start).padStart(pad, "0")}.${ext}`);

  // Each pack: dir, sfx { name -> [files, volume] }, music { explore, battle }, credit.
  const LEOHPAZ = {
    dir: "audio/",
    credit: "Sound and music: Leohpaz (Minifantasy Dungeon Audio Pack)",
    // (music: see js/music.js; the two Leohpaz tracks are added to the pools when this pack is present)
    sfx: {
      swing:     [n("07_human_atk_sword_", 3), 0.45],
      hit:       [n("26_sword_hit_", 3), 0.5],
      enemyHurt: [n("21_orc_damage_", 3), 0.35],
      enemyDie:  [["24_orc_death_spin.wav"], 0.45],
      heroHurt:  [n("11_human_damage_", 3), 0.55],
      heroDie:   [["14_human_death_spin.wav"], 0.6],
      step:      [n("16_human_walk_stone_", 3), 0.1],
      chest:     [n("01_chest_open_", 4), 0.6],
      crate:     [n("03_crate_open_", 3), 0.5],
      bag:       [n("04_sack_open_", 3), 0.5],
      door:      [n("05_door_open_", 2, "mp3"), 0.45],
      cast:      [n("10_human_special_atk_", 2), 0.3],
      ab_knight: [n("08_human_charge_", 2), 0.6],
      ab_elf:    [n("15_human_dash_", 2), 0.6],
      ab_lizard: [["18_orc_charge.wav"], 0.6],
      ab_dwarf:  [n("13_human_jump_land_", 2), 0.6],
      launch:    [n("12_human_jump_", 3), 0.55],
      land:      [n("13_human_jump_land_", 2), 0.6],
      trapOpen:  [n("05_door_open_", 2, "mp3"), 0.55],
      trapClose: [n("06_door_close_", 2, "mp3"), 0.5],
      whoosh:    [n("27_sword_miss_", 3), 0.6],                   // trap arrow (CC0 set: synth)
      casterFire: [["20_orc_special_atk.wav"], 0.45],             // shaman throws (CC0 set: synth)
      mimicSnap: [n("02_chest_close_", 3), 0.7]                   // a chest lid slams: the mimic wakes
    }
  };
  const rpg = (b, c, s = 1) => n("rpg/" + b, c, "ogg", s), imp = (b, c) => n("impact/" + b + "_", c, "ogg", 0, 3);
  const CC0 = {
    dir: "sounds/",
    credit: "Sound: Kenney (CC0)  Music: yd, MintoDog (CC0, OpenGameArt)",
    // (music: see js/music.js)
    sfx: {
      swing:     [rpg("drawKnife", 3), 0.4],                       // blade whoosh
      hit:       [["rpg/knifeSlice.ogg", "rpg/knifeSlice2.ogg"], 0.5],
      enemyHurt: [imp("impactPunch_medium", 5), 0.4],
      enemyDie:  [imp("impactPunch_heavy", 5), 0.55],
      heroHurt:  [imp("impactSoft_heavy", 5), 0.6],
      heroDie:   [imp("impactPlate_heavy", 5), 0.7],              // armor hitting the floor
      step:      [imp("footstep_concrete", 5), 0.15],
      chest:     [rpg("creak", 3), 0.55],                          // lid creaks open
      crate:     [imp("impactWood_heavy", 5), 0.5],
      bag:       [["rpg/handleCoins.ogg", "rpg/handleCoins2.ogg"], 0.5],
      door:      [["rpg/doorOpen_1.ogg", "rpg/doorOpen_2.ogg"], 0.45],
      cast:      [rpg("bookFlip", 3), 0.35],                       // spell-page rustle (fire is synth)
      ab_knight: [imp("impactBell_heavy", 5), 0.45],              // Rally: a bell toll
      ab_elf:    [rpg("cloth", 4), 0.6],                           // Haste: quick swish
      ab_lizard: [imp("impactGlass_heavy", 5), 0.45],             // Chill Roar / boss summon: ice shatter
      ab_dwarf:  [imp("impactMining", 5), 0.6],                    // Stone Skin: stone strike
      launch:    [rpg("cloth", 4), 0.6],                           // thrown by a barrel: swish
      land:      [imp("impactSoft_heavy", 5), 0.45],               // thud on landing
      freeze:    [imp("impactGlass_heavy", 5), 0.4],               // frozen: glass crackle (audio/ set: synth)
      trapOpen:  [rpg("creak", 3), 0.6],                           // trap door hinges
      trapClose: [imp("impactWood_heavy", 5), 0.45],               // trap door slams shut
      mimicSnap: [imp("impactWood_heavy", 5), 0.65]                // the mimic's lid snaps open
    }
  };
  let pack = null;   // chosen on first init

  // ---- Code-made sounds ----
  function tone(f0, f1, dur, vol = 0.2, type = "square", delay = 0, out) {
    const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02);
  }
  let noiseBuf = null;
  function noise(dur, vol, f0, f1, filter = "lowpass", delay = 0, out) {
    if (!noiseBuf) {
      noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const t = ac.currentTime + delay, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; f.type = filter;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + dur + 0.02);
  }
  const SYNTH = {
    bow:      o => { tone(900, 300, 0.09, 0.12, "triangle", 0, o); noise(0.12, 0.15, 4000, 1500, "bandpass", 0, o); },
    fire:     o => noise(0.35, 0.25, 600, 2500, "bandpass", 0, o),
    boom:     o => { noise(0.45, 0.6, 1500, 80, "lowpass", 0, o); tone(120, 40, 0.35, 0.3, "sine", 0, o); },
    boomBig:  o => { noise(0.9, 0.9, 1200, 50, "lowpass", 0, o); tone(90, 30, 0.7, 0.45, "sine", 0, o); },
    fall:     o => { tone(700, 90, 0.75, 0.1, "triangle", 0, o); noise(0.7, 0.08, 1200, 200, "bandpass", 0, o); },
    click:    o => { tone(2400, 1800, 0.025, 0.12, "square", 0, o); noise(0.05, 0.2, 3000, 1500, "bandpass", 0.02, o); tone(300, 200, 0.06, 0.1, "square", 0.03, o); },
    whoosh:   o => { noise(0.28, 0.3, 700, 3500, "bandpass", 0, o); tone(500, 1400, 0.2, 0.04, "sine", 0, o); },
    thunk:    o => { tone(220, 90, 0.08, 0.12, "triangle", 0, o); noise(0.05, 0.12, 1500, 400, "lowpass", 0, o); },
    windup:   o => { tone(180, 720, 0.4, 0.07, "sawtooth", 0, o); noise(0.4, 0.06, 400, 2000, "bandpass", 0, o); },
    casterFire: o => { noise(0.45, 0.3, 400, 1600, "bandpass", 0, o); tone(160, 70, 0.3, 0.12, "sine", 0, o); },
    doorThump: o => { tone(120, 42, 0.22, 0.4, "sine", 0, o); noise(0.12, 0.3, 500, 90, "lowpass", 0, o); tone(95, 40, 0.16, 0.2, "sine", 0.13, o); },
    axeSwing: o => { noise(0.22, 0.14, 400, 2200, "bandpass", 0, o); tone(320, 180, 0.16, 0.025, "sine", 0.03, o); },
    logSwing: o => { tone(150, 105, 0.3, 0.035, "sawtooth", 0, o); noise(0.35, 0.08, 250, 900, "bandpass", 0.02, o); },
    logHit:   o => { tone(180, 55, 0.18, 0.3, "triangle", 0, o); noise(0.14, 0.3, 1400, 200, "lowpass", 0, o); },
    flameWarn: o => { noise(0.5, 0.09, 1500, 4500, "highpass", 0, o); noise(0.4, 0.05, 300, 600, "bandpass", 0.05, o); },
    flameBlast: o => { noise(1, 0.3, 300, 1400, "bandpass", 0, o); noise(0.8, 0.2, 900, 200, "lowpass", 0.05, o); tone(90, 60, 0.7, 0.08, "sawtooth", 0, o); },
    plate:    o => { tone(300, 180, 0.08, 0.14, "triangle", 0, o); noise(0.06, 0.12, 1200, 400, "lowpass", 0, o); },
    vaultOpen: o => { noise(0.7, 0.2, 500, 120, "lowpass", 0, o); [392, 523, 659, 784].forEach((f, i) => tone(f, f, 0.25, 0.08, "triangle", 0.15 + i * 0.09, o)); },
    vaultTick: o => tone(1700, 1500, 0.035, 0.09, "square", 0, o),
    vaultClose: o => { tone(150, 45, 0.3, 0.35, "sine", 0, o); noise(0.25, 0.3, 900, 100, "lowpass", 0, o); },
    heartbeat: o => { tone(62, 40, 0.14, 0.9, "sine", 0, o); noise(0.08, 0.2, 180, 60, "lowpass", 0, o); tone(55, 36, 0.16, 0.6, "sine", 0.22, o); },
    reap:     o => { tone(520, 40, 1.1, 0.2, "sawtooth", 0, o); noise(1, 0.2, 2500, 100, "lowpass", 0, o); tone(65, 30, 0.9, 0.4, "sine", 0.1, o); },
    wormBurst: o => { noise(0.35, 0.35, 700, 90, "lowpass", 0, o); tone(90, 220, 0.2, 0.12, "sawtooth", 0.05, o); },
    wormBite: o => { tone(300, 80, 0.09, 0.18, "square", 0, o); noise(0.08, 0.25, 2200, 500, "bandpass", 0.03, o); },
    wormBurrow: o => noise(0.4, 0.2, 400, 80, "lowpass", 0, o),
    skitter:  o => { for (let i = 0; i < 6; i++) noise(0.018, 0.1, 3500, 2000, "bandpass", i * 0.035, o); },
    webSpit:  o => { noise(0.18, 0.16, 1200, 5000, "bandpass", 0, o); tone(700, 1100, 0.1, 0.03, "sine", 0, o); },
    webHit:   o => { noise(0.2, 0.2, 2500, 500, "lowpass", 0, o); tone(220, 120, 0.15, 0.07, "triangle", 0.02, o); },
    eggCrack: o => { for (let i = 0; i < 5; i++) noise(0.03, 0.22, 5000, 2500, "bandpass", i * 0.11, o); },
    eggHatch: o => { noise(0.25, 0.3, 1800, 300, "lowpass", 0, o); for (let i = 0; i < 8; i++) tone(900 + i * 110, 700, 0.04, 0.035, "square", 0.08 + i * 0.03, o); },
    crush:    o => { tone(130, 35, 0.35, 0.5, "sine", 0, o); noise(0.3, 0.45, 1600, 100, "lowpass", 0.02, o); tone(900, 300, 0.08, 0.1, "square", 0, o); },
    chop:     o => { noise(0.3, 0.3, 250, 1400, "bandpass", 0, o); tone(130, 70, 0.22, 0.12, "sawtooth", 0.02, o); },
    chopHit:  o => { tone(190, 60, 0.12, 0.3, "triangle", 0, o); noise(0.1, 0.3, 2200, 300, "lowpass", 0, o); noise(0.04, 0.2, 5000, 2500, "bandpass", 0.05, o); },
    slam:     o => { tone(85, 28, 0.6, 0.55, "sine", 0, o); noise(0.5, 0.55, 900, 60, "lowpass", 0.02, o); },
    axeThrow: o => { for (let i = 0; i < 4; i++) noise(0.11, 0.2 - i * 0.03, 500, 2000, "bandpass", i * 0.13, o); },
    chomp:    o => { tone(380, 130, 0.05, 0.13, "square", 0, o); noise(0.05, 0.22, 2600, 700, "bandpass", 0.03, o); },
    // Triple Chomp: jaws cracking through something.
    crunch:   o => { tone(230, 55, 0.11, 0.24, "square", 0, o); noise(0.09, 0.38, 3200, 500, "bandpass", 0, o); noise(0.07, 0.25, 1400, 300, "lowpass", 0.05, o); },
    // The Beast's growl: two rough low notes falling, with breath noise ("ra-wr").
    rawr:     o => { tone(170, 95, 0.4, 0.13, "sawtooth", 0, o); tone(178, 88, 0.4, 0.1, "square", 0.02, o); noise(0.38, 0.12, 900, 300, "bandpass", 0, o); },
    dust:     o => noise(0.12, 0.025, 900, 300, "lowpass", 0, o),
    windupIce: o => { [1568, 1976, 2349].forEach((f, i) => tone(f, f * 1.02, 0.22, 0.035, "sine", i * 0.1, o)); noise(0.4, 0.04, 5000, 8000, "highpass", 0, o); },
    iceCast:  o => { noise(0.4, 0.18, 6000, 2500, "bandpass", 0, o); tone(1800, 900, 0.3, 0.05, "sine", 0, o); },
    iceBreak: o => { noise(0.15, 0.15, 7000, 4000, "highpass", 0, o); tone(2600, 2000, 0.08, 0.05, "triangle", 0, o); },
    freeze:   o => { [2093, 2637, 3136].forEach((f, i) => tone(f, f, 0.3, 0.05, "triangle", i * 0.04, o)); noise(0.5, 0.2, 9000, 3000, "highpass", 0, o); },
    tornadoRise: o => { noise(0.8, 0.35, 250, 1800, "bandpass", 0, o); tone(120, 420, 0.7, 0.07, "sawtooth", 0, o); },
    howl:     o => { noise(0.45, 0.22, 450, 900, "bandpass", 0, o); noise(0.4, 0.14, 1100, 600, "bandpass", 0.08, o); tone(330, 420, 0.4, 0.035, "sine", 0, o); },
    belt:     o => { noise(0.34, 0.05, 220, 120, "lowpass", 0, o); tone(55, 50, 0.3, 0.03, "triangle", 0, o); },
    fuse:     o => noise(0.15, 0.12, 6000, 3000, "highpass", 0, o),
    coin:     o => { tone(988, 988, 0.07, 0.1, "square", 0, o); tone(1319, 1319, 0.18, 0.1, "square", 0.06, o); },
    potion:   o => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.12, 0.08, "triangle", i * 0.06, o)),
    block:    o => { tone(1400, 900, 0.08, 0.12, "square", 0, o); noise(0.06, 0.15, 5000, 3000, "highpass", 0, o); },
    reload:   o => { noise(0.04, 0.2, 3000, 2000, "bandpass", 0, o); noise(0.05, 0.2, 2000, 1500, "bandpass", 0.18, o); },
    ab_wizzard: o => [784, 988, 1175, 1568].forEach((f, i) => tone(f, f * 1.01, 0.35, 0.07, "sine", i * 0.07, o)),
    descend:  o => [392, 330, 262, 196].forEach((f, i) => tone(f, f, 0.18, 0.08, "triangle", i * 0.11, o)),
    cleared:  o => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i === 3 ? 0.5 : 0.14, 0.09, "square", i * 0.1, o)),
    buy:      o => { tone(1319, 1319, 0.06, 0.1, "square", 0, o); tone(1760, 1760, 0.2, 0.1, "square", 0.06, o); },
    deny:     o => tone(160, 120, 0.18, 0.12, "square", 0, o),
    join:     o => { tone(523, 523, 0.08, 0.1, "square", 0, o); tone(784, 784, 0.12, 0.1, "square", 0.08, o); },
    tick:     o => tone(1200, 1200, 0.03, 0.06, "square", 0, o),
    // New enemies (synth in both sets unless a pack maps a sample).
    slimeSquish: o => { tone(260, 90, 0.16, 0.14, "sine", 0, o); noise(0.14, 0.12, 700, 200, "lowpass", 0, o); },
    slimeSplit: o => { noise(0.25, 0.2, 900, 150, "lowpass", 0, o); tone(180, 420, 0.12, 0.12, "sine", 0.02, o); tone(220, 520, 0.12, 0.12, "sine", 0.1, o); },
    mimicSnap: o => { noise(0.08, 0.3, 2500, 600, "lowpass", 0, o); tone(140, 60, 0.12, 0.2, "square", 0, o); },
    mimicBite: o => { tone(420, 120, 0.06, 0.14, "square", 0, o); noise(0.05, 0.25, 3000, 800, "bandpass", 0.04, o); tone(160, 80, 0.07, 0.12, "square", 0.05, o); },
    bombLob: o => { noise(0.25, 0.22, 500, 2500, "bandpass", 0, o); tone(300, 700, 0.18, 0.06, "sine", 0, o); },
    bombFizz: o => { noise(1, 0.14, 7000, 3500, "highpass", 0, o); for (let i = 0; i < 10; i++) noise(0.03, 0.2, 4000, 2500, "bandpass", i * 0.1 + Math.random() * 0.05, o); },
    wraithWhisper: o => { noise(0.9, 0.07, 2200, 900, "bandpass", 0, o); noise(0.7, 0.05, 1500, 700, "bandpass", 0.35, o); tone(560, 440, 0.9, 0.012, "sine", 0, o); },
    wraithTeleport: o => { noise(0.45, 0.2, 3500, 300, "bandpass", 0, o); [1319, 1760, 2349].forEach((f, i) => tone(f, f * 0.5, 0.35, 0.04, "sine", i * 0.05, o)); },
    // Gulper: swallow, spit a hero out, a wobbly growing groan, and a wet pop.
    gulp:     o => { tone(320, 90, 0.16, 0.16, "sine", 0, o); noise(0.14, 0.14, 900, 200, "lowpass", 0.02, o); tone(180, 70, 0.1, 0.12, "sine", 0.12, o); },
    spit:     o => { noise(0.18, 0.22, 600, 2200, "bandpass", 0, o); tone(140, 420, 0.14, 0.12, "sine", 0, o); noise(0.1, 0.12, 1200, 300, "lowpass", 0.12, o); },
    gulperGroan: o => { for (let i = 0; i < 6; i++) tone(110 + i * 22 + (i % 2) * 14, 140 + i * 30 - (i % 2) * 20, 0.2, 0.07, "sawtooth", i * 0.16, o); noise(0.95, 0.04, 300, 700, "lowpass", 0, o); },
    gulperPop: o => { noise(0.14, 0.4, 1800, 300, "lowpass", 0, o); tone(260, 60, 0.12, 0.3, "sine", 0, o); noise(0.35, 0.22, 800, 120, "lowpass", 0.06, o); tone(140, 50, 0.25, 0.14, "sine", 0.08, o); },
    ready:    o => [659, 784, 1047].forEach((f, i) => tone(f, f, 0.1, 0.09, "square", i * 0.07, o)),
    // Charged power attacks: a hum that rises in pitch while charging (hum0..hum4), a ping when full, then the attacks.
    chargeReady: o => { tone(1319, 1319, 0.1, 0.1, "triangle", 0, o); tone(1976, 1976, 0.3, 0.11, "triangle", 0.07, o); tone(2637, 2637, 0.25, 0.05, "sine", 0.12, o); },
    fireArrow: o => { noise(0.4, 0.22, 500, 3000, "bandpass", 0, o); tone(260, 700, 0.3, 0.05, "sawtooth", 0, o); },
    ignite:   o => { noise(0.3, 0.2, 800, 3500, "bandpass", 0, o); tone(200, 520, 0.18, 0.06, "triangle", 0, o); },
    sizzle:   o => { noise(0.18, 0.12, 5000, 2500, "highpass", 0, o); noise(0.1, 0.1, 3500, 1800, "bandpass", 0.07, o); },
    thunder:  o => { noise(1.2, 0.7, 700, 40, "lowpass", 0, o); tone(70, 28, 0.9, 0.35, "sine", 0, o); noise(0.6, 0.35, 500, 60, "lowpass", 0.25, o); },
    crackle:  o => { for (let i = 0; i < 9; i++) noise(0.04, 0.3, 6000, 2500, "bandpass", i * 0.045 + Math.random() * 0.03, o); tone(2400, 300, 0.14, 0.08, "sawtooth", 0, o); }
  };
  for (let i = 0; i < 5; i++) SYNTH["hum" + i] = o => { const f = 150 + i * 70; tone(f, f * 1.12, 0.17, 0.06, "sawtooth", 0, o); tone(f * 2, f * 2.3, 0.15, 0.025, "sine", 0, o); };

  // ---- Setup (on the first key press or click) ----
  // Use audio/ if the Leohpaz pack is on the server, otherwise the committed CC0 set.
  function choosePack() {
    if (typeof fetch === "undefined") return Promise.resolve(CC0);
    return fetch(LEOHPAZ.dir + LEOHPAZ.sfx.swing[0][0], { method: "HEAD" })
      .then(r => r.ok ? LEOHPAZ : CC0).catch(() => CC0);
  }
  const packReady = choosePack().then(p => { pack = p; if (p === LEOHPAZ) director.addTracks(Music.LEOHPAZ_TRACKS(p.dir)); return p; });   // Leohpaz: its two tracks join the pools   // checked at load, for the credits
  function init() {
    if (!AC) return;
    if (ac) { if (ac.state === "suspended") ac.resume(); startMusic(); return; }
    ac = new AC();
    master = ac.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ac.destination);
    packReady.then(p => {
      for (const [name, [files]] of Object.entries(p.sfx)) {
        buffers[name] = [];
        files.forEach(f => fetch(p.dir + f).then(r => r.arrayBuffer()).then(b => ac.decodeAudioData(b))
          .then(buf => buffers[name].push(buf)).catch(() => console.warn("Missing sound:", p.dir + f)));
      }
      startMusic();
    });
  }
  // Phones: iOS Safari and Chrome on Android only allow audio from a real user gesture, and iOS only
  // counts the END of a touch (touchend / click / pointerup), not its start. So every one of those
  // tries to unlock, and a one-sample silent buffer is played to wake the audio output.
  function unlock() {
    init();
    try {
      if (ac && ac.state === "suspended") ac.resume();
      if (ac && !unlock.done) { const b = ac.createBuffer(1, 1, 22050), s = ac.createBufferSource(); s.buffer = b; s.connect(ac.destination); s.start(0); unlock.done = true; }
      if (!paused) for (const v of allVoices()) if (v.el.paused) v.el.play().catch(() => {});
    } catch (e) { /* audio not available */ }
  }
  if (typeof addEventListener !== "undefined") {
    addEventListener("keydown", e => { unlock(); if (e.code === "KeyM") toggleMute(); });
    for (const ev of ["pointerdown", "pointerup", "touchend", "click"]) addEventListener(ev, unlock, { passive: true });
    if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("visibilitychange", () => { if (!document.hidden && ac && ac.state !== "running") ac.resume().catch(() => {}); });
  }

  function listen(x, y) { listener = { x, y }; }

  function play(name, pos, volMult = 1) {
    if (!ac || muted) return;
    const now = performance.now();
    if (last[name] && now - last[name] < 45) return;            // don't stack the same sound
    last[name] = now;
    // Pan left/right by screen position; fade with distance.
    let pan = 0, vol = volMult;
    if (pos) {
      const dx = pos.x - listener.x, dy = pos.y - listener.y;
      pan = Math.max(-1, Math.min(1, dx / 260));
      vol *= 1 - Math.min(1, Math.hypot(dx, dy) / 420) * 0.75;
    }
    const out = ac.createGain(); out.gain.value = vol;
    if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; out.connect(p).connect(master); }
    else out.connect(master);

    // Code-made sound, unless the current pack has a sample for it.
    if (SYNTH[name] && !(pack && pack.sfx[name])) { SYNTH[name](out); return; }
    const list = buffers[name];
    if (!pack || !list || !list.length) return;
    const src = ac.createBufferSource();
    src.buffer = list[Math.floor(Math.random() * list.length)];
    out.gain.value = vol * pack.sfx[name][1];
    src.connect(out); src.start();
  }

  // ---- Music: a playlist director (js/music.js) picks the tracks, this plays them ----
  // Three kinds of voice (explore, battle, ambience), each one looping track, crossfaded by level.
  // Every track goes through  source -> (analyser) -> normalizer gain -> fade gain -> master,  so the
  // fade follows the director and the loudness is matched: a new track is measured for a few seconds
  // while it plays (Music.Meter), its gain is stored in localStorage, and later plays start matched.
  const MUSIC_VOL = 0.35, GAIN_KEY = "depths.music.gain.v1", KINDS = ["explore", "battle", "ambience"];
  const director = new Music.Director(Music.CC0_TRACKS);
  let want = "explore", musicOn = false, paused = false;
  const voices = {}, retired = [];
  let gains = {};
  Save.onReady(() => { try { gains = JSON.parse(Save.load(GAIN_KEY)) || {}; } catch (e) { gains = {}; } });
  const saveGains = () => { try { Save.save(GAIN_KEY, JSON.stringify(gains)); } catch (e) { /* no storage */ } };
  const urlOf = f => f.split("/").map(encodeURIComponent).join("/");
  const allVoices = () => Object.values(voices).concat(retired);

  function startMusic() { if (!musicOn && ac && typeof Audio !== "undefined") musicOn = true; }

  function makeVoice(track, kind) {
    const el = new Audio(urlOf(track.file));
    el.loop = true; el.preload = "auto";
    const v = { track, kind, el, level: 0, graph: false, gain: gains[track.file] || 1 };
    try {
      const src = ac.createMediaElementSource(el), norm = ac.createGain(), fade = ac.createGain();
      norm.gain.value = v.gain; fade.gain.value = 0;
      if (gains[track.file]) src.connect(norm);
      else { const an = ac.createAnalyser(); an.fftSize = 2048; src.connect(an); an.connect(norm); Object.assign(v, { analyser: an, buf: new Float32Array(an.fftSize), meter: new Music.Meter() }); }
      norm.connect(fade); fade.connect(master);
      Object.assign(v, { src, norm, fade, graph: true });
    } catch (e) { el.volume = 0; }              // no Web Audio graph for media elements: plain element volume
    if (!paused) el.play().catch(() => {});
    return v;
  }
  function dispose(v) { try { v.el.pause(); v.el.removeAttribute("src"); v.el.load(); if (v.graph) v.fade.disconnect(); } catch (e) { /* already gone */ } }
  function setLevel(v) {
    const out = v.level * MUSIC_VOL;
    if (v.graph) v.fade.gain.value = out; else v.el.volume = muted ? 0 : Math.max(0, Math.min(1, out * v.gain));
  }
  // Listen to the first seconds of a new track and set its gain so all tracks sound equally loud.
  function measure(v, dt) {
    if (!v.meter || v.el.paused || paused) return;
    v.analyser.getFloatTimeDomainData(v.buf);
    let sum = 0; for (let i = 0; i < v.buf.length; i++) sum += v.buf[i] * v.buf[i];
    v.meter.add(sum / v.buf.length, dt);
    if (v.meter.done) {
      v.gain = Music.gainFor(v.meter.rms(), v.track.pool); gains[v.track.file] = Math.round(v.gain * 1000) / 1000; saveGains();
      v.norm.gain.setTargetAtTime(v.gain, ac.currentTime, 0.6);
      try { v.src.disconnect(); v.src.connect(v.norm); } catch (e) { /* keep the analyser */ }
      v.meter = null; v.analyser = null;
    }
  }
  const move = (cur, target, step) => cur < target ? Math.min(target, cur + step) : Math.max(target, cur - step);

  // Pause menu: stop the music where it is (and the crossfade with it), resume later.
  function pause(on) {
    paused = on;
    for (const v of allVoices()) { if (on) v.el.pause(); else v.el.play().catch(() => {}); }
  }
  // Sound.music("explore" | "battle"): what the game is doing right now (called every frame).
  function music(state) { want = state; }
  // Sound.level({ boss }): a new level started (new explore track; boss levels play the heaviest battle track).
  function level(info) { director.level(info); }

  function update(dt) {
    director.update(dt, want);
    if (!musicOn) return;
    const V = director.voices;
    for (const kind of KINDS) {
      const t = V[kind]; let v = voices[kind];
      if (v && t.track && v.track !== t.track) { retired.push(v); delete voices[kind]; v = null; }     // the director chose a new track
      if (!v && t.track && t.level > 0) v = voices[kind] = makeVoice(t.track, kind);
      if (!v) continue;
      v.level = move(v.level, t.level, dt / Math.max(0.1, t.fade));
      measure(v, dt); setLevel(v);
      // A silent battle / ambience voice is done (the next one starts from the beginning); explore stays through a fight.
      if (v.level <= 0 && t.level <= 0 && (kind !== "explore" || director.phase === "ambience")) { dispose(v); delete voices[kind]; }
    }
    for (const v of retired.slice()) {
      v.level = move(v.level, 0, dt / 2); setLevel(v);
      if (v.level <= 0) { dispose(v); retired.splice(retired.indexOf(v), 1); }
    }
  }

  function toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.8; }
  const isMuted = () => muted;

  // Credit line for the splash screen (empty until the pack is known).
  const credit = () => pack ? pack.credit : "";

  return { play, listen, music, level, update, credit, pause, toggleMute, isMuted, unlock, director };
})();
