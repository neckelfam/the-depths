// Tornado trap (map symbol %). Stepping on the tile sends a twister off in a random direction: it flies
// straight over everything, walls too, until it leaves the map, and throws whoever it touches (a barrel
// launch: stunned 1 s, no damage). Bosses and the phantom are immune, and what is dug in stays put.
// The trap lives in the Traps list (traps.js). Numbers in GameData.tornado.
const Tornado = (() => {
  const T = 16;
  const make = (c, r) => ({ kind: "tornado", c, r, x: c * T + 8, y: r * T + 8, cd: 0, twisters: [] });

  function spawn(p) {
    const a = Math.random() * Math.PI * 2, s = GameData.tornado.speed;
    p.twisters.push({ x: p.x, y: p.y + 5, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, howl: 0, done: new WeakSet() });
  }
  // Off the map (with room for the funnel to leave the screen too).
  const gone = w => w.x < -T || w.x > Room.width() * T + T || w.y < -T || w.y > Room.height() * T + 40;

  function touch(w, ent, world) {
    if (w.done.has(ent) || Math.hypot(ent.x - w.x, ent.y - w.y) > GameData.tornado.radius) return;
    if (!world.lineOfSight(w.x, w.y - 4, ent.x, ent.y - 4)) return;     // inside a wall: it can't reach round it
    w.done.add(ent);                                                    // one throw per tornado
    Launch.start(ent, w.x, w.y - 8, GameData.tornado.dist);
  }

  // stepped: somebody is standing on the tile.
  function update(p, dt, world, stepped) {
    const G = GameData.tornado;
    p.cd = Math.max(0, p.cd - dt);
    if (stepped && p.cd <= 0) { p.cd = G.cooldown; spawn(p); Sound.play("tornadoRise", p); }
    for (const w of p.twisters) {
      tick(w, dt);
      for (const h of world.heroes) if (!h.dead && !h.fall && !h.air && !h.swallowed) touch(w, h, world);
      for (const e of world.enemies) if (!e.removed && !(e.dying > 0) && !e.fall && !e.air && !e.boss && !e.ghost && !e.rooted && !e.untouchable) touch(w, e, world);
      w.howl -= dt;
      if (w.howl <= 0) {                    // howls louder the closer it is to a hero
        w.howl = 0.3;
        const near = Math.min(...world.heroes.filter(h => !h.dead).map(h => Math.hypot(h.x - w.x, h.y - w.y)), G.hear);
        if (near < G.hear) Sound.play("howl", w, 0.15 + 0.85 * (1 - near / G.hear));
      }
    }
    p.twisters = p.twisters.filter(w => !gone(w));
  }
  // Movement alone (also how a joined device carries it on between snapshots).
  function tick(w, dt) { w.x += w.vx * dt; w.y += w.vy * dt; w.t += dt; }

  // The trap tile: pale grey-blue with a faint turning swirl.
  function drawFloor(ctx, p, time) {
    const x = p.c * T, y = p.r * T;
    ctx.fillStyle = "rgba(160,190,215,0.28)"; ctx.fillRect(x, y, T, T);
    ctx.strokeStyle = "rgba(220,235,250,0.45)"; ctx.lineWidth = 1;
    for (let i = 0; i < 2; i++) {
      const a = time * 1.5 + i * Math.PI;
      ctx.beginPath(); ctx.arc(x + 8, y + 8, 5 - i * 2, a, a + 3.6); ctx.stroke();
    }
  }

  // The funnel: turning bands that widen upward, with dust at its foot and debris whirling round.
  function draw(ctx, w) {
    const low = typeof Perf !== "undefined" && Perf.low, bands = low ? 5 : 10, bits = low ? 4 : 12, t = w.t;
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(w.x, w.y, 9, 3, 0, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < bands; i++) {
      const k = i / (bands - 1), sway = Math.sin(t * 7 + k * 4) * 3 * k, rx = 3 + 11 * k, y = w.y - 2 - 30 * k;
      ctx.fillStyle = `rgba(175,195,215,${0.3 - 0.12 * k})`;
      ctx.beginPath(); ctx.ellipse(w.x + sway, y, rx, 2 + 2 * k, 0, 0, Math.PI * 2); ctx.fill();
      const a = t * 14 + i * 1.7;
      ctx.strokeStyle = `rgba(235,245,255,${0.75 - 0.3 * k})`; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(w.x + sway, y, rx, 2 + 2 * k, 0, a, a + 2.2); ctx.stroke();
    }
    for (let i = 0; i < bits; i++) {
      const up = (i * 0.37 + t * 0.9) % 1, a = t * 9 + i * 2.4, r = 5 + 12 * up;
      ctx.fillStyle = i % 3 ? "rgba(190,170,150,0.85)" : "#8a6a4a";
      const s = i % 4 ? 1 : 2;
      ctx.fillRect(Math.round(w.x + Math.cos(a) * r), Math.round(w.y - 1 - 28 * up + Math.sin(a) * r * 0.3), s, s);
    }
    ctx.restore();
  }

  return { make, spawn, update, tick, draw, drawFloor };
})();
