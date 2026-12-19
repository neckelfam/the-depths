// Timed traps: things that move on their own rhythm. They live in the Traps list (traps.js), so the
// network snapshot carries them; everything about one follows from the map and its clock `t`.
//   A  swinging axe: a pendulum blade across the corridor. A hit costs 1 heart.
// Their floor tiles are tinted a little, so sharp players can spot them.
const Hazards = (() => {
  const T = 16;
  const KIND = { A: "axe" };
  const TINT = { axe: "rgba(160,45,20,0.2)" };          // faint rust red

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

  // The trap for map symbol ch at (c, r), or null.
  function make(ch, c, r) {
    const kind = KIND[ch];
    if (!kind) return null;
    const G = GameData.hazards[kind], s = strip(c, r, G.width);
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

  function updateSwing(h, dt, world) {
    const G = GameData.hazards[h.kind], before = swing(h).off;
    h.t += dt; h.clock = (h.clock || 0) + dt;
    const p = swing(h);
    if (before * p.off <= 0 && before !== p.off && heroNear(h, world, 150)) Sound.play(h.kind + "Swing", p);
    for (const o of world.heroes) {
      if (o.dead || !reachable(o) || !under(o, h, p, G.long) || !once(h, o, 0.8)) continue;
      o.hurt(G.heroDamage);
    }
    for (const e of world.enemies) {
      if (e.removed || e.dying > 0 || !reachable(e) || !under(e, h, p, G.long) || !once(h, e, 0.8)) continue;
      world.hurtEnemy(e, G.damage + world.level, p.x, p.y - 8, "melee");
      Sound.play(world.hurtSound(e), e);
    }
  }

  function update(h, dt, world) { updateSwing(h, dt, world); }
  // A joined device only moves the clock along; the host decides what is hit.
  function tick(h, dt) { h.t += dt; }

  function drawFloor(ctx, h) {
    ctx.fillStyle = TINT[h.kind];
    for (const [c, r] of h.tiles) ctx.fillRect(c * T, r * T, T, T);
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
    }
  };
  // The moving parts, drawn among the heroes and enemies (sorted by y).
  function sprite(h) {
    const p = swing(h);
    return { x: p.x, y: p.y, draw: ctx => DRAW[h.kind](ctx, h, p) };
  }

  return { make, strip, update, tick, drawFloor, sprite, swing };
})();
