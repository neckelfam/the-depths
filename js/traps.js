// Floor traps. The map chars live in the Room grid (they are walkable floor):
//   R  trap door (red)    - drops a hero back to the start ladder, kills enemies
//   Y  arrow plate (yellow) - click, short warning, then an arrow flies across
//      the plate's row or column (the longer clear run) from the far wall
//   > < ^ v  conveyor (rolling logs) - pushes heroes, enemies and pickups that way
//   %  tornado tile (grey-blue)  - sends a twister across the map that throws what it touches (tornado.js)
//   P  blue pressure plate - opens the level's vault door (V) for a while. With two plates on a
//      level, two different heroes must stand on both at once (a lone hero needs only one).
// Traps.load() scans the Room after it loads; Traps.update(dt, world) runs them;
// Traps.draw(ctx) draws them over the floor.
const Traps = (() => {
  const T = 16;
  let list = [], belts = new Map(), rumbleT = 0, time = 0;
  const BELT = { ">": [1, 0], "<": [-1, 0], "^": [0, -1], "v": [0, 1] };

  function load() {
    list = []; belts = new Map();
    findVault();
    for (let r = 0; r < Room.height(); r++) {
      for (let c = 0; c < Room.width(); c++) {
        const ch = Room.tileAt(c, r);
        if (ch === "R") list.push({ kind: "door", c, r, x: c * T + 8, y: r * T + 8, t: -1 });
        if (BELT[ch]) {
          const b = { kind: "belt", c, r, x: c * T + 8, y: r * T + 8, dx: BELT[ch][0], dy: BELT[ch][1] };
          list.push(b); belts.set(c + "," + r, b);
        }
        if (ch === "Y") list.push({ kind: "plate", c, r, x: c * T + 8, y: r * T + 8, cd: 0, warn: 0, shot: null });
        if (ch === "%") list.push(Tornado.make(c, r));
        if (ch === "P") list.push({ kind: "vplate", c, r, x: c * T + 8, y: r * T + 8, down: false });
        const hazard = Hazards.make(ch, c, r);                              // timed traps (hazards.js)
        if (hazard) list.push(hazard);
      }
    }
  }

  // Tile under an entity's feet.
  const tileOf = ent => [Math.floor(ent.x / T), Math.floor((ent.y - 3) / T)];
  const on = (ent, d) => { const [c, r] = tileOf(ent); return c === d.c && r === d.r; };
  const grounded = ent => !ent.air && !(ent.z > 0) && !ent.fall && !ent.floats && !ent.rooted;     // rooted: worms and egg sacs

  // Trap door timeline (seconds since it was triggered): swings open, stays open,
  // swings shut, then resets (t = -1).
  const OPEN = 0.2, HOLD = 1.2, SHUT = 0.25;
  function openness(d) {
    if (d.t < 0) return 0;
    if (d.t < OPEN) return d.t / OPEN;
    if (d.t < HOLD) return 1;
    return Math.max(0, 1 - (d.t - HOLD) / SHUT);
  }

  // Line of fire for a plate: the longer clear run through it (row or column),
  // starting at the far end. Returns { x, y, dx, dy } just inside the start wall.
  function lineOfFire(p) {
    const clear = (c, r) => !Room.solidAt(c * T + 8, r * T + 8);
    const ends = (dc, dr) => {
      let a = 0, b = 0;
      while (clear(p.c - dc * (a + 1), p.r - dr * (a + 1))) a++;
      while (clear(p.c + dc * (b + 1), p.r + dr * (b + 1))) b++;
      return { a, b, len: a + b + 1 };
    };
    const hz = ends(1, 0), vt = ends(0, 1);
    const useH = hz.len > vt.len || (hz.len === vt.len && Math.random() < 0.5);
    const e = useH ? hz : vt, [dc, dr] = useH ? [1, 0] : [0, 1];
    const fromLow = e.a > e.b || (e.a === e.b && Math.random() < 0.5);  // start at the far end
    const k = fromLow ? -e.a : e.b, dir = fromLow ? 1 : -1;
    const sc = p.c + dc * k, sr = p.r + dr * k;
    // Horizontal arrows fly at body height; vertical ones down the tile's middle.
    return { x: sc * T + 8 - dc * dir * 6, y: useH ? sr * T + 6 : sr * T + 8 - dr * dir * 6, dx: dc * dir, dy: dr * dir };
  }

  function updatePlate(p, dt, world) {
    const G = GameData.traps;
    p.cd = Math.max(0, p.cd - dt);
    if (p.warn > 0) {
      p.warn -= dt;
      if (p.warn <= 0) {
        p.warn = 0;
        const s = p.shot;
        world.hostile.push(new HostileShot("trapArrow", s.x, s.y, s.dx, s.dy,
          { speed: G.arrowSpeed, heroDmg: G.arrowHeroDamage, dmg: G.arrowDamage + world.level, hurtsEnemies: true }));
        Sound.play("whoosh", s);
      }
      return;
    }
    if (p.cd > 0) return;
    const stepped = world.heroes.some(h => !h.dead && grounded(h) && on(h, p)) ||
                    world.enemies.some(e => !e.removed && !(e.dying > 0) && grounded(e) && on(e, p));
    if (!stepped) return;
    p.cd = G.plateCooldown; p.warn = G.plateWarn; p.shot = lineOfFire(p);
    Sound.play("click", p);
  }

  // Free floor next to the nearest living teammate: not in a wall, crate or closed
  // door, not on a trap, and not behind a wall from the teammate.
  function respawnSpot(h, world) {
    const mates = world.heroes.filter(o => o !== h && !o.dead && !o.fall);
    if (!mates.length) return world.startPos || { x: h.x, y: h.y };
    const m = mates.reduce((a, b) => Math.hypot(a.x - h.x, a.y - h.y) <= Math.hypot(b.x - h.x, b.y - h.y) ? a : b);
    for (const dist of [14, 20, 28]) {
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4, x = m.x + Math.cos(a) * dist, y = m.y + Math.sin(a) * dist;
        const [c, r] = tileOf({ x, y });
        if (Room.boxBlocked(x, y, 10, 6) || "RYALHP%".includes(Room.tileAt(c, r))) continue;
        if (world.lineOfSight && !world.lineOfSight(m.x, m.y - 3, x, y - 3)) continue;
        return { x, y };
      }
    }
    return { x: m.x, y: m.y };
  }

  // Conveyors add their own motion to anything standing on them. Each axis is
  // moved separately and stops at walls, so walking with a belt is faster,
  // against it slower, and across it drifts you sideways.
  function updateBelts(dt, world) {
    if (!belts.size) return;
    const sp = GameData.belts.speed * dt;
    let heroOn = null;
    const push = (ent, w, h) => {
      if (!grounded(ent)) return false;
      const [c, r] = tileOf(ent), b = belts.get(c + "," + r);
      if (!b) return false;
      const nx = ent.x + b.dx * sp, ny = ent.y + b.dy * sp;
      const blocked = (x, y) => w ? Room.boxBlocked(x, y, w, h) : Room.solidAt(x, y - 2);
      if (b.dx && !blocked(nx, ent.y)) ent.x = nx;
      if (b.dy && !blocked(ent.x, ny)) ent.y = ny;
      return true;
    };
    for (const h of world.heroes) if (!h.dead && push(h, 10, 6)) heroOn = h;
    for (const e of world.enemies) if (!e.removed && !(e.dying > 0)) push(e, 10, 6);
    for (const p of world.pickups || []) if (!p.removed && !(p.pop > 0)) push(p, 0, 0);
    // Quiet rumble while a hero rides a belt.
    rumbleT -= dt;
    if (heroOn && rumbleT <= 0) { Sound.play("belt", heroOn); rumbleT = 0.3; }
  }

  // ---- The team vault ----
  let held = false, vaultLeft = 0, tickT = 0, inside = new Set();     // inside: the vault's floor tiles "c,r"
  // The vault is the smaller side of its door.
  function findVault() {
    const d = Room.vaultDoor();
    inside = new Set(); held = false; vaultLeft = 0;
    if (!d) return;
    const door = new Set(d.cells.map(([c, r]) => c + "," + r));
    const flood = (sc, sr) => {
      const seen = new Set(), q = [];
      const visit = (c, r) => { const ch = Room.tileAt(c, r), k = c + "," + r; if (ch !== undefined && ch !== "#" && !door.has(k) && !seen.has(k)) { seen.add(k); q.push([c, r]); } };
      visit(sc, sr);
      for (let i = 0; i < q.length && q.length < 200; i++) { const [c, r] = q[i]; visit(c + 1, r); visit(c - 1, r); visit(c, r + 1); visit(c, r - 1); }
      return seen;
    };
    const sides = (d.side ? [[d.c - 1, d.r], [d.c + 1, d.r]] : [[d.c, d.r - 1], [d.c, d.r + 1]]).map(([c, r]) => flood(c, r)).filter(s => s.size);
    if (sides.length) inside = sides.reduce((a, b) => b.size < a.size ? b : a);
  }
  // Are the plates pressed the way they must be?
  function platesHeld(plates, world) {
    const alive = world.heroes.filter(h => !h.dead);
    const on1 = plates.map(p => alive.filter(h => grounded(h) && on(h, p)));
    for (const [i, p] of plates.entries()) p.down = on1[i].length > 0;
    if (plates.length < 2 || alive.length < 2) return plates.some(p => p.down);
    return on1.some((a, i) => on1.some((b, j) => i < j && a.some(h => b.some(o => o !== h))));
  }
  function updateVault(dt, world) {
    const plates = list.filter(p => p.kind === "vplate"), d = Room.vaultDoor();
    if (!plates.length || !d) return;
    const V = GameData.vault, was = held;
    held = platesHeld(plates, world);
    if (held && !was) {
      vaultLeft = V.open; tickT = 1;
      Sound.play("plate", plates.find(p => p.down));
      if (!d.open) { d.open = true; Sound.play("vaultOpen", d); if (world.lookAt) world.lookAt(d.x, d.y); }
    }
    if (!d.open) return;
    vaultLeft -= dt; tickT -= dt;
    if (vaultLeft > 0) {
      if (tickT <= 0) { Sound.play("vaultTick", d); tickT = vaultLeft < 4 ? 0.5 : 1; }
      return;
    }
    // Time is up, but never shut anyone in the vault or inside the doorway.
    if (world.heroes.some(h => !h.dead && inside.has(tileOf(h).join(",")))) return;
    d.open = false;
    const stuck = e => Room.boxBlocked(e.x, e.y, 10, 6);
    if (world.heroes.some(h => !h.dead && stuck(h)) || world.enemies.some(e => !e.removed && !e.floats && stuck(e))) { d.open = true; return; }
    Sound.play("vaultClose", d);
  }

  function update(dt, world) {
    const G = GameData.traps;
    time += dt;
    updateVault(dt, world);
    updateBelts(dt, world);
    for (const p of list) if (p.kind === "plate") updatePlate(p, dt, world);
    for (const h of list) if (h.hazard) Hazards.update(h, dt, world);
    for (const p of list) {
      if (p.kind !== "tornado") continue;
      const stepped = p.cd <= dt && (world.heroes.some(h => !h.dead && grounded(h) && on(h, p)) ||
                      world.enemies.some(e => !e.removed && !(e.dying > 0) && grounded(e) && on(e, p)));
      Tornado.update(p, dt, world, stepped);
    }
    for (const d of list) {
      if (d.kind !== "door") continue;
      if (d.t >= 0) {
        const before = d.t;
        d.t += dt;
        if (before < HOLD && d.t >= HOLD) Sound.play("trapClose", d);
        if (d.t >= HOLD + SHUT) d.t = -1;
      }
      // Anyone on a closed door, or walking onto an open one, falls in.
      if (d.t >= HOLD) continue;
      const victims = [
        ...world.heroes.filter(h => !h.dead && grounded(h) && on(h, d)),
        ...world.enemies.filter(e => !e.boss && !e.removed && !(e.dying > 0) && grounded(e) && on(e, d))
      ];
      if (!victims.length) continue;
      if (d.t < 0) { d.t = 0; Sound.play("trapOpen", d); }
      for (const v of victims) {
        v.fall = { t: 0 };
        v.x = d.x; v.y = d.y + 4;
        Sound.play("fall", v);
      }
    }

    // Falling heroes: after a moment they lose half their health (never the last
    // point) and climb back out next to the nearest living teammate (or at the
    // start ladder when nobody else is alive), blinking and invulnerable.
    for (const h of world.heroes) {
      if (!h.fall) continue;
      h.fall.t += dt;
      if (h.fall.t < G.fallTime) continue;
      h.fall = null;
      if (!(h.frozen > 0)) h.hp = Math.max(1, h.hp - Math.ceil(h.hp / 2));
      Sound.play("heroHurt", h);
      if (typeof Input !== "undefined") Input.rumble(h.p.device, 0.7, 200);
      const s = respawnSpot(h, world);
      h.x = s.x; h.y = s.y;
      h.inv = h.blink = G.blinkTime;
    }
    // Falling enemies are gone for good.
    for (const e of world.enemies) {
      if (!e.fall) continue;
      e.fall.t += dt;
      if (e.fall.t >= G.enemyFallTime && !e.removed) { e.removed = true; if (world.countKill) world.countKill(e); }
    }
  }

  // Red trap door: two hinged halves that swing down into a black pit.
  function drawDoor(ctx, d) {
    const x = d.c * T, y = d.r * T, o = openness(d);
    ctx.fillStyle = "#2a0607"; ctx.fillRect(x, y, T, T);                 // frame
    ctx.fillStyle = "#050205"; ctx.fillRect(x + 1, y + 1, T - 2, T - 2);  // pit
    const w = Math.round(7 * (1 - o));
    if (w <= 0) return;
    for (const side of [0, 1]) {
      const hx = side ? x + T - 1 - w : x + 1;                           // hinged at the outer edge
      ctx.fillStyle = "#a3262a"; ctx.fillRect(hx, y + 1, w, T - 2);
      ctx.fillStyle = "#cf3d40"; ctx.fillRect(hx, y + 1, w, 1);
      ctx.fillStyle = "#6e1518"; ctx.fillRect(hx, y + 5, w, 1); ctx.fillRect(hx, y + 10, w, 1);
      if (o === 0) { ctx.fillStyle = "#d9c27a"; ctx.fillRect(side ? x + 9 : x + 6, y + 7, 1, 2); }   // ring pulls
    }
  }

  // Yellow pressure plate. Sinks while recharging; flashes during the warning,
  // and a red spark marks the wall the arrow will come from.
  function drawPlate(ctx, p) {
    const x = p.c * T, y = p.r * T, down = p.cd > 0;
    const flash = p.warn > 0 && Math.floor(p.warn * 20) % 2 === 0;
    ctx.fillStyle = "#3d3410"; ctx.fillRect(x + 2, y + 2, 12, 12);
    ctx.fillStyle = flash ? "#fff4b0" : down ? "#9c7c16" : "#e0b52a";
    ctx.fillRect(x + 3, y + (down ? 4 : 3), 10, down ? 9 : 10);
    if (!down) { ctx.fillStyle = "#ffe066"; ctx.fillRect(x + 3, y + 3, 10, 1); ctx.fillStyle = "#a8861a"; ctx.fillRect(x + 3, y + 12, 10, 1); }
    if (p.warn > 0 && p.shot && flash) { ctx.fillStyle = "#ff5a4e"; ctx.fillRect(Math.round(p.shot.x) - 1, Math.round(p.shot.y) - 1, 3, 3); }
  }

  // Conveyor: rolling logs across the direction of travel, sliding along it,
  // with a faint chevron showing the way it pushes.
  function drawBelt(ctx, b) {
    const x = b.c * T, y = b.r * T, horiz = b.dx !== 0, dir = b.dx || b.dy;
    ctx.fillStyle = "#1a120c"; ctx.fillRect(x, y, T, T);
    const off = ((time * GameData.belts.speed * dir) % 4 + 4) % 4;
    for (let k = -1; k < 5; k++) {
      const p = Math.round(k * 4 + off);
      if (p < 0 || p > T - 3) continue;
      if (horiz) {
        ctx.fillStyle = "#6b4426"; ctx.fillRect(x + p, y + 1, 3, T - 2);
        ctx.fillStyle = "#9a6a3c"; ctx.fillRect(x + p, y + 1, 1, T - 2);
        ctx.fillStyle = "#3a2414"; ctx.fillRect(x + p + 2, y + 1, 1, T - 2);
      } else {
        ctx.fillStyle = "#6b4426"; ctx.fillRect(x + 1, y + p, T - 2, 3);
        ctx.fillStyle = "#9a6a3c"; ctx.fillRect(x + 1, y + p, T - 2, 1);
        ctx.fillStyle = "#3a2414"; ctx.fillRect(x + 1, y + p + 2, T - 2, 1);
      }
    }
    // Chevron pointing the way the belt moves.
    ctx.fillStyle = "rgba(255,210,63,0.55)";
    for (let i = 0; i < 3; i++) {
      const a = i - 1, s = 2 - Math.abs(a);   // arrow head: 3 rows, tip forward
      if (horiz) ctx.fillRect(x + 7 + dir * s, y + 7 + a, 2, 1);
      else ctx.fillRect(x + 7 + a, y + 7 + dir * s, 1, 2);
    }
  }

  // Blue pressure plate: sinks and lights up while someone stands on it.
  function drawVaultPlate(ctx, p) {
    const x = p.c * T, y = p.r * T;
    ctx.fillStyle = "#0c1838"; ctx.fillRect(x + 1, y + 1, 14, 14);
    ctx.fillStyle = p.down ? "#8fc4ff" : "#2f6fe0"; ctx.fillRect(x + 3, y + (p.down ? 4 : 3), 10, p.down ? 9 : 10);
    if (!p.down) { ctx.fillStyle = "#8fc4ff"; ctx.fillRect(x + 3, y + 3, 10, 1); ctx.fillStyle = "#1c3f8a"; ctx.fillRect(x + 3, y + 12, 10, 1); }
    ctx.fillStyle = p.down ? "#ffffff" : "#cfe4ff"; ctx.fillRect(x + 7, y + 7, 2, 2);
  }

  function draw(ctx) {
    for (const d of list) {
      if (d.kind === "door") drawDoor(ctx, d);
      else if (d.kind === "belt") drawBelt(ctx, d);
      else if (d.hazard) Hazards.drawFloor(ctx, d);
      else if (d.kind === "vplate") drawVaultPlate(ctx, d);
      else if (d.kind === "tornado") Tornado.drawFloor(ctx, d, time);
      else drawPlate(ctx, d);
    }
  }

  // Belt animation only (a joined network device doesn't run the traps itself).
  const tick = dt => { time += dt; for (const h of list) { if (h.hazard) Hazards.tick(h, dt); if (h.twisters) for (const w of h.twisters) Tornado.tick(w, dt); } };
  const lights = () => list.filter(h => h.hazard).flatMap(Hazards.lights);
  // Moving parts of the timed traps, to draw among the heroes and enemies.
  const sprites = () => list.filter(h => h.hazard).map(Hazards.sprite)
    .concat(list.flatMap(p => p.twisters || []).map(w => ({ x: w.x, y: w.y, draw: ctx => Tornado.draw(ctx, w) })));

  return { load, update, draw, tick, sprites, lights, list: () => list, tileOf };
})();
