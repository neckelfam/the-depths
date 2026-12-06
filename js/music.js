// Music director: which track plays when. Pure logic (no audio), so it can be tested; js/sound.js
// plays what the director asks for and does the crossfades and the volume matching.
//
// Pools (sorted by mood): explore, battle, ambience.
//  - Every new level (Music level()) picks a new explore track: a shuffle bag, so all tracks play
//    before one repeats and the same track never plays twice in a row.
//  - A fight (want = "battle") picks a battle track from the battle pool each time it starts.
//    On a boss level the heaviest battle track plays and stays on for the whole fight.
//  - After 3-5 minutes of exploring the music fades out and only ambience plays for 60-90 seconds,
//    then a new explore track fades in. A fight interrupts and pauses these timers.
//  - If the Leohpaz audio/ pack is present its two tracks join the explore and battle pools.
// Each track: { file, pool, heavy (battle tracks: bigger = heavier), title }.
const Music = (() => {
  const DIR = "sounds/music/";
  const CC0_TRACKS = [
    { file: DIR + "dungeon_ambience.ogg", pool: "explore", title: "Dungeon Ambience" },
    { file: DIR + "trance_dungeon.ogg", pool: "explore", title: "Trance Dungeon" },
    { file: DIR + "heavy_dungeon.ogg", pool: "battle", heavy: 3, title: "Heavy Dungeon" },     // heaviest: the boss track
    { file: DIR + "hard_dungeon.ogg", pool: "battle", heavy: 2, title: "Hard Dungeon" },
    { file: DIR + "dark_cavern_ambient.ogg", pool: "ambience", title: "Dark Cavern Ambient" },
    { file: DIR + "loopable_dungeon_ambience.ogg", pool: "ambience", title: "Loopable Dungeon Ambience" }
  ];
  const CFG = { exploreMin: 180, exploreMax: 300, breakMin: 60, breakMax: 90, breakFade: 5, backFade: 4, fade: 2 };

  // Shuffled bag: hands out every item once (in random order) before any repeats, and never
  // starts a new round with the item that just played.
  class Bag {
    constructor(items, rand) { this.items = items.slice(); this.rand = rand; this.left = []; this.last = null; }
    add(item) { this.items.push(item); this.left.splice(Math.floor(this.rand() * (this.left.length + 1)), 0, item); }
    next() {
      if (!this.items.length) return null;
      if (!this.left.length) {
        this.left = this.items.slice();
        for (let i = this.left.length - 1; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [this.left[i], this.left[j]] = [this.left[j], this.left[i]]; }
        if (this.items.length > 1 && this.left[0] === this.last) this.left.push(this.left.shift());
      }
      return (this.last = this.left.shift());
    }
  }

  class Director {
    constructor(tracks = CC0_TRACKS, rand = Math.random, cfg = CFG) {
      this.rand = rand; this.cfg = cfg; this.tracks = [];
      this.bags = { explore: new Bag([], rand), battle: new Bag([], rand), ambience: new Bag([], rand) };
      for (const t of tracks) this.addTrack(t);
      this.voices = { explore: { track: null, level: 0, fade: cfg.fade }, battle: { track: null, level: 0, fade: cfg.fade }, ambience: { track: null, level: 0, fade: cfg.fade } };
      this.phase = "explore"; this.fight = false; this.boss = false; this.bossLock = false;
      this.exploreT = 0; this.exploreLen = this.span(cfg.exploreMin, cfg.exploreMax); this.breakT = 0; this.breakLen = 0;
      this.levels = 0; this.breaks = 0;
    }
    span(a, b) { return a + this.rand() * (b - a); }
    addTrack(t) { this.tracks.push(t); if (this.bags[t.pool]) this.bags[t.pool].add(t); }
    bossTrack() { return this.tracks.filter(t => t.pool === "battle").sort((a, b) => (b.heavy || 0) - (a.heavy || 0))[0] || null; }

    // A new level starts: a different explore track, timers reset. boss: this level has a boss fight.
    level(info = {}) {
      this.levels++;
      this.voices.explore.track = this.bags.explore.next();
      this.phase = "explore"; this.fight = false; this.boss = !!info.boss; this.bossLock = false;
      this.exploreT = 0; this.exploreLen = this.span(this.cfg.exploreMin, this.cfg.exploreMax);
      this.voices.explore.fade = this.voices.ambience.fade = this.voices.battle.fade = this.cfg.fade;
      this.apply();
    }

    // Called every frame (dt in seconds, 0 while paused). want: "explore" | "battle" | null.
    update(dt, want) {
      const c = this.cfg, V = this.voices;
      if (!V.explore.track) V.explore.track = this.bags.explore.next();       // menus: music before the first level
      if (want === "battle" && this.boss) this.bossLock = true;               // boss level: heavy track for the whole fight
      const fighting = want === "battle" || this.bossLock;
      if (fighting && !this.fight) { this.fight = true; V.battle.track = this.boss ? this.bossTrack() : this.bags.battle.next(); V.battle.fade = c.fade; }
      else if (!fighting && this.fight) { this.fight = false; V.explore.fade = V.ambience.fade = c.fade; }
      if (!this.fight) {
        if (this.phase === "explore") {
          this.exploreT += dt;
          if (this.exploreT >= this.exploreLen && this.bags.ambience.items.length) {       // time for a quiet spell
            this.phase = "ambience"; this.breaks++; this.breakT = 0; this.breakLen = this.span(c.breakMin, c.breakMax);
            V.ambience.track = this.bags.ambience.next(); V.explore.fade = V.ambience.fade = c.breakFade;
          } else if (this.exploreT >= this.exploreLen) this.exploreT = 0;
        } else {
          this.breakT += dt;
          if (this.breakT >= this.breakLen) {                                              // back to music: a NEW explore track
            this.phase = "explore"; this.exploreT = 0; this.exploreLen = this.span(c.exploreMin, c.exploreMax);
            V.explore.track = this.bags.explore.next(); V.explore.fade = V.ambience.fade = c.backFade;
          }
        }
      }
      this.apply();
    }
    apply() {
      const V = this.voices;
      V.battle.level = this.fight ? 1 : 0;
      V.explore.level = !this.fight && this.phase === "explore" ? 1 : 0;
      V.ambience.level = !this.fight && this.phase === "ambience" ? 1 : 0;
    }
    addTracks(list) { for (const t of list) if (!this.tracks.some(x => x.file === t.file)) this.addTrack(t); }
  }

  // Volume matching: music is measured while it plays (js/sound.js) and scaled toward a target loudness.
  const TARGET = { explore: 0.085, battle: 0.085, ambience: 0.06 };    // RMS of the raw track
  const gainFor = (rms, pool) => Math.max(0.3, Math.min(1.6, (TARGET[pool] || 0.085) / Math.max(rms, 1e-4)));
  // Accumulates mean-square samples; silent stretches (fade-ins) do not count. rms() once enough has been heard.
  class Meter {
    constructor(need = 8) { this.need = need; this.sum = 0; this.time = 0; }
    add(meanSquare, dt) { if (meanSquare > 1e-5) { this.sum += meanSquare * dt; this.time += dt; } }
    get done() { return this.time >= this.need; }
    rms() { return this.time > 0 ? Math.sqrt(this.sum / this.time) : 0; }
  }

  const LEOHPAZ_TRACKS = dir => [
    { file: dir + "Minifantasy_Dungeon_Music/Music/Goblins_Den_(Regular).wav", pool: "explore", title: "Goblins Den (Leohpaz)" },
    { file: dir + "Minifantasy_Dungeon_Music/Music/Goblins_Dance_(Battle).wav", pool: "battle", heavy: 1, title: "Goblins Dance (Leohpaz)" }
  ];

  return { Director, Bag, Meter, gainFor, TARGET, CFG, CC0_TRACKS, LEOHPAZ_TRACKS, DIR };
})();
