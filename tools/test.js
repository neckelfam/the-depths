// Headless game test: runs the real game files without a browser.
// Usage (from the crawler folder):  node tools/test.js
// Reports which file/step crashes, and catches endless loops with a time limit.
const fs = require("fs"), path = require("path"), vm = require("vm");
const ROOT = path.join(__dirname, "..");

const ctx2d = new Proxy({ measureText: s => ({ width: String(s).length * 4 }) }, {
  get: (t, k) => k in t ? t[k] : (/^create(Radial|Linear)Gradient$/.test(k) ? () => ({ addColorStop() {} }) : () => {}),
  set: (t, k, v) => (t[k] = v, true)
});
const canvas = () => ({ width: 0, height: 0, style: {}, getContext: () => ctx2d });
const env = {
  console, Math, Promise, String, Number, Array, Object, Set, Map, JSON, Error,
  Uint8Array, Int32Array, Float32Array,
  performance: { now: () => Date.now() }, innerWidth: 1000, innerHeight: 600,
  addEventListener() {}, requestAnimationFrame() {},
  navigator: { getGamepads: () => [] },
  document: { getElementById: canvas, createElement: canvas },
  Image: function () { this.complete = true; this.naturalWidth = 16; this.naturalHeight = 16; }
};
env.__stamp = require("./stamp-sw.js");
env.__readBytes = f => fs.readFileSync(path.join(ROOT, f));
env.__read = f => fs.readFileSync(path.join(ROOT, f), "utf8");
env.__exists = f => fs.existsSync(path.join(ROOT, f));
env.__frames = fs.readdirSync(path.join(ROOT, "dt2/0x72_DungeonTilesetII_v1.7/frames")).map(f => f.replace(/\.png$/, ""))
  .concat(fs.readdirSync(path.join(ROOT, "chars")).map(f => f.replace(/\.png$/, "")));
vm.createContext(env);

function run(label, code, file) {
  try {
    vm.runInContext(code, env, { filename: file || label, timeout: 5000 });
    console.log("OK    " + label);
    return true;
  } catch (e) {
    const timeout = /timed out/i.test(String(e.message));
    console.log("FAIL  " + label);
    console.log("      " + (timeout ? "ENDLESS LOOP (did not finish in 5 seconds)" : e.message));
    const where = String(e.stack || "").split("\n").find(l => /js\/|\.js:/.test(l));
    if (where) console.log("      at " + where.trim());
    return false;
  }
}

// Load scripts in the same order as index.html.
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
for (const s of scripts) {
  const file = path.join(ROOT, s);
  if (!fs.existsSync(file)) { console.log("SKIP  " + s + " (file not found)"); continue; }
  if (!run("load " + s, fs.readFileSync(file, "utf8"), s)) process.exit(1);
}

const steps = [
  ["sprite preload list", `this.main_sprites = spriteList();`],
  ["LevelGen.generate", `if (typeof LevelGen !== "undefined") { const l = LevelGen.generate(48, 32, 1);
     if (!l || !l.rows || !l.start) throw new Error("generate() returned " + JSON.stringify(Object.keys(l || {})));
     if (l.rows.some(r => r.length !== l.rows[0].length)) throw new Error("rows have different lengths"); }`],
  ["LevelGen spreads enemies around each room", `{ const sp = LevelGen.generate(48, 32, 5).spawns;
     const stacked = sp.filter(a => sp.some(b => b.x === a.x && b.y === a.y + 1)).length;
     if (stacked > sp.length / 2) throw new Error(stacked + " of " + sp.length + " spawns are stacked in columns"); }`],
  ["create one of each enemy", `if (typeof Enemy !== "undefined") for (const t in GameData.enemies) { const e = Dungeon.makeEnemy(t, 100, 100);
     if (GameData.enemies[t].ai === "caster" && !(e instanceof Caster)) throw new Error(t + " is not a Caster"); }`],
  ["start a game (lobby -> level 1)", `Game.players = [{ device: "kb1", look: "knight_m", cls: "warrior", ready: true },
                                         { device: "kb2", look: "wizzard_f", cls: "mage", ready: true }];
     setScene(Dungeon);`],
  ["run level 1 for 5 seconds", `for (let i = 0; i < 300; i++) { Dungeon.update(1 / 60); Dungeon.draw(); }`],
  ["hit an enemy", `const e = Dungeon.enemies[0]; if (e && e.hurt) e.hurt(1, e.x - 10, e.y);`],
  ["knockback pushes an enemy away from the hit", `{ Room.load(["#######", "#.....#", "#.....#", "#######"]);
     const e = new Enemy("goblin", 56, 40); e.hurt(1, 40, 32);
     if (!(e.x > 56)) throw new Error("enemy moved to x " + e.x + " (hit came from the left)"); Dungeon.nextLevel(); }`],
  ["use every ability", `if (typeof Abilities !== "undefined") for (const r in Abilities) Abilities[r].use(Dungeon.heroes[0], Dungeon);`],
  ["hand-made level 10 + boss", `if (typeof Levels !== "undefined" && Levels[10]) {
     Dungeon.level = 9; Dungeon.shop = null; Dungeon.nextLevel();
     if (!Dungeon.boss) throw new Error("level 10 has no boss");
     for (let i = 0; i < 120; i++) { Dungeon.update(1 / 60); Dungeon.draw(); }
     Dungeon.boss.hurt(99999, Dungeon.boss.x - 5, Dungeon.boss.y);
     for (let i = 0; i < 260; i++) { if (Dungeon.shop) break; Dungeon.update(1 / 60); Dungeon.draw(); }
     if (!Dungeon.shop) throw new Error("beating the boss did not end the level");
     Dungeon.shop = null; }`],
  ["open a chest by walking into it from above", `{ Dungeon.nextLevel();
     const c = Room.blockerList("chest").find(o => !o.mimic) || Dungeon.makeBlocker("chest", 0, 0), h = Dungeon.heroes[0];
     h.x = c.cx; h.y = c.cy - 8; Dungeon.update(1 / 60);
     if (!c.opened && !c.done) throw new Error("chest did not open"); }`],
  ["boss minions get level HP scaling", `{ Dungeon.level = 10;
     const e = Dungeon.spawnEnemy(100, 100), base = GameData.enemies[Object.keys(GameData.enemies).find(t => GameData.enemies[t].sprite === e.sprite)].hp;
     if (e.hp !== Math.round(base * (1 + 0.15 * 9))) throw new Error("hp " + e.hp + " for base " + base); }`],
  ["shop continues when everyone is ready", `{ Shop.open(Dungeon); const lv = Dungeon.level;
     Dungeon.shop.ready = Dungeon.shop.ready.map(() => true); Dungeon.update(1 / 60);
     if (Dungeon.shop || Dungeon.level !== lv + 1) throw new Error("shop did not continue"); }`],
  ["boss level without a boss falls back to exit: any", `{ Levels[999] = { exit: "boss", map: ["#####", "#U.E#", "#####"] };
     Dungeon.level = 998; Dungeon.nextLevel(); delete Levels[999];
     if (Dungeon.exitMode !== "any") throw new Error("exitMode " + Dungeon.exitMode); }`],
  ["barrel blast launches heroes and enemies, then they are dizzy", `{ Dungeon.level = 0; Dungeon.nextLevel();
     Room.load(["##########", "#........#", "#........#", "#........#", "#........#", "##########"]);
     Dungeon.pickups = []; Dungeon.explosions = []; Dungeon.projectiles = [];
     const h = Dungeon.heroes[0], h2 = Dungeon.heroes[1]; h.inv = 0; h.hp = h.maxHp = 20; h2.x = 136; h2.y = 76;
     h.x = 56; h.y = 60; const bar = Dungeon.makeBlocker("barrel", 4, 3);
     const e = new Enemy("goblin", 88, 60); e.hp = 999; const b = new Enemy("ogre", 72, 88); b.boss = true; b.hp = 9999;
     Dungeon.enemies = [e, b]; Dungeon.hitBlocker(bar);
     for (let i = 0; i < 20; i++) Dungeon.update(1 / 60);
     if (!h.air || !e.air) throw new Error("not launched (hero " + !!h.air + ", enemy " + !!e.air + ")");
     if (b.air || !(b.dizzy > 0)) throw new Error("boss should be dizzy, not launched");
     if (!(h.x < 56) || !(e.x > 88)) throw new Error("thrown the wrong way: hero x " + h.x + ", enemy x " + e.x);
     Dungeon.draw();
     for (let i = 0; i < 60 && (h.air || e.air); i++) Dungeon.update(1 / 60);
     if (h.air || e.air) throw new Error("still flying after 1 second");
     if (!(h.dizzy > 0) || !(e.stun > 0)) throw new Error("not dizzy after landing");
     if (Room.boxBlocked(h.x, h.y, 10, 6) || Room.boxBlocked(e.x, e.y, 10, 6)) throw new Error("landed inside a wall");
     const ex = e.x; Dungeon.draw(); for (let i = 0; i < 20; i++) Dungeon.update(1 / 60);
     if (e.x !== ex) throw new Error("dizzy enemy moved");
     for (let i = 0; i < 60; i++) Dungeon.update(1 / 60);
     if (h.dizzy > 0 || e.dizzy > 0) throw new Error("dizzy longer than 1 second");
     Dungeon.explosions.push(new Explosion(e.x, e.y - 8, 0)); Dungeon.update(1 / 60);
     if (e.air) throw new Error("fireball explosion launched an enemy"); }`],
  ["trap door drops a hero to the start, half health, blinking", `{ Dungeon.level = 0; Dungeon.nextLevel();
     Levels[998] = { map: ["##########", "#U.......#", "#........#", "#.....R..#", "#........#", "##########"] };
     Dungeon.level = 997; Dungeon.nextLevel(); delete Levels[998];
     const h = Dungeon.heroes[0], d = Traps.list().find(t => t.kind === "door");
     if (!d) throw new Error("R did not make a trap door");
     Dungeon.enemies = []; Dungeon.startEnemies = 0; Dungeon.heroes[1].dead = true;
     h.hp = h.maxHp = 8; h.inv = 0; h.x = d.x; h.y = d.y + 4; Dungeon.update(1 / 60);
     if (!h.fall || !(d.t >= 0)) throw new Error("hero did not fall in");
     Dungeon.draw();
     for (let i = 0; i < 70; i++) Dungeon.update(1 / 60);
     if (h.fall) throw new Error("still falling after 1.1 s");
     if (h.hp !== 4) throw new Error("hp " + h.hp + ", expected 4 (half of 8)");
     if (Math.hypot(h.x - Dungeon.startPos.x, h.y - Dungeon.startPos.y) > 1) throw new Error("not at the start ladder");
     if (!(h.blink > 0) || !(h.inv > 0)) throw new Error("not blinking / invulnerable");
     const hp = h.hp; h.hurt(2); if (h.hp !== hp) throw new Error("hurt while blinking");
     for (let i = 0; i < 40; i++) Dungeon.update(1 / 60);
     if (d.t !== -1) throw new Error("trap door did not reset");
     h.hp = 1; h.inv = 0; h.blink = 0; h.x = d.x; h.y = d.y + 4;
     for (let i = 0; i < 80; i++) Dungeon.update(1 / 60);
     if (h.hp !== 1 || h.dead) throw new Error("trap door killed a hero at 1 hp");
     for (let i = 0; i < 30; i++) Dungeon.update(1 / 60);
     const e = new Enemy("goblin", d.x, d.y + 4); Dungeon.enemies = [e];
     for (let i = 0; i < 5; i++) Dungeon.update(1 / 60);
     if (!e.fall) throw new Error("enemy did not fall in"); Dungeon.draw();
     for (let i = 0; i < 60; i++) Dungeon.update(1 / 60);
     if (Dungeon.enemies.includes(e)) throw new Error("fallen enemy was not removed");
     // With a living teammate: reappear next to the nearest one, on free floor.
     const m = Dungeon.heroes[1]; m.dead = false; m.hp = 4; m.x = 136; m.y = 60;
     Room.addBlocker(9, 3, "crate", { draw() {} });
     h.hp = 8; h.inv = 0; h.blink = 0; h.x = d.x; h.y = d.y + 4;
     for (let i = 0; i < 70; i++) { m.x = 136; m.y = 60; Dungeon.update(1 / 60); }
     if (h.fall) throw new Error("still falling");
     const away = Math.hypot(h.x - m.x, h.y - m.y);
     if (away > 30) throw new Error("reappeared " + Math.round(away) + " px from the teammate");
     if (Room.boxBlocked(h.x, h.y, 10, 6)) throw new Error("reappeared inside a wall or crate");
     const [tc, tr] = Traps.tileOf(h); if ("RY".includes(Room.tileAt(tc, tr))) throw new Error("reappeared on a trap");
     if (h.hp !== 4 || !(h.blink > 0) || !(h.inv > 0)) throw new Error("hp/blink wrong after teammate respawn"); }`],
  ["random levels get 2-4 trap doors in safe spots", `for (let n = 0; n < 25; n++) {
     Dungeon.level = n % 9; Dungeon.nextLevel();
     const doors = Traps.list().filter(t => t.kind === "door");
     if (doors.length < 2 || doors.length > 4) throw new Error(doors.length + " trap doors on level " + Dungeon.level);
     const wall = (c, r) => "#C".includes(Room.tileAt(c, r) || "#");
     for (const d of doors) {
       if ((wall(d.c - 1, d.r) && wall(d.c + 1, d.r)) || (wall(d.c, d.r - 1) && wall(d.c, d.r + 1))) throw new Error("trap door in a 1-wide path at " + d.c + "," + d.r);
       if (Math.hypot(d.x - Dungeon.startPos.x, d.y - Dungeon.startPos.y) < 48) throw new Error("trap door next to the start");
       if (Dungeon.stairs && Math.abs(d.c - Dungeon.stairs.c) + Math.abs(d.r - Dungeon.stairs.r) < 2) throw new Error("trap door next to the exit");
     } }`],
  ["arrow plate fires along its longer run and hits the first target", `{
     Levels[998] = { map: ["############", "#U.........#", "#..........#", "#.Y........#", "#..........#", "############"] };
     Dungeon.level = 997; Dungeon.nextLevel(); delete Levels[998];
     const p = Traps.list().find(t => t.kind === "plate"), h = Dungeon.heroes[0], h2 = Dungeon.heroes[1];
     if (!p) throw new Error("Y did not make an arrow plate");
     Dungeon.enemies = []; Dungeon.startEnemies = 0; h2.x = 40; h2.y = 28;
     h.hp = h.maxHp = 8; h.inv = 0; h.res = 0; h.x = p.x; h.y = p.y + 4; Dungeon.update(1 / 60);
     if (!(p.warn > 0) || !(p.cd > 0)) throw new Error("plate did not click");
     if (!p.shot || p.shot.dy !== 0 || p.shot.dx !== -1) throw new Error("arrow should come from the far (right) wall: " + JSON.stringify(p.shot));
     if (Dungeon.hostile.length) throw new Error("fired before the warning");
     const e = new Enemy("goblin", 120, p.y + 4); e.update = () => {}; e.hp = 99; Dungeon.enemies = [e];
     for (let i = 0; i < 19; i++) Dungeon.update(1 / 60);
     if (!Dungeon.hostile.length) throw new Error("no arrow after 0.3 s");
     Dungeon.draw();
     for (let i = 0; i < 60 && Dungeon.hostile.length; i++) Dungeon.update(1 / 60);
     if (e.hp === 99) throw new Error("arrow did not hit the enemy in front of the hero");
     if (h.hp !== 8) throw new Error("arrow went through the enemy and hit the hero");
     e.removed = true; Dungeon.update(1 / 60); Dungeon.enemies = [];
     for (let i = 0; i < 240 && h.hp === 8; i++) { h.x = p.x; h.y = p.y + 4; Dungeon.update(1 / 60); }
     if (h.hp !== 6) throw new Error("hero hp " + h.hp + " after a second arrow, expected 6 (1 heart)"); }`],
  ["random levels get 2-4 arrow plates in corridors", `for (let n = 0; n < 25; n++) {
     Dungeon.level = n % 9; Dungeon.nextLevel();
     const plates = Traps.list().filter(t => t.kind === "plate");
     if (plates.length < 2 || plates.length > 4) throw new Error(plates.length + " arrow plates on level " + Dungeon.level);
     for (let i = 0; i < 60; i++) Dungeon.update(1 / 60); }`],
  ["fireball caster (O): keeps distance, winds up, fireball hurts heroes only", `{
     Levels[998] = { map: ["####################", "#U.................#", "#..................#", "#..........O.......#", "#..................#", "####################"] };
     Dungeon.level = 997; Dungeon.nextLevel(); delete Levels[998];
     const c = Dungeon.enemies[0], h = Dungeon.heroes[0], h2 = Dungeon.heroes[1];
     if (!(c instanceof Caster)) throw new Error("O did not spawn a Caster");
     h2.dead = true; h.hp = h.maxHp = 20; h.res = 0; h.inv = 0; h.x = 40; h.y = 60;
     const g = new Enemy("goblin", 120, 60); g.update = () => {}; g.hp = 50; Dungeon.enemies.push(g);
     let wound = false, shot = false;
     for (let i = 0; i < 300 && h.hp === 20; i++) {
       h.x = 40; h.y = 60; h.res = 0; Dungeon.update(1 / 60);
       if (c.windup > 0) wound = true;
       if (Dungeon.hostile.some(p => p.kind === "fireball")) { shot = true; Dungeon.draw(); }
     }
     if (!wound) throw new Error("caster never wound up");
     if (!shot) throw new Error("caster never shot");
     if (h.hp !== 18) throw new Error("hero hp " + h.hp + " after a fireball, expected 18");
     if (g.hp !== 50) throw new Error("enemy fireball hurt an enemy");
     if (!Dungeon.lineOfSight(40, 52, 300, 52) || Dungeon.lineOfSight(40, 52, 40, -20)) throw new Error("lineOfSight wrong");
     g.removed = true; c.shootCd = 99; c.x = 120; c.y = 60; h.x = 100; h.y = 60;
     for (let i = 0; i < 30; i++) { h.x = 100; h.y = 60; Dungeon.update(1 / 60); }
     if (!(c.x > 120)) throw new Error("caster did not back away (x " + c.x + ")");
     Levels[998] = { map: ["####################", "#U....#............#", "#.....#............#", "#.....#....O.......#", "#.....#............#", "####################"] };
     Dungeon.level = 997; Dungeon.nextLevel(); delete Levels[998];
     const c2 = Dungeon.enemies[0]; Dungeon.heroes[0].x = 40; Dungeon.heroes[0].y = 60;
     for (let i = 0; i < 300; i++) { Dungeon.heroes[0].x = 40; Dungeon.update(1 / 60); if (Dungeon.hostile.length) throw new Error("shot through a wall"); }
     Dungeon.heroes[1].dead = false; }`],
  ["walls: faces only above floor, edges on sides, nothing on deep rock", `{
     const map = ["################", "#..............#", "#..............#", "#####.#######..#", "#..............#",
                  "#....##....#...#", "#....##...#....#", "#..............#", "######..########", "#....#..#......#",
                  "#....#.........#", "################", "################", "################"];
     Room.load(map, { torches: "none" });
     const rock = (c, r) => !map[r] || map[r][c] === undefined || map[r][c] === "#";
     const near = (c, r) => [-1, 0, 1].some(dy => [-1, 0, 1].some(dx => !rock(c + dx, r + dy)));
     const files = new Set(__frames);
     for (const p of Room.wallPieces()) {
       if (p.n !== "band" && !files.has(p.n)) throw new Error("no frame file " + p.n);
       if (p.n !== "band" && !main_sprites.includes(p.n)) throw new Error(p.n + " is not preloaded in main.js");
       const c = Math.floor((p.x + 8) / 16), r = Math.floor((p.y + 8) / 16);
       if (p.n.startsWith("wall_mid") || p.n === "wall_edge_left" || p.n === "wall_edge_right") {
         if (!rock(c, r) || rock(c, r + 1)) throw new Error(p.n + " (brick face) at " + c + "," + r + " without floor below");
       }
       if (!near(c, r) && !near(c, r + 1)) throw new Error(p.n + " on deep rock at " + c + "," + r);
     }
     for (let r = 0; r < map.length; r++) for (let c = 0; c < 16; c++) {
       const isFace = rock(c, r) && !rock(c, r + 1);
       const has = Room.wallPieces().some(p => p.x === c * 16 && p.y === r * 16 && /^wall_(mid|edge_left|edge_right)$/.test(p.n));
       if (isFace !== has) throw new Error("face at " + c + "," + r + ": expected " + isFace);
       // Side rims face floor (or continue up beside a brick face at an inner corner).
       const faceOrFloor = (x, y) => !rock(x, y) || !rock(x, y + 1);
       for (const p of Room.wallPieces().filter(p => p.x === c * 16 && p.y === r * 16 && /outer_mid/.test(p.n))) {
         const dx = p.n === "wall_outer_mid_right" ? -1 : 1;
         if (!faceOrFloor(c + dx, r)) throw new Error(p.n + " at " + c + "," + r + " faces rock");
       }
     }
     // Bottom edges: a full row of wall top on every rock tile with floor above (not on faces).
     for (let r = 1; r < map.length; r++) for (let c = 0; c < 16; c++) {
       const want = rock(c, r) && !rock(c, r - 1) && rock(c, r + 1);
       const band = Room.wallPieces().find(p => p.n === "band" && !p.clip && p.x === c * 16 && p.y === r * 16);
       if (want !== !!band) throw new Error("wall-top row at " + c + "," + r + ": expected " + want);
     }
     if (Room.wallPieces().some(p => p.y % 16 !== 0 && p.n !== "band")) throw new Error("thin offset lip still drawn");
     if (Room.wallPieces().some(p => p.y >= 12 * 16)) throw new Error("pieces drawn on the solid rock rows at the bottom");
     Room.load(GameData.testRoom); }`],
  ["starry void: cheap per frame, and fog stays off it", `{
     Dungeon.level = 0; Dungeon.nextLevel();
     const m = Lighting.maskSize();
     if (!m || m[0] !== Room.width() * 16 || m[1] !== Room.height() * 16) throw new Error("lighting mask not built for the level: " + m);
     let calls = 0; const count = new Proxy({}, { get: (t, k) => typeof k === "string" && /^(fill|draw|stroke)/.test(k) ? () => { calls++; } :
       k === "createRadialGradient" || k === "createLinearGradient" ? () => ({ addColorStop() {} }) : undefined, set: () => true });
     for (let i = 0; i < 5; i++) { calls = 0; Void.draw(count, i * 37, i * 21, i * 1.3, W, H); }
     if (calls > 250) throw new Error("void uses " + calls + " draw calls per frame");
     Dungeon.draw(); }`],
  ["conveyors push heroes, enemies and pickups; walls still block", `{
     Levels[998] = { map: ["##########", "#U.......#", "#..>>>>>>#", "#..v.....#", "#..v.....#", "##########"] };
     Dungeon.level = 997; Dungeon.nextLevel(); delete Levels[998];
     if (Traps.list().filter(t => t.kind === "belt").length !== 8) throw new Error("belt tiles not loaded from > and v");
     const h = Dungeon.heroes[0], h2 = Dungeon.heroes[1]; h2.dead = true; Dungeon.enemies = []; Dungeon.startEnemies = 0;
     h.x = 72; h.y = 44; Dungeon.update(1 / 60);
     if (!(h.x > 72)) throw new Error("hero not pushed right (x " + h.x + ")");
     for (let i = 0; i < 120; i++) Dungeon.update(1 / 60);
     if (Room.boxBlocked(h.x, h.y, 10, 6) || h.x > 144) throw new Error("pushed into the wall (x " + h.x + ")");
     if (!(h.x > 136)) throw new Error("hero should end against the right wall, x " + h.x);
     const e = new Enemy("goblin", 56, 60); e.update = () => {}; Dungeon.enemies = [e];
     const pk = new Pickup("gold", 56, 76, 1); pk.pop = 0; Dungeon.pickups = [pk];
     h.x = 120; h.y = 76;
     for (let i = 0; i < 30; i++) Dungeon.update(1 / 60);
     if (!(e.y > 60)) throw new Error("enemy not pushed down (y " + e.y + ")");
     if (!(pk.y > 76)) throw new Error("pickup not pushed down (y " + pk.y + ")");
     // Walking with the belt is faster, against it slower, across it drifts sideways.
     const getIn = Input.get, walk = (ix, iy, x, y) => { Input.get = () => ({ x: ix, y: iy });
       h.x = x; h.y = y; const x0 = h.x, y0 = h.y; for (let i = 0; i < 10; i++) Dungeon.update(1 / 60); Input.get = getIn; return [h.x - x0, h.y - y0]; };
     Dungeon.enemies = []; Dungeon.pickups = [];
     const plain = walk(1, 0, 40, 76)[0], withB = walk(1, 0, 72, 44)[0], against = walk(-1, 0, 120, 44)[0], across = walk(0, 1, 88, 41);
     if (!(withB > plain * 1.3)) throw new Error("with the belt not faster: " + withB + " vs " + plain);
     if (!(-against < plain * 0.7 && against < 0)) throw new Error("against the belt not slower: " + against);
     if (!(across[0] > 2 && across[1] > 2)) throw new Error("across the belt not pushed sideways: " + across);
     Dungeon.draw(); h2.dead = false; }`],
  ["random levels get 1-3 conveyor strips from level 3, clear of traps and exits", `for (let n = 0; n < 30; n++) {
     Dungeon.level = n % 10; Dungeon.nextLevel();
     const strips = Dungeon.beltStrips || [];
     if (Levels[Dungeon.level]) continue;
     if (Dungeon.level < GameData.belts.from) { if (strips.length) throw new Error("conveyor on level " + Dungeon.level); continue; }
     if (strips.length < 1 || strips.length > 3) throw new Error(strips.length + " conveyor strips on level " + Dungeon.level);
     for (const s of strips) {
       if (s.tiles.length < 3 || s.tiles.length > 6) throw new Error("strip of " + s.tiles.length);
       for (const t of s.tiles) {
         if (Room.tileAt(t.x, t.y) !== s.ch) throw new Error("strip tile overwritten at " + t.x + "," + t.y);
         if (Math.hypot(t.x * 16 + 8 - Dungeon.startPos.x, t.y * 16 + 12 - Dungeon.startPos.y) < 40) throw new Error("conveyor at the start");
         if (Dungeon.stairs && Math.hypot(t.x - Dungeon.stairs.c, t.y - Dungeon.stairs.r) < 3) throw new Error("conveyor at the exit");
       }
     }
     for (let i = 0; i < 30; i++) Dungeon.update(1 / 60); }`],
  ["a hero stopping after a run kicks up dust", `{
     Dungeon.level = 0; Dungeon.nextLevel(); const h = Dungeon.heroes[0], getIn = Input.get;
     Input.get = d => d === h.p.device ? { x: 1, y: 0 } : { x: 0, y: 0 };
     for (let i = 0; i < 30; i++) Dungeon.update(1 / 60);
     const before = Dungeon.effects.filter(f => f instanceof Dust).length;
     Input.get = getIn; Dungeon.update(1 / 60);
     const puffs = Dungeon.effects.filter(f => f instanceof Dust);
     if (puffs.length !== before + 1) throw new Error("no dust when stopping");
     if (Math.abs(puffs[0].x - h.x) > 2) throw new Error("dust not at the feet");
     Dungeon.draw(); for (let i = 0; i < 40; i++) Dungeon.update(1 / 60);
     if (Dungeon.effects.some(f => f instanceof Dust)) throw new Error("dust did not fade");
     Input.get = () => ({ x: 1, y: 0 }); Dungeon.update(1 / 60); Input.get = getIn; Dungeon.update(1 / 60);
     if (Dungeon.effects.some(f => f instanceof Dust)) throw new Error("dust after a tiny step"); }`],
  ["barrels shake the screen, chains add a little (capped), fireballs barely", `{
     Dungeon.level = 0; Dungeon.nextLevel();
     Room.load(["##############", "#............#", "#............#", "#............#", "##############"]);
     Dungeon.heroes.forEach(h => { h.x = 24; h.y = 60; });
     const S = GameData.shake, bars = [];   // a 3x3 cluster, lit from the middle (barrels shield each other in a row)
     for (const [c, r] of [[5, 2], [4, 1], [5, 1], [6, 1], [4, 2], [6, 2], [4, 3], [5, 3], [6, 3]]) bars.push(Dungeon.makeBlocker("barrel", c, r));
     Dungeon.hitBlocker(bars[0]); for (let i = 0; i < 10; i++) Dungeon.update(1 / 60);
     if (!(Dungeon.shakeAmp >= S.barrel - 0.5)) throw new Error("barrel shake " + Dungeon.shakeAmp);
     let peak = 0; for (let i = 0; i < 80; i++) { Dungeon.update(1 / 60); Dungeon.draw(); peak = Math.max(peak, Dungeon.shakeAmp); }
     if (!(peak > S.barrel)) throw new Error("chain reaction did not add shake (peak " + peak + ")");
     if (peak > S.max) throw new Error("shake above the cap: " + peak);
     for (let i = 0; i < 60; i++) Dungeon.update(1 / 60);
     if (Dungeon.shakeAmp !== 0) throw new Error("shake did not decay");
     Dungeon.addShake("fireball"); if (Dungeon.shakeAmp > 1) throw new Error("fireball shake too big"); Dungeon.draw(); }`],
  ["frost caster (I): ice bolt freezes a hero for 1 second", `{
     Levels[998] = { map: ["####################", "#U.................#", "#..................#", "#..........I.......#", "#..................#", "####################"] };
     Dungeon.level = 997; Dungeon.nextLevel(); delete Levels[998];
     const c = Dungeon.enemies[0], h = Dungeon.heroes[0], h2 = Dungeon.heroes[1], getIn = Input.get;
     if (!(c instanceof Caster) || c.shot !== "ice") throw new Error("I did not spawn an ice Caster");
     if (Sprites.frameName(c.sprite, "idle", 0) !== "necromancer_frost_anim_f0") throw new Error("frost sprite name");
     if (!spriteList().includes("necromancer_frost_anim_f0")) throw new Error("frost sprite not preloaded");
     if (!GameData.floorEnemies.some(t => t.from === 5 && t.types.includes("frost_caster"))) throw new Error("frost caster not from level 5");
     h2.dead = true; h.hp = h.maxHp = 20; h.inv = 0; h.res = 0; h.buffs.shield = 0;
     let frozenAt = -1;
     for (let i = 0; i < 400 && frozenAt < 0; i++) {
       h.x = 40; h.y = 60; Dungeon.update(1 / 60);
       if (Dungeon.hostile.some(p => p.kind === "ice")) Dungeon.draw();
       if (h.frozen > 0) frozenAt = i;
     }
     if (frozenAt < 0) throw new Error("hero never frozen");
     if (h.hp !== 20) throw new Error("ice bolt should freeze, not hurt (hp " + h.hp + ")");
     Dungeon.draw();
     c.shootCd = 99; Input.get = () => ({ x: 1, y: 0, attack: true });
     const x0 = h.x; for (let i = 0; i < 50; i++) Dungeon.update(1 / 60);
     if (h.x !== x0) throw new Error("frozen hero moved");
     for (let i = 0; i < 20; i++) Dungeon.update(1 / 60);
     if (h.frozen > 0) throw new Error("frozen longer than 1 second");
     if (!(h.x > x0)) throw new Error("hero cannot move after thawing");
     Input.get = getIn;
     h.buffs.shield = 3; if (h.freeze(1)) throw new Error("Stone Skin should block freezing");
     h.buffs.shield = 0; h2.dead = false; }`],
  ["fog of war: soft reveal mask over floor, walls and void", `{
     Dungeon.level = 0; Dungeon.nextLevel(); Dungeon.update(1 / 60); Dungeon.draw();
     const n = path => { let k = 0; Lighting.unexploredPath({ rect() { k++; } }, Math.round(Dungeon.camX), Math.round(Dungeon.camY), W, H); return k; };
     const before = n();
     if (!before) throw new Error("no unexplored tiles on screen at the start");
     const h = Dungeon.heroes[0];
     // Stand under a wall (big rooms can have no rock within reveal range of the start).
     outer: for (let r = 2; r < Room.height(); r++) for (let c = 0; c < Room.width(); c++)
       if (Room.tileAt(c, r) === "." && Room.tileAt(c, r - 1) === "#" && Room.tileAt(c, r - 2) === "#") { h.x = c * 16 + 8; h.y = r * 16 + 12; break outer; }
     Dungeon.draw();
     if (!Lighting.isExplored(Math.floor(h.x / 16), Math.floor((h.y - 8) / 16))) throw new Error("tile under the hero not explored");
     // The reveal radius uncovers void (rock) tiles too, not just floor and walls.
     let rockSeen = false;
     for (let r = 0; r < Room.height(); r++) for (let c = 0; c < Room.width(); c++)
       if (Room.tileAt(c, r) === "#" && Lighting.isExplored(c, r) && Math.hypot(c * 16 + 8 - h.x, r * 16 + 8 - h.y + 8) > 20) rockSeen = true;
     if (!rockSeen) throw new Error("reveal did not uncover nearby rock / void tiles");
     // Off the map (beyond the grid) counts as unexplored: black.
     if (Lighting.isExplored(-1, 0) || Lighting.isExplored(0, Room.height())) throw new Error("off-map area should stay black");
     // The fog is drawn as plain black over everything.
     // The fog canvas (1/4 resolution) is drawn over the frame, upscaled to the map size.
     const fog = Lighting.fogCanvas();
     if (!fog || fog.width !== Room.width() * 4 || fog.height !== Room.height() * 4) throw new Error("fog canvas missing or wrong size");
     const draws = []; ctx.drawImage = (im, ...a) => draws.push([im, a]);
     try { Dungeon.drawFrame(); } finally { ctx.drawImage = () => {}; }
     const d = draws.find(([im]) => im === fog);
     if (!d || d[1][2] !== Room.width() * 16 || d[1][3] !== Room.height() * 16) throw new Error("fog not drawn over the map");
     // Only new spots are painted: the same reveal twice paints once.
     const p0 = Lighting.fogPaints(); Lighting.reveal(h.x, h.y - 8, 90); Lighting.reveal(h.x, h.y - 8, 90);
     if (Lighting.fogPaints() !== p0 + 1) throw new Error("fog repainted an already revealed spot");
     const p1 = Lighting.fogPaints(); for (let i = 0; i < 30; i++) Dungeon.draw();
     if (Lighting.fogPaints() !== p1) throw new Error("standing still keeps repainting the fog");
     for (let r = 0; r < Room.height(); r++) for (let c = 0; c < Room.width(); c++) if (Room.tileAt(c, r) !== "#") Lighting.reveal(c * 16 + 8, r * 16 + 12, 60);    // (seen from every floor tile: walls block sight)
     if (n() >= before) throw new Error("revealing did not shrink the unexplored area");
     Dungeon.draw(); }`],
  ["splitter slime: splits 1.5x -> 2 x 1x -> 2 x 0.6x, counted as enemies; explosions don't split", `{
     Levels[998] = { map: ["####################", "#U.................#", "#..................#", "#..................#", "#..................#", "####################"] };
     Dungeon.level = 997; Dungeon.nextLevel(); delete Levels[998];
     if (!spriteList().includes("splitter_slime_anim_f0")) throw new Error("slime sprite not preloaded");
     if (!__frames.includes("splitter_slime_anim_f3")) throw new Error("chars/splitter_slime_anim_f3.png missing");
     if (!GameData.floorEnemies.some(t => t.from === 2 && t.types.includes("splitter_slime"))) throw new Error("slime not from level 2");
     Dungeon.heroes.forEach(h => { h.x = 40; h.y = 30; });
     const s = Dungeon.spawnEnemy(200, 60, "splitter_slime"); Dungeon.enemies = [s]; Dungeon.startEnemies = 1;
     if (!(s instanceof Slime) || s.size !== 0 || s.scale !== 1.5) throw new Error("big slime wrong: " + s.size + " " + s.scale);
     const kill = e => { Dungeon.hurtEnemy(e, e.hp, e.x - 5, e.y - 8, "melee"); };
     kill(s); Dungeon.update(1 / 60);
     let kids = Dungeon.enemies.filter(e => !(e.dying > 0));
     if (kids.length !== 2 || kids.some(k => k.size !== 1 || k.scale !== 1)) throw new Error("big slime made " + kids.length + " children " + JSON.stringify(Dungeon.enemies.map(e => [e.type, e.size, e.hp, e.dying, e.x, e.y])));
     const k = kids[0], S = GameData.slime;
     if (k.fullHp !== Math.round(s.fullHp / 2) || !(k.speed > s.speed * 1.2) || !(k.damage < s.damage)) throw new Error("child hp/speed/damage wrong");
     Dungeon.draw();
     kids.forEach(kill); Dungeon.update(1 / 60);
     const small = Dungeon.enemies.filter(e => !(e.dying > 0));
     if (small.length !== 4 || small.some(k => k.size !== 2 || k.scale !== 0.6)) throw new Error("medium slimes made " + small.length);
     for (let i = 0; i < 30; i++) Dungeon.update(1 / 60);
     if (Dungeon.enemies.length !== 4) throw new Error("enemies left " + Dungeon.enemies.length + ", expected 4");
     small.forEach(kill); for (let i = 0; i < 30; i++) Dungeon.update(1 / 60);
     if (Dungeon.enemies.some(e => !(e.dying > 0))) throw new Error("small slimes split");
     const b = Dungeon.spawnEnemy(200, 60, "splitter_slime"), b2 = Dungeon.spawnEnemy(150, 60, "splitter_slime");
     b.hp = b2.hp = 9999; Dungeon.enemies = [b, b2];
     Dungeon.explosions.push(new Explosion(200, 52, 1)); Dungeon.update(1 / 60);
     if (!(b.dying > 0)) throw new Error("explosion did not kill the slime outright");
     for (let i = 0; i < 30; i++) Dungeon.update(1 / 60);
     if (Dungeon.enemies.length !== 1 || Dungeon.enemies[0] !== b2) throw new Error("explosion kill split the slime");
     const h = Dungeon.heroes[0]; h.hp = h.maxHp = 20; h.inv = 0; h.res = 0; b2.x = 150; h.x = 120; h.y = 60;
     for (let i = 0; i < 120 && h.hp === 20; i++) { h.x = 120; h.y = 60; Dungeon.update(1 / 60); }
     if (h.hp === 20) throw new Error("slime never bit the hero"); Dungeon.draw(); }`],
  ["mimic (M): a closed chest until a hero is within 28 px, then hops and bites; drops a bag + coins", `{
     Levels[998] = { map: ["####################", "#U.................#", "#..................#", "#..........M.......#", "#..................#", "####################"] };
     Dungeon.level = 997; Dungeon.nextLevel(); delete Levels[998];
     const m = Room.blockerList("chest")[0], h = Dungeon.heroes[0], h2 = Dungeon.heroes[1];
     if (!m || !m.mimic) throw new Error("M did not place a mimic chest");
     if (Dungeon.enemies.length) throw new Error("disguised mimic counted as an enemy");
     const drawn = []; const sd = Sprites.draw; Sprites.draw = (c, n) => drawn.push(n);
     m.draw(ctx); Sprites.draw = sd;
     if (drawn[0] !== "chest_full_open_anim_f0") throw new Error("disguise drawn as " + drawn[0]);
     if (!Room.boxBlocked(m.cx, m.cy + 4, 4, 4)) throw new Error("disguised mimic does not block like a chest");
     h2.dead = true; h.hp = h.maxHp = 40; h.inv = 0; h.res = 0;
     h.x = m.cx - 34; h.y = m.cy + 8; for (let i = 0; i < 20; i++) Dungeon.update(1 / 60);
     if (Dungeon.enemies.length) throw new Error("woke up with the hero 34 px away");
     h.x = m.cx - 24; Dungeon.update(1 / 60);
     const e = Dungeon.enemies[0];
     if (!(e instanceof Mimic)) throw new Error("did not wake within 28 px");
     if (Room.blockerList("chest").length) throw new Error("chest still there after waking");
     if (!(Dungeon.shakeAmp > 0)) throw new Error("no screen shake when it snaps open");
     let hopped = false, start = e.x;
     for (let i = 0; i < 300 && h.hp === 40; i++) { h.x = 40; h.y = 60; Dungeon.update(1 / 60); if (e.hop > 0) { hopped = true; Dungeon.draw(); } }
     if (!hopped) throw new Error("mimic never hopped");
     if (!(e.x < start)) throw new Error("mimic hopped the wrong way");
     if (h.hp === 40) throw new Error("mimic never bit");
     Dungeon.pickups = []; Dungeon.hurtEnemy(e, e.hp, e.x + 5, e.y - 8, "melee"); Dungeon.update(1 / 60);
     const bags = Dungeon.pickups.filter(p => p.kind === "bag").length, coins = Dungeon.pickups.filter(p => p.kind === "gold").length;
     if (bags !== 1 || coins < GameData.mimic.coins) throw new Error("loot: " + bags + " bags, " + coins + " coins");
     // Random levels from 3: about 1 in 4 chests is a mimic, none before.
     let mim = 0, all = 0;
     for (let n = 0; n < 60; n++) { Dungeon.level = 2 + (n % 6); Dungeon.nextLevel(); const lv = Dungeon.level;
       for (const c of Room.blockerList("chest")) { if (c.mimic && lv < 3) throw new Error("mimic on level " + lv); if (lv >= 3) { all++; if (c.mimic) mim++; } } }
     if (mim === 0 || mim > all * 0.5) throw new Error(mim + " mimics of " + all + " chests");
     h2.dead = false; }`],
  ["powder goblin (G): lobs a bomb over a wall, shadow, 1 s blinking fizz, barrel-style blast", `{
     Levels[998] = { map: ["####################", "#U.....#...........#", "#......#....G......#", "#......#...........#", "####################"] };
     Dungeon.level = 997; Dungeon.nextLevel(); delete Levels[998];
     const g = Dungeon.enemies[0], h = Dungeon.heroes[0], h2 = Dungeon.heroes[1];
     if (!(g instanceof Bomber)) throw new Error("G did not spawn a Bomber");
     if (!spriteList().includes("powder_goblin_idle_anim_f0")) throw new Error("goblin sprite not preloaded");
     if (!spriteList().includes("powder_bomb_f0") || !spriteList().includes("powder_bomb_f1")) throw new Error("bomb sprites not preloaded");
     if (!GameData.floorEnemies.some(t => t.from === 4 && t.types.includes("powder_goblin"))) throw new Error("goblin not from level 4");
     h2.dead = true; h.hp = h.maxHp = 40; h.inv = 0; h.res = 0;
     const names = new Set(); const sd = Sprites.draw; Sprites.draw = (c, n, ...r) => { names.add(n); return sd(c, n, ...r); };
     let b = null, overWall = false, hx = 0, hy = 0, flightFrames = 0, ells = 0; ctx.ellipse = () => { ells++; };
     for (let i = 0; i < 600 && !(b && b.removed); i++) {
       h.x = 40; h.y = 44; Dungeon.update(1 / 60);
       if (!b && Dungeon.bombs.length) { b = Dungeon.bombs[0]; hx = h.x; hy = h.y; }
       if (b && !b.landed) { flightFrames++; if (Room.solidAt(b.x, b.y - 6)) overWall = true; }
       if (b && !b.removed) Dungeon.draw();
       if (b && b.landed && b.removed) break;
       if (Dungeon.bombs.length === 0 && b) break;
     }
     Sprites.draw = sd; delete ctx.ellipse;
     if (!b) throw new Error("goblin never threw a bomb");
     for (let i = 0; i < 4; i++) Dungeon.update(1 / 60);
     if (!overWall) throw new Error("bomb never flew over the wall");
     if (Math.hypot(b.x - hx, b.y - hy) > 2) throw new Error("bomb landed " + Math.round(Math.hypot(b.x - hx, b.y - hy)) + " px from where the hero stood");
     if (!ells) throw new Error("no shadow drawn");
     if (!names.has("powder_bomb_f0") || !names.has("powder_bomb_f1")) throw new Error("bomb did not blink: " + [...names]);
     if (h.hp !== 40 && !h.air && !(h.dizzy > 0)) throw new Error("hero hp changed without a blast?");
     if (!(h.hp < 40) || !(h.air || h.dizzy > 0)) throw new Error("bomb blast did not hurt and launch the hero (hp " + h.hp + ")");
     // The blast hurts enemies, chains into barrels, and the fizz lasts 1 second.
     Levels[998] = { map: ["##############", "#U...........#", "#............#", "#............#", "##############"] };
     Dungeon.level = 997; Dungeon.nextLevel(); delete Levels[998];
     Dungeon.enemies = []; Dungeon.startEnemies = 0;
     const e = new Enemy("goblin", 104, 44); e.hp = 999; e.update = () => {}; Dungeon.enemies = [e];
     const bar = Dungeon.makeBlocker("barrel", 7, 2), hh = Dungeon.heroes[0]; hh.x = 20; hh.y = 56; hh.hp = hh.maxHp = 40;
     Dungeon.throwBomb(60, 30, 96, 44); const bb = Dungeon.bombs[0]; let landedAt = -1, goneAt = -1;
     for (let i = 0; i < 300 && goneAt < 0; i++) {
       Dungeon.update(1 / 60); if (bb.landed && landedAt < 0) landedAt = i; if (bb.removed) goneAt = i;
     }
     if (landedAt < 0 || goneAt < 0) throw new Error("bomb never landed/exploded");
     if (Math.abs((goneAt - landedAt) - 60) > 3) throw new Error("fizz lasted " + (goneAt - landedAt) + " frames, expected ~60");
     for (let i = 0; i < 5; i++) Dungeon.update(1 / 60);
     if (!(e.hp < 999)) throw new Error("bomb blast did not hurt an enemy");
     if (!e.air && !(e.dizzy > 0) && !(e.stun > 0)) throw new Error("bomb blast did not launch/stun the enemy");
     if (Room.blockerList("barrel").includes(bar) && !bar.fuse) throw new Error("bomb blast did not chain into the barrel");
     // Another explosion next to a fizzing bomb sets it off early (chain reaction).
     Dungeon.enemies = []; Dungeon.explosions = []; Dungeon.update(1 / 60);
     Dungeon.throwBomb(60, 30, 60, 44); const b2 = Dungeon.bombs[Dungeon.bombs.length - 1];
     for (let i = 0; i < 200 && !b2.landed; i++) Dungeon.update(1 / 60);
     Dungeon.explosions.push(new Explosion(b2.x + 10, b2.y - 6, 1, { r: 34 }));
     for (let i = 0; i < 15 && !b2.removed; i++) Dungeon.update(1 / 60);
     if (!b2.removed) throw new Error("fizzing bomb was not set off by a nearby explosion");
     // Keeps its distance: backs away from a close hero.
     Dungeon.bombs = []; const gb = new Bomber("powder_goblin", 120, 44); gb.throwCd = 99; Dungeon.enemies = [gb]; const x0 = gb.x;
     for (let i = 0; i < 30; i++) { hh.x = 90; hh.y = 44; hh.dizzy = 0; hh.air = null; Dungeon.update(1 / 60); }
     if (!(gb.x > x0)) throw new Error("goblin did not back away from a close hero (x " + gb.x + ")");
     Dungeon.heroes[1].dead = false; Dungeon.draw(); }`],
  ["wraith (W): drifts through walls, drawn only in light, half damage from sword/arrows, teleports behind a hero", `{
     Levels[998] = { torches: "none", map: ["########################################", "#U.....#...............................#", "#......#...............................#", "#......#.....R.........................#", "########################################"] };
     Dungeon.level = 997; Dungeon.nextLevel(); delete Levels[998];
     const e0 = Dungeon.spawnEnemy(0, 0, "wraith"); Dungeon.enemies = []; Dungeon.startEnemies = 0;
     if (!(e0 instanceof Wraith)) throw new Error("wraith is not a Wraith");
     if (!spriteList().includes("wraith_idle_anim_f0") || !spriteList().includes("wraith_run_anim_f3")) throw new Error("wraith sprites not preloaded");
     if (!GameData.floorEnemies.some(t => t.from === 6 && t.types.includes("wraith"))) throw new Error("wraith not from level 6");
     const h = Dungeon.heroes[0], h2 = Dungeon.heroes[1]; h2.dead = true; h.hp = h.maxHp = 40; h.inv = 0; h.res = 0; h.face = 1;
     // 1. Ignores walls.
     const w = Dungeon.makeEnemy("wraith", 200, 44); w.hp = 999; Dungeon.enemies = [w]; let inWall = false;
     for (let i = 0; i < 200; i++) { h.x = 40; h.y = 44; Dungeon.update(1 / 60); if (Room.boxBlocked(w.x, w.y, 10, 6)) inWall = true; }
     if (!inWall) throw new Error("wraith never passed through the wall (x " + w.x + ")");
     if (!(w.x < 100)) throw new Error("wraith did not drift toward the hero (x " + w.x + ")");
     // 2. Visible only in light: hero light, a fireball's glow; hidden elsewhere. Drawn 60% see-through.
     const seen = () => { const calls = []; const sd = Sprites.draw; Sprites.draw = (c, n, x, y, o) => { if (n.startsWith("wraith_")) calls.push(o); return sd(c, n, x, y, o); };
       try { Dungeon.draw(); } finally { Sprites.draw = sd; } return calls; };
     const v = Dungeon.makeEnemy("wraith", 300, 44); v.update = () => {}; v.hp = 999; Dungeon.enemies = [v]; h.x = 40; h.y = 44; Dungeon.hostile = [];
     if (seen().length) throw new Error("wraith drawn far from every light");
     Dungeon.hostile = [new HostileShot("fireball", 300, 40, 1, 0, { speed: 0.01, life: 5, heroDmg: 2 })];
     const lit = seen(); if (!lit.length) throw new Error("wraith not drawn in a fireball's glow");
     if (Math.abs(lit[0].alpha - 0.6) > 0.01) throw new Error("wraith alpha " + lit[0].alpha + ", expected 0.6");
     Dungeon.hostile = []; v.x = 60; v.y = 44; if (!seen().length) throw new Error("wraith not drawn in the hero's light");
     // 3. Damage types: sword and arrows half, magic and explosions full.
     const dmg = type => { const t = Dungeon.makeEnemy("wraith", 100, 44); t.hp = 20; Dungeon.hurtEnemy(t, 4, t.x - 5, t.y - 8, type); return 20 - t.hp; };
     if (dmg("melee") !== 2 || dmg("arrow") !== 2 || dmg("magic") !== 4 || dmg("explosion") !== 4) throw new Error("damage melee/arrow/magic/explosion: " + [dmg("melee"), dmg("arrow"), dmg("magic"), dmg("explosion")]);
     const g = new Enemy("goblin", 100, 44); g.hp = 20; Dungeon.hurtEnemy(g, 4, 95, 36, "melee"); if (g.hp !== 16) throw new Error("goblins should take full sword damage");
     // 4. Not dropped by trap doors; stays on the map.
     const d = Traps.list().find(t => t.kind === "door"); if (!d) throw new Error("no trap door in the wraith test map");
     const f = Dungeon.makeEnemy("wraith", d.x, d.y + 4); f.update = () => {}; f.hp = 999; Dungeon.enemies = [f];
     for (let i = 0; i < 30; i++) Dungeon.update(1 / 60); if (f.fall || f.removed) throw new Error("wraith fell through a trap door");
     f.x = -50; f.y = 9999; Dungeon.update(1 / 60); if (!(f.x >= 8) || !(f.y <= Room.height() * 16)) throw new Error("wraith left the map: " + f.x + "," + f.y);
     // 5. Every 5 s: fade, reappear behind the hero (hero faces right: wraith on his left), warn 0.5 s, strike.
     const t = Dungeon.makeEnemy("wraith", 200, 44); t.speed = 0; t.hp = 999; Dungeon.enemies = [t]; Dungeon.hostile = [];
     let fadeAt = -1, warnAt = -1, hitAt = -1; h.hp = 40; h.inv = 0;
     for (let i = 0; i < 480 && hitAt < 0; i++) { h.x = 90; h.y = 44; h.face = 1; h.res = 0; Dungeon.update(1 / 60);
       if (t.state === "fade" && fadeAt < 0) fadeAt = i; if (t.state === "warn" && warnAt < 0) { warnAt = i; Dungeon.draw(); } if (h.hp < 40) hitAt = i; }
     if (Math.abs(fadeAt - 300) > 4) throw new Error("faded out at frame " + fadeAt + ", expected ~300 (5 s)");
     if (warnAt < 0 || !(Math.abs(t.x - 72) < 1 && t.y === 44)) throw new Error("did not reappear behind the hero: " + t.x + "," + t.y);
     if (Math.abs((hitAt - warnAt) - 30) > 4) throw new Error("struck " + (hitAt - warnAt) + " frames after the warning, expected ~30 (0.5 s)");
     if (h.hp !== 38) throw new Error("wraith strike did " + (40 - h.hp) + " damage, expected 2");
     h2.dead = false; Dungeon.draw(); }`],
  ["?level=N starts the party on level N (clamped to 1..maxLevel)", `{
     const start = q => { this.location = q === null ? undefined : { search: q }; setScene(Dungeon); return Dungeon.level; };
     try {
       if (start("?level=7") !== 7) throw new Error("?level=7 started on " + Dungeon.level);
       if (start("?x=1&level=12") !== 12) throw new Error("level=12 after another parameter started on " + Dungeon.level);
       if (start("?level=0") !== 1 || start("?level=abc") !== 1 || start("") !== 1) throw new Error("bad values should start on level 1");
       if (start("?level=9999") !== GameData.maxLevel) throw new Error("not clamped to maxLevel");
       if (start(null) !== 1) throw new Error("no location should start on level 1");
       start("?level=10"); if (!Dungeon.boss) throw new Error("?level=10 did not load the boss level");
     } finally { this.location = undefined; setScene(Dungeon); } }`],
  ["title art: font + license bundled, pixel-art logo, splash and lobby draw", `{
     const html = __read("index.html");
     if (!__exists("fonts/LilitaOne-Regular.ttf")) throw new Error("fonts/LilitaOne-Regular.ttf missing");
     if (!/SIL OPEN FONT LICENSE/i.test(__read("fonts/OFL.txt"))) throw new Error("fonts/OFL.txt is not the OFL");
     if (!/@font-face[^}]*fonts\\/LilitaOne-Regular\\.ttf/.test(html)) throw new Error("index.html has no @font-face for the bundled font");
     if (/fonts\\.googleapis|fonts\\.gstatic|https?:\\/\\/[^"']*\\.(ttf|woff2?)/i.test(html)) throw new Error("font loaded from the internet");
     if (/id="logo"/.test(html)) throw new Error("the logo should be pixel art on the game canvas, not a separate layer");
     const texts = []; ctx.fillText = s => texts.push(String(s)); let blits = 0; ctx.drawImage = () => { blits++; };
     try {
       setScene(Splash);
       for (const t of [0, 0.5, 1.5, 2.5, 3.2, 4, 5, 8]) { Splash.t = t; Splash.draw(); }
       if (!texts.some(s => /Lilita One/.test(s) && /Open Font License/.test(s))) throw new Error("font not in the splash credits");
       if (!blits) throw new Error("splash drew no logo");
       Game.players = [{ device: "kb1", look: "knight_m", cls: "warrior", ready: false }];
       setScene(Lobby); blits = 0; Lobby.t = 3; Lobby.draw(); Lobby.t = 3.4; Lobby.draw();
       if (!blits) throw new Error("lobby drew no logo");
     } finally { delete ctx.fillText; delete ctx.drawImage; }
     setScene(Dungeon); Dungeon.draw(); }`],
  ["pause menu: freezes the game, navigates, auto-pauses, quits", `{
     Game.players = [{ device: "kb1", look: "knight_m", cls: "warrior", ready: true }]; setScene(Dungeon);
     const getIn = Input.get, sMute = Sound.isMuted();
     const h = Dungeon.heroes[0], dev = h.p.device, base = { x: 0, y: 0 };
     let pad = null;   // what the first player's device reports
     const press = o => { pad = Object.assign({}, base, o); Dungeon.update(1 / 60); pad = null; Dungeon.update(1 / 60); };
     Input.get = d => d === dev ? (pad || base) : base;
     const e = Dungeon.enemies[0]; e.x = h.x + 60; e.y = h.y;
     press({ pausePressed: true });
     if (!Pause.active) throw new Error("pause button did not pause");
     const snap = () => JSON.stringify([Dungeon.time, h.x, h.y, e.x, e.y, h.cd, h.reloading, Dungeon.battleTimer]);
     const before = snap(); h.res = 0;
     Input.get = d => d === dev ? Object.assign({}, base, { x: 1, attack: true }) : base;
     for (let i = 0; i < 120; i++) { Dungeon.update(1 / 60); Dungeon.draw(); }
     if (snap() !== before) throw new Error("the game moved while paused");
     Input.get = d => d === dev ? (pad || base) : base;
     press({ skillPressed: true });
     if (Pause.active) throw new Error("back button did not resume");
     press({ pausePressed: true }); press({ pausePressed: true });
     if (Pause.active) throw new Error("pause button did not toggle off");
     // Menu navigation: Resume, Controls, Sound, Quit.
     press({ pausePressed: true }); press({ downPressed: true });
     if (Pause.sel !== 1) throw new Error("down did not move the selection");
     press({ attackPressed: true }); if (!Controls.active) throw new Error("Controls page did not open");
     Dungeon.draw(); press({ skillPressed: true }); if (Controls.active || !Pause.active) throw new Error("back did not leave Controls");
     press({ downPressed: true }); press({ attackPressed: true });
     if (Sound.isMuted() === sMute) throw new Error("Sound item did not toggle"); Sound.toggleMute();
     press({ upPressed: true }); press({ upPressed: true }); press({ attackPressed: true });
     if (Pause.active) throw new Error("Resume item did not resume");
     // Auto-pause: tab loses focus.
     Pause.auto = true; Dungeon.update(1 / 60); if (!Pause.active) throw new Error("losing focus did not pause");
     press({ pausePressed: true }); if (Pause.active) throw new Error("could not resume after auto-pause");
     // Auto-pause: a controller in use disconnects.
     Game.players[0].device = "pad0"; Input.get = d => d === "pad0" ? null : base;
     Dungeon.update(1 / 60); Dungeon.draw();
     if (!Pause.active || Pause.reason !== "disconnect") throw new Error("a disconnected controller did not pause");
     const texts = []; ctx.fillText = s => texts.push(String(s)); Dungeon.draw(); delete ctx.fillText;
     if (!texts.some(s => /Controller disconnected/.test(s) && /press A/.test(s))) throw new Error("disconnect message missing");
     Input.get = d => d === "pad0" ? { x: 0, y: 0 } : base; Dungeon.update(1 / 60);
     if (!Pause.active) throw new Error("reconnecting alone must not resume");
     Input.get = d => d === "pad0" ? { x: 0, y: 0, attackPressed: true } : base; Dungeon.update(1 / 60);
     if (Pause.active) throw new Error("pressing A after reconnect did not resume");
     Game.players[0].device = dev; Input.get = d => d === dev ? (pad || base) : base;
     // Quit to lobby asks to confirm; No keeps playing, Yes leaves.
     press({ pausePressed: true }); press({ upPressed: true }); press({ attackPressed: true });
     if (Pause.screen !== "confirm") throw new Error("Quit did not ask to confirm");
     Dungeon.draw(); press({ attackPressed: true }); if (!Pause.active || Pause.screen !== "menu") throw new Error("No did not cancel");
     press({ attackPressed: true }); press({ downPressed: true }); press({ attackPressed: true });
     if (Game.scene !== Lobby || Pause.active) throw new Error("Yes did not quit to the lobby");
     Input.get = getIn;
     Game.players = [{ device: "kb1", look: "knight_m", cls: "warrior", ready: true }]; setScene(Dungeon); }`],
  ["walls shield melee, auto-aim, blasts and enemy bites (wraiths ignore walls)", `{
     Game.players = [{ device: "kb1", look: "knight_m", cls: "warrior", ready: true }, { device: "kb2", look: "elf_f", cls: "ranger", ready: true }];
     setScene(Dungeon); Dungeon.level = 0; Dungeon.nextLevel();
     // Two rooms split by a 1-tile wall (x 80..96); floor y 16..48.
     Room.load(["###########", "#....#....#", "#....#....#", "###########"]);
     Dungeon.pickups = []; Dungeon.hostile = []; Dungeon.bombs = []; Dungeon.explosions = []; Dungeon.effects = []; Dungeon.attacks.length = 0;
     const [h, h2] = Dungeon.heroes; h2.dead = true; h.hp = h.maxHp = 40; h.inv = 0; h.y = 40; h.res = 0;
     const mk = (type, x) => { const e = new Enemy(type, x, 40); e.hp = e.maxHp = 50; e.update = () => {}; return e; };
     const swing = () => { Dungeon.attacks.length = 0; Dungeon.attacks.push({ x: h.x - 10, y: h.y - 8, r: 16, dmg: 5, melee: true, ox: h.x, oy: h.y - 8 }); Dungeon.resolveHits(); };
     // Melee across the wall (bodies 24 px apart, inside both the circle and the touching rule).
     let e = mk("goblin", 76); Dungeon.enemies = [e]; h.x = 100; swing();
     if (e.hp !== 50) throw new Error("melee hit an enemy through a wall");
     e.x = 104; h.x = 120; e.update = () => {}; swing();
     if (!(e.hp < 50)) throw new Error("melee did not hit in the open");
     // Auto-aim ignores an enemy behind the wall (closer), picks the visible one.
     const far = mk("goblin", 76), near = mk("goblin", 130); Dungeon.enemies = [far, near];
     h.x = 100; h.aim = { x: 0, y: 1 }; h.autoAim(Dungeon);
     if (!(h.aim.x > 0.9)) throw new Error("auto-aim turned toward an enemy behind a wall: " + JSON.stringify(h.aim));
     Dungeon.enemies = [far]; h.aim = { x: 0, y: 1 }; h.autoAim(Dungeon);
     if (h.aim.x !== 0 || h.aim.y !== 1) throw new Error("auto-aim targeted an enemy it cannot see");
     // Blast on one side of the wall, target on the other / in the open.
     const boom = (cx, tx) => { e = mk("goblin", tx); Dungeon.enemies = [e]; h.hp = 40; h.inv = 0; h.res = 0; h.x = tx; h.air = null; h.dead = false;
       Dungeon.explosions.push(new Explosion(cx, 32, 3, { r: 34, hurtsHeroes: true, launch: true })); Dungeon.update(1 / 60); Dungeon.update(1 / 60);
       return { enemy: e.hp < 50, hero: h.hp < 40, launched: !!e.air }; };
     let r = boom(70, 100); if (r.enemy || r.hero || r.launched) throw new Error("blast went through a wall: " + JSON.stringify(r));
     Dungeon.explosions = []; Dungeon.attacks.length = 0;
     r = boom(112, 100); if (!r.enemy || !r.hero || !r.launched) throw new Error("blast in the open did not hurt/launch: " + JSON.stringify(r));
     // Crates: one behind the wall survives, one in the open breaks.
     Dungeon.enemies = []; Dungeon.explosions = []; h.x = 120; h.air = null;
     const cr = Dungeon.makeBlocker("crate", 6, 1), cr2 = Dungeon.makeBlocker("crate", 3, 2);
     Dungeon.explosions.push(new Explosion(70, 32, 1, { r: 34 })); Dungeon.update(1 / 60); Dungeon.update(1 / 60);
     if (Room.blockerList("crate").includes(cr2)) throw new Error("a blast did not break a crate in the open");
     if (!Room.blockerList("crate").includes(cr)) throw new Error("a blast broke a crate through a wall");
     // Enemy bites need a clear line too (forced blocked, then clear).
     const bite = blocked => { const g = new Enemy("goblin", 100, 40); g.attackCd = 0; Dungeon.enemies = [g]; h.hp = 40; h.res = 0; h.x = 106; h.y = 40; h.inv = 0; h.dead = false;
       const los = Dungeon.lineOfSight; if (blocked) Dungeon.lineOfSight = () => false;
       for (let i = 0; i < 30; i++) { g.x = 100; g.y = 40; Dungeon.update(1 / 60); }
       Dungeon.lineOfSight = los; return h.hp < 40; };
     if (bite(true)) throw new Error("a goblin bit a hero without a clear line");
     if (!bite(false)) throw new Error("a goblin did not bite in the open");
     // Wraiths phase: hit through the wall.
     const w = mk("wraith", 76); w.floats = true; Dungeon.enemies = [w]; h.x = 100; swing();
     if (!(w.hp < 50)) throw new Error("a wraith was shielded by a wall");
     Dungeon.nextLevel(); }`],
  ["gulper (J): absorbs, grows, merges, swallows and spits heroes, swells and pops like a barrel", `{
     if (!(typeof Gulper !== "undefined")) throw new Error("no Gulper class");
     if (!GameData.floorEnemies.some(t => t.from === 5 && t.types.includes("gulper"))) throw new Error("gulper not from level 5");
     if (!spriteList().includes("gulper_anim_f0") || !spriteList().includes("gulper_anim_f3")) throw new Error("gulper sprites not preloaded");
     if (!/J {2}gulper/.test(__read("js/levels.js"))) throw new Error("J missing from the levels.js legend");
     Game.players = [{ device: "kb1", look: "knight_m", cls: "warrior", ready: true }, { device: "kb2", look: "elf_f", cls: "ranger", ready: true }];
     setScene(Dungeon); Dungeon.level = 0; Dungeon.nextLevel();
     const room = ["#####################", "#...................#", "#...................#", "#...................#", "#...................#", "#...................#", "#####################"];
     const fresh = () => { Room.load(room); Traps.load(); Dungeon.enemies = []; Dungeon.explosions = []; Dungeon.attacks.length = 0; Dungeon.effects = []; Dungeon.pickups = [];
       Dungeon.hostile = []; Dungeon.bombs = []; Dungeon.boss = null; Dungeon.level = 6; Dungeon.shakeAmp = 0;
       for (const h of Dungeon.heroes) { h.dead = false; h.hp = h.maxHp = 40; h.res = 0; h.inv = 0; h.air = null; h.z = 0; h.dizzy = 0; h.swallowed = null; h.noSwallow = 0; h.x = 280; h.y = 80; } 
       Dungeon.heroes[1].x = 290; Dungeon.heroes[1].y = 90; };
     const mk = (type, x, y) => { const e = Dungeon.makeEnemy(type, x, y); e.hp = e.fullHp = e.hp; Dungeon.enemies.push(e); return e; };
     const run = n => { for (let i = 0; i < n; i++) { Dungeon.update(1 / 60); Dungeon.draw(); } };
     const [h, h2] = Dungeon.heroes;
     if (!(Dungeon.makeEnemy("gulper", 0, 0) instanceof Gulper)) throw new Error("makeEnemy did not build a Gulper");
     // Absorbing: HP and max HP added, bigger, slower; bosses and wraiths are left alone.
     fresh(); h.x = h2.x = 300; h.y = h2.y = 90;
     let g = mk("gulper", 60, 60); g.hp = g.fullHp = 5; run(1);
     const hp0 = g.hp, sp0 = g.speed, sc0 = g.scale, box0 = g.boxW;
     const gob = mk("goblin", 62, 60); gob.hp = 3; run(1);
     if (!gob.removed) throw new Error("gulper did not swallow a touching goblin");
     if (g.hp !== hp0 + 3 || g.fullHp !== hp0 + 3) throw new Error("HP not added: hp " + g.hp + " max " + g.fullHp);
     if (!(g.scale > sc0 && g.boxW > box0)) throw new Error("did not grow (scale and box)");
     if (!(g.speed < sp0)) throw new Error("did not slow down");
     if (g.absorbed.length !== 1) throw new Error("swallowed enemy not tracked for drawing");
     const boss = mk("ogre", 62, 60); boss.boss = true; const wr = mk("wraith", 58, 60); run(5);
     if (boss.removed || wr.removed) throw new Error("gulper swallowed a boss or a wraith");
     Dungeon.enemies = Dungeon.enemies.filter(e => e === g);
     // Two Gulpers merge into one with both HPs.
     const g2 = mk("gulper", 64, 60); g2.hp = g2.fullHp = 4; const total = g.hp + 4; run(2);
     const left = Dungeon.enemies.filter(e => e instanceof Gulper);
     if (left.length !== 1) throw new Error("two touching gulpers did not merge (" + left.length + ")");
     if (left[0].hp !== total) throw new Error("merged HP " + left[0].hp + " expected " + total);
     // Absorbing from far away: it walks toward the nearest enemy.
     fresh(); h.x = h2.x = 300; g = mk("gulper", 40, 60); const far = mk("goblin", 100, 60); far.update = () => {}; const x0 = g.x; run(40);
     if (!(g.x > x0 + 10)) throw new Error("gulper did not walk toward the nearest enemy");
     fresh(); h.x = 60; h.y = 60; h2.x = 300; g = mk("gulper", 40, 60); const farEnemy = mk("goblin", 200, 60); farEnemy.update = () => {}; run(60);
     if (!(h.swallowed === g)) throw new Error("gulper did not go for the closer hero");
     // Swallowed hero: hidden, cannot act, follows, rumble; spat out after ~1 s with damage, launched, dizzy.
     const rumbles = []; const rum = Input.rumble; Input.rumble = (d, s, ms) => rumbles.push(d);
     fresh(); h.x = 60; h.y = 60; h2.x = 300; g = mk("gulper", 62, 60); const getIn = Input.get; Input.get = d => d === h.p.device ? { x: 1, y: 0, attack: !!h.swallowed } : { x: 0, y: 0 };
     try {
       run(2); if (!(h.swallowed === g && g.holding)) throw new Error("hero not swallowed on touch");
       if (!rumbles.includes(h.p.device)) throw new Error("no rumble on swallow");
       const drawn = []; ctx.fillText = () => {}; h.draw(ctx); delete ctx.fillText;
       const hx = h.x, atk = Dungeon.projectiles.length + Dungeon.attacks.length; run(20);
       if (Dungeon.projectiles.length + Dungeon.attacks.length !== atk || h.cd > 0.001 && h.cd < h.cls.cooldown - 1) throw new Error("a swallowed hero attacked");
       if (Math.abs(h.x - g.x) > 0.01 || Math.abs(h.y - g.y) > 0.01) throw new Error("swallowed hero is not inside the gulper");
       if (h.hp !== 40) throw new Error("hero hurt while inside");
       run(50); // total about 1 s
       if (h.swallowed || g.holding) throw new Error("hero not spat out after 1 s");
       if (!(h.hp < 40)) throw new Error("spit did no damage");
       if (!h.air) throw new Error("spit did not launch the hero");
       if (!(h.noSwallow > 2.5)) throw new Error("no 3 s swallow immunity (" + h.noSwallow + ")");
       if (rumbles.length < 2) throw new Error("no rumble on spit");
       // Not swallowed again for 3 s (the gulper is right there).
       g.x = h.x; g.y = h.y; run(90); if (h.swallowed) throw new Error("swallowed again within 3 s");
       for (let i = 0; i < 200 && !h.swallowed; i++) { g.x = h.x; g.y = h.y; Dungeon.update(1 / 60); }
       if (!h.swallowed) throw new Error("never swallowed again after the immunity");
       // Popping with a hero inside throws the hero out.
       Dungeon.hurtEnemy(g, 9999, g.x - 5, g.y, "melee"); run(3);
       if (h.swallowed) throw new Error("hero stuck inside a popped gulper");
       if (!g.removed) throw new Error("killed gulper did not burst");
     } finally { Input.get = getIn; Input.rumble = rum; }
     // Pop = barrel-style blast: hurts, launches and stuns enemies, hurts heroes, shakes; the eaten are gone for good.
     fresh(); h.x = 60; h.y = 62; h2.x = 300; g = mk("gulper", 40, 60); g.update = () => {};
     const eaten = mk("goblin", 44, 60); run(2); if (!eaten.removed) throw new Error("setup: goblin not eaten");
     const victim = mk("orc_warrior", 56, 60); victim.update = () => {}; victim.hp = victim.fullHp = 50;
     h.noSwallow = 99; Dungeon.hurtEnemy(g, 9999, g.x - 5, g.y, "melee"); run(3);
     if (!g.removed) throw new Error("killed gulper did not burst");
     if (!(victim.hp < 50)) throw new Error("pop did not damage a nearby enemy");
     if (!(victim.air || victim.dizzy > 0)) throw new Error("pop did not launch/stun a nearby enemy");
     if (!(h.hp < 40)) throw new Error("pop did not hurt a nearby hero");
     if (!(Dungeon.shakeAmp > 0)) throw new Error("pop did not shake the screen");
     if (Dungeon.enemies.some(e => e.type === "goblin")) throw new Error("a swallowed goblin came back out");
     // Bigger gulper = bigger blast (radius and damage), and walls shield.
     const blast = k => { fresh(); const b = mk("gulper", 100, 60); b.update = () => {}; run(1); b.count = k; GulperEngine.resize(b); b.scale = 1 + 0.16 * k;
       Dungeon.explosions = []; GulperEngine.pop(Dungeon, b); const ex = Dungeon.explosions[0]; return { r: ex.r, dmg: ex.dmg }; };
     const small = blast(0), bigOne = blast(6);
     if (!(bigOne.r > small.r && bigOne.dmg > small.dmg)) throw new Error("big pop not stronger: " + JSON.stringify([small, bigOne]));
     Room.load(["#############", "#.....#.....#", "#.....#.....#", "#############"]);
     Dungeon.enemies = []; Dungeon.explosions = []; Dungeon.effects = []; h.x = 120; h.y = 40; h2.x = 60; h2.y = 40; h.hp = h.maxHp = 40; h.noSwallow = 99; h2.noSwallow = 99; h.inv = 0; h.res = 0;
     const wallE = mk("orc_warrior", 120, 40); wallE.update = () => {}; wallE.hp = wallE.fullHp = 50; h.x = 130; h.y = 30;
     const pg = mk("gulper", 64, 40); pg.update = () => {}; run(1); GulperEngine.pop(Dungeon, pg); run(3);
     if (wallE.hp < 50 || h.hp < 40) throw new Error("the pop went through a wall");
     // Too wide to fit: blocked ~1 s by its own width, swells and shakes for 1 s, then pops. Also: the size cap.
     Room.load(["#####################", "#...................#", "#...................#", "#########.###########", "#########.###########", "#...................#", "#...................#", "#####################"]);
     Dungeon.enemies = []; Dungeon.explosions = []; Dungeon.effects = []; Dungeon.shakeAmp = 0;
     for (const x of [h, h2]) { x.dead = false; x.hp = x.maxHp = 40; x.noSwallow = 0; x.inv = 0; x.air = null; x.swallowed = null; }
     h.x = 152; h.y = 90; h2.x = 152; h2.y = 100; g = mk("gulper", 152, 40); run(1);
     g.count = 5; GulperEngine.resize(g);
     let swelled = -1, gone = -1; const sizeBefore = g.scale;
     for (let i = 0; i < 400 && gone < 0; i++) { Dungeon.update(1 / 60); Dungeon.draw(); if (g.swelling > 0 && swelled < 0) swelled = i; if (g.removed) gone = i; }
     if (swelled < 0) throw new Error("a gulper too wide for the gap never swelled");
     if (swelled < 40 || swelled > 120) throw new Error("swelling started after " + swelled + " frames, expected about 60");
     if (gone < 0 || Math.abs((gone - swelled) - 60) > 6) throw new Error("pop came " + (gone - swelled) + " frames after the warning, expected ~60");
     // A gulper next to a wall is NOT too wide just because the target is behind the wall.
     fresh(); Room.load(["#############", "#.....#.....#", "#.....#.....#", "#############"]); h.x = 150; h.y = 40; h2.x = 150; h2.y = 40; h.noSwallow = h2.noSwallow = 0;
     g = mk("gulper", 60, 40); run(1); g.sight = 400; run(150);
     if (g.swelling > 0 || g.removed) throw new Error("a small gulper pushing on a plain wall swelled");
     fresh(); g = mk("gulper", 100, 60); g.update = () => {}; run(1);
     for (let i = 0; i < 20; i++) { const f = mk("goblin", g.x, g.y); f.update = () => {}; run(1); if (g.swelling > 0) break; }
     if (!(g.swelling > 0)) throw new Error("reaching the size cap did not make it swell");
     run(75); if (!g.removed) throw new Error("capped gulper did not pop");
     Dungeon.nextLevel(); }`],
  ["gulper sounds: gulp, spit, groan, wet pop work in both sound sets", `{
     const src = __read("js/sound.js"), at = src.indexOf("const SYNTH"), packs = src.slice(0, at), synth = src.slice(at);
     for (const n of ["gulp", "spit", "gulperGroan", "gulperPop"]) {
       if (!synth.includes("\\n    " + n + ":")) throw new Error("no synth for " + n);
       if (packs.includes("\\n      " + n + ":")) throw new Error(n + " is mapped to a sample in a pack; it must work in both");
     }
   }`],
  ["controls: rebinding, swap on conflict, reset, saving/loading, input reads the binding table", `{
     const B = Input.bindings, D = Input.defaults, saved = JSON.stringify(B), getPads = navigator.getGamepads, realInputGet = Input.get;
     const store = {}; this.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
     const pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })) };
     const press = (i, on) => { pad.buttons[i].pressed = on; pad.buttons[i].value = on ? 1 : 0; };
     navigator.getGamepads = () => [pad];
     const texts = [], ft = ctx.fillText; 
     try {
       Input.update();
       const src = __read("js/input.js").split("function raw")[1].split("// ---- Rebinding")[0];
       if (/"(Key[ABD-GI-MO-UW-Z]|Space|Enter|Arrow\\w+|Backslash)"/.test(src)) throw new Error("input.js raw()/update() still have fixed key codes");
       // Keyboard rebinding: the new key works, the old one does not; movement keys rebind individually.
       let r = Input.setBinding("kb1", "attack", "KeyF");
       if (B.kb1.attack.join() !== "KeyF" || r.swapped) throw new Error("rebind failed " + JSON.stringify(r));
       Input.keyDown("KeyF"); Input.update(); if (!Input.get("kb1").attackPressed) throw new Error("the rebound key did not attack");
       Input.keyUp("KeyF"); Input.update(); Input.keyDown("Space"); Input.update(); if (Input.get("kb1").attack) throw new Error("the old key still attacks"); Input.keyUp("Space");
       Input.setBinding("kb2", "left", "KeyJ"); if (B.kb2.right.join() !== "ArrowRight" || B.kb2.up.join() !== "ArrowUp") throw new Error("rebinding one move key changed another");
       Input.keyDown("KeyJ"); Input.update(); if (Input.get("kb2").x !== -1) throw new Error("rebound move key did not move"); Input.keyUp("KeyJ");
       // Conflict: binding a key another action uses swaps the two, and says who.
       r = Input.setBinding("kb1", "skill", "KeyF");
       if (r.swapped !== "attack" || B.kb1.skill.join() !== "KeyF" || B.kb1.attack.join() !== "KeyQ") throw new Error("keyboard swap wrong: " + JSON.stringify([r, B.kb1.attack, B.kb1.skill]));
       if (B.kb2.attack.join() !== "Enter") throw new Error("a swap on one keyboard touched the other");
       // Controller: one layout for all pads, triggers/bumpers/D-pad rebind, sticks are fixed.
       Input.update(); press(7, true); Input.update(); if (!Input.get("pad0").attackPressed) throw new Error("RT does not attack by default");
       press(7, false); Input.update();
       r = Input.setBinding("pad", "attack", 3); if (B.pad.attack.join() !== "3") throw new Error("pad rebind failed");
       press(0, true); Input.update(); if (Input.get("pad0").attack) throw new Error("A still attacks after rebinding");
       press(0, false); press(3, true); Input.update(); if (!Input.get("pad0").attack) throw new Error("Y did not attack after rebinding"); press(3, false);
       r = Input.setBinding("pad", "skill", 3); if (r.swapped !== "attack" || B.pad.skill.join() !== "3" || B.pad.attack.join() !== "1,5") throw new Error("pad swap wrong " + JSON.stringify([r, B.pad]));
       Input.setBinding("pad", "up", 4); press(4, true); Input.update(); if (Input.get("pad0").y !== -1) throw new Error("a button bound to Move Up did not move"); press(4, false);
       pad.axes[0] = 1; Input.update(); if (Input.get("pad0").x !== 1) throw new Error("left stick no longer moves"); pad.axes[0] = 0;
       pad.axes[3] = 1; Input.update(); if (Input.get("pad0").ay !== 1) throw new Error("right stick no longer aims"); pad.axes[3] = 0;
       // Reset is per device.
       Input.reset("kb1");
       if (JSON.stringify(B.kb1) !== JSON.stringify(D.kb1)) throw new Error("reset did not restore Keyboard 1");
       if (B.kb2.left.join() !== "KeyJ" || B.pad.skill.join() !== "3") throw new Error("reset of one device changed another");
       Input.reset("pad"); if (JSON.stringify(B.pad) !== JSON.stringify(D.pad)) throw new Error("reset did not restore the controller");
       // Saving and loading.
       Input.setBinding("kb2", "pause", "KeyO"); if (!store["depths.controls.v1"]) throw new Error("bindings were not saved");
       B.kb2 = JSON.parse(JSON.stringify(D.kb2)); B.pad.start = [9];
       if (!Input.load()) throw new Error("load returned false"); if (B.kb2.pause.join() !== "KeyO" || B.kb2.left.join() !== "KeyJ") throw new Error("saved bindings not loaded: " + JSON.stringify(B.kb2));
       const keep = store["depths.controls.v1"];
       Input.reset("kb1"); const before = JSON.stringify(B); store["depths.controls.v1"] = "{not json";
       if (Input.load() !== false || JSON.stringify(B) !== before) throw new Error("broken saved data was not ignored");
       store["depths.controls.v1"] = JSON.stringify({ kb1: { attack: ["x".repeat(99)] }, pad: { attack: [99], skill: "B" }, evil: 1 }); Input.load();
       if (JSON.stringify(B) !== before) throw new Error("invalid saved bindings were accepted");
       this.localStorage = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
       Input.setBinding("kb1", "start", "KeyV"); if (B.kb1.start.join() !== "KeyV") throw new Error("rebinding broke without storage");
       if (Input.load() !== false) throw new Error("load without storage should just return false");
       this.localStorage = undefined; Input.setBinding("kb1", "start", "KeyE"); Input.load();
       this.localStorage = { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = String(v); } }; store["depths.controls.v1"] = keep; Input.load();
       // The Controls page: pick, rebind with a prompt, Esc / B cancel, swap message, reset row, all tabs draw.
       Input.get = realInputGet; Input.reset("kb1"); Input.reset("pad");
       const ev = o => { Input.get = d => Object.assign({ x: 0, y: 0 }, o); };
       const page = () => { Controls.update(1 / 60, ["kb1"]); Input.get = realInputGet; };
       Controls.open("kb1"); Controls.sel = 4; ev({ attackPressed: true }); page();
       if (!Controls.capturing) throw new Error("confirm did not start the prompt");
       Input.keyDown("KeyG"); page(); if (B.kb1.attack.join() !== "KeyG" || Controls.capturing) throw new Error("the prompt did not take the key");
       Controls.sel = 4; ev({ attackPressed: true }); page(); Input.keyDown("Escape"); page();
       if (B.kb1.attack.join() !== "KeyG" || Controls.capturing || !/Cancel/.test(Controls.msg)) throw new Error("Esc did not cancel the prompt");
       Input.keyUp("Escape"); page(); if (!Controls.active) throw new Error("the cancelling Esc also closed the page");
       Controls.sel = 4; ev({ attackPressed: true }); page(); Input.keyDown("KeyQ"); page();
       if (B.kb1.skill.join() !== "KeyG" || B.kb1.attack.join() !== "KeyQ" || !/swapped/i.test(Controls.msg)) throw new Error("no swap/message: " + Controls.msg + JSON.stringify(B.kb1));
       Controls.tab = 2; Controls.sel = 5; ev({ attackPressed: true }); page(); press(5, false); Input.update();
       if (!Controls.capturing) throw new Error("controller prompt did not start");
       press(1, true); Input.update(); page(); if (B.pad.skill.join() !== "1,5" || !/Cancel/.test(Controls.msg)) throw new Error("B did not cancel the controller prompt");
       press(1, false); Input.update(); Controls.sel = 5; ev({ attackPressed: true }); page(); press(2, true); press(5, false); Input.update(); page();
       if (B.pad.skill.join() !== "2" || B.pad.start.join() !== "1,5") throw new Error("controller rebind/swap wrong " + JSON.stringify(B.pad));
       press(2, false); Input.update();
       Controls.sel = 8; ev({ attackPressed: true }); page(); if (JSON.stringify(B.pad) !== JSON.stringify(D.pad) || JSON.stringify(B.kb1) === JSON.stringify(D.kb1) === false && false) throw new Error("reset row did not reset the controller");
       if (JSON.stringify(B.kb1) === JSON.stringify(D.kb1)) throw new Error("resetting the controller reset a keyboard too");
       Controls.tab = 2; ctx.fillText = s => texts.push(String(s)); Controls.draw(); Controls.tab = 0; Controls.draw(); Controls.tab = 1; Controls.draw();
       Controls.capturing = { action: "attack" }; Controls.draw(); Controls.capturing = null;
       if (!texts.some(s => /RT: Attack/.test(s)) || !texts.some(s => /RB: Ability/.test(s)) || !texts.some(s => /Press a key/.test(s))) throw new Error("page does not show the controller buttons/prompt: " + texts.slice(0, 5));
       // Lobby: C / Select opens it; hints show the current bindings. Pause menu opens it too.
       Controls.close(); Input.reset("kb1"); Input.setBinding("kb1", "attack", "KeyG"); Input.setBinding("pad", "attack", 3);
       Game.players = []; setScene(Lobby); texts.length = 0; Lobby.draw();
       if (!texts.some(s => /Keyboard: G \\/ Enter/.test(s)) || !texts.some(s => /Controller: Y/.test(s))) throw new Error("lobby join hint is not showing the current bindings: " + texts.filter(s => /Keyboard|Controller/.test(s)));
       if (!texts.some(s => /C \\/ Select: Controls/.test(s))) throw new Error("no Controls hint in the lobby footer");
       Input.get = d => d === "kb1" ? { x: 0, y: 0, controlsPressed: true } : { x: 0, y: 0 }; Lobby.update(1 / 60); Input.get = realInputGet;
       if (!Controls.active) throw new Error("the lobby did not open the Controls page"); Lobby.draw(); Controls.close();
       if (!/Controls/.test(__read("README.md")) || !/rebind/i.test(__read("README.md"))) throw new Error("README does not describe the Controls page");
     } finally {
       delete ctx.fillText; navigator.getGamepads = getPads; Input.get = realInputGet; this.localStorage = undefined; Controls.close();
       for (const k of Object.keys(JSON.parse(saved))) B[k] = JSON.parse(saved)[k];
       Input.update(); Game.players = [{ device: "kb1", look: "knight_m", cls: "warrior", ready: true }]; setScene(Dungeon);
     } }`],
  ["touch device: floating stick, buttons (hold, cooldown, reload only for rangers), pause, hide on keyboard/controller", `{
     const T = Touch, savedAvail = T.available, realGet = Input.get;
     try {
       T.available = false; T.hidden = false; T.releaseAll(); Input.update();
       if (Input.get("touch")) throw new Error("the touch device exists without a touch screen");
       if (!Input.devices().includes("touch")) throw new Error("touch is not in the device list");
       T.available = true; T.playing = true; T.reload = false; T.relayout(); Input.update();
       if (!Input.get("touch")) throw new Error("no touch device on a touch screen");
       const B = T.layout(800, 360, { t: 0, r: 0, b: 0, l: 0 }); T.buttons = B;
       // Floating stick: appears where the thumb lands (left half), analog, with a dead zone.
       T.touchStart(1, 120, 250); if (!T.stick || T.stick.bx !== 120 || T.stick.by !== 250) throw new Error("the stick did not appear where the thumb landed");
       T.touchMove(1, 120 + B.stickR * 0.05, 250); Input.update(); if (Input.get("touch").x !== 0) throw new Error("no dead zone");
       T.touchMove(1, 120 + B.stickR, 250); Input.update(); let i = Input.get("touch"); if (!(i.x > 0.99 && Math.abs(i.y) < 0.01)) throw new Error("full right is not x=1: " + JSON.stringify([i.x, i.y]));
       T.touchMove(1, 120 + B.stickR * 3, 250 - B.stickR * 3); Input.update(); i = Input.get("touch");
       if (Math.hypot(i.x, i.y) > 1.001 || !(i.x > 0 && i.y < 0)) throw new Error("the stick does not clamp / point up-right: " + JSON.stringify([i.x, i.y]));
       T.touchMove(1, 120 + B.stickR * 0.5, 250); Input.update(); i = Input.get("touch"); if (!(i.x > 0.2 && i.x < 0.8)) throw new Error("half way is not analog: " + i.x);
       // Two thumbs: Attack is held (repeats) while the stick is used; Ability is an edge.
       T.touchStart(2, B.attack.x, B.attack.y); Input.update(); i = Input.get("touch");
       if (!i.attack || !i.attackPressed || !(i.x > 0.2)) throw new Error("attack while moving failed");
       Input.update(); i = Input.get("touch"); if (!i.attack || i.attackPressed) throw new Error("attack is not held");
       T.touchStart(3, B.skill.x, B.skill.y); Input.update(); if (!Input.get("touch").skillPressed) throw new Error("the ability button did nothing");
       T.touchEnd(3); T.touchEnd(2); Input.update(); if (Input.get("touch").attack || Input.get("touch").skill) throw new Error("buttons stuck after release");
       T.touchEnd(1); Input.update(); if (T.stick || Input.get("touch").x !== 0) throw new Error("the stick stayed after release");
       // Reload only exists for the ranger.
       T.touchStart(4, B.start.x, B.start.y); Input.update(); if (Input.get("touch").start) throw new Error("reload works for a non-ranger"); T.touchEnd(4);
       T.reload = true; T.touchStart(5, B.start.x, B.start.y); Input.update(); if (!Input.get("touch").startPressed) throw new Error("reload does not work for a ranger"); T.touchEnd(5);
       // Pause corner button; a touch on the right half that misses every button does not start a stick.
       T.touchStart(6, B.pause.x, B.pause.y); Input.update(); if (!Input.get("touch").pausePressed) throw new Error("pause button did nothing"); T.touchEnd(6);
       T.touchStart(7, 790, 20 + 160); if (T.stick) throw new Error("the right half started a stick"); T.touchEnd(7);
       // Menus: when not playing, touches become taps in game coordinates and move nothing.
       T.playing = false; T.takeTaps(); T.touchStart(8, 240, 100); const taps = T.takeTaps();
       if (taps.length !== 1 || taps[0].x !== 240 || taps[0].y !== 100) throw new Error("tap not recorded: " + JSON.stringify(taps));
       if (T.stick || Input.get("touch").attack) throw new Error("a menu tap moved the hero"); T.touchEnd(8);
       // The controls hide when a keyboard or a controller is used, and come back on touch.
       T.playing = true; T.touchStart(9, 100, 200); T.useOther(); if (T.visible() || T.stick || T.state.x !== 0) throw new Error("controls not hidden/released on keyboard use");
       T.touchStart(10, 100, 200); if (!T.visible()) throw new Error("a touch did not bring the controls back"); T.touchEnd(10);
       const pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })) }, gp = navigator.getGamepads;
       navigator.getGamepads = () => [pad]; Input.update(); pad.buttons[0].pressed = true; Input.update(); navigator.getGamepads = gp;
       if (T.visible()) throw new Error("a controller button did not hide the touch controls"); pad.buttons[0].pressed = false; Input.update();
       // Drawing (overlay) works with and without a hero.
       T.hidden = false; T.draw(); T.touchStart(11, 100, 200); T.draw();
       // Layout fits phones: everything inside the screen (with insets), nothing overlapping.
       for (const [w, h, ins] of [[667, 375, { t: 0, r: 0, b: 0, l: 0 }], [812, 375, { t: 0, r: 44, b: 21, l: 44 }], [932, 430, { t: 0, r: 47, b: 21, l: 47 }], [568, 320, { t: 0, r: 0, b: 0, l: 0 }], [1024, 768, { t: 20, r: 0, b: 20, l: 0 }]]) {
         const L = T.layout(w, h, ins), list = [L.attack, L.skill, L.start, L.pause];
         for (const b of list) if (b.x - b.r < ins.l || b.x + b.r > w - ins.r || b.y - b.r < ins.t || b.y + b.r > h - ins.b) throw new Error("a button is off screen on " + w + "x" + h + " " + JSON.stringify(b));
         for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) if (Math.hypot(list[a].x - list[b].x, list[a].y - list[b].y) < list[a].r + list[b].r) throw new Error("buttons overlap on " + w + "x" + h);
         if (!(L.attack.r > L.skill.r && L.skill.r > L.pause.r)) throw new Error("Attack should be the biggest button");
         if (L.stickMaxX !== w / 2) throw new Error("the stick area is not the left half");
       }
     } finally { T.touchEnd(1); T.touchEnd(11); T.releaseAll(); T.available = savedAvail; T.hidden = false; T.playing = false; T.reload = false; T.takeTaps(); Input.get = realGet; Input.update(); }
   }`],
  ["touch menus: tap to join, change hero and class, ready; shop and pause menus work with taps", `{
     const T = Touch, savedAvail = T.available;
     try {
       T.available = true; T.hidden = false; T.playing = false;
       Game.players = []; setScene(Lobby); const L = Lobby, px = i => L.panelX(i) + L.PW / 2;
       const texts = [], ft = ctx.fillText; ctx.fillText = s => texts.push(String(s)); L.draw(); delete ctx.fillText;
       if (!texts.some(s => s === "TAP HERE")) throw new Error("the lobby does not say TAP HERE on a touch screen");
       L.tap({ x: px(1), y: 120 }); if (Game.players.length !== 1 || Game.players[0].device !== "touch") throw new Error("tapping a panel did not join as Touch");
       L.tap({ x: px(2), y: 120 }); if (Game.players.length !== 1) throw new Error("one phone joined twice");
       const p = Game.players[0], look0 = p.look, cls0 = p.cls, i = Game.players.indexOf(p), x = L.panelX(i);
       L.tap({ x: x + L.PW - 10, y: L.PY + 56 }); if (p.look === look0) throw new Error("the right hero arrow did nothing");
       L.tap({ x: x + 10, y: L.PY + 56 }); if (p.look !== look0) throw new Error("the left hero arrow did not go back");
       if (p.cls !== GameData.classOf(p.look)) throw new Error("the class does not follow the race: " + p.look + " " + p.cls); if (p.look === look0 && p.cls !== cls0) throw new Error("class changed on its own");
       L.tap({ x: x + L.PW / 2, y: L.PY + L.PH - 8 }); if (!p.ready) throw new Error("tapping Ready did not ready up");
       L.tap({ x: x + L.PW - 10, y: L.PY + 56 }); if (p.look !== look0) throw new Error("hero changed while ready");
       L.tap({ x: x + L.PW / 2, y: L.PY + L.PH - 8 }); if (p.ready) throw new Error("tapping Ready again did not undo it");
       texts.length = 0; ctx.fillText = s => texts.push(String(s)); L.draw(); delete ctx.fillText;
       if (!texts.some(s => s === "TAP: READY")) throw new Error("no TAP: READY bar");
       L.tap({ x: W - 40, y: 250 }); if (!Controls.active || Controls.TABS[Controls.tab].kind !== "touch") throw new Error("the Controls chip did not open the touch page"); Controls.draw();
       T.takeTaps(); T.taps.push({ x: 20 + 8 + 106 + 40, y: 14 + 22 }); Controls.update(1 / 60, []); if (Controls.TABS[Controls.tab].kind !== "kb2") throw new Error("tapping a tab did not switch");
       T.taps.push({ x: 20 + 440 - 30, y: 14 + 244 - 10 }); Controls.update(1 / 60, []); if (Controls.active) throw new Error("tapping Close did not close the page");
       L.tap({ x: x + L.PW - 6, y: L.PY + 6 }); if (Game.players.length !== 0) throw new Error("the x did not leave");
       // Shop: tap an item to buy it, tap Continue to be ready.
       Game.players = [{ device: "touch", look: "knight_m", cls: "warrior", ready: true }, { device: "kb1", look: "elf_f", cls: "ranger", ready: true }];
       setScene(Dungeon); Dungeon.level = 0; Dungeon.nextLevel(); const h = Dungeon.heroes[0]; h.gold = 500; h.hp = 1;
       Shop.open(Dungeon); const sl = Shop.layout(Dungeon), sx = sl.x0 + sl.pw / 2, itemY = k => sl.y + 50 + k * 30;
       const maxHp = h.maxHp; T.taps.push({ x: sx, y: itemY(0) }); Shop.update(Dungeon);
       if (h.maxHp !== maxHp + 2 || h.gold >= 500) throw new Error("tapping the health item did not buy it");
       T.taps.push({ x: sx, y: itemY(3) }); Shop.update(Dungeon); if (!Dungeon.shop || !Dungeon.shop.ready[0]) throw new Error("tapping Continue did not ready up");
       T.taps.push({ x: sx, y: sl.y + 160 }); Shop.update(Dungeon); if (Dungeon.shop.ready[0]) throw new Error("tapping Ready did not undo");
       Dungeon.draw(); Dungeon.shop = null;
       // Pause menu: tap items, outside = resume, Detail cycles, Quit asks first.
       Pause.reset(); Pause.open(null); const w = 200, y0 = 55, by = y0 + 26, ix = W / 2, iy = k => by - 9 + k * 20 + 8;
       const mode0 = Perf.mode; T.taps.push({ x: ix, y: iy(3) }); Pause.update(Dungeon);
       if (Perf.mode === mode0) throw new Error("tapping Detail did not change it"); while (Perf.mode !== mode0) Perf.cycle();
       T.taps.push({ x: ix, y: iy(0) }); Pause.update(Dungeon); if (Pause.active) throw new Error("tapping Resume did not resume");
       Pause.open(null); T.taps.push({ x: 10, y: 10 }); Pause.update(Dungeon); if (Pause.active) throw new Error("tapping outside did not resume");
       Pause.open(null); T.taps.push({ x: ix, y: iy(4) }); Pause.update(Dungeon); if (Pause.screen !== "confirm") throw new Error("tapping Quit did not ask");
       T.taps.push({ x: ix, y: by + 41 + 8 }); Pause.update(Dungeon); if (Pause.screen !== "menu" || Game.scene === Lobby) throw new Error("No did not cancel");
       Pause.sel = 4; Pause.choose(); T.taps.push({ x: ix, y: by + 41 + 18 + 8 }); Pause.update(Dungeon);
       if (Game.scene !== Lobby || Pause.active) throw new Error("Yes did not quit to the lobby");
       // Splash: a tap continues.
       setScene(Splash); Splash.t = 1; T.taps.push({ x: 5, y: 5 }); Splash.update(1 / 60); if (Game.scene !== Lobby) throw new Error("a tap did not leave the splash");
     } finally { T.available = savedAvail; T.takeTaps(); Controls.close(); Pause.reset(); Game.players = [{ device: "kb1", look: "knight_m", cls: "warrior", ready: true }]; setScene(Dungeon); }
   }`],
  ["screen: portrait check, non-integer fit on small screens, safe-area insets, rotate screen, no scrolling or zoom", `{
     if (!isPortrait(400, 800) || isPortrait(800, 400) || isPortrait(500, 500)) throw new Error("isPortrait is wrong");
     if (fitScale(1920, 1080, false) !== 3) throw new Error("a big desktop window should use whole numbers: " + fitScale(1920, 1080, false));
     const s = fitScale(800, 360, true); if (!(s > 1.3 && s < 1.33)) throw new Error("a phone should scale by 360/272, got " + s);
     const small = fitScale(560, 400, false); if (Math.floor(small) === small && small !== 1) throw new Error("a small window should allow non-integer scale: " + small);
     if (!(fitScale(300, 150, true) >= 0.5)) throw new Error("scale too small");
     const html = __read("index.html"), g = __read("js/game.js");
     for (const bit of ["user-scalable=no", "maximum-scale=1", "viewport-fit=cover", "touch-action: none", "user-select: none", "-webkit-touch-callout: none", "overscroll-behavior: none", 'id="rotate"', "Rotate your phone", "manifest.webmanifest", "apple-touch-icon", "theme-color"])
       if (!html.includes(bit)) throw new Error("index.html is missing: " + bit);
     if (!g.includes("env(safe-area-inset-top")) throw new Error("no safe-area insets in game.js");
     const saved = [innerWidth, innerHeight, Touch.available];
     try {
       this.innerWidth = 400; this.innerHeight = 800; Touch.available = true; fit();
       if (!Game.portrait) throw new Error("a portrait phone is not flagged");
       this.innerWidth = 800; this.innerHeight = 400; fit(); if (Game.portrait) throw new Error("a landscape phone is flagged as portrait");
       Touch.available = false; this.innerWidth = 400; this.innerHeight = 800; fit(); if (Game.portrait) throw new Error("a narrow desktop window must not show Rotate your phone");
       const ins = readInsets(); if (!ins || typeof ins.t !== "number") throw new Error("readInsets returned " + JSON.stringify(ins));
     } finally { this.innerWidth = saved[0]; this.innerHeight = saved[1]; Touch.available = saved[2]; fit(); }
   }`],
  ["detail mode: slow frames switch to low detail; manual toggle; low detail makes cheaper particles, lighting, fog and void", `{
     const modeKeep = Perf.mode, store = {}; this.localStorage = { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = String(v); } };
     try {
       Perf.mode = "auto"; Perf.autoLow = false; Perf.slowT = 0; Perf.avg = 16.7;
       for (let n = 0; n < 600; n++) Perf.sample(16.7); if (Perf.low) throw new Error("60 fps went to low detail");
       for (let n = 0; n < 5; n++) Perf.sample(900); if (Perf.low || Perf.avg > 100) throw new Error("stalled frames were counted");
       let frames = 0; while (!Perf.low && frames < 2000) { Perf.sample(45); frames++; }
       if (!Perf.low) throw new Error("a steady 22 fps never switched to low detail");
       if (frames / 22 < Perf.HOLD - 0.5 || frames > 400) throw new Error("switched after " + frames + " frames; expected about " + Perf.HOLD + " s");
       if (!/Auto \\(low\\)/.test(Perf.label())) throw new Error("label does not show the auto switch: " + Perf.label());
       // Manual: cycle Auto -> Low -> High -> Auto; High stays high no matter how slow, Low is low even when fast.
       Perf.mode = "auto"; Perf.autoLow = false; if (Perf.cycle() !== "low" || !Perf.low) throw new Error("manual Low");
       if (Perf.cycle() !== "high" || Perf.low) throw new Error("manual High"); Perf.autoLow = true; if (Perf.low) throw new Error("High must override the auto switch");
       if (Perf.cycle() !== "auto") throw new Error("cycle did not wrap"); if (store["depths.detail.v1"] !== "auto") throw new Error("detail mode not saved");
       Perf.mode = "low"; Perf.save(); Perf.mode = "auto"; Perf.load(); if (Perf.mode !== "low") throw new Error("detail mode not loaded");
       // Low detail: fewer particles and a cheaper frame still draws.
       Perf.mode = "high"; const hi = new Explosion(50, 50, 1, { r: 34 }).parts.length, dHi = new Dust(5, 5, 1).parts.length;
       Perf.mode = "low"; const lo = new Explosion(50, 50, 1, { r: 34 }).parts.length, dLo = new Dust(5, 5, 1).parts.length;
       if (!(lo < hi / 2 && dLo < dHi)) throw new Error("low detail does not reduce particles: " + [lo, hi, dLo, dHi]);
       Game.players = [{ device: "kb1", look: "knight_m", cls: "warrior", ready: true }]; setScene(Dungeon);
       for (let n = 0; n < 30; n++) { Dungeon.update(1 / 60); Dungeon.draw(); }
       Perf.mode = "high"; for (let n = 0; n < 10; n++) { Dungeon.update(1 / 60); Dungeon.draw(); }
     } finally { Perf.mode = modeKeep; Perf.autoLow = false; Perf.slowT = 0; this.localStorage = undefined; }
   }`],
  ["phone audio: the first tap unlocks sound (touchend, click, pointerup), music resumes", `{
     const src = __read("js/sound.js");
     for (const ev of ["pointerdown", "pointerup", "touchend", "click"]) if (!src.includes('"' + ev + '"')) throw new Error("sound is not unlocked by " + ev);
     if (!src.includes("ac.resume()") || !src.includes("createBuffer(1, 1")) throw new Error("no resume / silent-buffer unlock for iOS");
     if (typeof Sound.unlock !== "function") throw new Error("Sound.unlock missing"); Sound.unlock();
   }`],
  ["install as an app: manifest, icons, service worker (cached core files, network-first code, versioned)", `{
     const m = JSON.parse(__read("manifest.webmanifest"));
     if (m.name !== "The Depths" || m.orientation !== "landscape" || m.background_color !== "#120d16" || m.theme_color !== "#120d16") throw new Error("manifest basics wrong: " + JSON.stringify(m).slice(0, 120));
     if (!(m.display === "fullscreen" || m.display === "standalone") || !m.start_url || !m.scope) throw new Error("manifest display/start_url/scope");
     for (const sz of ["192x192", "512x512"]) if (!m.icons.some(i => i.sizes === sz && i.type === "image/png")) throw new Error("no " + sz + " icon");
     if (!m.icons.some(i => i.purpose === "maskable")) throw new Error("no maskable icon");
     for (const f of m.icons.map(i => i.src).concat(["icons/apple-touch-icon.png"])) { const b = __readBytes(f); if (b[0] !== 0x89 || b[1] !== 0x50 || b.readUInt32BE(16) < 100) throw new Error(f + " is not a real PNG"); }
     if (__readBytes("icons/icon-512.png").readUInt32BE(16) !== 512 || __readBytes("icons/icon-192.png").readUInt32BE(16) !== 192) throw new Error("icon sizes do not match their names");
     // Versioning: sw.js carries a hash of the core files; a changed game file without re-stamping fails here.
     const cur = __stamp.current(); if (cur.block !== __stamp.block()) throw new Error("sw.js is stale: run  node tools/stamp-sw.js  (it changes VERSION so phones fetch the new files)");
     const core = __stamp.files(); for (const f of ["index.html", "manifest.webmanifest", "js/touch.js", "js/main.js", "fonts/LilitaOne-Regular.ttf"]) if (!core.includes(f)) throw new Error("not precached: " + f);
   }`],
  ["music playlists: new explore track per level, battle per fight, boss track, ambience breaks, Leohpaz tracks, volume matching", `{
     let seed = 987654321; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
     const T = Music.CC0_TRACKS, pool = (k, list) => (list || T).filter(t => t.pool === k);
     for (const k of ["explore", "battle", "ambience"]) if (pool(k).length < 2) throw new Error("the " + k + " pool needs at least 2 tracks");
     for (const t of T) { const b = __readBytes(t.file); if (b.toString("latin1", 0, 4) !== "OggS" || b.length < 500000) throw new Error(t.file + " is missing or not a real Ogg file"); }
     if (new Set(T.map(t => t.file)).size !== T.length) throw new Error("duplicate track");
     // Every new level: a different explore track, never the same twice in a row, and all of them get played.
     let d = new Music.Director(T, rand), prev = null; const used = {};
     for (let i = 0; i < 60; i++) { d.level({}); const t = d.voices.explore.track; if (t === prev) throw new Error("explore track repeated on level " + i); if (pool("explore").indexOf(t) < 0) throw new Error("not an explore track"); prev = t; used[t.file] = (used[t.file] || 0) + 1; }
     if (Object.keys(used).length !== pool("explore").length) throw new Error("some explore tracks were never played");
     const three = T.concat([{ file: "x/a.ogg", pool: "explore" }]); d = new Music.Director(three, rand); prev = null; const cnt = {};
     for (let i = 0; i < 300; i++) { d.level({}); const t = d.voices.explore.track; if (t === prev) throw new Error("repeat with 3 tracks"); prev = t; cnt[t.file] = (cnt[t.file] || 0) + 1; }
     if (Math.max(...Object.values(cnt)) - Math.min(...Object.values(cnt)) > 2) throw new Error("the shuffle is not even: " + JSON.stringify(cnt));
     // The lobby track and level 1 differ too.
     d = new Music.Director(T, rand); d.update(1 / 60, "explore"); const menu = d.voices.explore.track; d.level({}); if (d.voices.explore.track === menu) throw new Error("level 1 repeated the menu track");
     // Fights: a battle track from the battle pool each time one starts, kept for the whole fight, crossfade levels flip.
     d = new Music.Director(T, rand); d.level({}); d.update(1 / 60, "explore"); let last = null, tracks = new Set();
     for (let f = 0; f < 12; f++) {
       d.update(1 / 60, "battle"); const b = d.voices.battle.track;
       if (!d.fight || pool("battle").indexOf(b) < 0 || d.voices.battle.level !== 1 || d.voices.explore.level !== 0) throw new Error("fight did not start a battle track");
       if (b === last) throw new Error("the same battle track twice in a row"); last = b; tracks.add(b.file);
       for (let i = 0; i < 300; i++) d.update(1 / 60, "battle"); if (d.voices.battle.track !== b) throw new Error("battle track changed mid-fight");
       d.update(1 / 60, "explore"); if (d.fight || d.voices.battle.level !== 0 || d.voices.explore.level !== 1) throw new Error("fight did not hand back to exploring");
     }
     if (tracks.size !== pool("battle").length) throw new Error("not all battle tracks were played");
     // Boss level: the heaviest battle track, for the whole fight (even when the fight pauses), until the next level.
     d.level({ boss: true }); d.update(1 / 60, "explore"); if (d.fight) throw new Error("battle music before the boss fight");
     d.update(1 / 60, "battle"); const boss = d.voices.battle.track; if (boss.heavy !== Math.max(...pool("battle").map(t => t.heavy))) throw new Error("boss track is not the heaviest: " + boss.title);
     for (let i = 0; i < 1200; i++) d.update(1 / 60, "explore"); if (!d.fight || d.voices.battle.track !== boss || d.voices.battle.level !== 1) throw new Error("the boss track did not last the whole fight");
     d.level({}); d.update(1 / 60, "explore"); if (d.fight) throw new Error("the boss lock leaked into the next level");
     // Ambience: after 3-5 minutes of exploring only ambience plays for 60-90 s, then a NEW explore track fades in.
     for (let round = 0; round < 8; round++) {
       d = new Music.Director(T, rand); d.level({}); const before = d.voices.explore.track; let t = 0;
       while (d.phase === "explore" && t < 400) { d.update(1, "explore"); t++; }
       if (d.phase !== "ambience" || t < 180 || t > 301) throw new Error("ambience break started after " + t + " s, expected 180-300");
       if (d.voices.explore.level !== 0 || d.voices.ambience.level !== 1 || pool("ambience").indexOf(d.voices.ambience.track) < 0) throw new Error("not ambience only during the break");
       if (!(d.voices.explore.fade >= 4 && d.voices.ambience.fade >= 4)) throw new Error("the break should fade slowly");
       // A fight in the middle pauses the break timer and returns to it afterwards.
       for (let i = 0; i < 20; i++) d.update(1, "explore"); const bt = d.breakT; for (let i = 0; i < 100; i++) d.update(1, "battle");
       if (d.breakT !== bt || d.voices.ambience.level !== 0 || d.voices.battle.level !== 1) throw new Error("a fight did not interrupt the ambience break cleanly");
       d.update(1, "explore"); if (d.phase !== "ambience" || d.voices.ambience.level !== 1) throw new Error("the ambience break did not resume after the fight");
       let b = 0; while (d.phase === "ambience" && b < 200) { d.update(1, "explore"); b++; }
       if (b + 20 + 1 < 60 || b + 20 > 92) throw new Error("ambience lasted " + (b + 21) + " s, expected 60-90");
       if (d.voices.explore.track === before || d.voices.explore.level !== 1 || d.voices.ambience.level !== 0) throw new Error("no NEW explore track after the break");
     }
     // The Leohpaz audio/ tracks join the explore and battle pools.
     const L = Music.LEOHPAZ_TRACKS("audio/"); d = new Music.Director(T, rand); d.addTracks(L); d.addTracks(L);
     if (d.tracks.length !== T.length + 2) throw new Error("Leohpaz tracks were added twice or not at all");
     const seenE = new Set(), seenB = new Set(); for (let i = 0; i < 40; i++) { d.level({}); seenE.add(d.voices.explore.track.title); d.update(1 / 60, "battle"); seenB.add(d.voices.battle.track.title); d.update(1 / 60, "explore"); }
     if (![...seenE].some(x => x.includes("Leohpaz")) || ![...seenB].some(x => x.includes("Leohpaz"))) throw new Error("Leohpaz tracks never played");
     d.level({ boss: true }); d.update(1 / 60, "battle"); if (d.voices.battle.track.title !== "Heavy Dungeon") throw new Error("the boss track changed when Leohpaz was added");
     // Volume matching: louder tracks get less gain, quieter more, clamped; silence (fade-ins) is not counted.
     const g1 = Music.gainFor(0.2, "explore"), g2 = Music.gainFor(0.1, "explore"); if (!(g1 < g2) || Math.abs(g1 * 0.2 - g2 * 0.1) > 0.003) throw new Error("gains do not even out: " + [g1, g2]);
     if (Music.gainFor(1, "explore") !== 0.3 || Music.gainFor(0.0001, "explore") !== 1.6) throw new Error("gain not clamped");
     if (!(Music.gainFor(0.1, "ambience") < Music.gainFor(0.1, "explore"))) throw new Error("ambience should sit lower than music");
     const m = new Music.Meter(); for (let i = 0; i < 50; i++) m.add(0, 1); if (m.done || m.time !== 0) throw new Error("silence was counted");
     for (let i = 0; i < 8; i++) m.add(0.01, 1); if (!m.done || Math.abs(m.rms() - 0.1) > 1e-6) throw new Error("meter rms wrong " + m.rms());
     // The game: levels tell the sound system; the boss level (10) is flagged; the lobby gets a fresh track.
     Game.players = [{ device: "kb1", look: "knight_m", cls: "warrior", ready: true }]; setScene(Dungeon);
     Dungeon.level = 9; Dungeon.nextLevel(); if (!Sound.director.boss) throw new Error("level 10 was not flagged as a boss level to the music");
     Dungeon.level = 0; Dungeon.nextLevel(); if (Sound.director.boss) throw new Error("a normal level was flagged as a boss level");
     Sound.music("battle"); Sound.update(1 / 60); if (!Sound.director.fight) throw new Error("Sound.music('battle') did not start a fight"); Sound.music("explore"); Sound.update(1 / 60);
     // Credits and licenses: every file is listed as CC0 with its source; the non-CC0 track is not here.
     const credits = __read("sounds/CREDITS.md");
     for (const t of T) if (!credits.includes(t.file.replace("sounds/", ""))) throw new Error(t.file + " is not in sounds/CREDITS.md");
     for (const url of ["opengameart.org/node/185539", "opengameart.org/content/trance-dungeon", "opengameart.org/node/131394", "opengameart.org/content/loopable-dungeon-ambience"]) if (!credits.includes(url)) throw new Error("no source link for " + url);
     if (!credits.includes("Spooky Dungeon") || !/not CC0/.test(credits)) throw new Error("the Spooky Dungeon exclusion is not documented");
     if (T.some(t => /spooky/i.test(t.file)) || __exists("sounds/music/spooky_dungeon.ogg")) throw new Error("the CC-BY Spooky Dungeon track is in the game");
   }`],
  ["score: level x 1000 + kills x 10 + gold + 500 per boss, shown in the HUD", `{
     Game.players = [{ device: "kb1", look: "knight_m", cls: "warrior", ready: true }]; setScene(Dungeon);
     if (Dungeon.score() !== 1000) throw new Error("a new run should score 1000, got " + Dungeon.score());
     Dungeon.enemies = []; Dungeon.pickups = [];
     const h = Dungeon.heroes[0], e = Dungeon.spawnEnemy(h.x + 60, h.y, "goblin"), b = Dungeon.spawnEnemy(h.x + 80, h.y, "ogre"); b.boss = true;
     Dungeon.enemies = [e, b]; Dungeon.startEnemies = 0; Dungeon.stairs = null;
     e.hurt(99999, 0, 0); b.hurt(99999, 0, 0); Dungeon.update(1 / 60); Dungeon.update(1 / 60);
     if (Dungeon.run.kills !== 2 || Dungeon.run.bosses !== 1) throw new Error("kills " + JSON.stringify(Dungeon.run));
     const p = new Pickup("gold", h.x, h.y, 37); p.pop = 0; p.update(1 / 60, Dungeon);
     h.gold = 0;                                                  // spent in the shop: the score keeps it
     if (Dungeon.score() !== 1000 + 20 + 37 + 500) throw new Error("score " + Dungeon.score());
     const t = Dungeon.spawnEnemy(100, 100, "goblin"); t.fall = { t: 99 }; Dungeon.enemies = [t]; Traps.update(1 / 60, Dungeon); Traps.update(1 / 60, Dungeon);
     if (Dungeon.run.kills !== 3) throw new Error("a trap door kill should count once, kills " + Dungeon.run.kills);
     let shown = false; ctx.fillText = s => { if (s === "Score " + Dungeon.score()) shown = true; }; Dungeon.draw(); delete ctx.fillText;
     if (!shown) throw new Error("score not in the HUD"); }`],
  ["high score board: top 10, best first, saved, survives blocked or broken storage", `{
     const store = {}; this.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
     const add = score => Scores.submit({ names: ["ABC", "DEF"], score, level: 3, date: Scores.today() });
     if (Scores.load().length) throw new Error("board should start empty");
     for (let i = 1; i <= 12; i++) add(100000 + i * 100);
     let l = Scores.load();
     if (l.length !== 10 || l[0].score !== 101200 || l[9].score !== 100300) throw new Error("board wrong: " + l.map(e => e.score));
     if (add(100100) !== -1 || add(100300) !== -1) throw new Error("a score that doesn't beat 10th got in");
     if (add(101200) !== 1) throw new Error("a tie should go below the older entry");
     if (!/^\\d{4}-\\d\\d-\\d\\d$/.test(Scores.load()[0].date)) throw new Error("date format");
     store["depths.scores.v1"] = "{broken"; Scores.load();
     store["depths.scores.v1"] = JSON.stringify([null, { names: ["<b>"], score: 1, level: 1, date: "x" }]);
     if (Scores.load().length) throw new Error("bad entries were not dropped");
     this.localStorage = { getItem: () => null, setItem() { throw new Error("full"); } };
     add(100500); if (Scores.load().length !== 1) throw new Error("entry lost when saving fails");
     this.localStorage = undefined; Scores.load(); add(100600); if (Scores.load().length !== 2) throw new Error("board broke without storage"); }`],
  ["saved scores survive updates and damage; examples fill the board and are pushed off; shortcut runs don't count", `{
     const store = {}; this.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
     const KEY = "depths.scores.v1", add = (score, who) => Scores.submit({ names: [who || "ABC"], score, level: 3, date: Scores.today() });
     add(99999999); for (const k in store) delete store[k];                 // (start from nothing, whatever earlier steps left)
     let b = Scores.board();
     if (b.length !== 10 || !b.every(e => e.ex) || Scores.load().length) throw new Error("a new board should be 10 examples, none saved");
     if (b.some((e, i) => i && e.score > b[i - 1].score) || new Set(b.map(e => e.score)).size !== 10) throw new Error("examples not sorted / varied");
     if (add(1000) !== 9) throw new Error("a short first run should make the board");
     if (add(99999, "TOP") !== 0 || Scores.board()[0].ex || Scores.board().filter(e => e.ex).length !== 9 || JSON.parse(store[KEY]).some(e => e.ex)) throw new Error("examples not pushed off");
     for (let i = 0; i < 9; i++) add(50000 + i);
     if (Scores.board().some(e => e.ex)) throw new Error("10 better real scores should clear the examples");
     // Older shapes are converted, not dropped.
     store[KEY] = JSON.stringify({ scores: [{ name: "old", score: "5000" }, { initials: "BOB", score: 70, level: 2, date: "x" }, { junk: 1 }] });
     const l = Scores.load(); if (l.map(e => e.names[0] + e.score).join() !== "OLD5000,BOB70") throw new Error("migration " + JSON.stringify(l));
     if (!store[KEY + ".bad"].includes("junk")) throw new Error("the unreadable entry was not set aside");
     add(6000); if (!store[KEY + ".bak"].includes("BOB")) throw new Error("no backup copy");
     const good = store[KEY]; store[KEY] = "{half a wri"; if (!Scores.load().some(e => e.names[0] === "BOB")) throw new Error("backup not used");
     if (store[KEY + ".bad"] !== "{half a wri") throw new Error("damaged data not kept");
     delete store[KEY]; if (!Scores.load().length) throw new Error("a lost key should fall back to the backup");
     for (const k in store) delete store[k];
     // A run started with ?level= is not recorded.
     this.location = { search: "?level=40" }; Game.players = [{ device: "kb1", look: "knight_m", cls: "warrior", ready: true }]; setScene(Dungeon); setScene(GameOver);
     if (GameOver.qualifies) throw new Error("a ?level= run would go on the board"); this.location = undefined; setScene(Dungeon); setScene(GameOver);
     if (!GameOver.qualifies) throw new Error("a normal run should qualify"); this.localStorage = undefined; }`],
  ["game over: count-up, everyone enters initials at once (keys, controller, touch), then the board", `{
     const store = {}; this.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
     const realGet = Input.get, now = {}; Input.get = d => now[d] || null;
     const idle = () => { for (const d of ["kb1", "pad0", "touch"]) now[d] = {}; };
     const step = (dev, key) => { idle(); if (dev) now[dev] = { [key]: true }; GameOver.update(1 / 60); GameOver.draw(); idle(); };
     const wait = s => { for (let i = 0; i < s * 60 && Game.scene === GameOver; i++) step(); };
     try {
       idle();
       Game.players = ["kb1", "pad0", "touch"].map(device => ({ device, look: "knight_m", cls: "warrior", ready: true })); setScene(Dungeon);
       Dungeon.run = { kills: 7, gold: 50, bosses: 1 }; Dungeon.heroes.forEach(h => h.dead = true);
       Dungeon.update(1 / 60); for (let i = 0; i < 300 && Game.scene === Dungeon; i++) Dungeon.update(1 / 60);
       if (Game.scene !== GameOver) throw new Error("game over did not show the score screen");
       if (GameOver.score !== 1620) throw new Error("final score " + GameOver.score);
       wait(1); if (!(GameOver.shown > 0 && GameOver.shown < 1620)) throw new Error("no count-up: " + GameOver.shown);
       wait(3); if (GameOver.phase !== "stats" || GameOver.shown !== 1620) throw new Error("phase " + GameOver.phase);
       GameOver.draw(); wait(1); step("pad0", "attackPressed"); if (GameOver.phase !== "entry") throw new Error("stats did not lead to initials: " + GameOver.phase);
       wait(1);
       const [a, b, c] = GameOver.players;
       // Keyboard: B, move right, Z (down wraps), move left twice (wraps to slot 3), 9.
       step("kb1", "upPressed"); step("kb1", "rightPressed"); step("kb1", "downPressed");
       step("kb1", "leftPressed"); step("kb1", "leftPressed"); step("kb1", "downPressed");
       if (GameOver.initials(a) !== "B99") throw new Error("keyboard entry " + GameOver.initials(a));
       // Controller: any three characters are accepted, whatever they spell.
       b.chars = [0, 18, 18]; step("pad0", "attackPressed"); if (!b.done || GameOver.initials(b) !== "ASS") throw new Error("controller could not confirm " + GameOver.initials(b));
       step("pad0", "skillPressed"); if (b.done) throw new Error("ability should undo");
       step("pad0", "attackPressed");
       // Touch: tap above the first letter (next), below the second (previous), then OK.
       const y = GameOver.PY;
       Touch.taps.push({ x: GameOver.slotX(2, 0), y: y + 40 }); step();
       Touch.taps.push({ x: GameOver.slotX(2, 1), y: y + 95 }); step();
       if (GameOver.initials(c) !== "B9A") throw new Error("touch entry " + GameOver.initials(c));
       Touch.taps.push({ x: GameOver.panelX(2) + 50, y: y + 130 }); step(); if (!c.done) throw new Error("touch OK");
       wait(2); if (Game.scene !== GameOver) throw new Error("did not wait for the keyboard player");
       step("kb1", "attackPressed"); wait(2);
       if (Game.scene !== Lobby || !HighScores.active || HighScores.flash !== 9) throw new Error("board did not open with the new entry");
       const e = Scores.load()[0];
       if (e.names.join("-") !== "B99-ASS-B9A" || e.score !== 1620 || e.level !== 1) throw new Error("saved " + JSON.stringify(e));
       let shown = false; ctx.fillText = s => { if (s === "B99-ASS-B9A") shown = true; }; Lobby.draw(); delete ctx.fillText;
       if (!shown) throw new Error("entry not on the board");
       for (let i = 0; i < 60; i++) Lobby.update(1 / 60);
       now.kb1 = { attackPressed: true }; Lobby.update(1 / 60); idle();
       if (HighScores.active || Game.players.length) throw new Error("closing the board should not also join");
       // Lobby option: H / Y, or a tap.
       now.kb1 = { scoresPressed: true }; Lobby.update(1 / 60); idle(); if (!HighScores.active) throw new Error("H did not open High Scores");
       HighScores.close(); Touch.taps.push({ x: 40, y: 250 }); Lobby.update(1 / 60); if (!HighScores.active) throw new Error("tap did not open High Scores");
       HighScores.close();
       // A score that misses the board skips initials; an unplugged controller doesn't block entry.
       for (let i = 0; i < 10; i++) Scores.submit({ names: ["TOP"], score: 999999, level: 99, date: "2026-01-01" });
       Game.players = [{ device: "kb1", look: "knight_m", cls: "warrior", ready: true }]; setScene(Dungeon); setScene(GameOver);
       wait(4); if (GameOver.phase !== "stats") throw new Error("low score should still show stats: " + GameOver.phase);
       wait(1); step("kb1", "attackPressed"); if (Game.scene !== Lobby || !HighScores.active) throw new Error("no board after a low score");
       for (const k in store) delete store[k];
       Game.players = [{ device: "pad0", look: "knight_m", cls: "warrior", ready: true }]; setScene(Dungeon); setScene(GameOver);
       wait(5); step("pad0", "attackPressed"); delete now.pad0; for (let i = 0; i < 180 && Game.scene === GameOver; i++) GameOver.update(1 / 60);
       if (Game.scene !== Lobby || Scores.load()[0].names[0] !== "AAA") throw new Error("unplugged controller held up the entry");
     } finally { Input.get = realGet; delete ctx.fillText; this.localStorage = undefined; HighScores.close(); }
   }`],
  ["closed doors block sight: nothing past them is revealed until they open", `{
     // A room to the right behind a side door, and one above behind a top door.
     Levels[998] = { torches: "none", map: [
       "##############",
       "#......#######",
       "#......#######",
       "###DD#########",
       "#......#.....#",
       "#......D.....#",
       "#..U...D.....#",
       "#......#.....#",
       "##############"] };
     Dungeon.level = 997; Dungeon.shop = null; Dungeon.nextLevel(); delete Levels[998]; Dungeon.enemies = []; Dungeon.startEnemies = 0;
     if (Room.closedDoors().length !== 2) throw new Error("expected two closed doors, got " + Room.closedDoors().length);
     const at = (x, y) => Dungeon.heroes.forEach(h => { h.x = x; h.y = y; });
     at(72, 90); Dungeon.draw();                     // 2.5 tiles from both doors
     if (!Lighting.isExplored(5, 5)) throw new Error("the hero's own room is dark");
     if (Lighting.isExplored(8, 5)) throw new Error("saw through the side door");
     if (Lighting.isExplored(3, 1) || Lighting.isExplored(5, 2)) throw new Error("saw through the top door (or the wall beside it)");
     Lighting.reveal(72, 82, 90); if (Lighting.isExplored(8, 5) || Lighting.isExplored(3, 1)) throw new Error("a big light revealed past a door");
     if (Sight.sees(80, 90, 140, 90) || !Sight.sees(72, 90, 72, 120)) throw new Error("sight through a closed door is wrong");
     Room.closedDoors().forEach(d => d.open = true); at(88, 90); Dungeon.draw();
     if (!Lighting.isExplored(8, 5) || !Lighting.isExplored(3, 2)) throw new Error("still dark after the doors opened");
   }`],
  ["a door rattles and thumps while an enemy waits behind it", `{
     Levels[998] = { torches: "none", map: [
       "#################", "#.......#.......#", "#.......D.......#", "#..U....D.......#", "#.......#.......#", "#################"] };
     Dungeon.level = 997; Dungeon.shop = null; Dungeon.nextLevel(); delete Levels[998]; Dungeon.enemies = []; Dungeon.startEnemies = 0;
     const d = Room.closedDoors()[0], heard = [], sp = Sound.play; Sound.play = (n, p, v) => { heard.push(n); return sp(n, p, v); };
     const run = s => { let shook = false; for (let i = 0; i < s * 60; i++) { Dungeon.heroes.forEach(h => { h.x = 72; h.y = 60; }); Dungeon.update(1 / 60); shook = shook || d.shake > 0; } return shook; };
     const thumps = () => heard.filter(n => n === "doorThump").length;
     try {
       if (run(2) || thumps()) throw new Error("rattled with nothing behind it");
       const e = Dungeon.makeEnemy("goblin", 168, 56); e.update = () => {}; Dungeon.enemies.push(e);     // 2.5 tiles beyond the door
       if (!run(5) || thumps() < 2 || thumps() > 5) throw new Error("expected an occasional thump and shake, heard " + thumps() + " in 5 s");
       if (!d.open) { d.shake = 0.3; if (Room.doorStates()[0] !== 2) throw new Error("the rattle is not in the network state");
         Room.setDoorStates([2]); if (d.open || !(d.shake > 0)) throw new Error("a joined device would not rattle it"); Room.setDoorStates([0]); d.shake = 0; }
       else throw new Error("the door opened");
       Dungeon.draw(); heard.length = 0; e.x = 232; run(3); if (thumps()) throw new Error("thumped for an enemy far behind the door");
       e.x = 104; run(3); if (thumps()) throw new Error("thumped for an enemy on the party's own side");
     } finally { Sound.play = sp; }
   }`],
  ["walls block sight and light; shapes are cached, and cheaper in low detail", `{
     // Two rooms side by side, a wall between them, joined by a passage along the bottom.
     Levels[998] = { torches: "none", map: [
       "#############", "#.....#.....#", "#.....#.....#", "#..U..#.....#", "#.....#.....#", "#...........#", "#############"] };
     Dungeon.level = 997; Dungeon.shop = null; Dungeon.nextLevel(); delete Levels[998]; Dungeon.enemies = []; Dungeon.startEnemies = 0;
     Lighting.reset(13, 7); Lighting.reveal(72, 40, 110);
     if (!Lighting.isExplored(4, 2) || !Lighting.isExplored(6, 2)) throw new Error("own room or its wall not seen");
     if (Lighting.isExplored(8, 2) || Lighting.isExplored(9, 1)) throw new Error("saw through a wall");
     if (Sight.sees(72, 40, 136, 40) || !Sight.sees(72, 88, 136, 88)) throw new Error("sees() is wrong");
     const inside = (s, x, y) => { let n = false; for (let i = 0, j = s.pts.length - 2; i < s.pts.length; j = i, i += 2) {
       const [ax, ay, bx, by] = [s.pts[i], s.pts[i + 1], s.pts[j], s.pts[j + 1]]; if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) n = !n; } return n; };
     const a = Sight.shape(72, 40, 112), low = Sight.shape(72, 40, 112, true);
     for (const s of [a, low]) if (!inside(s, 40, 40) || inside(s, 136, 40)) throw new Error("light shape crosses the wall");
     if (!a.rects.some(r => r[0] === 96) || a.rects.some(r => r[0] === 128 && r[1] === 32)) throw new Error("wall faces wrong");
     if (Sight.shape(72, 40, 112) !== a) throw new Error("shape not cached");
     if (!(low.pts.length < a.pts.length)) throw new Error("low detail is not cheaper");
     const o = Sight.origin(104, 40); if (!o || Room.blocksSight(Math.floor(o.x / 16), Math.floor(o.y / 16))) throw new Error("origin inside a wall not moved out");
     Room.load(["#####", "#...#", "#####"]); if (Sight.shape(72, 40, 112) === a) throw new Error("cache kept across levels");
     Dungeon.level = 0; Dungeon.nextLevel(); Dungeon.draw(); Perf.low = true; Dungeon.draw(); Perf.low = false;
   }`],
  ["swinging axe: swings across the corridor, 1 heart a hit, tinted floor, syncs, placed from level 4", `{
     globalThis.__trap = (map, n = 1) => { Game.players = [["kb1", "knight_m"], ["kb2", "elf_f"]].slice(0, n).map(([device, look]) => ({ device, look, cls: "warrior", ready: true })); setScene(Dungeon); Levels[998] = { torches: "none", map }; Dungeon.level = 997; Dungeon.shop = null; Dungeon.nextLevel(); delete Levels[998];
       Dungeon.enemies = []; Dungeon.startEnemies = 0; Dungeon.pickups = []; Dungeon.heroes.forEach(h => { h.hp = h.maxHp = 40; h.res = 0; h.resMax = 0; h.inv = 0; h.dead = false; }); return Traps.list().find(t => t.hazard); };
     globalThis.__hold = (x, y, s) => { for (let i = 0; i < s * 60; i++) { Dungeon.heroes.forEach(h => { h.x = x; h.y = y; }); Dungeon.update(1 / 60); } };
     const a = __trap(["#########", "###U.####", "###..####", "###A.####", "###..####", "#########"]);
     if (!a || a.kind !== "axe") throw new Error("A did not make an axe");
     if (!a.horiz || a.tiles.length !== 2) throw new Error("should sweep the 2-wide corridor sideways: " + JSON.stringify([a.horiz, a.tiles]));
     const xs = []; for (let i = 0; i < 120; i++) { xs.push(Hazards.swing(a).x); a.t += 1.8 / 120; }
     if (!(Math.min(...xs) < 3 * 16 + 6 && Math.max(...xs) > 5 * 16 - 6)) throw new Error("the blade does not cross the corridor");
     const h = Dungeon.heroes[0]; const hp = h.hp; __hold(56, 61, 1.8);
     if (!(hp - h.hp >= 2 && (hp - h.hp) % 2 === 0 && hp - h.hp <= 4)) throw new Error("expected 1 heart a pass, lost " + (hp - h.hp));
     const hp2 = h.hp; __hold(56, 30, 2); if (h.hp !== hp2) throw new Error("hit outside its strip");
     const e = Dungeon.makeEnemy("ogre", 56, 61); e.hp = e.maxHp = 999; e.update = () => {}; Dungeon.enemies.push(e);
     for (let i = 0; i < 110; i++) { e.x = 56; e.y = 61; Dungeon.update(1 / 60); } if (!(e.hp < 999)) throw new Error("the axe misses enemies");
     const fills = []; const fr = ctx.fillRect; ctx.fillRect = () => fills.push(ctx.fillStyle); try { Traps.draw(ctx); } finally { ctx.fillRect = fr; }
     if (!fills.includes("rgba(160,45,20,0.2)")) throw new Error("no rust red tint");
     Dungeon.draw(); a.t = 1.23; const s = NetState.snapshot(); a.t = 0; NetState.applyWorld(JSON.parse(JSON.stringify(Object.assign(s, { at: 0 }))), d => d);
     if (Math.abs(Traps.list().find(t => t.hazard).t - 1.23) > 0.01) throw new Error("axe phase not synced");
     let seen = 0; for (let n = 0; n < 30; n++) { Dungeon.level = 3; Dungeon.nextLevel(); const list = Traps.list().filter(t => t.kind === "axe"); if (list.length > 2) throw new Error(list.length + " axes"); seen += list.length;
       for (const t of list) if (Math.hypot(t.x - Dungeon.startPos.x, t.y - Dungeon.startPos.y) < 40 || (Dungeon.stairs && Math.hypot(t.x - Dungeon.stairs.x, t.y - Dungeon.stairs.y) < 30)) throw new Error("axe on the start or exit"); }
     if (seen < 15) throw new Error("too few axes on random levels: " + seen);
     for (let n = 0; n < 10; n++) { Dungeon.level = 2; Dungeon.nextLevel(); if (Traps.list().some(t => t.hazard)) throw new Error("a timed trap before level 4"); }
   }`],
  ["swinging log: throws and stuns like a barrel blast, no damage, synced, brown floor", `{
     const l = __trap(["###########", "#U........#", "#.........#", "####...####", "####.L.####", "####...####", "###########"]);
     if (!l || l.kind !== "log" || l.tiles.length < 2) throw new Error("L did not make a log");
     const h = Dungeon.heroes[0]; let launched = false; const hp = h.hp;
     for (let i = 0; i < 200 && !launched; i++) { if (!h.air) { h.x = l.x; h.y = l.r * 16 + 12; } Dungeon.update(1 / 60); Dungeon.draw(); launched = !!h.air; }
     if (!launched) throw new Error("the log never threw the hero");
     for (let i = 0; i < 40; i++) Dungeon.update(1 / 60);
     if (!(h.dizzy > 0.3)) throw new Error("not stunned after landing: " + h.dizzy);
     if (h.hp !== hp) throw new Error("the log did damage");
     if (Room.boxBlocked(h.x, h.y, 10, 6)) throw new Error("thrown into a wall");
     const e = Dungeon.makeEnemy("goblin", l.x, l.r * 16 + 12); e.update = () => {}; Dungeon.enemies.push(e); let flew = false;
     for (let i = 0; i < 200 && !flew; i++) { Dungeon.heroes[0].x = 24; Dungeon.heroes[0].y = 28; if (!e.air) { e.x = l.x; e.y = l.r * 16 + 12; } Dungeon.update(1 / 60); flew = !!e.air; }
     if (!flew || e.hp !== e.fullHp && e.fullHp) throw new Error("enemy not thrown, or hurt");
     let seen = 0; for (let n = 0; n < 20; n++) { Dungeon.level = 3; Dungeon.nextLevel(); seen += Traps.list().filter(t => t.kind === "log").length; }
     if (seen < 10) throw new Error("too few logs on random levels: " + seen);
   }`],
  ["flamethrower: smoke then fire, hurts and burns heroes and enemies, lights the dark, stops at walls and crates", `{
     const f = __trap(["###########", "#H.......U#", "#.........#", "###########"]);
     if (!f || f.kind !== "flame" || f.dx !== 1 || f.tiles.length !== 4) throw new Error("H should fire 4 tiles right, away from the wall: " + JSON.stringify(f && [f.dx, f.dy, f.tiles.length]));
     const G = GameData.hazards.flame, h = Dungeon.heroes[0], at = s => { f.t = s; };
     at(G.period - G.fire - G.warn - 0.01); const heard = [], sp = Sound.play; Sound.play = (n, p, v) => { heard.push(n); return sp(n, p, v); };
     try {
       __hold(40, 28, 0.3); if (Hazards.phase(f).name !== "warn" || !heard.includes("flameWarn") || h.hp !== 40 || Traps.lights().length) throw new Error("no harmless smoke warning first");
       __hold(40, 28, 0.4); if (h.hp !== 39 || !(h.burn > 0.5)) throw new Error("fire should do half a heart and set you burning: hp " + h.hp + ", burn " + h.burn);
       if (!heard.includes("flameBlast") || !Traps.lights().length || !Dungeon.lightCircles().some(c => Math.abs(c.x - 26) < 2)) throw new Error("no blast sound or light");
     } finally { Sound.play = sp; }
     Dungeon.draw(); if (NetState.snapshot().heroes[0].burn !== h.burn && Math.abs(NetState.snapshot().heroes[0].burn - h.burn) > 0.01) throw new Error("burn not synced");
     f.t = 0; __hold(120, 28, 2); if (h.hp !== 38) throw new Error("burn should do half a heart more, 1 heart in all: hp " + h.hp);
     if (h.burn > 0) throw new Error("still burning");
     h.buffs.shield = 9; h.inv = 0; at(G.period - 0.5); __hold(40, 28, 0.2); if (h.hp !== 38 || h.burn > 0) throw new Error("Stone Skin should protect"); h.buffs.shield = 0;
     const e = Dungeon.makeEnemy("ogre", 56, 28); e.hp = e.maxHp = 100; e.update = () => {}; Dungeon.enemies.push(e); f.t = G.period * 2 - 0.5; __hold(160, 28, 0.2);
     if (!(e.hp < 100) || !(e.burn > 0)) throw new Error("enemy not burned"); Dungeon.draw();
     Dungeon.enemies = []; Dungeon.makeBlocker("crate", 2, 1); f.t = G.period * 3 - 0.5; h.inv = 0; const hp = h.hp; __hold(72, 28, 0.2); if (h.hp !== hp) throw new Error("fire went through a crate");
     if (Hazards.flameLine(5, 2, 4, (c, r) => r < 1 || r > 3) !== null) throw new Error("a nozzle with no wall beside it");
     let seen = 0; for (let n = 0; n < 20; n++) { Dungeon.level = 3; Dungeon.nextLevel(); seen += Traps.list().filter(t => t.kind === "flame").length; }
     if (seen < 10) throw new Error("too few flamethrowers on random levels: " + seen);
   }`],
  ["team vault: plates open it for 15 s, twin plates need two heroes (one when solo), loot, safety, sync", `{
     const MAP = ["##############", "#U...........#", "#.P....P.....#", "#............#", "####VV########", "#............#", "#............#", "##############"];
     const boot = n => { __trap(MAP, n); return Room.vaultDoor(); };
     const stand = (spots, s) => { for (let i = 0; i < s * 60; i++) { Dungeon.heroes.forEach((h, k) => { const p = spots[k]; if (p) { h.x = p[0]; h.y = p[1]; } }); Dungeon.update(1 / 60); } };
     const A = [40, 44], B = [120, 44], AWAY = [184, 28], AWAY2 = [200, 28], IN = [72, 92];
     let d = boot(2); if (!d || !d.vault || d.open) throw new Error("V did not make a locked door");
     stand([[72, 60], [88, 60]], 1); if (d.open) throw new Error("the vault door opened by walking up to it");
     stand([A, AWAY], 1); if (d.open) throw new Error("one hero opened twin plates");
     stand([A, AWAY], 0.2); stand([AWAY, B], 0.2); if (d.open) throw new Error("twin plates one after the other must not open it");
     const heard = [], sp = Sound.play; Sound.play = (n, p, v) => { heard.push(n); return sp(n, p, v); };
     try {
       stand([A, B], 0.1); if (!d.open) throw new Error("both plates held: still shut");
       if (!heard.includes("vaultOpen") || !Dungeon.nudge) throw new Error("no sound or camera nudge");
       const s = NetState.snapshot(); if (s.doors[0] !== 1 || s.traps.filter(t => t.length === 1 && t[0] === 1).length !== 2) throw new Error("vault not synced: " + JSON.stringify([s.doors, s.traps]));
       Dungeon.draw(); stand([AWAY, AWAY2], 14); if (!d.open || heard.filter(n => n === "vaultTick").length < 12) throw new Error("should still be open and ticking");
       stand([AWAY, AWAY2], 1.5); if (d.open || !heard.includes("vaultClose")) throw new Error("did not close after 15 s");
       stand([A, B], 0.1); stand([IN, AWAY], 16); if (!d.open) throw new Error("shut a hero in the vault");
       stand([AWAY, AWAY2], 0.1); if (d.open) throw new Error("did not close once the vault was empty");
       stand([A, B], 0.1); stand([[80, 76], AWAY], 16); if (!d.open) throw new Error("shut a hero in the doorway");
     } finally { Sound.play = sp; }
     d = boot(1); stand([A], 0.1); if (!d.open) throw new Error("solo: one plate should be enough");
     d = boot(2); Dungeon.heroes[1].dead = true; stand([B], 0.1); if (!d.open) throw new Error("only one hero left alive: one plate should be enough");
     // A vault chest pays much better than an ordinary one.
     d = boot(1); const loot = vault => { Dungeon.pickups = []; const c = Dungeon.makeBlocker("chest", 10, 5); c.vault = vault; c.opened = 0.01; Dungeon.updateChests(0.1); Room.removeBlocker(c); return Dungeon.pickups.reduce((s, p) => s + (p.kind === "health" ? 0 : p.amount), 0); };
     Dungeon.level = 6; if (!(loot(true) > loot(false) * 2)) throw new Error("vault loot is not better");
     // Random levels: about 1 in 3 from level 3, door shut, chest inside, plates far off and reachable.
     let have = 0, twins = 0;
     for (let n = 0; n < 150; n++) { Dungeon.level = 4; Dungeon.nextLevel(); const v = Room.vaultDoor(); if (!v) continue; have++;
       const plates = Traps.list().filter(t => t.kind === "vplate"); if (plates.length === 2) twins++; else if (plates.length !== 1) throw new Error(plates.length + " plates");
       const rows = Room.export().rows, start = { x: Math.floor(Dungeon.startPos.x / 16), y: Math.floor(Dungeon.startPos.y / 16) };
       const chest = Room.blockerList("chest").find(c => c.vault); if (!chest) throw new Error("no vault chest");
       const shut = rows.map(r => r.split("")); v.cells.forEach(([c, r]) => shut[r][c] = "#"); const dist = Dungeon.reach(shut.map(r => r.join("")), start.x, start.y);
       if (dist[chest.r][chest.c] >= 0) throw new Error("the vault can be reached without the door " + rows.join("|"));
       for (const p of plates) { if (!(dist[p.r][p.c] > 0)) throw new Error("plate not reachable"); if (Math.hypot(p.c - v.c, p.r - v.r) < 10) throw new Error("plate next to the vault"); }
       const open = Dungeon.reach(rows, start.x, start.y); if (!(open[chest.r][chest.c] > 0)) throw new Error("vault not connected " + rows.join("|")); }
     if (have < 28 || have > 75 || !twins) throw new Error("vaults on " + have + " of 150 levels (" + twins + " twin); expected about 1 in 3");
     for (let n = 0; n < 15; n++) { Dungeon.level = 1; Dungeon.nextLevel(); if (Room.vaultDoor()) throw new Error("a vault before level 3"); }
     delete globalThis.__trap; delete globalThis.__hold;
   }`],
  ["phantom (Z): unkillable, drifts through walls, kills on touch, shows through fog, heartbeat", `{
     globalThis.__mon = (map, n = 1) => { Game.players = [["kb1", "knight_m"], ["kb2", "elf_f"]].slice(0, n).map(([device, look]) => ({ device, look, cls: "warrior", ready: true })); setScene(Dungeon);
       Levels[998] = { torches: "none", map }; Dungeon.level = 997; Dungeon.shop = null; Dungeon.nextLevel(); delete Levels[998];
       Dungeon.pickups = []; Dungeon.heroes.forEach(h => { h.hp = h.maxHp = 40; h.res = 0; h.resMax = 0; h.inv = 0; h.dead = false; h.blink = 0; }); return Dungeon.enemies; };
     globalThis.__run = (s, x, y) => { for (let i = 0; i < s * 60; i++) { if (x !== undefined) Dungeon.heroes.forEach(h => { h.x = x; h.y = y; }); Dungeon.update(1 / 60); } };
     const [p] = __mon(["###############", "#U....#.......#", "#.....#.....Z.#", "#.....#.......#", "###############"]);
     if (!(p instanceof Phantom) || !p.floats || !p.ghost || !p.untouchable) throw new Error("Z did not make a phantom");
     if (GameData.enemies.phantom.speed > GameData.classes.warrior.speed * 0.4) throw new Error("too fast");
     if (Dungeon.foes().length !== 0 || Dungeon.startEnemies !== 0) throw new Error("the phantom counts as an enemy to beat");
     const heard = [], sp = Sound.play; Sound.play = (n, a, v) => { heard.push([n, v]); return sp(n, a, v); };
     try {
       const x0 = p.x; __run(3, 40, 44); if (!(p.x < x0 - 60 && p.x > x0 - 90)) throw new Error("should drift slowly toward the hero, through the wall: " + x0 + " -> " + p.x);
       Dungeon.hurtEnemy(p, 999, p.x - 5, p.y); p.hurt(999, 0, 0); Dungeon.attacks.push({ x: p.x, y: p.y - 8, r: 30, dmg: 99 }); Dungeon.resolveHits();
       if (p.dying > 0 || p.removed) throw new Error("the phantom was hurt");
       const before = heard.filter(h => h[0] === "heartbeat").map(h => h[1]);
       const h = Dungeon.heroes[0]; h.buffs.shield = 99; __run(6, 40, 44); if (h.dead) throw new Error("Stone Skin should protect");
       const after = heard.filter(h => h[0] === "heartbeat").map(h => h[1]); if (!before.length || !(after[after.length - 1] > before[0])) throw new Error("heartbeat should grow louder: " + after);
       h.buffs.shield = 0; h.blink = 1; __run(0.2, 40, 44); if (h.dead) throw new Error("the trap-door blink should protect");
       h.blink = 0; h.inv = 1; h.resMax = 5; h.res = 5; __run(0.1, 40, 44); if (!h.dead || h.hp !== 0 || !heard.some(n => n[0] === "reap")) throw new Error("the touch should kill at once");
     } finally { Sound.play = sp; }
     __mon(["#########", "#U.....Z#", "#########"]); const drawn = []; const fog = Lighting.drawFog; let fogged = false; Lighting.drawFog = (...a) => { fogged = true; return fog(...a); };
     const q = Dungeon.enemies[0], qd = q.draw; q.draw = c => drawn.push(fogged); try { Dungeon.draw(); } finally { Lighting.drawFog = fog; } if (drawn.join() !== "true") throw new Error("phantom not drawn over the fog: " + drawn);
     const s = JSON.parse(JSON.stringify(NetState.snapshot())); NetState.applyWorld(Object.assign(s, { at: 0 }), d => d); if (!Dungeon.enemies[0].ghost || !(Dungeon.enemies[0] instanceof Phantom)) throw new Error("phantom not synced");
     for (let n = 0; n < 12; n++) { Dungeon.level = 6 + (n % 2) * 6; Dungeon.nextLevel(); const g = Dungeon.enemies.filter(e => e.ghost); if (g.length !== 1) throw new Error(g.length + " phantoms on level " + Dungeon.level);
       if (Math.hypot(g[0].x - Dungeon.startPos.x, g[0].y - Dungeon.startPos.y) < 160) throw new Error("phantom starts next to the party"); }
     for (let n = 0; n < 6; n++) { Dungeon.level = 5; Dungeon.nextLevel(); if (Dungeon.enemies.some(e => e.ghost)) throw new Error("a phantom before level 7"); }
   }`],
  ["worm (N): hidden mound, bursts and bites within 2 tiles, burrows, never moves, hit only while out", `{
     const [w] = __mon(["###############", "#U............#", "#......N......#", "#.............#", "###############"]);
     if (!(w instanceof Worm) || !w.rooted || !w.untouchable) throw new Error("N did not make a hidden worm");
     const x = w.x, y = w.y, h = Dungeon.heroes[0];
     __run(1, x + 60, y); if (w.state !== "hidden") throw new Error("burst out with the hero far away");
     Dungeon.hurtEnemy(w, 99, x - 9, y); Dungeon.attacks.push({ x, y: y - 8, r: 30, dmg: 99 }); Dungeon.resolveHits(); Power.ignite(w); __run(2, x + 60, y);
     if (w.hp !== w.fullHp || w.burn > 0) throw new Error("hit or burned while burrowed"); Dungeon.draw();
     __run(0.1, x + 18, y); if (w.state !== "rise" || w.untouchable) throw new Error("did not burst: " + w.state); Dungeon.draw();
     h.inv = 0; __run(0.6, x + 18, y); if (w.state !== "out" || h.hp !== 38) throw new Error("did not bite: " + w.state + " " + h.hp);
     Dungeon.hurtEnemy(w, 3, x - 9, y); if (w.hp !== w.fullHp - 3 || w.x !== x || w.y !== y) throw new Error("should be hurt but not pushed"); Dungeon.draw();
     __run(3, x + 60, y); if (w.state !== "hidden" || !w.untouchable) throw new Error("did not burrow again"); if (w.x !== x || w.y !== y) throw new Error("the worm moved");
     __mon(["#######", "#U.#N.#", "#..#..#", "#######"]); const w2 = Dungeon.enemies[0]; __run(1, 40, w2.y); if (w2.state !== "hidden") throw new Error("noticed a hero through a wall");
     __mon(["#########", "#U..N...#", "#########"]); const w3 = Dungeon.enemies[0]; __run(0.6, w3.x + 16, w3.y); Dungeon.hurtEnemy(w3, 99999, w3.x - 9, w3.y); __run(1); if (Dungeon.enemies.includes(w3)) throw new Error("the worm cannot be killed");
   }`],
  ["spider (Q) and egg sacs (&): skitters, bites, webs slow for 2 s, sacs hatch 3 small spiders", `{
     const [s] = __mon(["##################", "#U...............#", "#..........Q.....#", "#................#", "##################"]);
     if (!(s instanceof Spider) || !s.webs) throw new Error("Q did not make a spider");
     const h = Dungeon.heroes[0], heard = [], sp = Sound.play; Sound.play = (n, a, v) => { heard.push(n); return sp(n, a, v); };
     try {
       let moved = 0, still = 0, lx = s.x; for (let i = 0; i < 90; i++) { h.x = 40; h.y = 44; Dungeon.update(1 / 60); if (Math.abs(s.x - lx) > 0.3) moved++; else still++; lx = s.x; }
       if (moved < 10 || still < 30) throw new Error("should skitter in bursts: moving " + moved + ", still " + still);
       s.x = 130; s.y = 46; s.webCd = 0; s.stateT = 0; s.state = "pause"; h.x = 40; h.y = 44; Dungeon.update(1 / 60); if (!Dungeon.hostile.some(p => p.kind === "web")) throw new Error("no web spat");
       Dungeon.enemies = []; Dungeon.startEnemies = 0; Dungeon.draw(); __run(1, 40, 44); if (!(h.webbed > 0.5) || h.hp !== 40) throw new Error("the web should slow without damage: " + h.webbed + " " + h.hp);
       const snap = NetState.snapshot(); if (!(snap.heroes[0].webbed > 0)) throw new Error("webbed not synced");
       const walk = () => { const x0 = h.x, get = Input.get; Input.get = () => ({ x: 1, y: 0 }); try { for (let i = 0; i < 30; i++) h.update(1 / 60, Dungeon); } finally { Input.get = get; } return h.x - x0; };
       const slow = walk(); __run(2); if (h.webbed > 0) throw new Error("web should last 2 s"); h.x = 40; const free = walk(); if (!(slow < free * 0.6)) throw new Error("not slowed: " + slow + " vs " + free);
       Dungeon.draw(); h.buffs.shield = 5; if (h.web(2)) throw new Error("Stone Skin should protect"); h.buffs.shield = 0;
       __mon(["#########", "#U.#..Q.#", "#..#....#", "#########"]); const q = Dungeon.enemies[0]; h.hp = 40; __run(3, 24, q.y); if (h.hp !== 40 || Dungeon.hostile.length) throw new Error("attacked through a wall");
       __mon(["###########", "#U........#", "#.......&.#", "###########"]); const egg = Dungeon.enemies[0]; if (!(egg instanceof EggSac)) throw new Error("& did not make an egg sac");
       __run(1, 24, 28); if (egg.hatching > 0) throw new Error("hatched from far away"); __run(0.1, egg.x - 30, egg.y); if (!(egg.hatching > 0)) throw new Error("did not crack");
       Dungeon.draw(); __run(0.7, 24, 28); const young = Dungeon.enemies.filter(e => e.type === "spiderling"); if (young.length !== 3 || Dungeon.enemies.includes(egg)) throw new Error("expected 3 small spiders, got " + young.length);
       if (young[0].webs || young[0].scale !== 0.65 || !heard.includes("eggHatch")) throw new Error("small spiders wrong"); Dungeon.draw();
       __mon(["###########", "#U........#", "#.......&.#", "###########"]); Dungeon.hurtEnemy(Dungeon.enemies[0], 1, 0, 0); __run(0.05, 24, 28); if (Dungeon.enemies.filter(e => e.type === "spiderling").length !== 3) throw new Error("hitting a sac should hatch it");
     } finally { Sound.play = sp; }
     let sacs = 0, levels = 0; for (let n = 0; n < 60; n++) { Dungeon.level = 3; Dungeon.nextLevel(); const k = Dungeon.enemies.filter(e => e.type === "egg_sac").length; sacs += k; if (k) levels++; }
     if (levels < 8 || levels > 36 || sacs > levels * 2) throw new Error("egg sacs on " + levels + " of 60 levels");
     delete globalThis.__mon; delete globalThis.__run;
   }`],
  ["upgrade screen: every 5th level before the shop, all at once, keys and taps, unplugged players", `{
     const boot = (...cls) => { Game.players = cls.map((c, i) => ({ device: ["kb1", "kb2"][i], look: "knight_m", cls: c, ready: true })); setScene(Dungeon); Dungeon.level = 0; Dungeon.nextLevel(); return Dungeon.heroes; };
     const get = Input.get, press = {}; Input.get = d => press[d] === null ? null : Object.assign({ x: 0, y: 0 }, press[d]);
     const tap = (dev, k) => { press[dev] = { [k + "Pressed"]: true }; Dungeon.update(1 / 60); Dungeon.draw(); press[dev] = {}; };
     try {
       const [a, b] = boot("warrior", "ranger");
       Dungeon.level = 4; Dungeon.finishLevel(); if (Dungeon.upgrade || !Dungeon.shop) throw new Error("level 4 should go straight to the shop");
       Dungeon.shop = null; Dungeon.level = 5; Dungeon.finishLevel(); if (!Dungeon.upgrade || Dungeon.shop) throw new Error("level 5 should open the upgrade screen");
       tap("kb1", "attack"); if (Dungeon.upgrade.pick[0].strength) throw new Error("a held-over attack press picked something");
       for (let i = 0; i < 40; i++) Dungeon.update(1 / 60);
       for (let i = 0; i < 4; i++) tap("kb1", "down"); tap("kb1", "attack"); if (Dungeon.upgrade.ready[0]) throw new Error("done without choosing");
       tap("kb1", "down"); tap("kb1", "attack"); tap("kb2", "down"); tap("kb2", "attack");                          // both choose at the same time
       if (Dungeon.upgrade.pick[0].strength !== "dmg" || Dungeon.upgrade.pick[1].strength !== "cheap") throw new Error("picks " + JSON.stringify(Dungeon.upgrade.pick));
       tap("kb1", "down"); tap("kb1", "down"); tap("kb1", "down"); tap("kb1", "attack"); if (Dungeon.upgrade.pick[0].style !== "focus") throw new Error("style not picked: " + JSON.stringify(Dungeon.upgrade.pick[0]));
       tap("kb1", "down"); tap("kb1", "attack"); if (!Dungeon.upgrade.ready[0]) throw new Error("not ready"); tap("kb1", "skill"); if (Dungeon.upgrade.ready[0]) throw new Error("ability should undo"); tap("kb1", "attack");
       const L = Upgrade.layout(Dungeon), bx = L.x0 + L.pw + L.gap + 50, row = k => ({ x: bx, y: L.y + Upgrade.ROWS[k].y + 5, device: "kb2" });
       Touch.taps.push(row(2), row(4)); Dungeon.update(1 / 60);
       if (Dungeon.upgrade || !Dungeon.shop) throw new Error("both ready: the shop should open");
       if (a.up.dmg !== 1 || a.up.style !== "focus" || b.up.cheap !== 1 || b.up.style !== "area") throw new Error("not applied: " + JSON.stringify([a.up, b.up]));
       if (Power.name(a) !== "Crushing Blow" || Power.name(b) !== "Arrow Volley") throw new Error("names");
       // Next time the style is preselected and can be switched; a free-arrow ranger cannot take it again.
       Dungeon.shop = null; Upgrade.open(Dungeon); if (Dungeon.upgrade.pick[0].style !== "focus") throw new Error("style not kept");
       if (!Upgrade.items(b)[1].disabled) throw new Error("free arrows offered twice");
       press.kb1 = null; Dungeon.upgrade.wait = 0; Dungeon.upgrade.pick[1] = { strength: "dmg", style: "focus" }; Dungeon.upgrade.ready[1] = true; Dungeon.update(1 / 60);
       if (Dungeon.upgrade || a.up.dmg !== 2 || a.up.style !== "focus" || b.up.style !== "focus" || Power.level(b) !== 2) throw new Error("unplugged player held up the party: " + JSON.stringify([a.up, b.up]));
       // The HUD names the style and level; the weapon gets better.
       Dungeon.shop = null; const texts = [], ft = ctx.fillText; ctx.fillText = s => texts.push(String(s)); Dungeon.draw(); delete ctx.fillText;
       if (!texts.includes("Crushing Blow Lv2") || !texts.includes("Piercing Shot Lv2")) throw new Error("HUD: " + texts);
       if (Power.weapon(a).sprite !== "weapon_knight_sword" || Power.weapon(b).sprite !== "weapon_bow_2") throw new Error("weapon looks");
       for (const cls in GameData.weaponSteps) for (const w of GameData.weaponSteps[cls]) if (w.sprite && !__frames.includes(w.sprite)) throw new Error("missing " + w.sprite);
       // Network: state the other screens need.
       Upgrade.open(Dungeon); const s = JSON.parse(JSON.stringify(NetState.snapshot()));
       if (!s.upgrade || s.heroes[0].up.style !== "focus" || s.heroes[0].up.dmg !== 2) throw new Error("upgrade not in the snapshot"); Dungeon.upgrade = null;
     } finally { Input.get = get; }
   }`],
  ["attack effects: slash trail, sparks and white flash on a sword hit; arrows stick (max 3), follow, drop on death, stick in walls; low detail; synced", `{
     const boot = (look, cls) => { Game.players = [{ device: "kb1", look, cls, ready: true }]; setScene(Dungeon); Levels[998] = { torches: "none", map: ["############", "#U.........#", "#..........#", "#..........#", "############"] };
       Dungeon.level = 997; Dungeon.nextLevel(); delete Levels[998]; Dungeon.enemies = []; Dungeon.startEnemies = 0; const h = Dungeon.heroes[0]; h.x = 56; h.y = 44; h.aim = { x: 1, y: 0 }; return h; };
     const dummy = (x, y) => { const e = Dungeon.makeEnemy("goblin", x, y); e.hp = e.fullHp = 100; e.update = () => {}; Dungeon.enemies.push(e); return e; };
     const run = n => { for (let i = 0; i < n; i++) { Dungeon.update(1 / 60); Dungeon.draw(); } };
     const kind = k => Dungeon.effects.filter(f => f.netKind === k);
     let h = boot("knight_m", "warrior"); let e = dummy(76, 44); let arcs = 0; const arc = ctx.arc; h.attack(Dungeon); h.swing = 0.08; ctx.arc = () => { arcs++; }; h.draw(ctx); ctx.arc = arc;
     if (!(arcs >= 18)) throw new Error("no slash trail: " + arcs);
     Dungeon.resolveHits(); if (kind("spark").length !== 1 || !(e.hitT > 0)) throw new Error("no spark / flash");
     const low = Perf.mode; let full = 0, few = 0; const fr = ctx.fillRect;
     ctx.fillRect = () => { full++; }; Perf.mode = "high"; kind("spark")[0].draw(ctx); ctx.fillRect = () => { few++; }; Perf.mode = "low"; kind("spark")[0].draw(ctx); ctx.fillRect = fr; Perf.mode = low;
     if (!(few < full)) throw new Error("low detail should draw fewer particles " + few + "/" + full);
     run(20); if (e.hitT > 0 || kind("spark").length) throw new Error("the flash and sparks should be gone");
     h = boot("elf_m", "ranger"); e = dummy(110, 44);
     const shoot = () => { Dungeon.projectiles.push(new Projectile("arrow", h.x + 8, h.y - 8, 1, 0, 1)); run(20); };
     shoot(); shoot(); shoot(); shoot(); if (kind("stuck").length !== 3) throw new Error("expected 3 stuck arrows, got " + kind("stuck").length);
     const a = kind("stuck")[0], x0 = a.x; e.x += 30; run(1); if (Math.abs(a.x - x0 - 30) > 0.01) throw new Error("the arrow did not move with the enemy");
     const net = JSON.parse(JSON.stringify(NetState.snapshot())).effects.find(f => f.fx === "stuck");
     if (!net || net.angle !== 0 || !(net.h > 0)) throw new Error("stuck arrow not in the snapshot " + JSON.stringify(net));
     e.dying = 0.4; run(30); if (a.h !== 0 || a.host) throw new Error("the arrow did not drop: h " + a.h);
     run(240); if (kind("stuck").length) throw new Error("stuck arrows should be gone after 4 s");
     Dungeon.enemies = []; shoot(); run(30); const w = kind("stuck")[0]; if (!w || w.host || !(w.x > 160)) throw new Error("no arrow in the wall");
     run(100); if (kind("stuck").length) throw new Error("wall arrows should be brief");
     const f = new Projectile("fire", h.x + 8, h.y - 8, 1, 0, 1); Dungeon.projectiles.push(f); dummy(110, 44); run(20); if (!kind("stuck").some(s => s.fire)) throw new Error("no smoldering arrow"); }`],
  ["the race decides the class: lobby has no class choice, shows class, weapon, resource and power attacks", `{
     const want = { knight: "warrior", wizzard: "mage", elf: "ranger", dwarf: "berserker", lizard: "beast" };
     for (const look of GameData.looks) if (GameData.classOf(look) !== want[look.split("_")[0]]) throw new Error(look + " -> " + GameData.classOf(look));
     Game.players = []; setScene(Lobby); Lobby.join("kb1"); const p = Game.players[0];
     for (let n = 0; n < GameData.looks.length; n++) {
       const cls0 = p.cls; Input.keyDown("KeyS"); Input.update(); Lobby.update(1 / 60); Input.keyUp("KeyS"); Input.update(); if (p.cls !== cls0) throw new Error("down still changes the class");
       const texts = [], ft = ctx.fillText; ctx.fillText = s => texts.push(String(s)); Lobby.draw(); ctx.fillText = ft;
       const c = GameData.classes[p.cls];
       if (p.cls !== GameData.classOf(p.look) || !texts.includes(c.name) || !texts.includes("Hold: " + GameData.power[p.cls].name) || !texts.some(t => t.startsWith(c.arms + "  -  "))) throw new Error(p.look + " panel: " + texts.join("|"));
       Input.keyDown("KeyD"); Input.update(); Lobby.update(1 / 60); Input.keyUp("KeyD"); Input.update();
     }
     Game.players = []; }`],
  ["Berserker and Beast: axe chop, Ground Slam, Axe Throw, bites, Fury, healing, Triple Chomp, Frenzy, Crushing Jaws, shop, sync", `{
     const boot = (look, up) => { Game.players = [{ device: "kb1", look, cls: GameData.classOf(look), ready: true }]; setScene(Dungeon); Levels[998] = { torches: "none", map: ["################", "#U.............#", "#..............#", "#..............#", "#..............#", "#..............#", "################"] };
       Dungeon.level = 997; Dungeon.nextLevel(); delete Levels[998]; Dungeon.enemies = []; Dungeon.startEnemies = 0; const h = Dungeon.heroes[0]; h.x = 100; h.y = 60; h.aim = { x: 1, y: 0 }; h.stickAim = false; Object.assign(h.up, up || {}); return h; };
     const dummy = (x, y) => { const e = Dungeon.makeEnemy("goblin", x, y); e.hp = e.fullHp = 100; e.update = () => {}; Dungeon.enemies.push(e); return e; };
     const run = s => { for (let i = 0; i < s * 60; i++) { Input.update(); Dungeon.update(1 / 60); Dungeon.draw(); } };
     const lost = e => 100 - e.hp, near = (a, b, what) => { if (Math.abs(a - b) > 0.01) throw new Error(what + ": " + a + " expected " + b); };
     // Berserker: a slower, wider, harder chop with chips; armor.
     let h = boot("dwarf_m"), a = dummy(125, 60), b = dummy(108, 82); h.attack(Dungeon); Dungeon.resolveHits();
     near(lost(a), 5, "chop damage"); near(lost(b), 5, "wide arc"); if (!Dungeon.effects.some(f => f.kind === "wood")) throw new Error("no wood chips");
     if (!(h.cls.cooldown > GameData.classes.warrior.cooldown) || h.cls.resource !== "armor") throw new Error("berserker numbers");
     // Ground Slam: everything around is hurt, pushed and stunned.
     h = boot("dwarf_f"); a = dummy(135, 60); b = dummy(70, 60); const x0 = a.x; Power.fire(h, Dungeon); Dungeon.resolveHits();
     near(lost(a), 8, "slam"); near(lost(b), 8, "slam behind"); if (!(a.x > x0 + 10) || !(a.stun >= 0.5) || !(b.x < 70)) throw new Error("no knockback / stun " + a.x + " " + a.stun);
     // Axe Throw: each enemy on the line is hit going out and coming back.
     h = boot("dwarf_m", { style: "focus" }); a = dummy(140, 60); b = dummy(170, 60); Power.fire(h, Dungeon);
     if (!h.thrown || Power.usable(h) || Dungeon.projectiles[0].sprite !== "weapon_axe") throw new Error("no thrown axe");
     run(0.2); const net = JSON.parse(JSON.stringify(NetState.snapshot())); if (net.projectiles[0].kind !== "axe" || !net.projectiles[0].sprite || !net.heroes[0].thrown) throw new Error("axe not synced");
     run(1.5); near(lost(a), 22, "axe out and back"); near(lost(b), 22, "axe out and back 2"); if (h.thrown || Dungeon.projectiles.length) throw new Error("the axe did not come back");
     // Beast: bites lunge, fill Fury, heal 1 hp every 4 that land; air bites do neither.
     h = boot("lizard_m"); if (h.res !== 0 || h.cls.weapon) throw new Error("beast starts " + h.res);
     h.hp = 4; let x = h.x; h.attack(Dungeon); run(0.3); if (!(h.x > x + 4) || h.res !== 0 || h.bites) throw new Error("lunge " + (h.x - x) + " fury " + h.res);
     h.x = 100; h.aim = { x: 1, y: 0 }; a = dummy(118, 60); const c = dummy(118, 66);
     for (let i = 0; i < 4; i++) { h.x = 100; h.y = 60; a.x = c.x = 118; a.y = 60; c.y = 66; Dungeon.attacks.length = 0; h.attack(Dungeon); if (!Dungeon.effects.some(f => f.netKind === "chomp")) throw new Error("no chomp"); Dungeon.resolveHits(); run(0.05); }
     if (h.bites !== 4 || h.hp !== 5 || !(h.res > 3.5)) throw new Error("fed " + h.bites + " hp " + h.hp + " fury " + h.res);
     const f = h.res; run(1.5); near(h.res, f - 0, "fury drained too early"); run(2); if (!(h.res < f)) throw new Error("fury should drain slowly");
     // Full Fury: the next charge is instant and spends it; otherwise it takes a second.
     h = boot("lizard_f"); h.res = h.resMax; h.sinceBite = 0; Input.keyDown("Space"); run(GameData.power.holdDelay + 0.05); if (h.charge !== 1) throw new Error("not instant: " + h.charge); Input.keyUp("Space"); run(0.05);
     if (!(h.spin > 0) || h.res > 0.01) throw new Error("no triple chomp, or Fury not spent: " + h.res);
     h = boot("lizard_m"); Input.keyDown("Space"); run(GameData.power.holdDelay + 0.3); if (!(h.charge > 0 && h.charge < 1)) throw new Error("charge without Fury " + h.charge); Input.keyUp("Space"); run(1);
     // Triple Chomp: three snaps of double-size jaws, only in front. Frenzy is wider, Crushing Jaws narrow and harder.
     const at = (deg, r) => dummy(100 + Math.cos(deg * Math.PI / 180) * (r || 22), 60 + Math.sin(deg * Math.PI / 180) * (r || 22));
     for (const [style, side, per] of [[null, [30], 4], ["area", [30, 70], 4], ["focus", [], 9]]) {
       h = boot("lizard_m", { style }); h.stickAim = true; a = at(0); const s30 = at(30), s70 = at(70), back = at(180, 18);
       const snd = [], play = Sound.play; Sound.play = n => snd.push(n); Dungeon.attacks.length = 0; Power.fire(h, Dungeon); Dungeon.resolveHits();
       near(lost(a), per, style + " first snap"); if (Dungeon.effects.filter(f => f.netKind === "chomp" && f.big).length !== 1) throw new Error("no big jaws");
       run(1); Sound.play = play; near(lost(a), 3 * per, style + " three snaps"); near(lost(back), 0, style + " bit behind");
       near(lost(s30), side.includes(30) ? 3 * per : 0, style + " at 30 degrees"); near(lost(s70), side.includes(70) ? 3 * per : 0, style + " at 70 degrees");
       if (snd.filter(n => n === "crunch").length !== 3 || h.spin > 0) throw new Error("crunches " + snd.join()); }
     h = boot("lizard_m"); if (Upgrade.items(h).map(i => i.label).join("|").indexOf("Frenzy|Crushing Jaws") < 0) throw new Error("lizard styles");
     // A joined device rebuilds the new effects and the thrown axe.
     h = boot("lizard_m"); Dungeon.effects.push(new Chomp(110, 60, 8, 0), new Spark(110, 60, 8, "wood"), new StuckArrow(120, 60, 8, 0, true));
     const ax = new Projectile("axe", 120, 52, 1, 0, 1); Object.assign(ax, { sprite: "weapon_axe", owner: h, hits: new Set(), range: 50 }); Dungeon.projectiles.push(ax);
     const snap = JSON.parse(JSON.stringify(NetState.snapshot())); NetState.clear(); NetState.applyWorld(snap, d => d);
     if (Dungeon.effects.map(f => f.constructor.name).join() !== "Chomp,Spark,StuckArrow" || Dungeon.projectiles[0].sprite !== "weapon_axe") throw new Error("guest rebuild: " + Dungeon.effects.map(f => f.constructor.name));
     Dungeon.draw(); NetState.clear();
     // Shop: Fury gain for the Beast, armor for the Berserker.
     if (Shop.items(h)[1].label !== "Faster Fury gain") throw new Error(Shop.items(h)[1].label); Shop.buy(h, "resource"); h.res = 0; h.fed(); near(h.res, 1.25, "faster Fury");
     h = boot("dwarf_m"); if (Shop.items(h)[1].label !== "Armor +1") throw new Error("berserker shop"); Shop.buy(h, "resource"); near(h.resMax, 3, "armor");
     for (const look of ["dwarf_m", "lizard_m"]) { h = boot(look); Upgrade.open(Dungeon); Upgrade.draw(Dungeon); Dungeon.upgrade = null; Controls.drawPower(10, 200); }
     }`],
  ["upgraded power attacks: damage and cost, Crushing Blow, Arrow Volley, Piercing Shot, bigger Storm, Thunderbolt, walls", `{
     const MAP = ["########################"]; for (let r = 0; r < 14; r++) MAP.push("#" + ".".repeat(22) + "#"); MAP.push("########################"); MAP[13] = "#.U" + ".".repeat(20) + "#";
     const hero = (cls, up) => { Game.players = [{ device: "kb1", look: "elf_m", cls, ready: true }]; setScene(Dungeon); Levels[998] = { torches: "none", map: MAP }; Dungeon.level = 997; Dungeon.nextLevel(); delete Levels[998];
       Dungeon.enemies = []; Dungeon.startEnemies = 0; Dungeon.pickups = []; const h = Dungeon.heroes[0]; Object.assign(h.up, up); h.x = 120; h.y = 120; h.aim = { x: 1, y: 0 }; h.stickAim = true; return h; };
     const dummy = (x, y) => { const e = Dungeon.makeEnemy("goblin", x, y); e.hp = e.maxHp = 500; e.update = () => {}; Dungeon.enemies.push(e); return e; };
     const fire = (h, s) => { Dungeon.attacks.length = 0; Power.fire(h, Dungeon); Dungeon.resolveHits(); for (let i = 0; i < (s || 1) * 60; i++) { Dungeon.update(1 / 60); Dungeon.draw(); } };
     const lost = e => 500 - e.hp, near = (a, b, what) => { if (Math.abs(a - b) > 0.01) throw new Error(what + ": " + a + ", expected " + b); };
     let h = hero("warrior", { dmg: 1, style: "focus" }); let front = dummy(140, 120), behind = dummy(90, 120); Dungeon.attacks.length = 0; Power.fire(h, Dungeon); Dungeon.resolveHits();
     near(lost(front), 3 * 8 * 1.4, "Crushing Blow"); near(lost(behind), 0, "Crushing Blow reaches behind");
     h = hero("warrior", { dmg: 2, style: "area" }); const far = dummy(158, 120); fire(h); near(lost(far), 2 * 3 * 2 * 1.8, "wider Whirlwind at +80%");
     h = hero("warrior", { cheap: 2 }); near(Power.chargeTime(h), 1 / 1.8, "faster charge"); Input.keyDown("Space"); for (let i = 0; i < 52; i++) { Input.update(); Dungeon.update(1 / 60); } if (h.charge < 1) throw new Error("not full after 0.85 s: " + h.charge); Input.keyUp("Space"); Input.update(); Dungeon.update(1 / 60);
     h = hero("ranger", { dmg: 1, style: "area" }); h.res = 6; const row = [150, 190, 230].map(x => dummy(x, 120)), side = dummy(200, 160); Power.fire(h, Dungeon);
     if (Dungeon.projectiles.filter(p => p.kind === "fire").length !== 5 || h.res !== 5) throw new Error("volley: 5 arrows for 1 arrow");
     for (let i = 0; i < 60; i++) Dungeon.update(1 / 60); if (!(lost(side) > 0)) throw new Error("the spread missed an enemy off to the side");
     const one = dummy(140, 120); Dungeon.enemies = [one]; h.res = 6; fire(h); if (lost(one) > 4 * 1.4 + 3.01) throw new Error("one enemy was hit by several volley arrows: " + lost(one));
     h = hero("ranger", { cheap: 1, style: "focus" }); h.res = 0; h.reloading = 1; if (!Power.usable(h)) throw new Error("free arrows should not need a quiver");
     const line = [150, 180, 210, 240, 270, 300].map(x => dummy(x, 120)); Power.fire(h, Dungeon); if (h.res !== 0) throw new Error("free arrows cost something"); for (let i = 0; i < 6; i++) Dungeon.draw(); for (let i = 0; i < 60; i++) Dungeon.update(1 / 60);
     if (line.some(e => lost(e) < 12)) throw new Error("Piercing Shot should hit all six for triple: " + line.map(lost));
     h = hero("mage", { style: "area", dmg: 1 }); const edge = dummy(120 + 78, 120); fire(h, 0.1); near(lost(edge), 4 * 2 * 1.4, "bigger Storm");
     h = hero("mage", { cheap: 2, style: "focus" }); if (Power.manaCost(h) !== 10) throw new Error("mana cost " + Power.manaCost(h));
     const n1 = dummy(160, 120), n2 = dummy(200, 120); h.res = 30; fire(h, 0.1); near(lost(n1), 4 * 7, "Thunderbolt"); near(lost(n2), 0, "Thunderbolt hit two"); if (h.res > 22) throw new Error("mana not spent");
     if (!(n1.stun > 0)) throw new Error("no stun");
     // Walls still stop everything.
     for (const [cls, style] of [["warrior", "focus"], ["ranger", "focus"], ["ranger", "area"], ["mage", "focus"], ["mage", "area"]]) {
       h = hero(cls, { style }); h.res = h.resMax = 30; Room.load(["##########", "#...#....#", "#...#....#", "##########"]); h.x = 56; h.y = 36; const e = dummy(88, 36); fire(h); if (lost(e)) throw new Error(cls + " " + style + " hit through a wall"); }
   }`],
  ["frozen heroes can't be hurt; health drops and the goblin bomb radius; the axe faces the way the dwarf does", `{
     const boot = look => { Game.players = [{ device: "kb1", look, cls: GameData.classOf(look), ready: true }]; setScene(Dungeon); Dungeon.enemies = []; return Dungeon.heroes[0]; };
     let h = boot("knight_m"); h.inv = 0; h.freeze(1); const hp = h.hp, res = h.res;
     h.hurt(3); h.inv = 0; h.reap(); if (h.ignite()) throw new Error("set alight while frozen"); h.burnTicks = 2; h.burnTick = 0.01; h.updateBurn(0.1);
     if (h.hp !== hp || h.res !== res || h.dead) throw new Error("a frozen hero was hurt: " + h.hp + " " + h.res);
     h.burnTicks = 0; h.frozen = 0; h.inv = 0; h.hurt(3); if (h.res + h.hp >= res + hp) throw new Error("thawed heroes should be hurt again");
     if (Math.abs(GameData.healthCrateChance - 1.25 / 11) > 1e-9) throw new Error("health drop chance");
     if (Math.abs(GameData.bomb.blast - GameData.barrel.blast * 0.85) > 0.05 || GameData.barrel.blast !== 34) throw new Error("blast radii");
     const b = new Bomb(100, 100, 100, 100); Dungeon.explosions = []; b.landed = true; b.fuse = 0; b.update(0.1, Dungeon); if (Dungeon.explosions[0].r !== GameData.bomb.blast) throw new Error("bomb radius " + Dungeon.explosions[0].r);
     h = boot("dwarf_m"); const sd = Sprites.draw; let flip; Sprites.draw = (c, n, x, y, o) => { if (n === "weapon_axe") flip = !!(o && o.flip); };
     try { for (const [face, swing] of [[1, 0], [-1, 0], [1, 0.15], [-1, 0.15]]) { h.face = face; h.swing = swing; h.aim = { x: face, y: 0 }; flip = null; h.draw(ctx); if (flip !== (face < 0)) throw new Error("axe flip " + flip + " facing " + face + " swing " + swing); } }
     finally { Sprites.draw = sd; } }`],
  ["mage shop: Faster casting cuts both cooldowns by 15% a time, up to 45%", `{
     Game.players = [{ device: "kb1", look: "wizzard_m", cls: "mage", ready: true }, { device: "kb2", look: "knight_m", cls: "warrior", ready: true }]; setScene(Dungeon); Dungeon.enemies = []; Dungeon.startEnemies = 0;
     const [h, k] = Dungeon.heroes; if (Shop.items(k).some(i => i.key === "cast")) throw new Error("only the mage buys this");
     Shop.open(Dungeon); h.gold = 1000; Dungeon.shop.sel[0] = Shop.items(h).findIndex(i => i.label === "Faster casting");
     for (let i = 0; i < 4; i++) Shop.activate(h, 0, Dungeon.shop); Shop.draw(Dungeon); Dungeon.shop = null;
     const it = Shop.items(h).find(i => i.key === "cast"); if (h.bought.cast !== 3 || !it.disabled || it.off !== "Max" || h.gold !== 1000 - 25 - 45 - 65) throw new Error("bought " + h.bought.cast + ", gold " + h.gold);
     if (Math.abs(h.castMult - 0.55) > 1e-9) throw new Error("castMult " + h.castMult);
     const get = Input.get; let now = { skillPressed: true }; Input.get = () => now;
     try { h.update(1 / 60, Dungeon); if (Math.abs(h.abilityCd - h.ability().cooldown * 0.55) > 0.001) throw new Error("ability cooldown " + h.abilityCd);
       h.charge = 1; h.res = 30; now = {}; h.updateCharge(1 / 60, now, false, Dungeon); if (Math.abs(h.powerCd - GameData.power.cooldown * 0.55) > 0.001) throw new Error("power cooldown " + h.powerCd); }
     finally { Input.get = get; } }`],
  ["screen shake and flash never carry into the next screen", `{
     const boot = () => { Game.players = [{ device: "kb1", look: "knight_m", cls: "warrior", ready: true }]; setScene(Dungeon); const d = Dungeon; d.addShake("barrel"); d.flash = 1; d.nudge = { x: 0, y: 0, t: 0 }; return d; };
     const calm = what => { if (Dungeon.shakeAmp || Dungeon.flash || Dungeon.nudge) throw new Error("camera effects carried into " + what); };
     let d = boot(); d.finishLevel(); calm("the shop"); d.shop = null;
     d = boot(); d.level = GameData.upgrade.every; d.finishLevel(); calm("the upgrade screen"); d.upgrade = null;
     d = boot(); d.heroes[0].dead = true; d.update(1 / 60); calm("game over");
     for (const s of [Lobby, GameOver, Dungeon]) { d = boot(); setScene(s); calm("another scene"); } }`],
  ["no menu or HUD text reads undefined or NaN, for any class, style or strength", `{
     const bad = [], ft = ctx.fillText; ctx.fillText = s => { if (/undefined|NaN|null/.test(String(s))) bad.push(String(s)); };
     try { for (const look of ["knight_m", "elf_m", "wizzard_m", "dwarf_m", "lizard_m"]) {
       Game.players = []; setScene(Lobby); Lobby.join("kb1"); Object.assign(Game.players[0], { look, cls: GameData.classOf(look) }); Lobby.draw();
       setScene(Dungeon); const h = Dungeon.heroes[0];
       for (const style of [null, "area", "focus"]) for (const key of ["dmg", "cheap"]) { h.up = { dmg: 0, cheap: 0, style }; h.up[key] = 2;
         Dungeon.draw(); Upgrade.open(Dungeon); Upgrade.draw(Dungeon); Dungeon.upgrade = null; Shop.open(Dungeon); Shop.draw(Dungeon); Dungeon.shop = null; }
     } Controls.drawPower(0, 0); } finally { ctx.fillText = ft; }
     if (bad.length) throw new Error(bad.join(" | ")); Game.players = []; }`],
  ["a biting lizard shrugs off enemy bites and touches, but not shots, blasts, traps or the phantom", `{
     const boot = look => { Game.players = [{ device: "kb1", look, cls: GameData.classOf(look), ready: true }]; setScene(Dungeon); Dungeon.enemies = []; const h = Dungeon.heroes[0]; h.hp = h.maxHp = 20; h.inv = 0; return h; };
     for (const busy of ["swing", "spin"]) {
       let h = boot("lizard_m"); h[busy] = 0.1; const g = new Enemy("goblin", h.x + 6, h.y); g.attackCd = 0; Dungeon.enemies = [g]; const los = Dungeon.lineOfSight; Dungeon.lineOfSight = () => true;
       try { for (let i = 0; i < 4; i++) g.update(1 / 60, Dungeon); } finally { Dungeon.lineOfSight = los; }
       h.hurt(2); if (h.hp !== 20 || h.inv) throw new Error("bitten while biting (" + busy + ") " + h.hp);
       for (const from of ["shot", "blast", "trap"]) { h.inv = 0; h.hurt(1, from); } if (h.hp !== 17) throw new Error("shots and blasts should still hurt: " + h.hp);
       h.reap(); if (!h.dead) throw new Error("the phantom should still kill"); }
     let h = boot("lizard_m"); h.hurt(2); if (h.hp !== 18) throw new Error("a lizard not biting can be bitten");
     h = boot("knight_m"); h.swing = 0.1; h.res = 0; h.hurt(2); if (h.hp !== 18) throw new Error("only the lizard is protected"); }`],
  ["end-of-game stats: gold, damage, healing received and given, kills, party totals; synced", `{
     const boot = () => { Game.players = [["kb1", "knight_m"], ["kb2", "wizzard_m"]].map(([device, look]) => ({ device, look, cls: GameData.classOf(look), ready: true })); setScene(Dungeon); Dungeon.enemies = []; Dungeon.startEnemies = 0; return Dungeon.heroes; };
     const [k, m] = boot(); const g = Dungeon.makeEnemy("goblin", 100, 100); g.hp = 4;
     Dungeon.hurtEnemy(g, 3, 90, 100, "melee", false, k); Dungeon.hurtEnemy(g, 30, 90, 100, "melee", false, k);
     if (k.stats.damage !== 4 || k.stats.kills !== 1) throw new Error("damage/kills " + JSON.stringify(k.stats));
     // A real swing, a fireball and a barrel are credited too.
     const dum = (x, y) => { const e = Dungeon.makeEnemy("goblin", x, y); e.hp = 50; e.update = () => {}; Dungeon.enemies = [e]; return e; };
     let e = dum(k.x + 14, k.y); k.aim = { x: 1, y: 0 }; k.stickAim = true; Dungeon.attacks.length = 0; k.attack(Dungeon); Dungeon.resolveHits(); if (!(k.stats.damage > 4)) throw new Error("sword not credited");
     e = dum(m.x + 14, m.y); m.aim = { x: 1, y: 0 }; m.stickAim = true; m.attack(Dungeon); for (let i = 0; i < 20; i++) Dungeon.update(1 / 60); if (!(m.stats.damage > 0)) throw new Error("fireball not credited");
     Dungeon.explosions = []; const bar = Dungeon.makeBlocker("barrel", 3, 3); e = dum(bar.cx + 12, bar.cy + 4); e.floats = true; const d0 = k.stats.damage; Dungeon.hitBlocker(bar, k); for (let i = 0; i < 30; i++) Dungeon.update(1 / 60); if (!(k.stats.damage > d0)) throw new Error("barrel not credited");
     k.hp = 1; k.heal(3, m); k.heal(99); if (k.stats.healed !== k.maxHp - 1 || m.stats.given !== 3) throw new Error("healing " + k.stats.healed + " " + m.stats.given);
     const p = new Pickup("gold", m.x, m.y, 12); p.pop = 0; p.update(1 / 60, Dungeon); if (m.stats.gold + k.stats.gold !== 12) throw new Error("gold");
     setScene(GameOver); GameOver.go("stats"); const s = JSON.parse(JSON.stringify(NetState.snapshot()));
     if (!s.over.stats || s.over.stats.length !== 2 || s.over.stats[1].given !== 3) throw new Error("stats not synced " + JSON.stringify(s.over));
     const texts = [], ft = ctx.fillText; ctx.fillText = t => texts.push(String(t)); GameOver.draw(); ctx.fillText = ft;
     for (const w of ["P1", "P2", "PARTY", "Gold collected", "Damage dealt", "Healing received (hearts)", "Healing given (hearts)", "Kills", "1.5"]) if (!texts.includes(w)) throw new Error("stats screen lacks " + w);
     const [k2] = boot(); if (k2.stats.damage || k2.stats.gold) throw new Error("stats should be per game"); }`],
  ["tornado trap: a twister crosses the map over walls, throws without damage, spares bosses and the phantom; placed from level 5; synced", `{
     Game.players = [{ device: "kb1", look: "knight_m", cls: "warrior", ready: true }, { device: "kb2", look: "elf_m", cls: "ranger", ready: true }]; setScene(Dungeon);
     Levels[998] = { torches: "none", map: ["############", "#U.........#", "#..%.......#", "#....#.....#", "#..........#", "############"] };
     Dungeon.level = 997; Dungeon.nextLevel(); delete Levels[998]; Dungeon.enemies = []; Dungeon.startEnemies = 0; Dungeon.stairs = null;
     const [h, o] = Dungeon.heroes, p = Traps.list().find(t => t.kind === "tornado"); if (!p) throw new Error("% did not make a tornado trap");
     o.x = 24; o.y = 76; h.x = p.x; h.y = p.y + 3; h.inv = 0; const hp = h.hp + h.res;
     const rnd = Math.random; Math.random = () => 0; try { Dungeon.update(1 / 60); } finally { Math.random = rnd; }
     if (p.twisters.length !== 1 || !h.air || !(p.cd > 5.9)) throw new Error("no tornado / not thrown " + p.twisters.length + " " + !!h.air);
     for (let i = 0; i < 80; i++) { Dungeon.update(1 / 60); Dungeon.draw(); } if (h.hp + h.res !== hp) throw new Error("the tornado did damage");
     const w = p.twisters[0]; if (!w || Math.abs(Math.hypot(w.vx, w.vy) - GameData.classes.warrior.speed) > 0.01 || w.vy !== 0) throw new Error("not a straight line at walking speed");
     // Over walls and off the map.
     for (let i = 0; i < 200; i++) Dungeon.update(1 / 60); if (p.twisters.length) throw new Error("still on the map at " + p.twisters[0].x);
     // Bosses, the phantom and dug-in things are immune; ordinary enemies and wraiths are not.
     const mk = type => { const e = Dungeon.makeEnemy(type, 0, 0); e.update = () => {}; return e; };
     const boss = mk("ogre"); boss.boss = true; const list = [mk("goblin"), mk("wraith"), boss, mk("phantom"), mk("egg_sac")];
     p.cd = 6; h.x = o.x = 24; Dungeon.enemies = list; for (const e of list) { e.x = 130; e.y = 60; } p.twisters = [{ x: 130, y: 60, vx: 0, vy: 0, t: 0, howl: 0, done: new WeakSet() }]; Traps.update(1 / 60, Dungeon);
     if (list.map(e => e.air ? 1 : 0).join("") !== "11000") throw new Error("thrown: " + list.map(e => e.air ? 1 : 0).join(""));
     // Not through a wall: a twister inside one leaves a hero beside it alone.
     h.air = null; h.x = 96; h.y = 56; Dungeon.enemies = []; p.twisters = [{ x: 87, y: 56, vx: 0, vy: 0, t: 0, howl: 0, done: new WeakSet() }]; Traps.update(1 / 60, Dungeon); if (h.air) throw new Error("reached through a wall");
     p.twisters = [{ x: 50, y: 60, vx: 70, vy: 0, t: 0, howl: 0, done: new WeakSet() }]; const snap = JSON.parse(JSON.stringify(NetState.snapshot())); p.twisters = []; NetState.applyWorld(snap, d => d);
     const g = Traps.list().find(t => t.kind === "tornado"); if (g.twisters.length !== 1 || g.twisters[0].x !== 50) throw new Error("not synced"); Traps.tick(0.1); if (Math.abs(g.twisters[0].x - 57) > 0.01) throw new Error("guest does not carry it on"); NetState.clear();
     const G = GameData.tornado, seen = [];
     for (const lv of [4, 5, 6, 7, 8, 9]) { Game.players = Game.players.slice(0, 1); setScene(Dungeon); Dungeon.level = lv - 1; Dungeon.nextLevel(); const n = Traps.list().filter(t => t.kind === "tornado").length; if (lv < G.from ? n : n < G.count[0] || n > G.count[1]) throw new Error(n + " tornado tiles on level " + lv); seen.push(n); } }`],
  ["save module: one place for saved data, export and import move it to another device", `{
     const store = {}; this.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
     Save.save("depths.detail.v1", "low"); if (store["depths.detail.v1"] !== "low" || Save.load("depths.detail.v1") !== "low") throw new Error("browser saves should use localStorage");
     Net.remember("192.168.0.10:8097"); Scores.submit({ names: ["AAA"], score: 5000, level: 4, date: "2026-12-01" });
     const file = Save.exportText(), d = JSON.parse(file); if (d.game !== "the-depths" || !d.data["depths.scores.v1"] || d.data["depths.scores.v1.bak"]) throw new Error("export " + file);
     for (const k in store) delete store[k];
     Scores.submit({ names: ["BBB"], score: 7000, level: 6, date: "2026-12-02" }); Perf.mode = "high"; Perf.save();
     Save.importText(file); Save.importText(file);                       // twice: no repeats
     if (Scores.load().map(e => e.names[0]).join() !== "BBB,AAA") throw new Error("scores not merged " + JSON.stringify(Scores.load()));
     if (Perf.mode !== "low" || Net.recent().length !== 1) throw new Error("settings / hosts not imported");
     for (const bad of ["", "{", "[1]", '{"game":"other","data":{}}', null]) { let threw = false; try { Save.importText(bad); } catch (e) { threw = true; } if (!threw) throw new Error("accepted " + bad); }
     Save.save("depths.detail.v1", null); if ("depths.detail.v1" in store) throw new Error("remove");
     Controls.open("kb1"); Controls.tab = Controls.TABS.findIndex(t => t.kind === "data"); if (Controls.rows().join() !== "export,import") throw new Error("no save data tab"); Controls.draw(); Controls.close(); Controls.tab = 0;
     Perf.mode = "auto"; this.localStorage = undefined; }`],
  ["continue a run: saved at each level start, offered in the lobby, restored, removed when the run ends", `{
     const store = {}; this.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
     const players = () => [["kb1", "dwarf_f"], ["kb2", "wizzard_m"]].map(([device, look]) => ({ device, look, cls: GameData.classOf(look), ready: true }));
     setScene(Lobby); if (RunSave.read() || Lobby.canContinue()) throw new Error("nothing to continue yet");
     Game.players = players(); setScene(Dungeon); if (!RunSave.read() || RunSave.read().level !== 1) throw new Error("not saved at level 1");
     let [a, b] = Dungeon.heroes; a.gold = 77; a.hp = 3; a.maxHp = 13; a.up.dmg = 2; a.up.style = "focus"; b.bought.cast = 2; b.stats.kills = 9; Dungeon.run = { kills: 12, gold: 90, bosses: 1 };
     Dungeon.nextLevel(); const score = Dungeon.score(); setScene(Lobby);                  // quit: the run stays
     if (!Lobby.canContinue() || Lobby.saved.level !== 2) throw new Error("continue not offered");
     Lobby.join("kb2"); Lobby.toggleContinue(); Lobby.join("kb1"); const [p, q] = Game.players;
     if (p.saved !== 0 || p.look !== "dwarf_f" || q.saved !== 1 || q.look !== "wizzard_m") throw new Error("saved heroes not handed out " + JSON.stringify(Game.players));
     Lobby.turn(p, 1); if (p.saved !== 0) throw new Error("took someone else's hero"); Lobby.draw();
     Game.players = [q, p]; Game.players.forEach(x => x.ready = true); Lobby.countdown = 0.001; const get = Input.get; Input.get = () => ({}); try { Lobby.update(0.1); } finally { Input.get = get; }
     if (Game.scene !== Dungeon || Dungeon.level !== 2 || Dungeon.score() !== score) throw new Error("not continued: level " + Dungeon.level);
     [b, a] = Dungeon.heroes;
     if (a.gold !== 77 || a.hp !== 3 || a.maxHp !== 13 || a.up.dmg !== 2 || a.up.style !== "focus" || b.bought.cast !== 2 || b.stats.kills !== 9 || a.p.cls !== "berserker") throw new Error("heroes not restored");
     // Network games and shortcuts neither save nor delete.
     const kept = store[RunSave.KEY], act = NetHost.active; NetHost.active = true; try { Game.players = players(); setScene(Dungeon); Dungeon.nextLevel(); } finally { NetHost.active = act; }
     this.location = { search: "?level=9" }; Game.players = players(); setScene(Dungeon); this.location = undefined;
     if (store[RunSave.KEY] !== kept) throw new Error("a network or ?level= game touched the saved run");
     // Party wiped out: gone.
     Game.players = players(); setScene(Dungeon); Dungeon.heroes.forEach(h => h.dead = true); Dungeon.update(1 / 60); if (RunSave.read()) throw new Error("a finished run can be continued");
     store[RunSave.KEY] = "{junk"; if (RunSave.read()) throw new Error("junk read"); setScene(Lobby); this.localStorage = undefined; }`],
  ["play 10 levels", `for (let n = 0; n < 10; n++) { Dungeon.nextLevel(); for (let i = 0; i < 60; i++) { Dungeon.update(1 / 60); Dungeon.draw(); } }`],
  ["charged attacks: tap attacks at once, hold charges 1 s (no hold-to-repeat), early release does nothing, full release fires, 2 s lockout", `{
     const ROWS = ["####################################"]; for (let r = 1; r < 11; r++) ROWS.push("#" + (r === 8 ? "..U" : "...") + ".".repeat(31) + "#"); ROWS.push("####################################");
     for (const r of [2, 3, 4]) ROWS[r] = ROWS[r].slice(0, 5) + "#" + ROWS[r].slice(6);
     globalThis.__arena = (cls, pos) => { Levels[998] = { torches: "none", map: ROWS }; Game.players = [{ device: "kb1", look: "elf_m", cls, ready: true }]; setScene(Dungeon);
       Dungeon.level = 997; Dungeon.nextLevel(); delete Levels[998]; Dungeon.enemies = []; Dungeon.startEnemies = 0; Dungeon.pickups = []; Dungeon.projectiles = []; Dungeon.effects = [];
       const h = Dungeon.heroes[0]; h.x = pos ? pos[0] : 150; h.y = pos ? pos[1] : 140; h.aim = { x: 1, y: 0 }; h.face = 1; h.hp = h.maxHp = 50; return h; };
     globalThis.__frames = s => { for (let i = 0, n = Math.round(s * 60); i < n; i++) { Input.update(); Dungeon.update(1 / 60); } };
     globalThis.__dummy = (type, x, y, hp) => { const e = Dungeon.makeEnemy(type, x, y); e.hp = e.maxHp = hp || 100; e.update = () => {}; Dungeon.enemies.push(e); return e; };
     globalThis.__heard = fn => { const heard = [], sp = Sound.play; Sound.play = (n, p, v) => { heard.push(n); return sp(n, p, v); }; try { fn(); } finally { Sound.play = sp; } return heard; };
     const near = (a, b, e, what) => { if (Math.abs(a - b) > e) throw new Error(what + ": " + a + ", expected about " + b); };
     const h = __arena("ranger");
     if (GameData.power.holdDelay !== 0.25 || GameData.power.chargeTime !== 1 || GameData.power.cooldown !== 2 || GameData.power.moveMul !== 0.5) throw new Error("power settings changed");
     // A press fires a normal arrow at once; holding does not repeat it.
     Input.keyDown("Space"); __frames(1 / 60); if (Dungeon.projectiles.length !== 1 || Dungeon.projectiles[0].kind !== "arrow") throw new Error("pressing attack did not fire a normal arrow at once");
     __frames(0.2); if (Dungeon.projectiles.filter(p => p.kind === "arrow").length !== 1 || h.res !== 5) throw new Error("holding attack repeated the normal attack (arrows left " + h.res + ")");
     if (h.charge > 0) throw new Error("charging started before 0.25 s");
     // Charging: starts after 0.25 s, fills over 1 s, hum rises in pitch, a ping at full.
     let heard = __heard(() => __frames(0.3)); if (!(h.charge > 0 && h.charge < 0.3)) throw new Error("charge after 0.5 s of holding: " + h.charge);
     heard = heard.concat(__heard(() => __frames(0.35))); near(h.charge, 0.67, 0.12, "charge after 0.85 s");
     if (!/hum[0-3]/.test(heard.join())) throw new Error("no rising hum while charging: " + heard);
     if (heard.includes("chargeReady")) throw new Error("ready ping before the bar was full");
     heard = __heard(() => __frames(0.5)); if (h.charge !== 1) throw new Error("bar not full after 1.35 s of holding: " + h.charge);
     if (heard.filter(n => n === "chargeReady").length !== 1) throw new Error("expected one ready ping, heard " + heard.filter(n => n === "chargeReady").length);
     const humIdx = n => +n.slice(3); if (heard.filter(n => /^hum/.test(n)).some((n, i, a) => i && humIdx(n) < humIdx(a[i - 1]))) throw new Error("hum fell in pitch");
     // The bar is drawn above the hero in the player color, pulsing when full.
     { const rects = []; ctx.fillRect = (x, y, w, hh) => rects.push([x, y, w, hh, ctx.fillStyle]); try { Power.drawCharge(ctx, h, 0.1); } finally { delete ctx.fillRect; }
       if (!rects.some(r => r[2] === 24 && r[4] === GameData.playerColors[0])) throw new Error("the charge bar is not drawn in the player color"); }
     // Release when full: Fire Arrow.
     Input.keyUp("Space"); const before = h.res; __frames(1 / 60);
     const fire = Dungeon.projectiles.find(p => p.kind === "fire"); if (!fire) throw new Error("releasing a full bar did not fire the Fire Arrow");
     if (h.res !== before - 1) throw new Error("Fire Arrow should cost 1 arrow (" + before + " -> " + h.res + ")"); if (h.charge !== 0) throw new Error("charge not cleared");
     near(h.powerCd, 2, 0.1, "power cooldown");
     // 2 s lockout: holding again does not charge until it is over.
     Dungeon.projectiles = []; Input.keyDown("Space"); __frames(1.5); if (h.charge > 0) throw new Error("charged during the 2 s lockout");
     if (Power.usable(h)) throw new Error("the HUD icon says usable during the lockout");
     __frames(0.7); if (!(h.charge > 0)) throw new Error("could not charge after the lockout"); Input.keyUp("Space"); __frames(0.1);
     // Early release: nothing extra, nothing spent.
     h.powerCd = 0; h.cd = 0; h.res = 6; Dungeon.projectiles = []; Input.keyDown("Space"); __frames(1 / 60); Dungeon.projectiles = []; __frames(0.8); const mid = h.charge; if (!(mid > 0.3 && mid < 1)) throw new Error("expected a half charge, got " + mid);
     Input.keyUp("Space"); __frames(0.1); if (Dungeon.projectiles.some(p => p.kind === "fire") || h.powerCd > 0 || h.res !== 5) throw new Error("an early release fired or cost something (res " + h.res + ")");
     Input.keyUp("Space");
   }`],
  ["charging: half speed; hits don't cancel it, freezing / stuns / swallowing / trap doors do (hold has to be released first)", `{
     const h = __arena("warrior"); h.powerCd = 0;
     const dist = hold => { h.x = 150; h.y = 140; if (hold) Input.keyDown("Space"); Input.keyDown("KeyD"); __frames(hold ? 0.5 : 0.0); const x0 = h.x; __frames(0.4); Input.keyUp("KeyD"); Input.keyUp("Space"); __frames(0.05); return h.x - x0; };
     const free = dist(false), charging = dist(true); if (!(charging > 0 && Math.abs(charging / free - 0.5) < 0.12)) throw new Error("charging speed should be half (" + charging.toFixed(1) + " vs " + free.toFixed(1) + ")");
     __frames(0.5); h.powerCd = 0;
     const charged = () => { Input.keyDown("Space"); __frames(0.7); if (!(h.charge > 0)) throw new Error("could not start charging"); };
     const holdOn = what => { __frames(1.2); if (h.charge > 0) throw new Error(what + ": charging came back while the button was still held"); Input.keyUp("Space"); __frames(0.05); h.powerCd = 0; };
     charged(); h.inv = 0; const hp = h.hp; h.res = 0; h.hurt(1); if (h.hp !== hp - 1 || !(h.charge > 0)) throw new Error("an ordinary hit cancelled the charge (or did no damage)"); Input.keyUp("Space"); __frames(0.05); h.powerCd = 0;
     charged(); h.fall = { t: 0, door: { x: h.x, y: h.y } }; h.updateCharge(1 / 60, { attack: true }, true, Dungeon); if (h.charge > 0) throw new Error("falling through a trap door did not cancel the charge"); h.fall = null; holdOn("trap door");
     charged(); h.frozen = 0; h.freeze(1); if (h.charge > 0) throw new Error("freezing did not cancel the charge"); h.frozen = 0; holdOn("freeze");
     charged(); h.dizzy = 0.5; __frames(0.05); if (h.charge > 0) throw new Error("a stun (dizzy) did not cancel the charge"); h.dizzy = 0; holdOn("stun");
     charged(); h.swallowed = {}; __frames(0.05); if (h.charge > 0) throw new Error("being swallowed did not cancel the charge"); h.swallowed = null; holdOn("swallowed");
     // After a cancel the next hold charges again.
     h.powerCd = 0; charged(); Input.keyUp("Space"); __frames(0.05);
   }`],
  ["Fire Arrow: pierces 3 enemies for double damage, sets them on fire (1/s for 3 s), flames drawn, lights the dark, sets off barrels and bombs, breaks crates", `{
     const h = __arena("ranger"), fire = () => { h.powerCd = 0; h.cd = 0; h.res = 6; h.aim = { x: 1, y: 0 }; Dungeon.projectiles = []; h.cd = 99; Input.keyDown("Space"); __frames(1.4); Input.keyUp("Space"); __frames(1 / 60); };
     const row = [0, 1, 2, 3].map(i => __dummy("goblin", 190 + i * 25, 140)); fire();
     const arrow = Dungeon.projectiles.find(p => p.kind === "fire"); if (!arrow) throw new Error("no fire arrow");
     // It lights up the dark as it flies.
     Dungeon.draw(); if (!Dungeon.lightCircles().some(c => Math.hypot(c.x - arrow.x, c.y - arrow.y) < 1)) throw new Error("the fire arrow gives no light");
     const lit = []; const la = Lighting.add; Lighting.add = (x, y, r, w, i) => { lit.push([x, y]); return la(x, y, r, w, i); }; try { Dungeon.draw(); } finally { Lighting.add = la; } if (!lit.some(l => Math.hypot(l[0] - arrow.x, l[1] - arrow.y) < 1)) throw new Error("the fire arrow does not light the fog of war");
     __frames(0.7);
     const dmg = row.map(e => 100 - e.hp); if (dmg.slice(0, 3).some(d => Math.abs(d - 4) > 0.01) || dmg[3] !== 0) throw new Error("expected 4 damage to the first three only, got " + dmg);
     if (!row.slice(0, 3).every(e => e.burn > 0) || row[3].burn > 0) throw new Error("the first three should burn, the fourth not: " + row.map(e => e.burn));
     if (Dungeon.projectiles.some(p => p.kind === "fire")) throw new Error("the arrow should be gone after 3 enemies");
     // Burning: 1 damage a second for 3 seconds, then it stops. No stun from the burn.
     const flames = []; const df = Power.drawFlames; Power.drawFlames = (c, e, t) => { flames.push(e); return df(c, e, t); }; try { Dungeon.draw(); } finally { Power.drawFlames = df; } if (flames.length !== 3) throw new Error("flames drawn on " + flames.length + " enemies, expected 3");
     const hp0 = row.map(e => e.hp); __frames(1.1); const hp1 = row.map(e => e.hp); if (row.slice(0, 3).some((e, i) => Math.abs(hp0[i] - hp1[i] - 1) > 0.01)) throw new Error("burn should do 1 damage in the first second: " + hp0 + " -> " + hp1);
     row[0].stun = 0; __frames(1 / 60); if (row[0].stun > 0.05) throw new Error("burning stunned an enemy");
     __frames(3); if (row.slice(0, 3).some(e => Math.abs(e.hp - 93) > 0.01) || row.some(e => e.burn > 0)) throw new Error("burn should total 3 damage and then stop: " + row.map(e => e.hp + "/" + e.burn));
     // Fire kills.
     const w = __dummy("goblin", 190, 140, 6); h.x = 150; fire(); __frames(5); if (!(w.dying > 0 || w.removed)) throw new Error("a burning goblin with 4 HP left should have burned to death (hp " + w.hp + ")");
     // Wraiths take half from the arrow and the fire; walls still stop it.
     Dungeon.enemies = []; const wr = __dummy("wraith", 190, 140, 20); fire(); __frames(0.5); near2(20 - wr.hp, 2, "wraith arrow damage");
     function near2(a, b, what) { if (Math.abs(a - b) > 0.01) throw new Error(what + ": " + a + ", expected " + b); }
     Dungeon.enemies = []; const behind = __dummy("goblin", 110, 60); const hh = __arena("ranger", [70, 60]); const b2 = __dummy("goblin", 110, 60); fire(); __frames(1); if (b2.hp !== 100 || b2.burn > 0) throw new Error("the fire arrow reached an enemy behind a wall");
     // Barrels blow, crates break, bombs go off.
     const h3 = __arena("ranger"); const barrel = Dungeon.makeBlocker("barrel", 12, 8); const crate = Dungeon.makeBlocker("crate", 14, 8);
     h3.aim = { x: 1, y: 0 }; h3.cd = 99; Input.keyDown("Space"); __frames(1.4); Input.keyUp("Space"); __frames(0.8); if (Room.blockerList("barrel").length) throw new Error("the fire arrow did not set off the barrel");
     const h4 = __arena("ranger"); Dungeon.makeBlocker("crate", 12, 8); h4.cd = 99; Input.keyDown("Space"); __frames(1.4); Input.keyUp("Space"); __frames(0.5); if (Room.blockerList("crate").length) throw new Error("the fire arrow did not break the crate");
     const h5 = __arena("ranger"); const bomb = new Bomb(200, 140, 200, 140); bomb.landed = true; bomb.h = 0; bomb.fuse = 1; Dungeon.bombs.push(bomb); h5.cd = 99; Input.keyDown("Space"); __frames(1.4); Input.keyUp("Space"); __frames(0.3);
     if (bomb.fuse > 0.2 && !bomb.removed) throw new Error("the fire arrow did not set off the bomb (fuse " + bomb.fuse + ")");
   }`],
  ["Lightning Storm: 20 mana, bolts on up to 6 enemies within 70 px (line of sight), 2x fireball damage, 0.5 s stun, flash, thunder, light", `{
     const h = __arena("mage"); h.res = 5; Input.keyDown("Space"); __frames(0.02); h.res = 5; __frames(1.5); if (h.charge > 0) throw new Error("the mage charged without 20 mana"); if (Power.usable(h)) throw new Error("icon says usable without mana"); Input.keyUp("Space"); __frames(0.05);
     h.res = 30; h.cd = 99; h.powerCd = 0; const ring = [];
     for (let i = 0; i < 8; i++) { const a = i * 0.8, d = 20 + i * 5; ring.push(__dummy("goblin", 150 + Math.cos(a) * d, 140 + Math.sin(a) * d)); }
     const far = __dummy("goblin", 150, 140 + 90);
     for (const e of ring) e.x = Math.round(e.x); const hearing = __heard(() => { h.cd = 99; Input.keyDown("Space"); __frames(0.02); h.res = 30; __frames(1.3); Input.keyUp("Space"); __frames(1 / 60); });
     const hit = ring.filter(e => e.hp < 100); if (hit.length !== 6) throw new Error(hit.length + " enemies struck, expected 6 of 8 in range");
     if (ring.slice(0, 6).some(e => Math.abs(100 - e.hp - 8) > 0.01)) throw new Error("bolt damage should be 8 (2x the fireball): " + ring.map(e => e.hp));
     if (ring.slice(6).some(e => e.hp < 100) || far.hp < 100) throw new Error("enemies past the 6 closest, or out of range, were struck");
     if (hit.some(e => e.stun < 0.45)) throw new Error("bolts should stun for 0.5 s: " + hit.map(e => e.stun.toFixed(2)));
     if (Dungeon.effects.filter(f => f instanceof Bolt).length !== 6) throw new Error("expected 6 bolt effects, got " + Dungeon.effects.filter(f => f instanceof Bolt).length);
     if (!(Dungeon.flash > 0.5)) throw new Error("no screen flash"); if (!hearing.includes("thunder") || !hearing.includes("crackle")) throw new Error("no thunder / crackle: " + hearing);
     if (Math.abs(h.res - (30 - 20)) > 2) throw new Error("Lightning Storm should cost 20 mana (mana now " + h.res + ")");
     // Bolts are drawn, and give a burst of light.
     const lit = []; const la = Lighting.add; Lighting.add = (x, y, r, w, i) => { lit.push(r); return la(x, y, r, w, i); }; try { Dungeon.draw(); } finally { Lighting.add = la; } if (!lit.some(r => r > 60)) throw new Error("bolts give no burst of light");
     const lines = []; const ln = ctx.lineTo; ctx.lineTo = (x, y) => lines.push([x, y]); try { Dungeon.draw(); } finally { delete ctx.lineTo; } if (lines.length < 20) throw new Error("jagged bolts not drawn");
     __frames(1); if (Dungeon.effects.some(f => f instanceof Bolt) || Dungeon.flash > 0) throw new Error("bolts / flash did not fade");
     // Full damage on the wraith (it floats through walls, but is still struck when in sight).
     { Dungeon.enemies = []; const wr = __dummy("wraith", 180, 140, 20); h.cd = 99; h.res = 30; h.powerCd = 0; Input.keyDown("Space"); __frames(0.02); h.res = 30; __frames(1.3); Input.keyUp("Space"); __frames(1 / 60);
       if (Math.abs(20 - wr.hp - 8) > 0.01) throw new Error("wraith should take the full 8 from lightning, took " + (20 - wr.hp)); }
     // Line of sight: a wall between the mage and an enemy shields it.
     const h2 = __arena("mage", [70, 60]); h2.res = 30; h2.cd = 99; const shield = __dummy("goblin", 110, 60); Input.keyDown("Space"); __frames(0.02); h2.res = 30; __frames(1.3); Input.keyUp("Space"); __frames(1 / 60); if (shield.hp !== 100) throw new Error("lightning struck an enemy behind a wall");
   }`],
  ["Whirlwind: free, two spins in 0.5 s hit everything within 30 px for 2x sword damage with knockback; slow movement while spinning", `{
     const h = __arena("warrior"); h.cd = 0; h.powerCd = 0; const res0 = h.res;
     const a = __dummy("goblin", 150 + 14, 140), b = __dummy("goblin", 150, 140 + 26), c = __dummy("goblin", 150 - 44, 140), wr = __dummy("wraith", 150 + 20, 140 - 10, 20);
     const sounds = __heard(() => { h.cd = 99; Input.keyDown("Space"); __frames(0.02); __frames(1.3); Input.keyUp("Space"); __frames(1 / 60); h.__spin = h.spin; __frames(0.6); });
     h.spin = h.__spin; if (!(h.spin > 0.3)) throw new Error("no spin after releasing a full charge"); if (h.res !== res0) throw new Error("Whirlwind should be free");
     __frames(0.6); if (h.spin > 0) throw new Error("the spin did not end after 0.5 s");
     if (Math.abs(100 - a.hp - 12) > 0.01 || Math.abs(100 - b.hp - 12) > 0.01) throw new Error("two spins of 6 (2x sword) should do 12: " + (100 - a.hp) + ", " + (100 - b.hp));
     if (c.hp !== 100) throw new Error("an enemy 44 px away was hit"); if (Math.abs(20 - wr.hp - 6) > 0.01) throw new Error("wraith should take half sword damage twice: " + (20 - wr.hp));
     if (Math.hypot(a.x - 164, a.y - 140) < 3 && Math.hypot(b.x - 150, b.y - 166) < 3) throw new Error("no knockback");
     if (sounds.filter(n => n === "whoosh").length < 2 || !sounds.includes("hit")) throw new Error("whoosh x2 and impact sounds expected: " + sounds);
     // Moving while spinning is slow, and the swing is drawn as a circular trail.
     h.powerCd = 0; h.cd = 99; Dungeon.enemies = []; h.x = 150; Input.keyDown("Space"); __frames(1.4); Input.keyDown("KeyD"); Input.keyUp("Space"); __frames(1 / 60); const x0 = h.x, t0 = h.spin;
     __frames(0.3); const moved = h.x - x0; Input.keyUp("KeyD"); if (!(moved > 3 && moved < 0.3 * 70 * 0.6)) throw new Error("spin movement should be slow: " + moved.toFixed(1) + " px in 0.3 s");
     h.x = 150; h.powerCd = 0; h.cd = 99; Input.keyDown("Space"); __frames(1.4); Input.keyUp("Space"); __frames(0.1); const arcs = []; const el = ctx.ellipse; ctx.ellipse = (...args) => arcs.push(args); try { Dungeon.draw(); } finally { delete ctx.ellipse; } if (arcs.filter(r => r[2] > 20).length < 5) throw new Error("no circular slash trail drawn");
     // The spin works with the wall rule: nothing is hit behind a wall.
     const h2 = __arena("warrior", [70, 60]); h2.powerCd = 0; h2.cd = 99; const behind = __dummy("goblin", 98, 60); Input.keyDown("Space"); __frames(1.4); Input.keyUp("Space"); __frames(0.6); if (behind.hp !== 100) throw new Error("the whirlwind hit an enemy behind a wall");
   }`],
  ["power attacks: HUD icon (grey when unusable), lobby and Controls page text, network snapshot carries charge, burn, flash and bolts", `{
     for (const cls of ["warrior", "ranger", "mage"]) { const h = __arena(cls); h.powerCd = 0; h.res = h.resMax;
       const icons = []; const di = Power.drawIcon; Power.drawIcon = (c, k, x, y, on) => { icons.push([k, on]); return di(c, k, x, y, on); };
       try { Dungeon.draw(); h.powerCd = 1; Dungeon.draw(); if (cls === "mage") { h.powerCd = 0; h.res = 5; Dungeon.draw(); } if (cls === "ranger") { h.powerCd = 0; h.res = 0; Dungeon.draw(); } } finally { Power.drawIcon = di; }
       if (icons[0][0] !== cls || icons[0][1] !== true || icons[1][1] !== false) throw new Error(cls + " icon: bright when ready, grey in cooldown " + JSON.stringify(icons));
       if (cls !== "warrior" && icons[2][1] !== false) throw new Error(cls + " icon not grey without mana / arrows"); }
     Game.players = []; setScene(Lobby); for (const cls of GameData.classOrder) { Game.players = [{ device: "kb1", look: "knight_m", cls, ready: false }]; const texts = []; const ft = ctx.fillText; ctx.fillText = s => texts.push(String(s)); Lobby.draw(); delete ctx.fillText;
       if (!texts.some(s => s === "Hold: " + GameData.power[cls].name)) throw new Error("the lobby panel does not mention the " + cls + " power attack"); }
     Controls.open(); { const texts = []; const ft = ctx.fillText; ctx.fillText = s => texts.push(String(s)); Controls.draw(); delete ctx.fillText;
       if (!texts.some(s => /Power attack: hold Attack/.test(s)) || !texts.some(s => /Whirlwind/.test(s)) || !texts.some(s => /Fire Arrow/.test(s)) || !texts.some(s => /Lightning Storm/.test(s))) throw new Error("the Controls page does not explain the power attacks");
       if (texts.some(s => /hold to repeat/i.test(s))) throw new Error("Controls page still says hold to repeat"); Controls.tab = Controls.TABS.findIndex(t => t.kind === "touch"); const t2 = []; ctx.fillText = s => t2.push(String(s)); Controls.draw(); delete ctx.fillText;
       if (!t2.some(s => /charge a power attack/.test(s)) || t2.some(s => /hold to repeat/i.test(s))) throw new Error("touch tab text"); Controls.close(); Controls.tab = 0; }
     if (/hold to repeat/i.test(__read("README.md")) || /hold to repeat/i.test(__read("js/touch.js"))) throw new Error("docs still mention hold to repeat");
     // Network: the snapshot carries what other screens draw.
     const h = __arena("mage"); h.charge = 0.6; h.powerCd = 1.5; const e = __dummy("goblin", 190, 140); e.burn = 2; Dungeon.flash = 0.7; Dungeon.effects.push(new Bolt(190, 141, 12345));
     const s = JSON.parse(JSON.stringify(NetState.snapshot())), sh = s.heroes[0], se = s.enemies[0], sb = s.effects.find(f => f.fx === "bolt");
     if (sh.charge !== 0.6 || sh.powerCd !== 1.5 || se.burn !== 2 || s.world.flash !== 0.7 || !sb || sb.seed !== 12345) throw new Error("snapshot is missing power attack state: " + JSON.stringify([sh.charge, sh.powerCd, se.burn, s.world.flash, sb]));
     const fp = new Projectile("fire", 100, 100, 1, 0, 4); fp.t = 0.3; Dungeon.projectiles = [fp]; const sp = JSON.parse(JSON.stringify(NetState.snapshot())).projectiles[0]; if (sp.kind !== "fire" || sp.t !== 0.3 || !(sp.vx > 100)) throw new Error("fire arrow not in the snapshot");
     h.spin = 0.3; if (NetState.snapshot().heroes[0].spin !== 0.3) throw new Error("spin not in the snapshot");
     delete globalThis.__arena; delete globalThis.__frames; delete globalThis.__dummy; delete globalThis.__heard;
   }`],
];

// Runs sw.js against fakes (async, so it lives outside the vm steps): install caches the core files,
// activate deletes old cache versions, fetch skips range requests and other origins.
async function serviceWorkerStep() {
  const read = f => fs.readFileSync(path.join(ROOT, f), "utf8"), stamp = require("./stamp-sw.js"), core = stamp.files();
     // Run sw.js against fakes: install caches the core files, activate deletes old versions, fetch skips ranges / other origins.
     const listeners = {}, stores = { "depths-old": {}, "other-app": {} }, fetched = [];
     const swEnv = { URL, Request: function (u, o) { this.url = u; this.opts = o; }, Response: function (b, o) { this.body = b; this.status = (o && o.status) || 200; this.ok = this.status < 300; this.clone = () => this; },
       self: { addEventListener: (n, f) => { listeners[n] = f; }, location: { origin: "https://x.test" }, skipWaiting: () => Promise.resolve(), clients: { claim: () => Promise.resolve() } },
       caches: { open: name => Promise.resolve({ add: r => { (stores[name] = stores[name] || {})[r.url] = 1; return Promise.resolve(); }, put: () => Promise.resolve() }),
                 keys: () => Promise.resolve(Object.keys(stores)), delete: k => { delete stores[k]; return Promise.resolve(true); }, match: () => Promise.resolve(undefined) },
       fetch: u => { fetched.push(u); return Promise.resolve({ ok: true, status: 200, clone() { return this; } }); }, setTimeout, clearTimeout, console };
     vm.createContext(swEnv); vm.runInContext(read("sw.js"), swEnv, { filename: "sw.js" });
     const wait = []; listeners.install({ waitUntil: p => wait.push(p) }); listeners.activate({ waitUntil: p => wait.push(p) });
     let responded = 0; const fe = (url, method, headers) => listeners.fetch({ request: { url, method: method || "GET", mode: "cors", headers: { has: h => !!(headers && headers[h]) } }, respondWith: () => { responded++; } });
     fe("https://x.test/js/main.js"); fe("https://x.test/music.ogg", "GET", { range: 1 }); fe("https://other.test/a.js"); fe("https://x.test/a.js", "POST");
     if (responded !== 1) throw new Error("sw handled " + responded + " requests; expected only the normal same-origin GET");
     await Promise.all(wait); {
       const cacheName = Object.keys(stores).find(k => k.startsWith("depths-") && k !== "depths-old");
       if (!cacheName || cacheName === "depths-unstamped") throw new Error("cache not named after the stamped VERSION: " + Object.keys(stores));
       if (Object.keys(stores[cacheName]).length !== core.length) throw new Error("install cached " + Object.keys(stores[cacheName]).length + " of " + core.length + " core files");
       if (stores["depths-old"]) throw new Error("the old cache version was not deleted"); if (!stores["other-app"]) throw new Error("another app's cache was deleted");
     }
}

(async () => {
  for (const [label, code] of steps) if (!run(label, code)) process.exit(1);
  try { await serviceWorkerStep(); console.log("OK    service worker: installs the core files, drops old caches, skips range / cross-origin requests"); }
  catch (e) { console.log("FAIL  service worker"); console.log("      " + e.message); process.exit(1); }
  try {
    const os = require("os"), out = fs.mkdtempSync(path.join(os.tmpdir(), "depths-bundle-")), r = require("./bundle.js").build(out);
    const has = f => fs.existsSync(path.join(out, f));
    for (const f of ["index.html", "js/main.js", "sounds/CREDITS.md", "fonts/LilitaOne-Regular.ttf"]) if (!has(f)) throw new Error("bundle is missing " + f);
    for (const f of ["tools", "tasks", "server", "audio", "build.py", "CLAUDE.md", "sw.js", ".git", "js/netconfig.js", "js/netconfig.example.js"]) if (has(f)) throw new Error("bundle contains " + f);
    fs.rmSync(out, { recursive: true, force: true });
    console.log("OK    app bundle: " + r.files + " game files, no tools, tasks, audio/, service worker or net config");
  } catch (e) { console.log("FAIL  app bundle"); console.log("      " + e.message); process.exit(1); }
  const apps = require("child_process").spawnSync(process.execPath, [path.join(__dirname, "test-apps.js")], { stdio: "inherit", timeout: 60000 });
  if (apps.status !== 0) { console.log("FAIL  app tests"); process.exit(1); }
  // The network tests need real sockets, so they run as their own program.
  const net = require("child_process").spawnSync(process.execPath, [path.join(__dirname, "test-net.js")], { stdio: "inherit", timeout: 60000 });
  if (net.status !== 0) { console.log("FAIL  network tests"); process.exit(1); }
  console.log("\nAll checks passed.");
})();
