// Timed traps: things that move on their own rhythm. They live in the Traps list (traps.js), so the
// network snapshot carries them; everything about one follows from the map and its clock `t`.
//   A  swinging axe: a pendulum blade across the corridor. A hit costs 1 heart.
//   L  swinging log on ropes: throws you like a barrel blast (stunned 1 s), no damage.
//   H  flamethrower: the nozzle is on the wall beside H; every few seconds it burns a line of 3-4 tiles
//      out from there, after a puff of smoke. Fire hurts and sets heroes and enemies burning.
// Their floor tiles are tinted a little, so sharp players can spot them.
const Hazards = (() => {
  const T = 16;
  const KIND = { A: "axe", L: "log", H: "flame" };
  const TINT = { axe: "rgba(160,45,20,0.2)",             // faint rust red
                 log: "rgba(125,80,30,0.24)",             // faint brown
                 flame: "rgba(55,55,60,0.34)" };          // faint soot grey

  const mapWall = (c, r) => { const ch = Room.tileAt(c, r); return ch === undefined || ch === "#" || ch === "C"; };

  // The floor a swinging trap on (c, r) sweeps: the shorter way across (so across a corridor),
  // at most `max` tiles. horiz: it swings left and right.
  function strip(c, r, max, wall = mapWall) {
    const run = (dx, dy) => {
      let a = 0, b = 0;
      while (a < 12 && !wall(c - dx * (a + 1), r - dy * (a + 1))) a++;
      while (b < 12 && !wall(c + dx * (b + 1), r + dy * (b + 1))) b++;
      return [a, b];
    };
    const h = run(1, 0), v = run(0, 1), horiz = h[0] + h[1] <= v[0] + v[1];
    let [a, b] = horiz ? h : v;
    while (a + b + 1 > max) if (a > b) a--; else b--;
    const tiles = [];
    for (let k = -a; k <= b; k++) tiles.push(horiz ? [c + k, r] : [c, r + k]);
    return { horiz, tiles };
  }

  // A flamethrower fires away from a wall beside its tile, the way with the longest run of floor
  // (up to `max` tiles). null if there is no wall to hang the nozzle on.
  function flameLine(c, r, max, wall = mapWall) {
    let best = null;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (!wall(c - dx, r - dy)) continue;
      const tiles = [];
      while (tiles.length < max && !wall(c + dx * tiles.length, r + dy * tiles.length)) tiles.push([c + dx * tiles.length, r + dy * tiles.length]);
      if (!best || tiles.length > best.tiles.length) best = { dx, dy, tiles };
    }
    return best;
  }

  // The trap for map symbol ch at (c, r), or null.
  function make(ch, c, r) {
    const kind = KIND[ch];
    if (!kind) return null;
    const G = GameData.hazards[kind];
    if (kind === "flame") {
      const f = flameLine(c, r, G.length);
      return f && { kind, hazard: true, c, r, dx: f.dx, dy: f.dy, tiles: f.tiles, x: c * T + 8 - f.dx * 8, y: r * T + 8 - f.dy * 8,
                    t: ((c * 7 + r * 13) % 10) / 10 * G.period, hits: new WeakMap() };
    }
    const s = strip(c, r, G.width);
    const [c0, r0] = s.tiles[0], [c1, r1] = s.tiles[s.tiles.length - 1];
    return { kind, hazard: true, c, r, horiz: s.horiz, tiles: s.tiles,
             x: (c0 + c1 + 1) * T / 2, y: (r0 + r1 + 1) * T / 2, half: Math.max(8, s.tiles.length * T / 2 - 4),
             t: ((c * 7 + r * 13) % 10) / 10 * G.period, hits: new WeakMap() };
  }

  // Where a swinging weight is now: offset from the middle, and the floor point under it.
  function swing(h) {
    const G = GameData.hazards[h.kind], off = Math.sin(h.t / G.period * Math.PI * 2) * h.half;
    return { off, x: h.horiz ? h.x + off : h.x, y: h.horiz ? h.y + 4 : h.y + off + 4, lift: (off / h.half) ** 2 * 6 };
  }
  // Is an entity's feet under the weight? long: its length across the swing.
  function under(ent, h, p, long) {
    const along = h.horiz ? ent.x - p.x : ent.y - 3 - (p.y - 4), across = h.horiz ? ent.y - 3 - h.y : ent.x - h.x;
    return Math.abs(along) < 8 && Math.abs(across) < long;
  }

  const heroNear = (h, world, d) => world.heroes.some(o => !o.dead && Math.hypot(o.x - h.x, o.y - h.y) < d);
  const reachable = e => !e.fall && !(e.z > 0) && !e.swallowed;
  // One hit per entity per `gap` seconds.
  function once(h, ent, gap) {
    const last = h.hits.get(ent);
    if (last !== undefined && h.clock - last < gap) return false;
    h.hits.set(ent, h.clock);
    return true;
  }

  // The log knocks whatever it meets the way it is going (a barrel-style launch).
  function throwOff(ent, h, p) {
    const way = Math.cos(h.t / GameData.hazards.log.period * Math.PI * 2) >= 0 ? 1 : -1;
    Launch.start(ent, ent.x - (h.horiz ? way * 10 : 0), ent.y - 8 - (h.horiz ? 0 : way * 10), GameData.hazards.log.throw);
    Sound.play("logHit", p);
  }

  function updateSwing(h, dt, world) {
    const G = GameData.hazards[h.kind], before = swing(h).off;
    h.t += dt; h.clock = (h.clock || 0) + dt;
    const p = swing(h);
    if (before * p.off <= 0 && before !== p.off && heroNear(h, world, 150)) Sound.play(h.kind + "Swing", p);
    for (const o of world.heroes) {
      if (o.dead || !reachable(o) || !under(o, h, p, G.long) || !once(h, o, 0.8)) continue;
      if (h.kind === "axe") o.hurt(G.heroDamage, "trap");
      else if (!o.air && !(o.dizzy > 0) && !(o.blink > 0)) throwOff(o, h, p);
    }
    for (const e of world.enemies) {
      if (e.removed || e.dying > 0 || e.untouchable || !reachable(e) || !under(e, h, p, G.long) || !once(h, e, 0.8)) continue;
      if (h.kind === "axe") { world.hurtEnemy(e, G.damage + world.level, p.x, p.y - 8, "melee"); Sound.play(world.hurtSound(e), e); }
      else if (!e.boss && !e.floats && !e.rooted && !e.air && !(e.dizzy > 0)) throwOff(e, h, p);       // bosses and ghosts are not thrown
    }
  }

  // ---- Flamethrower ----
  // "idle" | "warn" (smoke) | "fire"; k: 0..1 through that part. n: which blast this is.
  function phase(h) {
    const G = GameData.hazards.flame, p = h.t % G.period, n = Math.floor(h.t / G.period), fireAt = G.period - G.fire;
    if (p >= fireAt) return { name: "fire", k: (p - fireAt) / G.fire, n };
    if (p >= fireAt - G.warn) return { name: "warn", k: (p - fireAt + G.warn) / G.warn, n };
    return { name: "idle", k: 0, n };
  }
  // How far the flame gets right now (px from the nozzle): crates and closed doors stop it.
  function flameReach(h) {
    let n = 0;
    while (n < h.tiles.length && !Room.solidAt(h.tiles[n][0] * T + 8, h.tiles[n][1] * T + 8)) n++;
    return n * T;
  }
  // Is an entity's feet in the fire?
  function inFire(ent, h, len) {
    const ax = ent.x - h.x, ay = ent.y - 3 - h.y;
    const along = ax * h.dx + ay * h.dy, across = Math.abs(ax * h.dy) + Math.abs(ay * h.dx);
    return along > -2 && along < len + 3 && across < 9;
  }
  function updateFlame(h, dt, world) {
    const G = GameData.hazards.flame, before = phase(h).name;
    h.t += dt;
    const p = phase(h), near = heroNear(h, world, 170);
    if (p.name !== before && near) Sound.play(p.name === "warn" ? "flameWarn" : p.name === "fire" ? "flameBlast" : "sizzle", h);
    if (p.name !== "fire") return;
    const len = flameReach(h);
    for (const o of world.heroes) {                    // each blast catches a body once
      if (o.dead || !reachable(o) || !inFire(o, h, len) || h.hits.get(o) === p.n) continue;
      h.hits.set(o, p.n);
      o.hurt(G.heroDamage, "trap");
      o.ignite(G.heroBurn);
    }
    for (const e of world.enemies) {
      if (e.removed || e.dying > 0 || e.untouchable || !reachable(e) || !inFire(e, h, len) || h.hits.get(e) === p.n) continue;
      h.hits.set(e, p.n);
      world.hurtEnemy(e, G.damage, h.x, h.y - 8, "arrow", true);
      if (!(e.dying > 0)) Power.ignite(e);
    }
    // A barrel in the way goes off.
    const [c, r] = h.tiles[Math.min(h.tiles.length - 1, len / T)], o = Room.blockerAt(c * T + 8, r * T + 8);
    if (o && o.kind === "barrel") world.hitBlocker(o);
  }
  // Light from a burning flamethrower: points along the flame.
  function lights(h) {
    if (h.kind !== "flame" || phase(h).name !== "fire") return [];
    const len = flameReach(h), out = [];
    for (let d = 10; d < len; d += 20) out.push({ x: h.x + h.dx * d, y: h.y + h.dy * d, r: 46 });
    return out;
  }

  function update(h, dt, world) { if (h.kind === "flame") updateFlame(h, dt, world); else updateSwing(h, dt, world); }
  // A joined device only moves the clock along; the host decides what is hit.
  function tick(h, dt) { h.t += dt; }

  function drawFloor(ctx, h) {
    ctx.fillStyle = TINT[h.kind];
    for (const [c, r] of h.tiles) ctx.fillRect(c * T, r * T, T, T);
    if (h.kind === "flame") return;
    const p = swing(h);
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath(); ctx.ellipse(p.x, p.y, 7, 3, 0, 0, Math.PI * 2); ctx.fill();
  }

  const DRAW = {
    axe(ctx, h, p) {
      const px = h.x, py = h.y - 34, bx = p.x, by = p.y - 9 - p.lift;
      const a = Math.atan2(by - py, bx - px) - Math.PI / 2;        // the handle points from the pivot to the blade
      ctx.fillStyle = "#55555f"; ctx.fillRect(px - 3, py - 2, 6, 3);
      ctx.strokeStyle = "#5a3a22"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(bx, by); ctx.stroke();
      ctx.save(); ctx.translate(bx, by); ctx.rotate(a);
      ctx.fillStyle = "#1c120d"; ctx.beginPath(); ctx.arc(0, -3, 10, 0.1, Math.PI - 0.1); ctx.fill();
      ctx.fillStyle = "#8fa3b0"; ctx.beginPath(); ctx.arc(0, -3, 9, 0.15, Math.PI - 0.15); ctx.fill();
      ctx.fillStyle = "#e4eef4"; ctx.fillRect(-6, 4, 12, 1);
      ctx.fillStyle = "#5a3a22"; ctx.fillRect(-1, -5, 2, 7);
      ctx.restore();
    },
    // A log lying across its swing, hung from two ropes.
    log(ctx, h, p) {
      const L = GameData.hazards.log.long, y = p.y - 8 - p.lift;
      const w = h.horiz ? 9 : 2 * L, d = h.horiz ? 2 * L - 4 : 9, x = p.x - w / 2, top = y - d / 2;
      ctx.strokeStyle = "#b09060"; ctx.lineWidth = 1; ctx.beginPath();
      for (const e of [-1, 1]) {
        const ex = h.horiz ? 0 : e * (L - 3), ey = h.horiz ? e * (L - 5) : 0;
        ctx.moveTo(h.x + ex, h.y - 34 + ey); ctx.lineTo(p.x + ex, y + ey);
      }
      ctx.stroke();
      ctx.fillStyle = "#1c120d"; ctx.fillRect(x - 1, top - 1, w + 2, d + 2);
      ctx.fillStyle = "#7a4a2a"; ctx.fillRect(x, top, w, d);
      ctx.fillStyle = "#9a6a3c"; if (h.horiz) ctx.fillRect(x + 2, top, 2, d); else ctx.fillRect(x, top + 2, w, 2);
      ctx.fillStyle = "#c9a070";                                             // cut ends
      if (h.horiz) { ctx.fillRect(x + 1, top, w - 2, 2); ctx.fillRect(x + 1, top + d - 2, w - 2, 2); }
      else { ctx.fillRect(x, top + 1, 2, d - 2); ctx.fillRect(x + w - 2, top + 1, 2, d - 2); }
    }
  };
  // Nozzle, warning smoke and the fire itself (worked out from the clock, so every screen matches).
  function drawFlame(ctx, h) {
    const p = phase(h), nx = h.x, ny = h.y - 2;
    ctx.fillStyle = "#1c120d"; ctx.fillRect(nx - 4, ny - 4, 8, 8);
    ctx.fillStyle = "#55555f"; ctx.fillRect(nx - 3, ny - 3, 6, 6);
    ctx.fillStyle = p.name === "idle" ? "#2a2024" : "#ff7a1c"; ctx.fillRect(nx - 1 + h.dx * 2, ny - 1 + h.dy * 2, 3, 3);
    if (p.name === "warn") {
      for (let i = 0; i < 5; i++) {
        const u = (p.k + i * 0.2) % 1, sway = Math.sin(i * 2.4 + h.t * 9) * 3 * u;
        ctx.fillStyle = `rgba(170,165,170,${0.75 * (1 - u)})`;
        ctx.beginPath(); ctx.arc(nx + h.dx * (4 + u * 10) + h.dy * sway, ny + h.dy * (4 + u * 10) + h.dx * sway - u * 5, 2 + u * 3, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (p.name !== "fire") return;
    const len = flameReach(h) * Math.min(1, p.k * 6), fade = Math.min(1, (1 - p.k) * 4);
    for (let i = 0; i < 26; i++) {
      const u = (h.t * 2.6 + i * 0.173) % 1, d = u * len, sway = Math.sin(i * 3.1 + h.t * 17) * 5 * u, size = (2 + 4 * u) * fade;
      ctx.fillStyle = `rgba(255,${Math.round(230 - 170 * u)},${Math.round(80 - 60 * u)},${0.85 - 0.35 * u})`;
      ctx.beginPath(); ctx.arc(nx + h.dx * d + h.dy * sway, ny + h.dy * d + h.dx * sway - 3 * u, size, 0, Math.PI * 2); ctx.fill();
    }
  }

  // The moving parts, drawn among the heroes and enemies (sorted by y).
  function sprite(h) {
    if (h.kind === "flame") return { x: h.x, y: h.y + Math.max(0, h.dy) * h.tiles.length * T + 6, draw: ctx => drawFlame(ctx, h) };
    const p = swing(h);
    return { x: p.x, y: p.y, draw: ctx => DRAW[h.kind](ctx, h, p) };
  }

  return { make, strip, flameLine, phase, update, tick, drawFloor, sprite, lights, swing };
})();
