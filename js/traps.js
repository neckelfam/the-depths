// Floor traps. The map chars live in the Room grid (they are walkable floor):
//   R  trap door (red)    - drops a hero back to the start ladder, kills enemies
// Traps.load() scans the Room after it loads; Traps.update(dt, world) runs them;
// Traps.draw(ctx) draws them over the floor.
const Traps = (() => {
  const T = 16;
  let list = [];

  function load() {
    list = [];
    for (let r = 0; r < Room.height(); r++) {
      for (let c = 0; c < Room.width(); c++) {
        const ch = Room.tileAt(c, r);
        if (ch === "R") list.push({ kind: "door", c, r, x: c * T + 8, y: r * T + 8, t: -1 });
      }
    }
  }

  // Tile under an entity's feet.
  const tileOf = ent => [Math.floor(ent.x / T), Math.floor((ent.y - 3) / T)];
  const on = (ent, d) => { const [c, r] = tileOf(ent); return c === d.c && r === d.r; };
  const grounded = ent => !ent.air && !(ent.z > 0) && !ent.fall;

  // Trap door timeline (seconds since it was triggered): swings open, stays open,
  // swings shut, then resets (t = -1).
  const OPEN = 0.2, HOLD = 1.2, SHUT = 0.25;
  function openness(d) {
    if (d.t < 0) return 0;
    if (d.t < OPEN) return d.t / OPEN;
    if (d.t < HOLD) return 1;
    return Math.max(0, 1 - (d.t - HOLD) / SHUT);
  }

  function update(dt, world) {
    const G = GameData.traps;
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
    // point) and climb back out at the start ladder, blinking and invulnerable.
    for (const h of world.heroes) {
      if (!h.fall) continue;
      h.fall.t += dt;
      if (h.fall.t < G.fallTime) continue;
      h.fall = null;
      h.hp = Math.max(1, h.hp - Math.ceil(h.hp / 2));
      Sound.play("heroHurt", h);
      if (typeof Input !== "undefined") Input.rumble(h.p.device, 0.7, 200);
      const s = world.startPos || { x: h.x, y: h.y };
      h.x = s.x; h.y = s.y;
      h.inv = h.blink = G.blinkTime;
    }
    // Falling enemies are gone for good.
    for (const e of world.enemies) {
      if (!e.fall) continue;
      e.fall.t += dt;
      if (e.fall.t >= G.enemyFallTime) e.removed = true;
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

  function draw(ctx) {
    for (const d of list) if (d.kind === "door") drawDoor(ctx, d);
  }

  return { load, update, draw, list: () => list, tileOf };
})();
