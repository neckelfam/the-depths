// What travels from the host to joined devices, and how a joined device rebuilds it.
// The host runs the game; a joined device fills the same objects (Dungeon, Lobby, GameOver...)
// with what it receives and draws them with the normal drawing code. Fog, lighting and sound
// are worked out on each device.
//   level message: the whole map, once per level
//   snapshot:      about 20 per second: positions, health, effects, menus and sound events
// A new field that an entity's draw() needs must be added to the lists below.
const NetState = (() => {
  const HERO = ["x", "y", "z", "face", "aim", "moving", "t", "swing", "use", "inv", "blink", "dead", "fall", "frozen", "dizzy",
    "buffs", "hp", "maxHp", "res", "resMax", "reloading", "gold", "abilityCd", "bought", "charge", "powerCd", "spin", "burn", "webbed", "up", "thrown"];
  const ENEMY = ["x", "y", "z", "t", "face", "moving", "flash", "dying", "slowTime", "scale", "hp", "maxHp", "boss", "bossName", "sight",
    "windup", "shot", "fall", "dizzy", "hop", "hopT", "lungeT", "state", "alpha", "swelling", "absorbed", "burn", "untouchable", "stateT", "hatching", "hitT"];
  const SHOT = ["kind", "x", "y", "vx", "vy", "t", "big", "sprite", "outline"];
  const BOMB = ["x", "y", "h", "t", "dur", "tx", "ty", "landed", "blinkT", "spin"];
  const PICKUP = ["kind", "x", "y", "t", "pop"];
  const WORLD = ["level", "run", "camX", "camY", "time", "banner", "over", "won", "gathering", "clearTimer", "shakeAmp", "battleTimer",
    "startEnemies", "exitMode", "levelName", "flash"];
  const OVER = ["phase", "t", "shown", "score", "level", "won", "run", "qualifies", "stats"];
  const PAUSE = ["active", "screen", "sel", "confirmSel", "reason"];

  const round = v => typeof v === "number" ? Math.round(v * 100) / 100 : v;
  function pick(o, keys) {
    const out = {};
    for (const k of keys) {
      const v = o[k];
      if (v === undefined) continue;
      out[k] = v && typeof v === "object" && !Array.isArray(v) ? pick(v, Object.keys(v)) : round(v);
    }
    return out;
  }

  // Every object the host sends gets a number, so the other side can follow it between snapshots.
  const ids = new WeakMap();
  let nextId = 1;
  const idOf = o => { let n = ids.get(o); if (!n) ids.set(o, n = nextId++); return n; };
  const pack = (o, keys, extra) => Object.assign(pick(o, keys), { id: idOf(o) }, extra);

  const sceneName = () => Game.scene === Dungeon ? "Dungeon" : Game.scene === Lobby ? "Lobby" : Game.scene === GameOver ? "GameOver" : "Other";
  const playerList = () => Game.players.map(p => ({ device: p.device, look: p.look, cls: p.cls, ready: p.ready }));

  // ---- Host side ----
  function level() {
    const d = Dungeon;
    return { k: "level", seq: d.levelSeq, room: Room.export(), stairs: d.stairs, startPos: d.startPos, boss: !!d.boss };
  }

  const blockers = () => Room.blockerList().map(o => [o.c, o.r, o.kind, o.mimic ? 1 : 0, round(o.opened || 0), o.done ? 1 : 0, o.fuse > 0 ? 1 : 0, o.seed || 0]);

  function snapshot() {
    const view = sceneName(), s = { k: "s", view, players: playerList() };
    if (view === "Lobby") s.countdown = round(Lobby.countdown);
    if (view === "GameOver") { s.over = pick(GameOver, OVER); s.entry = GameOver.players; }
    if (view !== "Dungeon") return s;
    const d = Dungeon;
    s.seq = d.levelSeq;
    s.world = pick(d, WORLD);
    s.boss = d.boss ? idOf(d.boss) : 0;
    s.shop = d.shop;
    s.upgrade = d.upgrade;
    s.pause = pick(Pause, PAUSE);
    s.heroes = d.heroes.map(h => pack(h, HERO, { slot: h.slot, device: h.p.device, look: h.p.look, cls: h.p.cls, swallowed: !!h.swallowed }));
    s.enemies = d.enemies.map(e => pack(e, ENEMY, { type: e.type, holding: e.holding ? e.holding.hero.slot : -1 }));
    s.projectiles = d.projectiles.map(p => pack(p, SHOT));
    s.hostile = d.hostile.map(p => pack(p, SHOT));
    s.bombs = d.bombs.map(b => pack(b, BOMB));
    s.pickups = d.pickups.map(p => pack(p, PICKUP));
    s.explosions = d.explosions.map(x => pack(x, ["x", "y", "r", "t"], { color: x.opts.color }));
    s.effects = d.effects.map(f => pack(f, ["x", "y", "r", "t", "color", "seed", "dur", "big", "h", "angle", "fire", "kind", "lightOnly"], { dust: f instanceof Dust ? 1 : 0, fx: f.netKind || "" }));
    s.traps = Traps.list().filter(t => t.kind !== "belt").map(t => t.kind === "tornado" ? t.twisters.map(w => [round(w.x), round(w.y), round(w.vx), round(w.vy), round(w.t)]) : t.kind === "door" || t.hazard ? [round(t.t)] : t.kind === "vplate" ? [t.down ? 1 : 0] : [round(t.cd), round(t.warn), t.warn > 0 ? t.shot : 0]);
    s.doors = Room.doorStates();
    return s;
  }

  // ---- Joined device side ----
  let objects = new Map();                         // id -> the local copy
  function clear() { objects = new Map(); }

  // Match a received list against the local copies, creating the new ones.
  function sync(list, make, seen) {
    return (list || []).map(data => {
      let o = objects.get(data.id);
      if (!o) o = make(data);
      seen.set(data.id, o);
      const { id, type, color, dust, fx, slot, device, look, cls, holding, swallowed, ...fields } = data;
      Object.assign(o, fields);
      return o;
    });
  }

  function applyLevel(m) {
    const d = Dungeon;
    clear();
    Room.import(m.room);
    Lighting.reset(Room.width(), Room.height());
    Lighting.setMask(Room.width() * 16, Room.height() * 16, c => Room.drawStatic(c));
    Traps.load();
    d.stairs = m.stairs; d.startPos = m.startPos; d.levelSeq = m.seq;
    d.heroes = []; d.enemies = []; d.projectiles = []; d.hostile = []; d.bombs = []; d.pickups = []; d.explosions = []; d.effects = []; d.attacks = [];
    d.boss = null; d.shop = null; d.upgrade = null;
    Sound.level({ boss: m.boss });
  }

  // `device(name)` turns the host's device names into this device's names.
  function applyWorld(s, device) {
    const d = Dungeon, seen = new Map();
    Object.assign(d, s.world);
    d.shop = s.shop;
    d.upgrade = s.upgrade;
    Object.assign(Pause, s.pause);
    d.heroes = sync(s.heroes, h => new Hero(h.slot, { device: device(h.device), look: h.look, cls: h.cls }, h.x, h.y), seen);
    s.heroes.forEach((data, i) => { d.heroes[i].p.device = device(data.device); d.heroes[i].swallowed = data.swallowed; });
    d.enemies = sync(s.enemies, e => d.makeEnemy(e.type, e.x, e.y), seen);
    s.enemies.forEach((data, i) => {
      const h = d.heroes.find(h => h.slot === data.holding);
      d.enemies[i].holding = h ? { hero: h } : null;
    });
    d.boss = s.boss ? seen.get(s.boss) || null : null;
    d.projectiles = sync(s.projectiles, p => new Projectile(p.kind, p.x, p.y, 0, 0, 0), seen);
    d.hostile = sync(s.hostile, p => new HostileShot(p.kind, p.x, p.y, p.vx, p.vy), seen);
    d.bombs = sync(s.bombs, b => new Bomb(b.x, b.y, b.tx, b.ty), seen);
    d.pickups = sync(s.pickups, p => new Pickup(p.kind, p.x, p.y, 0), seen);
    d.explosions = sync(s.explosions, x => new Explosion(x.x, x.y, 0, { r: x.r, color: x.color, silent: true }), seen);
    d.effects = sync(s.effects, f => f.fx === "bolt" ? new Bolt(f.x, f.y, f.seed) : f.fx === "chomp" ? new Chomp(f.x, f.y, f.h, f.angle, f.big) : f.fx === "spark" ? new Spark(f.x, f.y, f.h, f.kind, f.seed) :
      f.fx === "stuck" ? new StuckArrow(f.x, f.y, f.h, f.angle, f.fire, f.dur) : f.dust ? new Dust(f.x, f.y, 1) : new Ring(f.x, f.y, f.r, f.color), seen);
    objects = seen;

    if (s.blockers) {
      Room.blockerList().forEach(o => Room.removeBlocker(o));
      for (const [c, r, kind, mimic, opened, done, lit, seed] of s.blockers) {
        const o = d.makeBlocker(mimic ? "mimic" : kind, c, r);
        if (kind === "chest" && !mimic) { o.opened = opened; o.done = !!done; }
        if (kind === "barrel") o.fuse = lit;
        if (kind === "brazier") o.seed = seed;
      }
    }
    Room.setDoorStates(s.doors);
    const traps = Traps.list().filter(t => t.kind !== "belt");
    (s.traps || []).forEach((v, i) => {
      const t = traps[i];
      if (!t) return;
      if (t.kind === "tornado") t.twisters = v.map(([x, y, vx, vy, age]) => ({ x, y, vx, vy, t: age }));
      else if (t.kind === "door" || t.hazard) t.t = v[0];
      else if (t.kind === "vplate") t.down = !!v[0];
      else { t.cd = v[0]; t.warn = v[1]; t.shot = v[2] || null; }
    });
  }

  // Smooth movement between snapshot a (applied) and the next one b. k: 0..1.
  const SMOOTH = ["x", "y", "z", "t", "h"];
  const LISTS = ["heroes", "enemies", "projectiles", "hostile", "bombs", "pickups", "effects"];
  function blend(a, b, k) {
    if (a.view !== "Dungeon" || b.view !== "Dungeon" || a.seq !== b.seq) return;
    const mix = (p, q) => p + (q - p) * k;
    for (const name of LISTS) {
      const next = new Map(b[name].map(o => [o.id, o]));
      for (const p of a[name]) {
        const q = next.get(p.id), o = objects.get(p.id);
        if (!q || !o) continue;
        if (Math.hypot(q.x - p.x, q.y - p.y) > 40) continue;      // teleported: don't slide there
        for (const key of SMOOTH) if (typeof p[key] === "number" && typeof q[key] === "number") o[key] = mix(p[key], q[key]);
      }
    }
    for (const key of ["camX", "camY", "time"]) Dungeon[key] = mix(a.world[key], b.world[key]);
  }

  return { level, snapshot, blockers, applyLevel, applyWorld, blend, clear };
})();
