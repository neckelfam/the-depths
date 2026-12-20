// Dungeon: generated and hand-made levels, hit resolution, bosses, HUD.

// Explosive barrel, drawn in code (bottom-center at x, y). Flashes when lit.
function drawBarrel(ctx, x, y, lit) {
  ctx.fillStyle = "#1c120d"; ctx.fillRect(x - 6, y - 15, 12, 15);
  ctx.fillStyle = lit && Math.floor(performance.now() / 50) % 2 ? "#ffe08a" : "#8a4b2a";
  ctx.fillRect(x - 5, y - 14, 10, 13);
  ctx.fillStyle = "#a85f35"; ctx.fillRect(x - 3, y - 14, 2, 13);
  ctx.fillStyle = "#5a3a22"; ctx.fillRect(x - 4, y - 15, 8, 1);
  ctx.fillStyle = "#55555f"; ctx.fillRect(x - 5, y - 12, 10, 1); ctx.fillRect(x - 5, y - 4, 10, 1);
  ctx.fillStyle = "#d93636"; ctx.fillRect(x - 2, y - 10, 4, 4);
  ctx.fillStyle = "#ffd23f"; ctx.fillRect(x - 1, y - 9, 2, 2);
}

const Dungeon = {
  // Test shortcut: opening the game with ?level=N starts the party on level N (1..maxLevel).
  startLevel() {
    const m = typeof location !== "undefined" && /[?&]level=(\d+)/.exec(location.search || "");
    return m ? Math.max(1, Math.min(GameData.maxLevel, parseInt(m[1], 10))) : 1;
  },

  enter() {
    const saved = Game.resume;                       // "Continue" in the lobby (js/runsave.js)
    Game.resume = null;
    this.level = (saved ? saved.level : this.startLevel()) - 1;
    // Runs started with a test shortcut don't go on the high score board.
    this.shortcut = !saved && (this.level > 0 || (typeof location !== "undefined" && /[?&]upgrades=1/.test(location.search || "")));
    this.run = saved ? Object.assign({}, saved.run) : { kills: 0, gold: 0, bosses: 0 };     // team totals for the score
    this.heroes = Game.players.map((p, i) => new Hero(i, p, 0, 0));
    if (saved) Game.players.forEach((p, i) => { if (saved.heroes[p.saved]) RunSave.restore(this.heroes[i], saved.heroes[p.saved]); });
    this.keepRun = !this.shortcut && !NetHost.active && !Game.players.some(p => Input.isRemote(p.device));
    this.shop = null; this.upgrade = null;
    Pause.reset();
    this.nextLevel();
  },

  // Breadth-first search over walkable tiles. Returns distance grid (-1 = unreachable).
  reach(rows, sx, sy) {
    const h = rows.length, w = rows[0].length;
    const dist = Array.from({ length: h }, () => new Int32Array(w).fill(-1));
    const q = [[sx, sy]]; dist[sy][sx] = 0;
    for (let i = 0; i < q.length; i++) {
      const [x, y] = q[i];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (ny < 0 || ny >= h || nx < 0 || nx >= w) continue;
        if (dist[ny][nx] >= 0 || "#C".includes(rows[ny][nx])) continue;
        dist[ny][nx] = dist[y][x] + 1;
        q.push([nx, ny]);
      }
    }
    return dist;
  },

  nextLevel() {
    this.level++;
    if (this.level > 1) Sound.play("descend");
    this.exitMode = "any"; this.boss = null; this.levelName = ""; this.beltStrips = [];
    const custom = typeof Levels !== "undefined" ? Levels[this.level] : null;
    if (custom) { this.loadCustom(custom); return; }
    let lvl = null;
    if (typeof LevelGen !== "undefined") {
      try { lvl = LevelGen.generate(48, 32, this.level); }
      catch (e) { console.error("LevelGen failed, using test room:", e); }
    }
    if (!lvl) lvl = { rows: GameData.testRoom, start: { x: 15, y: 9 }, stairs: null, spawns: GameData.testSpawns };

    // Clean up the map: guarantee a reachable exit and reachable spawns.
    let rows = lvl.rows.map(r => r.replace(/[SU]/g, "."));
    const st = lvl.start, dist = this.reach(rows, st.x, st.y);
    // Exit stairs: reachable and at least half the map away from the start.
    const minAway = Math.max(rows.length, rows[0].length) / 2;
    const okExit = p => p && dist[p.y] && dist[p.y][p.x] > 0 && Math.hypot(p.x - st.x, p.y - st.y) >= minAway;
    let ex = okExit(lvl.stairs) ? lvl.stairs : null;
    if (!ex) {
      const far = [];
      let best = 0, farthest = null;
      dist.forEach((row, y) => row.forEach((d, x) => {
        if (d <= 0) return;
        const away = Math.hypot(x - st.x, y - st.y);
        if (away > best) { best = away; farthest = { x, y }; }
        const roomy = [-1, 0, 1].every(dy => [-1, 0, 1].every(dx => rows[y + dy] && rows[y + dy][x + dx] === "."));
        if (away >= minAway && roomy) far.push({ x, y });
      }));
      ex = far.length ? far[Math.floor(Math.random() * far.length)] : farthest;
    }
    const put = (x, y, ch) => { rows[y] = rows[y].slice(0, x) + ch + rows[y].slice(x + 1); };
    put(st.x, st.y, "U");
    if (ex) put(ex.x, ex.y, "S");
    const spawns = (lvl.spawns || []).filter(sp =>
      dist[sp.y] && dist[sp.y][sp.x] > 6 && !(ex && sp.x === ex.x && sp.y === ex.y));

    this.trapTiles = new Set();                       // floor the timed traps sweep: nothing else goes there
    this.placeTraps(rows, dist, st, ex, spawns);
    this.placeHazards(rows, dist, st, ex);
    this.placeTornadoes(rows, dist, st, ex, spawns);
    this.placeBelts(rows, dist, st, ex);
    const vault = this.placeVault(rows, dist, st, ex);
    Room.load(rows);
    Lighting.reset(Room.width(), Room.height());
    this.stairs = ex ? { x: ex.x * 16 + 8, y: ex.y * 16 + 12, c: ex.x, r: ex.y } : null;
    if (vault) Room.addDoor(vault.door.c, vault.door.r, vault.door.side, true);
    this.placeDoors(st, ex);
    this.placeCrates(rows, dist, st, ex, spawns);
    if (vault) this.makeBlocker("chest", vault.chest.x, vault.chest.y).vault = true;

    this.resetLevelState(st);
    this.enemies = typeof Enemy === "undefined" ? [] : spawns.map(sp => this.spawnEnemy(sp.x * 16 + 8, sp.y * 16 + 14));
    this.placeEggs(rows, dist, st, ex);
    this.startEnemies = this.foes().length;
    this.placePhantom(rows, st);
    Sound.level({ boss: !!this.boss });             // new explore track; boss levels get the heaviest battle track
    this.updateCamera();
  },

  // An egg sac bursts: small spiders around it (where there is room).
  hatchEggs(sac) {
    for (let i = 0; i < GameData.eggs.hatch; i++) {
      const a = i / GameData.eggs.hatch * Math.PI * 2, x = sac.x + Math.cos(a) * 10, y = sac.y + Math.sin(a) * 6;
      const free = !Room.boxBlocked(x, y, 10, 6);
      const e = this.spawnEnemy(free ? x : sac.x, free ? y : sac.y, "spiderling");
      e.stun = 0.25;                                  // a moment to get their bearings
      this.enemies.push(e);
    }
    Fx.ring(this, sac.x, sac.y, 16, "#e8e2d0");
    Sound.play("eggHatch", sac);
  },

  // Some levels have egg sacs, well away from the ladder.
  placeEggs(rows, dist, st, ex) {
    const G = GameData.eggs;
    if (this.level < G.from || Math.random() >= G.chance) return;
    const spots = [];
    rows.forEach((row, y) => [...row].forEach((ch, x) => {
      if (ch === "." && dist[y][x] > 8 && !this.trapTiles.has(x + "," + y) && !Room.blockerAt(x * 16 + 8, y * 16 + 8) && !(ex && Math.hypot(x - ex.x, y - ex.y) < 3)) spots.push({ x, y });
    }));
    const n = G.count[0] + Math.floor(Math.random() * (G.count[1] - G.count[0] + 1));
    for (let i = 0; i < n && spots.length; i++) {
      const t = spots.splice(Math.floor(Math.random() * spots.length), 1)[0];
      this.enemies.push(this.spawnEnemy(t.x * 16 + 8, t.y * 16 + 14, "egg_sac"));
    }
  },

  // Enemies that count toward clearing the level (not the unkillable phantom).
  foes() { return this.enemies.filter(e => !e.ghost); },

  // One phantom per level from GameData.phantom.from, starting in the far part of the map.
  placePhantom(rows, st) {
    if (this.level < GameData.phantom.from || typeof Phantom === "undefined") return;
    const floor = [];
    rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== "#") floor.push({ x, y, d: Math.hypot(x - st.x, y - st.y) }); }));
    const far = Math.max(...floor.map(t => t.d)), spots = floor.filter(t => t.d >= far * 0.7);
    const t = spots[Math.floor(Math.random() * spots.length)];
    this.enemies.push(this.spawnEnemy(t.x * 16 + 8, t.y * 16 + 14, "phantom"));
  },

  // A heartbeat that gets louder and faster as a phantom closes in on the party.
  updateHeartbeat(dt) {
    let near = Infinity;
    for (const e of this.enemies) if (e.ghost) for (const h of this.heroes) if (!h.dead) near = Math.min(near, Math.hypot(e.x - h.x, e.y - h.y));
    this.beatT = Math.max(0, (this.beatT || 0) - dt);
    const hear = GameData.phantom.hear;
    if (near >= hear || this.beatT > 0) return;
    const k = 1 - near / hear;                    // 0 far .. 1 touching
    this.beatT = 1.25 - 0.8 * k;
    Sound.play("heartbeat", undefined, 0.15 + 0.85 * k);
  },

  placeDoors(st, ex) {
    const far = (s, p) => !p || Math.hypot(s.c - p.x, s.r - p.y) > 3;
    const trapNear = s => [-1, 0, 1, 2].some(dy => [-1, 0, 1, 2].some(dx => "RYALHP%<>^v".includes(Room.tileAt(s.c + dx, s.r + dy) || "#")));
    const vault = Room.vaultDoor(), clear = s => !vault || Math.hypot(s.c - vault.c, s.r - vault.r) > 6;
    const spots = Room.findDoorSpots().filter(s => far(s, st) && far(s, ex) && !trapNear(s) && clear(s)).sort(() => Math.random() - 0.5);
    for (const s of spots.slice(0, 5)) Room.addDoor(s.c, s.r, s.side);
  },

  // Test shortcut: ?vault=1 (one plate) or ?vault=2 (twin plates) puts a vault on every level.
  vaultWanted() {
    const m = typeof location !== "undefined" && /[?&]vault=([12])/.exec(location.search || ""), V = GameData.vault;
    if (m) return Number(m[1]);
    if (this.level < V.from || Math.random() >= V.chance) return 0;
    return Math.random() < V.twinChance ? 2 : 1;
  },

  // The team vault: a small room dug into solid rock, joined to the level by a short 2-wide passage
  // with a locked door (V), a chest inside, and one or two blue plates (P) far from it.
  // Returns { door: {c, r, side}, chest: {x, y} } and marks the plates in rows, or null.
  placeVault(rows, dist, st, ex, plates = this.vaultWanted()) {
    if (!plates) return null;
    const h = rows.length, w = rows[0].length;
    const rock = (x, y) => y >= 1 && y < h - 1 && x >= 1 && x < w - 1 && rows[y][x] === "#";
    const solid = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (!rock(x, y)) return false; return true; };
    const reachable = (x, y) => dist[y] && dist[y][x] > 0 && rows[y][x] === ".";
    const W = 5, H = 3, spots = [];                              // vault floor size
    // A passage from the door (cells a, b) straight out until both lanes reach the level's floor.
    const passage = (a, b, dx, dy) => {
      const tiles = [];
      for (let k = 1; k <= 8; k++) {
        const p = [a[0] + dx * k, a[1] + dy * k], q = [b[0] + dx * k, b[1] + dy * k];
        if (reachable(...p) && reachable(...q)) return k > 1 ? tiles : null;
        const side = [[p[0] - (b[0] - a[0]), p[1] - (b[1] - a[1])], [q[0] + (b[0] - a[0]), q[1] + (b[1] - a[1])]];
        if (!rock(...p) || !rock(...q) || !side.every(s => rock(...s))) return null;
        tiles.push(p, q);
      }
      return null;
    };
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
      // Vault below the door (passage from the north): door on row y, floor rows y+1..y+H.
      if (solid(x - 1, y, x + W, y + H + 1)) {
        const c = x + 1, tiles = passage([c, y], [c + 1, y], 0, -1);
        if (tiles) spots.push({ door: { c, r: y, side: false }, box: [x, y + 1], tiles });
      }
      // Vault left or right of the door (side door).
      for (const way of [1, -1]) {                               // 1: the vault is to the left of the door
        const dc = way > 0 ? x + W : x - 1;
        if (!solid(Math.min(dc, x - 1), y - 1, Math.max(dc, x + W), y + H)) continue;
        const tiles = passage([dc, y], [dc, y + 1], way, 0);
        if (tiles) spots.push({ door: { c: dc, r: y, side: true }, box: [x, y], tiles });
      }
    }
    // Try spots until one has room for its plates.
    const floor = [];
    rows.forEach((row, y) => [...row].forEach((ch, x) => {
      if (ch === "." && dist[y][x] > 0 && !this.trapTiles.has(x + "," + y) && Math.hypot(x - st.x, y - st.y) >= 3 && !(ex && Math.hypot(x - ex.x, y - ex.y) < 3) &&
          [-1, 0, 1].every(dy => [-1, 0, 1].every(dx => !"RY".includes(rows[y + dy][x + dx])))) floor.push({ x, y });
    }));
    const shuffle = list => { for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } return list; };
    for (const s of shuffle(spots).slice(0, 20)) {
      const picked = [];
      for (const p of shuffle(floor.slice())) {
        if (picked.length >= plates) break;
        if (Math.hypot(p.x - s.door.c, p.y - s.door.r) < 10 || picked.some(o => Math.hypot(o.x - p.x, o.y - p.y) < 14)) continue;
        picked.push(p);
      }
      if (picked.length < plates) continue;
      const put = (x, y, ch) => { rows[y] = rows[y].slice(0, x) + ch + rows[y].slice(x + 1); };
      const [bx, by] = s.box;
      for (let y = by; y < by + H; y++) for (let x = bx; x < bx + W; x++) put(x, y, ".");
      for (const [c, r] of s.tiles) put(c, r, ".");
      put(s.door.c, s.door.r, ".");
      put(s.door.side ? s.door.c : s.door.c + 1, s.door.side ? s.door.r + 1 : s.door.r, ".");
      for (const p of picked) put(p.x, p.y, "P");
      // The chest sits away from the door.
      const chest = s.door.side ? { x: s.door.c > bx ? bx + 1 : bx + W - 2, y: by + 1 } : { x: bx + 2, y: by + H - 1 };
      return { door: s.door, chest };
    }
    return null;
  },

  // The camera leans toward (x, y) for a moment (the vault opening).
  lookAt(x, y) { this.nudge = { x, y, t: 0 }; },

  // Floor traps go on reachable floor away from the ladder, the stairs and enemy
  // spawns, never where the way is only 1 tile wide, and never next to each other
  // (so a 2-wide corridor always has a free lane).
  placeTraps(rows, dist, st, ex, spawns) {
    const G = GameData.traps, h = rows.length, w = rows[0].length;
    const wall = (x, y) => y < 0 || y >= h || x < 0 || x >= w || "#C".includes(rows[y][x]);
    const run = (x, y, dx, dy) => { let n = 1; for (const s of [1, -1]) for (let k = 1; !wall(x + dx * k * s, y + dy * k * s); k++) n++; return n; };
    const cand = [];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      if (rows[y][x] !== "." || !(dist[y][x] > 0)) continue;
      if (Math.hypot(x - st.x, y - st.y) < 4 || (ex && Math.hypot(x - ex.x, y - ex.y) < 3)) continue;
      if (spawns.some(sp => Math.abs(sp.x - x) <= 1 && Math.abs(sp.y - y) <= 1)) continue;
      const hr = run(x, y, 1, 0), vr = run(x, y, 0, 1);
      if (Math.min(hr, vr) < 2) continue;
      cand.push({ x, y, corridor: Math.min(hr, vr) <= 2, along: hr >= vr ? "h" : "v" });
    }
    const placed = [];
    const put = (list, range, ch) => {
      const want = range[0] + Math.floor(Math.random() * (range[1] - range[0] + 1));
      for (let tries = 0, n = 0; tries < 300 && n < want && list.length; tries++) {
        const c = list[Math.floor(Math.random() * list.length)];
        if (placed.some(p => Math.abs(p.x - c.x) <= 3 && Math.abs(p.y - c.y) <= 3)) continue;
        placed.push(c); n++;
        rows[c.y] = rows[c.y].slice(0, c.x) + ch + rows[c.y].slice(c.x + 1);
      }
      return want;
    };
    const count = ch => placed.filter(p => rows[p.y][p.x] === ch).length;
    put(cand, G.doors, "R");
    const corridors = cand.filter(c => c.corridor);
    const want = put(corridors, G.plates, "Y");
    // Not enough corridor spots far from other traps: use room tiles for the rest.
    if (count("Y") < want) put(cand, [want - count("Y"), want - count("Y")], "Y");
    return placed;
  },

  // Timed traps (hazards.js): a few of each kind from GameData.hazards.from, never on or next to
  // another trap, and away from the ladder and the stairs.
  placeHazards(rows, dist, st, ex) {
    const G = GameData.hazards, h = rows.length, w = rows[0].length;
    if (this.level < G.from) return;
    const wall = (x, y) => y < 0 || y >= h || x < 0 || x >= w || "#C".includes(rows[y][x]);
    const near = (x, y) => [-2, -1, 0, 1, 2].some(dy => [-2, -1, 0, 1, 2].some(dx => !wall(x + dx, y + dy) && "RY".includes(rows[y + dy][x + dx]) || this.trapTiles.has((x + dx) + "," + (y + dy))));
    const free = (x, y) => !wall(x, y) && rows[y][x] === "." && dist[y][x] > 0 && !near(x, y) &&
      Math.hypot(x - st.x, y - st.y) >= 4 && !(ex && Math.hypot(x - ex.x, y - ex.y) < 3);
    const floor = [];
    rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === ".") floor.push([x, y]); }));
    // Where each kind fits: the tiles it would cover, or null.
    const fits = {
      A: (x, y) => { const s = Hazards.strip(x, y, G.axe.width + 1, wall); return s.tiles.length >= 2 && s.tiles.length <= G.axe.width ? s.tiles : null; },
      L: (x, y) => { const s = Hazards.strip(x, y, G.log.width, wall); return s.tiles.length >= 2 ? s.tiles : null; },     // room or corridor
      H: (x, y) => { const f = Hazards.flameLine(x, y, G.flame.length, wall); return f && f.tiles.length >= 3 ? f.tiles : null; }
    };
    for (const ch in fits) {
      const want = G.count[0] + Math.floor(Math.random() * (G.count[1] - G.count[0] + 1));
      for (let tries = 0, n = 0; tries < 600 && n < want; tries++) {
        const [x, y] = floor[Math.floor(Math.random() * floor.length)];
        if (!free(x, y)) continue;
        const tiles = fits[ch](x, y);
        if (!tiles || !tiles.every(([c, r]) => free(c, r))) continue;
        rows[y] = rows[y].slice(0, x) + ch + rows[y].slice(x + 1);
        tiles.forEach(([c, r]) => this.trapTiles.add(c + "," + r));
        n++;
      }
    }
  },

  // Tornado tiles: from GameData.tornado.from, away from the ladder, the stairs, enemy spawns and other traps.
  placeTornadoes(rows, dist, st, ex, spawns) {
    const G = GameData.tornado;
    if (this.level < G.from) return;
    const clear = (x, y) => [-1, 0, 1].every(dy => [-1, 0, 1].every(dx => !"RYALH%".includes((rows[y + dy] || "")[x + dx] || "#") && !this.trapTiles.has((x + dx) + "," + (y + dy))));
    const spots = [];
    rows.forEach((row, y) => [...row].forEach((ch, x) => {
      if (ch === "." && dist[y][x] > 0 && Math.hypot(x - st.x, y - st.y) >= 5 && !(ex && Math.hypot(x - ex.x, y - ex.y) < 3) && !spawns.some(sp => Math.abs(sp.x - x) <= 1 && Math.abs(sp.y - y) <= 1)) spots.push({ x, y });
    }));
    const want = G.count[0] + Math.floor(Math.random() * (G.count[1] - G.count[0] + 1));
    for (let tries = 0, n = 0; tries < 300 && n < want && spots.length; tries++) {
      const { x, y } = spots[Math.floor(Math.random() * spots.length)];
      if (!clear(x, y)) continue;
      rows[y] = rows[y].slice(0, x) + "%" + rows[y].slice(x + 1);
      this.trapTiles.add(x + "," + y); n++;
    }
  },

  // Conveyor strips: straight runs of 3-6 floor tiles, along a corridor or across
  // a room, never on or next to a trap and never near the ladder or stairs.
  placeBelts(rows, dist, st, ex) {
    this.beltStrips = [];
    const B = GameData.belts;
    if (this.level < B.from) return;
    const h = rows.length, w = rows[0].length;
    const ok = (x, y) => y > 0 && y < h - 1 && x > 0 && x < w - 1 && rows[y][x] === "." && dist[y][x] > 0 && !this.trapTiles.has(x + "," + y) &&
      Math.hypot(x - st.x, y - st.y) >= 3 && !(ex && Math.hypot(x - ex.x, y - ex.y) < 3) &&
      ![-1, 0, 1].some(dy => [-1, 0, 1].some(dx => "RYALH%<>^v".includes(rows[y + dy][x + dx])));
    const want = B.count[0] + Math.floor(Math.random() * (B.count[1] - B.count[0] + 1));
    for (let tries = 0; tries < 400 && this.beltStrips.length < want; tries++) {
      const x = 1 + Math.floor(Math.random() * (w - 2)), y = 1 + Math.floor(Math.random() * (h - 2));
      if (!ok(x, y)) continue;
      // Along the longer open direction (corridors), or either way in a room.
      const open = (dx, dy) => { let n = 0; while (ok(x + dx * (n + 1), y + dy * (n + 1))) n++; return n; };
      const hRun = open(1, 0), vRun = open(0, 1);
      const horiz = hRun === vRun ? Math.random() < 0.5 : hRun > vRun;
      const len = Math.min(B.length[0] + Math.floor(Math.random() * (B.length[1] - B.length[0] + 1)), (horiz ? hRun : vRun) + 1);
      if (len < B.length[0]) continue;
      const ch = horiz ? (Math.random() < 0.5 ? ">" : "<") : (Math.random() < 0.5 ? "v" : "^");
      const tiles = [];
      for (let i = 0; i < len; i++) {
        const tx = x + (horiz ? i : 0), ty = y + (horiz ? 0 : i);
        rows[ty] = rows[ty].slice(0, tx) + ch + rows[ty].slice(tx + 1);
        tiles.push({ x: tx, y: ty });
      }
      this.beltStrips.push({ ch, tiles });
    }
  },

  // Objects go inside rooms (tiles whose 8 neighbours are all open), never next to
  // each other, and away from the ladder, the stairs, and enemy spawns.
  placeCrates(rows, dist, st, ex, spawns) {
    const open = (x, y) => rows[y] && rows[y][x] === "." && dist[y][x] >= 0 && !this.trapTiles.has(x + "," + y);
    const cand = [], wallSide = [];
    for (let y = 2; y < rows.length - 1; y++) {
      for (let x = 1; x < rows[0].length - 1; x++) {
        if (!open(x, y)) continue;
        if (Math.hypot(x - st.x, y - st.y) < 4 || (ex && Math.hypot(x - ex.x, y - ex.y) < 3)) continue;
        if (spawns.some(sp => sp.x === x && sp.y === y)) continue;
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (open(x + dx, y + dy)) n++;
        if (n === 9) cand.push({ x, y });
        // Against a room's top wall, with floor on both sides: spot for a brazier.
        else if (rows[y - 1][x] === "#" && open(x - 1, y) && open(x + 1, y) && open(x, y + 1) && open(x, y + 2) && open(x - 1, y + 2) && open(x + 1, y + 2)) wallSide.push({ x, y });
      }
    }
    const placed = [];
    const pick = (list, want, fn) => {
      for (let tries = 0, n = 0; tries < 200 && n < want && list.length; tries++) {
        const c = list[Math.floor(Math.random() * list.length)];
        if (placed.some(p => Math.abs(p.x - c.x) <= 1 && Math.abs(p.y - c.y) <= 1)) continue;
        placed.push(c); fn(c); n++;
      }
    };
    // Treasure chests: far from the start.
    const farCand = cand.filter(c => dist[c.y][c.x] > 15);
    const M = GameData.mimic, chestKind = () => this.level >= M.from && Math.random() < M.chance ? "mimic" : "chest";
    pick(farCand, 1 + (this.level % 5 === 0 ? 1 : 0), c => this.makeBlocker(chestKind(), c.x, c.y));
    pick(cand, 8 + Math.floor(this.level / 5), c => this.makeBlocker("crate", c.x, c.y));
    const B = GameData.barrel;
    pick(cand, B.count[0] + Math.floor(Math.random() * (B.count[1] - B.count[0] + 1)), c => this.makeBlocker("barrel", c.x, c.y));
    pick(wallSide, 2 + Math.floor(Math.random() * 3), c => this.makeBlocker("brazier", c.x, c.y));
  },

  makeBlocker(kind, c, r) {
    const time = () => this.time;
    if (kind === "chest") return Room.addBlocker(c, r, "chest", { opened: 0, draw(ctx) {
      const f = this.opened > 0 ? Math.min(2, Math.floor((0.3 - this.opened) / 0.1) + 1) : (this.done ? 2 : 0);
      Sprites.draw(ctx, "chest_full_open_anim_f" + f, this.x, this.y);
    } });
    // A mimic is a chest blocker (same look, blocks the same) until it wakes up.
    if (kind === "mimic") return Room.addBlocker(c, r, "chest", { mimic: true, draw(ctx) { Sprites.draw(ctx, "chest_full_open_anim_f0", this.x, this.y); } });
    if (kind === "crate") return Room.addBlocker(c, r, "crate", { draw(ctx) { Sprites.draw(ctx, "crate", this.x, this.y); } });
    if (kind === "barrel") return Room.addBlocker(c, r, "barrel", { fuse: 0, draw(ctx) { drawBarrel(ctx, this.x, this.y, this.fuse > 0); } });
    if (kind === "brazier") return Room.addBlocker(c, r, "brazier", { seed: Math.floor(Math.random() * 8), draw(ctx) {
      Sprites.draw(ctx, "brazier_f" + ((Math.floor(time() * 10) + this.seed) % 8), this.x, this.y + 2);
    } });
  },

  // ---- Hand-made levels (js/levels.js) ----
  loadCustom(L) {
    const w = Math.max(...L.map.map(r => r.length));
    const raw = L.map.map(r => r.padEnd(w, "#"));
    const marks = [];
    const rows = raw.map((row, y) => [...row].map((ch, x) => {
      if (ch === " ") return ".";
      if ("EXKBTFDOIMGWJVZNQ&".includes(ch)) { marks.push({ ch, x, y }); return "."; }
      return ch;
    }).join(""));
    Room.load(rows, { torches: L.torches || "all" });
    Lighting.reset(Room.width(), Room.height());

    let st = { x: 2, y: 2 }, ex = null;
    rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === "U") st = { x, y }; if (ch === "S") ex = { x, y }; }));
    this.exitMode = L.exit || "any";
    this.stairs = ex && this.exitMode !== "boss" ? { x: ex.x * 16 + 8, y: ex.y * 16 + 12, c: ex.x, r: ex.y } : null;

    const KIND = { K: "crate", B: "barrel", T: "chest", F: "brazier", M: "mimic" };
    const doorAt = new Set(marks.filter(m => "DV".includes(m.ch)).map(m => m.ch + m.x + "," + m.y)), used = new Set();
    for (const m of marks) {
      if (KIND[m.ch]) this.makeBlocker(KIND[m.ch], m.x, m.y);
      if ("DV".includes(m.ch) && !used.has(m.x + "," + m.y)) {
        const right = doorAt.has(m.ch + (m.x + 1) + "," + m.y), down = doorAt.has(m.ch + m.x + "," + (m.y + 1));
        if (right) { Room.addDoor(m.x, m.y, false, m.ch === "V"); used.add((m.x + 1) + "," + m.y); }
        else if (down) { Room.addDoor(m.x, m.y, true, m.ch === "V"); used.add(m.x + "," + (m.y + 1)); }
      }
    }

    this.resetLevelState(st);
    this.enemies = [];
    this.boss = null;
    if (typeof Enemy !== "undefined") {
      for (const m of marks) {
        if (m.ch === "E") this.enemies.push(this.spawnEnemy(m.x * 16 + 8, m.y * 16 + 14));
        if (m.ch === "Z") this.enemies.push(this.spawnEnemy(m.x * 16 + 8, m.y * 16 + 14, "phantom"));
        if (m.ch === "N") this.enemies.push(this.spawnEnemy(m.x * 16 + 8, m.y * 16 + 14, "worm"));
        if (m.ch === "Q") this.enemies.push(this.spawnEnemy(m.x * 16 + 8, m.y * 16 + 14, "spider"));
        if (m.ch === "&") this.enemies.push(this.spawnEnemy(m.x * 16 + 8, m.y * 16 + 14, "egg_sac"));
        if (m.ch === "O") this.enemies.push(this.spawnEnemy(m.x * 16 + 8, m.y * 16 + 14, "orc_shaman"));
        if (m.ch === "G") this.enemies.push(this.spawnEnemy(m.x * 16 + 8, m.y * 16 + 14, "powder_goblin"));
        if (m.ch === "W") this.enemies.push(this.spawnEnemy(m.x * 16 + 8, m.y * 16 + 14, "wraith"));
        if (m.ch === "J") this.enemies.push(this.spawnEnemy(m.x * 16 + 8, m.y * 16 + 14, "gulper"));
        if (m.ch === "I") this.enemies.push(this.spawnEnemy(m.x * 16 + 8, m.y * 16 + 14, "frost_caster"));
        if (m.ch === "X") {
          const type = L.boss || "big_demon", e = new Enemy(type, m.x * 16 + 8, m.y * 16 + 14);
          e.boss = true;
          e.hp = e.maxHp = Math.round(GameData.enemies[type].hp * (1 + 0.5 * (this.heroes.length - 1)));
          e.bossName = L.bossName || type.replace("_", " ");
          this.enemies.push(e);
          this.boss = e;
        }
      }
    }
    if (this.exitMode === "boss" && !this.boss) {
      console.warn("Level " + this.level + " has exit: \"boss\" but no X; using exit: \"any\"");
      this.exitMode = "any";
      this.stairs = ex ? { x: ex.x * 16 + 8, y: ex.y * 16 + 12, c: ex.x, r: ex.y } : null;
    }
    this.levelName = L.name || "";
    this.startEnemies = this.foes().length;
    Sound.level({ boss: !!this.boss });             // new explore track; boss levels get the heaviest battle track
    this.updateCamera();
  },

  // Shared reset when a level starts: heroes to the start, clear effects and timers.
  resetLevelState(st) {
    this.levelSeq = (this.levelSeq || 0) + 1;       // network play: tells joined devices to load the new map
    this.startPos = { x: st.x * 16 + 8, y: st.y * 16 + 12 };
    Lighting.setMask(Room.width() * 16, Room.height() * 16, c => Room.drawStatic(c));
    Traps.load();
    this.heroes.forEach((h, i) => {
      h.air = null; h.z = 0; h.dizzy = 0; h.fall = null; h.blink = 0; h.frozen = 0; h.swallowed = null; h.noSwallow = 0;
      h.x = st.x * 16 + 8 + (i % 2) * 12 - 6;
      h.y = st.y * 16 + 12 + Math.floor(i / 2) * 10;
      if (h.dead) { h.dead = false; h.hp = Math.ceil(h.maxHp / 2); }
      h.refill();
      h.inv = 1;
    });
    this.projectiles = []; this.hostile = []; this.attacks = []; this.explosions = []; this.bombs = []; this.effects = []; this.pickups = [];
    this.time = 0; this.banner = 2.5; this.over = 0; this.gathering = false; this.clearTimer = 0;
    this.summonT = 6; this.battleTimer = 0;
    this.resetCamera();
    if (this.keepRun && !NetHost.active) RunSave.write(this);     // the run can be continued from here
  },

  // Camera effects (screen shake, lightning flash, the lean toward a vault) never outlive their screen.
  resetCamera() { this.shakeAmp = 0; this.flash = 0; this.nudge = null; },

  // Called when an attack, arrow, or explosion hits a blocker.
  // by: the hero whose blow it was, so a barrel's kills count for them.
  hitBlocker(o, by) {
    if (o.kind === "crate") {
      Room.removeBlocker(o);
      Sound.play("crate", o);
      if (Math.random() < GameData.healthCrateChance) this.pickups.push(new Pickup("health", o.x, o.y, 2));
      else this.pickups.push(new Pickup("gold", o.x, o.y, 3 + Math.floor(Math.random() * 5) + this.level));
    } else if (o.kind === "barrel" && !o.fuse) {
      o.fuse = 0.15;    // short fuse so chain reactions ripple outward
      o.by = by;
      Sound.play("fuse", o);
    } else if (o.mimic) {
      this.wakeMimic(o);
    } else if (o.kind === "chest" && !o.done && !o.opened) {
      o.opened = 0.3;   // play the opening animation, loot comes out at the end
      Sound.play("chest", o);
    }
  },

  updateBarrels(dt) {
    const B = GameData.barrel;
    for (const o of Room.blockerList("barrel")) {
      if (!o.fuse) continue;
      o.fuse -= dt;
      if (o.fuse <= 0) {
        Room.removeBlocker(o);
        this.explosions.push(new Explosion(o.x, o.y - 6, B.damage + this.level, { r: B.blast, hurtsHeroes: true, launch: true, by: o.by }));
        this.addShake("barrel");
      }
    }
  },

  // The chest snaps open into a Mimic enemy (js/mimic.js) at the same spot.
  wakeMimic(o) {
    Room.removeBlocker(o);
    const e = this.spawnEnemy(o.x, o.y, "mimic");
    this.enemies.push(e);
    Sound.play("mimicSnap", o);
    this.shakeAmp = Math.max(this.shakeAmp || 0, GameData.mimic.shake);
    Fx.ring(this, o.x, o.y, 18, "#ffd23f");
    return e;
  },

  updateChests(dt) {
    for (const o of Room.blockerList("chest")) {
      if (o.mimic) {
        if (this.heroes.some(h => !h.dead && Math.hypot(h.x - o.cx, h.y - 8 - o.cy) < GameData.mimic.wake)) this.wakeMimic(o);
        continue;
      }
      if (!o.opened) continue;
      o.opened -= dt;
      if (o.opened <= 0) {
        o.opened = 0; o.done = true;
        const V = o.vault ? GameData.vault : null, coins = V ? V.coins : 3;    // vault chests pay much better
        this.pickups.push(new Pickup("bag", o.x, o.y + 10, V ? V.bag + this.level * V.bagPerLevel : 20 + this.level * 3));
        for (let i = 0; i < coins; i++) this.pickups.push(new Pickup("gold", o.x + (i - (coins - 1) / 2) * 9, o.y + 14, 2 + this.level));
        if (V) for (const dx of [-14, 14]) this.pickups.push(new Pickup("health", o.x + dx, o.y + 6, 2));
      }
    }
  },

  // The engine decides hits; enemies only react through enemy.hurt(dmg, fromX, fromY).
  // Melee: hit if inside the attack circle, or touching the attacker's body.
  resolveHits() {
    for (const e of this.enemies) {
      if (typeof e.hurt !== "function" || e.removed || e.dying > 0 || e.untouchable) continue;
      const big = e.boss ? 10 : 0, bx = e.x, by = e.y - 8 - big;
      for (const a of this.attacks) {
        if (a.heroesOnly) continue;
        let inCircle = Math.hypot(bx - a.x, by - a.y) < a.r + 10 + big;
        let touching = a.melee && Math.hypot(bx - a.ox, by - a.oy) < 22 + big;
        if (a.cone) {                  // Triple Chomp: only what is inside the arc in front
          const c = a.cone, dx = bx - a.ox, dy = by - a.oy, d = Math.hypot(dx, dy);
          inCircle = d < c.reach + 10 + big && (d < 6 || Math.acos(Math.max(-1, Math.min(1, (dx * c.x + dy * c.y) / d))) <= c.half);
          touching = false;
        }
        if ((inCircle || touching) && this.reaches(a, bx, by, e)) {
          this.hurtEnemy(e, a.dmg, a.melee ? a.ox : a.x, a.melee ? a.oy : a.y, a.melee ? "melee" : a.explosion ? "explosion" : "magic", a.noKnock, a.by);
          if (a.melee) { Sound.play(a.sound || "hit", e); this.impact(e, a); }
          if (a.stun && !e.boss && !(e.dying > 0)) e.stun = Math.max(e.stun || 0, a.stun);
          if (a.push && !e.boss && !e.rooted) this.shove(e, a.ox, a.oy, a.push);
          if (a.feed) { a.feed.fed(); a.feed = null; }        // Beast: one bite feeds once, however many it hits
          Sound.play(this.hurtSound(e), e);
        }
        if (e.dying > 0) break;
      }
      for (const p of this.projectiles) {
        if (p.dead || e.dying > 0) continue;
        if (p.kind === "axe") {       // thrown axe: each enemy once on the way out and once on the way back
          if (p.hits.has(e) || Math.hypot(bx - p.x, by - p.y) >= 14 + big || !this.reaches({ x: p.x, y: p.y }, bx, by, e)) continue;
          p.hits.add(e);
          const l = Math.hypot(p.vx, p.vy) || 1;
          this.hurtEnemy(e, p.dmg, p.x - p.vx / l * 10, p.y - p.vy / l * 10, "melee", false, p.by);
          this.impact(e, { ox: p.x, spark: "wood" });
          Sound.play("chopHit", e); Sound.play(this.hurtSound(e), e);
          continue;
        }
        if (p.kind === "fire") {      // Fire Arrow: goes through up to 3 enemies, burns each one (walls still block it)
          if (p.hits.has(e) || Math.hypot(bx - p.x, by - p.y) >= 12 + big || !this.reaches({ x: p.x, y: p.y }, bx, by, e)) continue;
          p.hits.add(e);
          if (--p.pierce <= 0) p.dead = true;
          const l = Math.hypot(p.vx, p.vy) || 1;
          this.hurtEnemy(e, p.dmg, p.x - p.vx / l * 10, p.y - p.vy / l * 10, "arrow", false, p.by);
          Sound.play(this.hurtSound(e), e);
          if (!(e.dying > 0)) Power.ignite(e, p.by);
          this.stick(p, e, true);
          continue;
        }
        if (Math.hypot(bx - p.x, by - p.y) < 12 + big) {
          p.dead = true;
          const l = Math.hypot(p.vx, p.vy) || 1;
          this.hurtEnemy(e, p.dmg, p.x - p.vx / l * 10, p.y - p.vy / l * 10, p.kind === "arrow" ? "arrow" : "magic", false, p.by);
          Sound.play(this.hurtSound(e), e);
          if (p.kind === "arrow") this.stick(p, e, false);
        }
      }
    }
  },
  // Knock an enemy back from (fx, fy), a little at a time so walls stop it.
  shove(e, fx, fy, dist) {
    const dx = e.x - fx, dy = e.y - 8 - fy, l = Math.hypot(dx, dy) || 1;
    for (let i = 0; i < dist; i += 4) {
      if (!Room.boxBlocked(e.x + dx / l * 4, e.y, 10, 6)) e.x += dx / l * 4;
      if (!Room.boxBlocked(e.x, e.y + dy / l * 4, 10, 6)) e.y += dy / l * 4;
    }
  },
  // A blow lands: sparks on the side it came from, and the enemy flashes white for a moment.
  impact(e, a) {
    const h = (e.boss ? 18 : 8) * (e.scale || 1), dx = Math.max(-5, Math.min(5, a.ox - e.x));
    this.effects.push(new Spark(e.x + dx, e.y + 1, h, a.spark));
    e.hitT = 0.08;
  },
  // Leave an arrow in the enemy it hit (up to 3 each; the oldest goes).
  stick(p, e, fire) {
    const sc = e.scale || 1, ox = Math.max(-4 * sc, Math.min(4 * sc, p.x - e.x)), oh = Math.max(5, Math.min((e.boss ? 26 : 13) * sc, e.y - p.y));
    const arrow = new StuckArrow(e.x + ox, e.y + 0.5, oh, Math.atan2(p.vy, p.vx), fire).follow(e, ox, oh);
    e.arrows = (e.arrows || []).filter(a => !a.removed);
    e.arrows.push(arrow);
    if (e.arrows.length > 3) e.arrows.shift().removed = true;
    this.effects.push(arrow);
  },
  // An arrow that flew into a wall stays there briefly (not in crates and barrels, which react instead).
  stickWall(p, fire) {
    if (!p.walled || Room.blockerAt(p.x, p.y)) return;
    const s = this.blastSpot(p);
    this.effects.push(new StuckArrow(s.x, s.y, 0, Math.atan2(p.vy, p.vx), fire, fire ? 2.5 : 1.5));
  },
  hurtSound(e) { return GameData.enemies[e.type] && GameData.enemies[e.type].ai === "slime" ? "slimeSquish" : e.dying > 0 ? "enemyDie" : "enemyHurt"; },

  // Barrel blast: throw heroes and enemies away from the center. Closer = farther.
  // Bosses are not thrown, only dizzy for a moment.
  launchFrom(a) {
    const reach = a.r + 10, B = GameData.barrel;
    const throwIt = ent => {
      const d = Math.hypot(ent.x - a.x, ent.y - 8 - a.y);
      if (d < reach && this.reaches(a, ent.x, ent.y - 8, ent)) Launch.start(ent, a.x, a.y, B.launchMin + (B.launchMax - B.launchMin) * (1 - d / reach));
    };
    for (const h of this.heroes) if (!h.dead && !h.fall) throwIt(h);
    for (const e of this.enemies) {
      if (e.removed || e.dying > 0 || e.fall) continue;
      if (e.floats || e.rooted) continue;           // ghosts are not thrown, nor what is dug in
      if (!e.boss) throwIt(e);
      else if (Math.hypot(e.x - a.x, e.y - 18 - a.y) < reach + 10 && this.reaches(a, e.x, e.y - 8, e)) e.dizzy = Math.max(e.dizzy || 0, B.bossDizzy);
    }
  },

  // A closed door shakes and thumps while an enemy is close behind it (on the other side from the party).
  updateDoorWarnings(dt) {
    const G = GameData.doorWarn;
    for (const d of Room.closedDoors()) {
      d.shake = Math.max(0, (d.shake || 0) - dt);
      d.thumpT = Math.max(0, (d.thumpT || 0) - dt);
      // Which side of the door: -1 / 1 across it (x for side doors, y for top doors), 0 in line with it.
      const side = o => { const v = d.side ? o.x - d.x : o.y - 8 - d.y; return Math.abs(v) <= 8 ? 0 : Math.sign(v); };
      const near = this.heroes.filter(h => !h.dead && Math.hypot(h.x - d.x, h.y - 8 - d.y) < G.hear)
        .sort((a, b) => Math.hypot(a.x - d.x, a.y - 8 - d.y) - Math.hypot(b.x - d.x, b.y - 8 - d.y))[0];
      if (!near || !side(near)) continue;
      const far = -side(near), fx = d.x + (d.side ? far * 16 : 0), fy = d.y + (d.side ? 0 : far * 16);
      const lurking = this.enemies.some(e => !e.removed && !(e.dying > 0) && side(e) === far &&
        Math.hypot(e.x - d.x, e.y - 8 - d.y) <= G.range && (e.floats || this.lineOfSight(fx, fy, e.x, e.y - 8)));
      if (!lurking || d.thumpT > 0) continue;
      d.thumpT = G.every[0] + Math.random() * (G.every[1] - G.every[0]);
      d.shake = G.shake;
      Sound.play("doorThump", d);
    }
  },

  // ---- World API for enemy code (see CONTRACT.md) ----
  // True if nothing solid (wall, column, closed door, crate) lies between the points.
  // `ignore` (optional blocker) is not counted: use it when the target IS a crate/chest/barrel.
  lineOfSight(x1, y1, x2, y2, ignore) {
    const steps = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 4);
    for (let i = 1; i < steps; i++) {
      const x = x1 + (x2 - x1) * i / steps, y = y1 + (y2 - y1) * i / steps;
      if (ignore && Room.blockerAt(x, y) === ignore) continue;
      if (Room.solidAt(x, y)) return false;
    }
    return true;
  },
  // Can the attack reach this body? Melee works from the hero's body; blasts from their center.
  // Walls, columns, closed doors and crates/chests/barrels shield. Wraiths (floats) ignore walls.
  reaches(a, tx, ty, target) {
    if (target && target.floats) return true;
    const sx = a.melee ? a.ox : a.x, sy = a.melee ? a.oy : a.y;
    return this.lineOfSight(sx, sy, tx, ty, target && target.kind ? target : null);
  },
  // Where a projectile that just hit something should blast: the last free point before the wall.
  blastSpot(p) {
    let x = p.x, y = p.y; const l = Math.hypot(p.vx, p.vy) || 1;
    for (let i = 0; i < 20 && Room.solidAt(x, y); i++) { x -= p.vx / l; y -= p.vy / l; }
    return { x, y };
  },
  // kind: "fireball" (bursts, hurts heroes) or "ice" (freezes the hero it hits).
  enemyShot(kind, x, y, tx, ty) {
    if (kind === "web") {
      const B = GameData.web;
      this.hostile.push(new HostileShot("web", x, y, tx - x, ty - y, { speed: B.speed, life: B.life }));
      Sound.play("webSpit", { x, y });
      return;
    }
    if (kind === "ice") {
      const I = GameData.iceBolt;
      this.hostile.push(new HostileShot("ice", x, y, tx - x, ty - y, { speed: I.speed, life: I.life }));
      Sound.play("iceCast", { x, y });
      return;
    }
    const F = GameData.enemyFireball;
    this.hostile.push(new HostileShot("fireball", x, y, tx - x, ty - y, { speed: F.speed, life: F.life, heroDmg: F.heroDmg }));
    Sound.play("casterFire", { x, y });
  },
  // Lob a bomb from (x, y) (the hand) to land at (tx, ty) on the floor. Flies over walls.
  throwBomb(x, y, tx, ty) {
    this.bombs.push(new Bomb(x, y, tx, ty));
    Sound.play("bombLob", { x, y });
  },
  // Bombs fly, land, fizz and explode. A nearby explosion sets off a fizzing bomb early.
  updateBombs(dt) {
    for (const b of this.bombs) {
      if (b.landed && this.attacks.some(a => a.explosion && !a.heroesOnly && Math.hypot(a.x - b.x, a.y - (b.y - 6)) < a.r + 6 && this.reaches(a, b.x, b.y - 6, null))) b.fuse = Math.min(b.fuse, 0.15);
      b.update(dt, this);
    }
    this.bombs = this.bombs.filter(b => !b.removed);
  },
  enemyFireball(x, y, tx, ty) { this.enemyShot("fireball", x, y, tx, ty); },

  // Trap arrows and enemy fireballs. Arrows hit the first hero or enemy in their
  // path; fireballs hit heroes only and burst into a small blast that hurts heroes.
  updateHostile(dt) {
    const hits = (ent, p, r) => !(ent.z > 0) && !ent.fall && Math.hypot(ent.x - p.x, ent.y - 8 - p.y) < r;
    for (const p of this.hostile) {
      p.update(dt);
      if (!p.dead) {
        const h = this.heroes.find(h => !h.dead && hits(h, p, 8));
        if (h) {
          p.dead = true;
          if (p.kind === "trapArrow") h.hurt(p.heroDmg, "shot");
          if (p.kind === "ice") h.freeze(GameData.iceBolt.freeze);
          if (p.kind === "web") h.web(GameData.web.slow);
        }
      }
      if (!p.dead && p.hurtsEnemies) {
        const e = this.enemies.find(e => !e.removed && !(e.dying > 0) && !e.untouchable && hits(e, p, e.boss ? 18 : 9));
        if (e) {
          p.dead = true;
          const l = Math.hypot(p.vx, p.vy) || 1;
          this.hurtEnemy(e, p.dmg, p.x - p.vx / l * 10, p.y - p.vy / l * 10, "arrow");
          Sound.play(this.hurtSound(e), e);
          if (p.kind === "trapArrow") this.stick(p, e, false);
        }
      }
      if (!p.dead) continue;
      if (p.kind === "trapArrow") this.stickWall(p, false);
      if (p.kind === "trapArrow") Sound.play("thunk", p);
      else if (p.kind === "web") Fx.ring(this, p.x, p.y + 4, 8, "#cfd6e4");
      else if (p.kind === "ice") { Fx.ring(this, p.x, p.y + 4, 12, "#bfe6ff"); Sound.play("iceBreak", p); }
      else { const bs = this.blastSpot(p); this.explosions.push(new Explosion(bs.x, bs.y, 0, { r: GameData.enemyFireball.blast, heroesOnly: true, heroDmg: p.heroDmg })); this.addShake("fireball"); }
      const o = Room.blockerAt(p.x, p.y);
      if (o && (p.kind === "trapArrow" || o.kind === "barrel")) this.hitBlocker(o);
    }
    this.hostile = this.hostile.filter(p => !p.dead);
  },

  // Bosses ignore knockback and stun. type: "melee" | "arrow" | "magic" | "explosion".
  // Enemies with halfFrom in GameData take half damage from those types (wraith).
  // Explosions kill a splitter slime outright, and it does not split.
  // noKnock: damage without pushing the enemy (the first spin of the Whirlwind).
  hurtEnemy(e, dmg, fx, fy, type = "melee", noKnock = false, by = null) {
    if (e.untouchable) return;
    const x = e.x, y = e.y, G = GameData.enemies[e.type] || {};
    if (G.halfFrom && G.halfFrom.includes(type)) dmg *= 0.5;
    e.lastHit = type;
    if (G.ai === "slime" && type === "explosion") dmg = Math.max(dmg, e.hp);
    const hp = e.hp;
    e.hurt(dmg, fx, fy);
    if (by && by.stats && hp > 0) {          // end-of-game stats: the health actually taken, and who finished it
      by.stats.damage += Math.max(0, hp - Math.max(0, e.hp));
      if (e.hp <= 0) by.stats.kills++;
    }
    if (e.boss) { e.x = x; e.y = y; e.stun = 0; }
    else if (noKnock || e.rooted) { e.x = x; e.y = y; }
  },

  score() { return Scores.compute(this.level, this.run); },

  // A network player dropped out: their hero leaves the run.
  removePlayer(device) {
    const i = this.heroes.findIndex(h => h.p.device === device);
    const p = Game.players.findIndex(p => p.device === device);
    if (p >= 0) Game.players.splice(p, 1);
    if (i < 0) return;
    const h = this.heroes[i];
    for (const e of this.enemies) if (e.holding && e.holding.hero === h) e.holding = null;
    this.heroes.splice(i, 1);
    if (this.shop) { this.shop.sel.splice(i, 1); this.shop.ready.splice(i, 1); }
    if (this.upgrade) for (const list of [this.upgrade.sel, this.upgrade.ready, this.upgrade.pick]) list.splice(i, 1);
    if (Game.scene === GameOver) { const k = GameOver.players.findIndex(p => p.device === device); if (k >= 0) GameOver.players.splice(k, 1); }
    if (!this.heroes.length) { Pause.reset(); setScene(Lobby); }
  },

  countKill(e) {
    this.run.kills++;
    if (e.boss) this.run.bosses++;
  },

  // Runs once when an enemy starts dying (not when it falls through a trap door).
  enemyDied(e) {
    this.countKill(e);
    const G = GameData.enemies[e.type] || {};
    if (G.ai === "mimic") {
      this.pickups.push(new Pickup("bag", e.x, e.y + 4, 20 + this.level * 3));
      for (let i = 0; i < GameData.mimic.coins; i++) {
        const a = i / GameData.mimic.coins * Math.PI * 2;
        this.pickups.push(new Pickup("gold", e.x + Math.cos(a) * 12, e.y + 4 + Math.sin(a) * 6, 2 + this.level));
      }
      Sound.play("bag", e);
    }
    if (G.ai === "gulper") GulperEngine.pop(this, e);   // killed (or swelled too big): bursts, swallowed things are digested
    if (G.ai === "slime" && e.size < GameData.slime.scale.length - 1 && e.lastHit !== "explosion") this.splitSlime(e);
  },

  // A splitter slime breaks into two of the next size: half the HP, faster, weaker.
  splitSlime(e) {
    const S = GameData.slime, size = e.size + 1;
    for (const dx of [-7, 7]) {
      const c = this.makeEnemy(e.type, e.x, e.y);
      if (!Room.boxBlocked(e.x + dx, e.y, 10, 6)) c.x += dx;
      c.size = size; c.scale = S.scale[size]; c.damage = S.damage[size];
      c.speed = e.speed * S.speedMul;
      c.hp = c.fullHp = Math.max(1, Math.round(e.fullHp * S.hpMul));
      c.stun = 0.3; c.face = dx < 0 ? -1 : 1;
      this.enemies.push(c);
    }
    Fx.ring(this, e.x, e.y, 14 * e.scale, "#c8f53c");
    Sound.play("slimeSplit", e);
  },

  // The boss calls in two minions every few seconds while it is fighting.
  updateBoss(dt) {
    const b = this.boss;
    if (!b || b.removed || b.dying > 0) return;
    const engaged = this.heroes.some(h => !h.dead && Math.hypot(h.x - b.x, h.y - b.y) < b.sight);
    if (!engaged) return;
    this.summonT -= dt;
    if (this.summonT > 0 || this.enemies.length > 14) return;
    this.summonT = 7;
    for (const dx of [-24, 24]) {
      if (Room.boxBlocked(b.x + dx, b.y, 10, 6)) continue;
      this.enemies.push(this.spawnEnemy(b.x + dx, b.y));
      Fx.ring(this, b.x + dx, b.y, 16, "#ff5a4e");
    }
    Sound.play("ab_lizard", b);
  },

  // Enemy of a given type: casters get their own class (js/caster.js).
  // ai in GameData picks the class; each class is in its own file.
  makeEnemy(type, x, y) {
    const classes = {
      caster: typeof Caster !== "undefined" && Caster, slime: typeof Slime !== "undefined" && Slime,
      mimic: typeof Mimic !== "undefined" && Mimic, bomber: typeof Bomber !== "undefined" && Bomber,
      wraith: typeof Wraith !== "undefined" && Wraith, gulper: typeof Gulper !== "undefined" && Gulper,
      phantom: typeof Phantom !== "undefined" && Phantom, worm: typeof Worm !== "undefined" && Worm,
      spider: typeof Spider !== "undefined" && Spider, egg: typeof EggSac !== "undefined" && EggSac
    };
    const cls = classes[GameData.enemies[type].ai] || Enemy;
    const e = new cls(type, x, y);
    e.type = type; e.fullHp = e.hp;
    const G = GameData.enemies[type];
    e.floats = !!G.floats; e.lightOnly = !!G.lightOnly;     // wraith: ignores walls and traps, drawn only in light
    e.ghost = !!G.ghost; e.rooted = !!G.rooted;              // phantom: see GameData; rooted: never moved
    if (G.ghost) e.untouchable = true;
    if (G.scale) e.scale = G.scale;
    return e;
  },

  // A random enemy for this floor (or the given type), with HP scaled up 15% per level.
  spawnEnemy(x, y, type) {
    const pool = this.enemyPool();
    const e = this.makeEnemy(type || pool[Math.floor(Math.random() * pool.length)], x, y);
    e.hp = e.fullHp = Math.round(e.hp * (1 + 0.15 * (this.level - 1)));
    return e;
  },

  enemyPool() {
    let pool = [];
    for (const t of GameData.floorEnemies) if (this.level >= t.from) pool = pool.concat(t.types);
    return pool;
  },

  update(dt) {
    if (Pause.update(this)) return;   // paused: nothing moves, no timer runs
    this.banner = Math.max(0, this.banner - dt);
    if (this.over > 0) { this.over -= dt; if (this.over <= 0) setScene(GameOver); return; }
    if (this.upgrade) { Upgrade.update(this, dt); return; }
    if (this.shop) { Shop.update(this); return; }

    this.time += dt;
    if (this.nudge) this.nudge.t += dt;
    this.shakeAmp = Math.max(0, (this.shakeAmp || 0) - GameData.shake.decay * dt);
    this.flash = Math.max(0, (this.flash || 0) - dt * 3.5);
    // Battle music when any enemy is close to a living hero.
    const fighting = this.enemies.some(e => !(e.dying > 0) && this.heroes.some(h => !h.dead && Math.hypot(h.x - e.x, h.y - e.y) < 140));
    this.battleTimer = fighting ? 4 : Math.max(0, this.battleTimer - dt);
    Sound.music(this.battleTimer > 0 ? "battle" : "explore");
    this.attacks.length = 0;
    for (const h of this.heroes) h.update(dt, this);
    Traps.update(dt, this);
    for (const x of this.explosions) x.update(dt, this);
    for (const pr of this.projectiles) pr.update(dt);
    this.updateHostile(dt);
    this.resolveHits();
    Power.burnUpdate(this, dt);
    this.updateBoss(dt);
    this.updateHeartbeat(dt);
    for (const a of this.attacks) {
      if (!a.hurtsHeroes) continue;
      for (const h of this.heroes) if (Math.hypot(h.x - a.x, h.y - 8 - a.y) < a.r + 4 && this.reaches(a, h.x, h.y - 8, h)) h.hurt(a.heroDmg || GameData.barrel.heroDamage, "blast");
      if (a.launch) this.launchFrom(a);
    }
    for (const e of this.enemies) {
      // Launched enemies fly under engine control; dizzy ones stay stunned.
      if (e.air) { Launch.update(e, dt); continue; }
      if (e.fall) continue;                       // dropping through a trap door
      if (e.dizzy > 0) { e.dizzy = Math.max(0, e.dizzy - dt); e.stun = Math.max(e.stun || 0, e.dizzy); }
      e.update(dt, this);
      e.hitT = Math.max(0, (e.hitT || 0) - dt);
      if (e.floats) {                             // drifting through walls: stay on the map
        e.x = Math.max(8, Math.min(Room.width() * 16 - 8, e.x));
        e.y = Math.max(20, Math.min(Room.height() * 16 - 4, e.y));
      }
    }
    if (typeof GulperEngine !== "undefined") GulperEngine.update(this, dt);   // absorb, merge, swallow, swell, pop
    for (const e of this.enemies.slice()) if (e.dying > 0 && !e.died) { e.died = true; this.enemyDied(e); }
    for (const fx of this.effects) fx.update(dt);
    for (const pk of this.pickups) pk.update(dt, this);
    Room.updateDoors(this.heroes);
    this.updateDoorWarnings(dt);

    // Crates and chests react to melee, explosions, and anything that flies into them.
    for (const o of Room.blockerList()) {
      const a = o.kind !== "brazier" && this.attacks.find(a => !a.heroesOnly && Math.hypot(a.x - o.cx, a.y - o.cy) < a.r + 6 && this.reaches(a, o.cx, o.cy, o));
      if (a) this.hitBlocker(o, a.by);
    }
    for (const p of this.projectiles) {
      if (p.kind === "axe") {       // breaks what it bounced off
        const hit = p.hitAt && Room.blockerAt(p.hitAt.x, p.hitAt.y);
        if (hit) this.hitBlocker(hit, p.by);
        p.hitAt = null;
        continue;
      }
      if (!p.dead) continue;
      if (p.kind === "arrow" || p.kind === "fire") this.stickWall(p, p.kind === "fire");
      const o = Room.blockerAt(p.x, p.y);
      if (o) this.hitBlocker(o, p.by);
    }
    // Walking into a chest opens it too.
    for (const o of Room.blockerList("chest")) {
      if (this.heroes.some(h => !h.dead && Math.hypot(h.x - o.cx, h.y - 8 - o.cy) < 18)) this.hitBlocker(o);
    }
    this.updateChests(dt);
    this.updateBarrels(dt);
    Power.touchBombs(this);
    this.updateBombs(dt);

    // Fireballs explode wherever they stop (wall, crate, or enemy).
    for (const p of this.projectiles) {
      if (p.dead && p.kind === "fire") { Fx.ring(this, p.x, p.y + 4, 10, "#ff9a2e"); Sound.play("sizzle", p); }
      if (p.dead && p.kind === "bolt") { const bs = this.blastSpot(p); this.explosions.push(new Explosion(bs.x, bs.y, Math.max(1, Math.ceil(p.dmg / 2)), { by: p.by })); this.addShake("fireball"); }
    }
    this.projectiles = this.projectiles.filter(p => !p.dead);
    this.explosions = this.explosions.filter(x => !x.removed);
    this.enemies = this.enemies.filter(e => !e.removed);
    this.pickups = this.pickups.filter(p => !p.removed);
    this.effects = this.effects.filter(f => !f.removed);
    this.updateCamera();

    const alive = this.heroes.filter(h => !h.dead);
    if (!alive.length) { if (this.keepRun) RunSave.clear(); this.resetCamera(); this.over = 4; this.won = false; return; }
    if (this.exitMode === "boss") {
      if (this.boss && (this.boss.removed || this.boss.dying > 0)) {
        if (this.clearTimer === 0) Sound.play("cleared");
        this.clearTimer += dt;
        if (this.clearTimer > 3) this.finishLevel();
      }
      return;
    }
    if (this.stairs) {
      const near = alive.filter(h => Math.hypot(h.x - this.stairs.x, h.y - this.stairs.y) < 24);
      this.gathering = near.length > 0 && near.length < alive.length;
      if (near.length === alive.length) { this.finishLevel(); return; }
    }
    // Defeating every enemy also clears the level (after a short celebration).
    if (this.startEnemies > 0 && this.foes().length === 0) {
      if (this.clearTimer === 0) Sound.play("cleared");
      this.clearTimer += dt;
      if (this.clearTimer > 2) this.finishLevel();
    }
  },

  finishLevel() {
    this.resetCamera();
    if (this.level >= GameData.maxLevel) { if (this.keepRun) RunSave.clear(); this.over = 6; this.won = true; }
    else if (Upgrade.due(this.level)) Upgrade.open(this);
    else Shop.open(this);
  },

  // Camera follows the middle of the living heroes and keeps everyone on screen.
  updateCamera() {
    const alive = this.heroes.filter(h => !h.dead), src = alive.length ? alive : this.heroes;
    const cx = src.reduce((s, h) => s + h.x, 0) / src.length;
    const cy = src.reduce((s, h) => s + h.y, 0) / src.length - 8;
    const mw = Room.width() * 16, mh = Room.height() * 16;
    this.camX = mw <= W ? (mw - W) / 2 : Math.max(0, Math.min(mw - W, cx - W / 2));
    this.camY = mh <= H ? (mh - H) / 2 : Math.max(0, Math.min(mh - H, cy - H / 2));
    Sound.listen(this.camX + W / 2, this.camY + H / 2);
    for (const h of alive) {
      const nx = Math.max(this.camX + 8, Math.min(this.camX + W - 8, h.x));
      const ny = Math.max(this.camY + 30, Math.min(this.camY + H - 2, h.y));
      if ((nx !== h.x || ny !== h.y) && !Room.boxBlocked(nx, ny, 10, 6)) { h.x = nx; h.y = ny; }
    }
    // The lean toward the vault comes after keeping heroes on screen, so it never drags them along.
    const n = this.nudge;
    if (n && n.t < GameData.vault.nudge) {
      const k = Math.sin(n.t / GameData.vault.nudge * Math.PI), lean = d => Math.max(-48, Math.min(48, d)) * k;
      this.camX += lean(n.x - (this.camX + W / 2)); this.camY += lean(n.y - (this.camY + H / 2));
    }
  },

  // Screen shake: explosions add to a decaying amplitude (px). Barrels shake
  // harder, chain reactions add a little more up to a cap; fireballs barely.
  addShake(kind) {
    const S = GameData.shake;
    if (kind === "barrel") this.shakeAmp = Math.min(S.max, this.shakeAmp > 0.5 ? this.shakeAmp + S.chainAdd : Math.max(this.shakeAmp || 0, S.barrel));
    else this.shakeAmp = Math.max(this.shakeAmp || 0, S.fireball);
  },

  draw() {
    // Shake moves the whole frame; fill first so the edges never show stale pixels.
    const amp = Pause.active ? 0 : this.shakeAmp || 0;
    const sx = amp > 0 ? Math.round((Math.random() * 2 - 1) * amp) : 0, sy = amp > 0 ? Math.round((Math.random() * 2 - 1) * amp) : 0;
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(sx, sy);
    this.drawFrame();
    ctx.restore();
    if (Pause.active) Pause.draw();
  },

  drawFrame() {
    Void.draw(ctx, this.camX, this.camY, this.time, W, H);
    ctx.save();
    ctx.translate(-Math.round(this.camX), -Math.round(this.camY));
    Room.drawFloor(ctx);
    Traps.draw(ctx);
    Room.drawWalls(ctx, this.time);
    const ents = [...Room.props(), ...this.pickups, ...this.enemies.filter(e => !e.ghost), ...this.heroes, ...this.bombs, ...this.projectiles, ...this.hostile, ...this.explosions, ...this.effects, ...Traps.sprites()]
      .sort((a, b) => a.y - b.y);
    const lit = ents.some(e => e.lightOnly) ? this.lightCircles() : null;
    for (const e of ents) {
      if (e.lightOnly) { this.drawInLight(e, lit); continue; }
      const white = e.hitT > 0 && !lowDetail();      // just hit: drawn as a white shape
      if (white) ctx.filter = "brightness(0) invert(1)";
      if (e.fall && !(e instanceof Hero)) {        // enemy dropping into a trap door: shrink
        const s = Math.max(0.05, 1 - e.fall.t / GameData.traps.enemyFallTime);
        ctx.save(); ctx.translate(e.x, e.y); ctx.scale(s, s); ctx.translate(-e.x, -e.y); e.draw(ctx); ctx.restore();
      } else if (e.z > 0) {
        Launch.drawShadow(ctx, e);
        ctx.save(); ctx.translate(0, -Math.round(e.z)); e.draw(ctx); ctx.restore();
      } else e.draw(ctx);
      if (white) ctx.filter = "none";
      if (e.burn > 0 && !(e.dying > 0)) Power.drawFlames(ctx, e, this.time);
      if (e.dizzy > 0 && !e.dead && !(e.dying > 0)) Launch.drawDizzy(ctx, e, this.time, e.boss ? 40 : e instanceof Hero ? 27 : 21);
    }
    ctx.restore();
    this.drawLights();
    // Fog of war over everything: unexplored floor, walls and void are the same
    // black, with a soft round edge around what has been revealed.
    Lighting.drawFog(ctx, Math.round(this.camX), Math.round(this.camY), W, H);
    // Phantoms show through darkness and fog, so players see them coming.
    ctx.save();
    ctx.translate(-Math.round(this.camX), -Math.round(this.camY));
    for (const e of this.enemies) if (e.ghost) e.draw(ctx);
    ctx.restore();
    if (this.flash > 0) { ctx.fillStyle = `rgba(225,235,255,${Math.min(1, this.flash) * 0.6})`; ctx.fillRect(0, 0, W, H); }   // lightning
    this.drawHud();
    if (this.shop) Shop.draw(this);
    if (this.upgrade) Upgrade.draw(this);
  },

  // Where light reaches (hero light, torches, braziers, fireball / bolt glow, explosions):
  // circles {x, y, r} slightly inside the real light so the edge of the glow shows nothing.
  lightCircles() {
    const c = [];
    for (const h of this.heroes) if (!h.dead) c.push({ x: h.x, y: h.y - 10, r: 70, oy: h.y - 3 });
    for (const p of this.projectiles) if (p.kind === "bolt" || p.kind === "fire") c.push({ x: p.x, y: p.y, r: 52 });
    for (const f of this.effects) if (f.netKind === "bolt") c.push({ x: f.x, y: f.y - 6, oy: f.y - 3, r: 70 * Math.max(0.3, 1 - f.t / f.dur) });
    for (const e of this.enemies) if (e.burn > 0) c.push({ x: e.x, y: e.y - 8, oy: e.y - 3, r: 30 });
    for (const h of this.heroes) if (h.burn > 0) c.push({ x: h.x, y: h.y - 8, oy: h.y - 3, r: 30 });
    c.push(...Traps.lights());
    for (const p of this.hostile) if (p.kind === "fireball" || p.kind === "ice") c.push({ x: p.x, y: p.y, r: 50 });
    for (const x of this.explosions) c.push({ x: x.x, y: x.y, r: (x.r * 2.5 + 20) * Math.max(0.3, x.power) });
    for (const b of this.bombs) if (b.landed) c.push({ x: b.x, y: b.y - 6, r: 24 });
    for (const t of Room.torches()) if (Lighting.isExplored(t.c, t.r + 1)) c.push({ x: t.x, y: t.y, oy: (t.r + 1) * 16 + 2, r: 62 });
    for (const b of Room.blockerList("brazier")) if (Lighting.isExplored(b.c, b.r)) c.push({ x: b.x, y: b.y - 14, r: 66 });
    return c;
  },
  // Draw an entity only inside the light circles (completely hidden elsewhere).
  drawInLight(e, circles) {
    const near = circles.filter(c => Math.hypot(c.x - e.x, c.y - (e.y - 10)) < c.r + 16 && Sight.sees(c.x, c.oy === undefined ? c.y : c.oy, e.x, e.y - 8));
    if (!near.length) return;
    ctx.save();
    ctx.beginPath();
    for (const c of near) { ctx.moveTo(c.x + c.r, c.y); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2); }
    ctx.clip();
    e.draw(ctx);
    if (e.burn > 0 && !(e.dying > 0)) Power.drawFlames(ctx, e, this.time);
    ctx.restore();
  },

  drawLights() {
    const flick = k => 1 + Math.sin(this.time * 13 + k) * 0.04 + Math.sin(this.time * 29 + k * 3) * 0.03;
    Lighting.begin();
    for (const h of this.heroes) {
      if (h.dead) continue;
      Lighting.add(h.x, h.y - 10, 78, false, 1, h.x, h.y - 3);
      Lighting.reveal(h.x, h.y - 8, 60, h.x, h.y - 3);
    }
    for (const p of this.projectiles) {
      if (p.kind === "fire") { Lighting.add(p.x, p.y, 70 * flick(p.t * 9), true, 1); Lighting.reveal(p.x, p.y, 46); continue; }
      if (p.kind === "axe") { Lighting.add(p.x, p.y, 36, false, 0.7); Lighting.reveal(p.x, p.y, 30); continue; }
      if (p.kind !== "bolt") continue;
      Lighting.add(p.x, p.y, 60 * flick(p.x), true);
      Lighting.reveal(p.x, p.y, 40);
    }
    for (const f of this.effects) {          // lightning: a burst of cold light where each bolt lands
      if (f.netKind !== "bolt") continue;
      const k = Math.max(0, 1 - f.t / f.dur);
      Lighting.add(f.x, f.y - 6, 40 + 70 * k, "cold", 0.5 + 0.5 * k, f.x, f.y - 3);
      Lighting.reveal(f.x, f.y - 6, 30 + 40 * k, f.x, f.y - 3);
    }
    if (!lowDetail()) for (const f of this.effects) if (f.netKind === "stuck" && f.fire) Lighting.add(f.x, f.y - f.h, 16, true, 0.6, f.x, f.y - 3);
    for (const e of this.enemies) if (e.burn > 0 && !(e.dying > 0)) { Lighting.add(e.x, e.y - 8, 34 * flick(e.x), true, 0.8, e.x, e.y - 3); Lighting.reveal(e.x, e.y - 8, 24, e.x, e.y - 3); }
    for (const h of this.heroes) if (h.burn > 0 && !h.dead) { Lighting.add(h.x, h.y - 8, 34 * flick(h.x), true, 0.8, h.x, h.y - 3); }
    for (const l of Traps.lights()) { Lighting.add(l.x, l.y, l.r * flick(l.x + l.y), true); Lighting.reveal(l.x, l.y, 30); }
    for (const h of this.heroes) if (h.charge > 0 && !h.dead) Lighting.add(h.x, h.y - 10, 24 + 22 * h.charge, h.p.cls === "mage" ? "cold" : h.p.cls === "ranger" ? true : false, 0.4 + 0.4 * (h.charge >= 1 ? 0.5 + 0.5 * Math.sin(this.time * 18) : h.charge), h.x, h.y - 3);
    for (const p of this.hostile) {
      if (p.kind === "ice") { Lighting.add(p.x, p.y, 55, "cold"); Lighting.reveal(p.x, p.y, 36); continue; }
      if (p.kind !== "fireball") continue;
      Lighting.add(p.x, p.y, 60 * flick(p.x), true);
      Lighting.reveal(p.x, p.y, 40);
    }
    for (const e of this.enemies) if (e.windup > 0) Lighting.add(e.x, e.y - 14, 30, e.shot === "ice" ? "cold" : true, 0.8, e.x, e.y - 3);
    for (const h of this.heroes) if (h.frozen > 0) Lighting.add(h.x, h.y - 10, 30, "cold", 0.6, h.x, h.y - 3);
    for (const b of this.bombs) if (b.landed) Lighting.add(b.x, b.y - 6, 28, true, 0.7);
    for (const x of this.explosions) {
      Lighting.add(x.x, x.y, (100 * x.power + 20) * x.r / 20, true, x.power);
      Lighting.reveal(x.x, x.y, 70);
    }
    for (const t of Room.torches()) {
      if (Lighting.isExplored(t.c, t.r + 1)) Lighting.add(t.x, t.y, 70 * flick(t.seed), true, 0.9, t.x, (t.r + 1) * 16 + 2);
    }
    for (const b of Room.blockerList("brazier")) {
      if (Lighting.isExplored(b.c, b.r)) Lighting.add(b.x, b.y - 14, 75 * flick(b.seed), true, 0.9);
    }
    // An open vault glows blue, so it can be seen from afar.
    const vault = Room.vaultDoor();
    if (vault && vault.open) { Lighting.add(vault.x, vault.y, 46 * flick(3), "cold", 0.8); Lighting.reveal(vault.x, vault.y, 40); }
    // The exit glows once someone has seen it.
    if (this.stairs && Lighting.isExplored(this.stairs.c, this.stairs.r)) {
      Lighting.add(this.stairs.x, this.stairs.y - 6, 40 * flick(7), false, 0.8);
    }
    Lighting.draw(ctx, Math.round(this.camX), Math.round(this.camY), W, H);
  },

  // Player panels in the four corners; level in the top middle.
  drawHud() {
    const RES_COLORS = { armor: "#a9bccf", mana: "#4ea8ff", ammo: "#ffd23f", fury: "#ff7a2e" };
    this.heroes.forEach(h => {
      const i = h.slot, right = i % 2 === 1, bottom = i >= 2;
      const hearts = Math.ceil(h.maxHp / 2), panelW = 14 + hearts * 10;
      const x = right ? W - 6 - panelW : 6, y = bottom ? H - 30 : 4;
      const col = GameData.playerColors[i];
      text("P" + (i + 1), x, y + 9, col, 8, "left");
      for (let k = 0; k < hearts; k++) {
        const v = h.hp - k * 2;
        const name = v >= 2 ? "ui_heart_full" : v === 1 ? "ui_heart_half" : "ui_heart_empty";
        Sprites.draw(ctx, name, x + 12 + k * 10, y - 2, { ax: 0, ay: 0 });
      }
      // Resource bar (armor / mana / reload).
      const bw = hearts * 10, by = y + 15;
      ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(x + 13, by, bw, 4);
      ctx.fillStyle = RES_COLORS[h.cls.resource] || "#fff";
      ctx.fillRect(x + 13, by, Math.round(bw * Math.max(0, Math.min(1, h.resFrac()))), 4);
      if (h.cls.resource === "fury" && h.res >= h.resMax && Math.floor(this.time * 8) % 2) { ctx.fillStyle = "#fff3b0"; ctx.fillRect(x + 13, by, bw, 4); }     // full Fury flashes
      if (h.cls.resource === "ammo" && h.reloading <= 0) text(Math.ceil(h.res) + "", x + 15 + bw, by + 4, "#ffd23f", 6, "left");
      if (Power.level(h)) text(Power.name(h) + " Lv" + Power.level(h), right ? W - 6 : x, bottom ? y - 3 : by + 21, col, 6, right ? "right" : "left");
      // Bottom row: gold, then the ability with its power attack icon (grey while that can't be used).
      // Right-hand panels mirror it (gold at the screen edge, the ability to its left) so long names stay on screen.
      const ab = h.ability(), usable = !h.dead && Power.usable(h), gold = h.gold + "g";
      ctx.font = "7px monospace";
      const goldW = ctx.measureText(gold).width;
      const label = ab ? (h.abilityCd <= 0 ? ab.name : ab.name + " " + Math.ceil(h.abilityCd)) : "", labelColor = ab && h.abilityCd <= 0 ? (ab.color || "#e8dcc8") : "#6b5d73";
      if (right) {
        text(gold, W - 6, by + 12, "#ffd23f", 7, "right");
        const nameW = ctx.measureText(label).width, nx = W - 6 - goldW - 6;
        if (ab) text(label, nx, by + 12, labelColor, 7, "right");
        Power.drawIcon(ctx, h.p.cls, Math.round(nx - nameW - 10), by + 4.5, usable);
      } else {
        text(gold, x + 13, by + 12, "#ffd23f", 7, "left");
        const ix = Math.max(x + 39, Math.round(x + 13 + goldW + 4));
        Power.drawIcon(ctx, h.p.cls, ix, by + 4.5, usable);
        if (ab) text(label, ix + 10, by + 12, labelColor, 7, "left");
      }
    });
    text("Level " + this.level + " / " + GameData.maxLevel, W / 2 - 6, 12, "#e8dcc8", 8, "right");
    text("Score " + this.score(), W / 2 + 6, 12, "#ffd23f", 8, "left");
    if (this.banner > 0) {
      text("Level " + this.level, W / 2, H / 2 - 30, "#ffd23f", 16);
      if (this.levelName) text(this.levelName, W / 2, H / 2 - 14, "#e8dcc8", 9);
      if (this.exitMode === "boss") text("Defeat the boss to escape", W / 2, H / 2, "#ff5a4e", 8);
    }
    if (this.gathering) text("Everyone to the stairs to go down", W / 2, H - 36, "#ffd23f", 8);
    const b = this.boss;
    if (b && !b.removed && !(b.dying > 0) && this.heroes.some(h => !h.dead && Math.hypot(h.x - b.x, h.y - b.y) < b.sight + 60)) {
      const bw = 180, bx = (W - bw) / 2;
      text(b.bossName, W / 2, 24, "#ff5a4e", 8);
      ctx.fillStyle = "rgba(0,0,0,0.7)"; ctx.fillRect(bx - 1, 27, bw + 2, 6);
      ctx.fillStyle = "#c0262b"; ctx.fillRect(bx, 28, Math.round(bw * Math.max(0, b.hp / b.maxHp)), 4);
    }
    if (this.clearTimer > 0) text(this.exitMode === "boss" ? "The boss is defeated!" : "All enemies defeated!", W / 2, H / 2 - 30, "#5ee07a", 14);
    else if (this.exitMode !== "boss" && this.startEnemies > 0) text(this.foes().length + " enemies left", W / 2, 22, "#8c7d94", 7);
    if (this.over > 0) {
      ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(0, 0, W, H);
      if (this.won) text("You conquered all " + GameData.maxLevel + " levels!", W / 2, H / 2, "#ffd23f", 14);
      else text("Your party fell on level " + this.level, W / 2, H / 2, "#ff5a4e", 14);
    }
  }
};
