// Sound: sampled SFX + music, plus code-made sounds for things the packs don't cover
// (bow, fireball, explosions, coins, UI).
// Two sample sets with the same event names:
//   audio/  - Minifantasy Dungeon Audio Pack (Leohpaz). Local only, never committed.
//   sounds/ - CC0 files (Kenney, OpenGameArt; see sounds/CREDITS.md). Committed.
// audio/ is used when it exists on the server, otherwise sounds/.
// Sound.play(name, { x, y }) - x/y optional; sounds pan and fade with distance.
// Sound.music("explore" | "battle" | null) - crossfades between the two tracks.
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
    music: { explore: "Minifantasy_Dungeon_Music/Music/Goblins_Den_(Regular).wav",
             battle: "Minifantasy_Dungeon_Music/Music/Goblins_Dance_(Battle).wav" },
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
    music: { explore: "music/dungeon_ambience.ogg", battle: "music/heavy_dungeon.ogg" },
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
    dust:     o => noise(0.12, 0.025, 900, 300, "lowpass", 0, o),
    windupIce: o => { [1568, 1976, 2349].forEach((f, i) => tone(f, f * 1.02, 0.22, 0.035, "sine", i * 0.1, o)); noise(0.4, 0.04, 5000, 8000, "highpass", 0, o); },
    iceCast:  o => { noise(0.4, 0.18, 6000, 2500, "bandpass", 0, o); tone(1800, 900, 0.3, 0.05, "sine", 0, o); },
    iceBreak: o => { noise(0.15, 0.15, 7000, 4000, "highpass", 0, o); tone(2600, 2000, 0.08, 0.05, "triangle", 0, o); },
    freeze:   o => { [2093, 2637, 3136].forEach((f, i) => tone(f, f, 0.3, 0.05, "triangle", i * 0.04, o)); noise(0.5, 0.2, 9000, 3000, "highpass", 0, o); },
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
    ready:    o => [659, 784, 1047].forEach((f, i) => tone(f, f, 0.1, 0.09, "square", i * 0.07, o))
  };

  // ---- Setup (on the first key press or click) ----
  // Use audio/ if the Leohpaz pack is on the server, otherwise the committed CC0 set.
  function choosePack() {
    if (typeof fetch === "undefined") return Promise.resolve(CC0);
    return fetch(LEOHPAZ.dir + LEOHPAZ.sfx.swing[0][0], { method: "HEAD" })
      .then(r => r.ok ? LEOHPAZ : CC0).catch(() => CC0);
  }
  const packReady = choosePack().then(p => { pack = p; return p; });   // checked at load, for the credits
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
      if (tracks && !paused) for (const k in tracks) if (tracks[k].paused) tracks[k].play().catch(() => {});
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

  // ---- Music: two looping tracks, crossfaded ----
  const MUSIC_VOL = 0.35;
  let tracks = null, want = "explore";
  function startMusic() {
    if (tracks || !pack || typeof Audio === "undefined") return;
    const mk = f => { const a = new Audio(pack.dir + f.split("/").map(encodeURIComponent).join("/")); a.loop = true; a.volume = 0; return a; };
    tracks = { explore: mk(pack.music.explore), battle: mk(pack.music.battle) };
    if (!paused) for (const k in tracks) tracks[k].play().catch(() => {});
  }
  // Pause menu: stop the music where it is (and the crossfade with it), resume later.
  let paused = false;
  function pause(on) {
    paused = on;
    if (tracks) for (const k in tracks) { if (on) tracks[k].pause(); else tracks[k].play().catch(() => {}); }
  }
  function music(state) { want = state; }
  function update(dt) {
    if (!tracks) return;
    for (const k in tracks) {
      const target = !muted && want === k ? MUSIC_VOL : 0, a = tracks[k];
      a.volume = Math.max(0, Math.min(1, a.volume + Math.sign(target - a.volume) * Math.min(Math.abs(target - a.volume), dt * 0.5)));
    }
  }

  function toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.8; }
  const isMuted = () => muted;

  // Credit line for the splash screen (empty until the pack is known).
  const credit = () => pack ? pack.credit : "";

  return { play, listen, music, update, credit, pause, toggleMute, isMuted, unlock };
})();
