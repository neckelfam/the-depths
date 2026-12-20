// Explosion: splash damage on its first frame, then a burst of embers.
// Options: r (blast radius, default 20), hurtsHeroes (barrels hurt everyone),
//   launch (barrels throw everyone caught in the blast), heroDmg (damage to heroes),
//   heroesOnly (enemy fireballs: hurts heroes, not enemies or crates),
//   silent (the caller plays its own sound), color [r, g, b] (default fire orange; the Gulper splat is magenta).
class Explosion {
  constructor(x, y, dmg, opts = {}) {
    this.x = x; this.y = y; this.dmg = dmg;
    this.r = opts.r || 20; this.hurtsHeroes = !!opts.hurtsHeroes || !!opts.heroesOnly;
    this.opts = opts;
    if (!opts.silent) Sound.play(this.r > 24 ? "boomBig" : "boom", this);
    this.t = 0; this.dur = 0.4; this.hit = false; this.removed = false;
    this.parts = Array.from({ length: Math.round(this.r * (typeof Perf !== "undefined" && Perf.low ? 0.3 : 0.8)) }, () => {
      const a = Math.random() * Math.PI * 2, s = (30 + Math.random() * 70) * this.r / 20;
      return { x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s };
    });
  }

  update(dt, world) {
    if (!this.hit) {
      world.attacks.push({ x: this.x, y: this.y, r: this.r, dmg: this.dmg, hurtsHeroes: this.hurtsHeroes,
                           explosion: true, by: this.opts.by, launch: !!this.opts.launch, heroesOnly: !!this.opts.heroesOnly, heroDmg: this.opts.heroDmg });
      this.hit = true;
    }
    this.t += dt;
    for (const p of this.parts) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 0.9; p.vy *= 0.9;
    }
    if (this.t >= this.dur) this.removed = true;
  }

  // Strength 1 -> 0 over the explosion's life (used for light).
  get power() { return Math.max(0, 1 - this.t / this.dur); }

  draw(ctx) {
    const k = this.t / this.dur, a = 1 - k;
    const C = this.opts.color;
    ctx.fillStyle = C ? `rgba(${C[0]},${Math.floor(C[1] - 60 * k)},${C[2]},${a * 0.85})` : `rgba(255,${Math.floor(210 - 140 * k)},60,${a * 0.85})`;
    ctx.beginPath(); ctx.arc(this.x, this.y, 4 + (this.r - 4) * k, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = C ? `rgba(255,225,255,${a})` : `rgba(255,240,170,${a})`;
    ctx.beginPath(); ctx.arc(this.x, this.y, Math.max(0, (this.r * 0.3) * (1 - 1.3 * k)), 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = C ? `rgba(230,110,240,${a})` : `rgba(255,150,40,${a})`;
    for (const p of this.parts) ctx.fillRect(Math.round(p.x), Math.round(p.y), C ? 2 : 1, C ? 2 : 1);
  }
}

// Expanding ring used by abilities. Fx.ring(world, x, y, radius, color)
class Ring {
  constructor(x, y, r, color) { Object.assign(this, { x, y, r, color, t: 0, dur: 0.45, removed: false }); }
  update(dt) { this.t += dt; if (this.t >= this.dur) this.removed = true; }
  draw(ctx) {
    const k = this.t / this.dur;
    ctx.save();
    ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = this.color; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(this.x, this.y, this.r * (0.3 + 0.7 * k), this.r * (0.3 + 0.7 * k) * 0.5, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
}
// A lightning bolt striking the ground at (x, y) from the sky (the mage's Lightning Storm).
// The jagged shape is drawn from the seed and the animation frame, so every screen shows the same bolt.
class Bolt {
  constructor(x, y, seed) {
    Object.assign(this, { x, y, seed: seed || 1 + Math.floor(Math.random() * 1e9), t: 0, dur: 0.5, removed: false, netKind: "bolt" });
  }
  update(dt) { this.t += dt; if (this.t >= this.dur) this.removed = true; }
  draw(ctx) {
    const k = Math.min(1, this.t / this.dur), a = k < 0.15 ? 1 : Math.max(0, 1 - (k - 0.15) / 0.85);
    let s = (this.seed + Math.floor(this.t * 20) * 7919) >>> 0;
    const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let z = s; z = Math.imul(z ^ (z >>> 15), z | 1); z ^= z + Math.imul(z ^ (z >>> 7), z | 61); return ((z ^ (z >>> 14)) >>> 0) / 4294967296; };
    const top = this.y - 150, segs = 9, pts = [[this.x + (rnd() - 0.5) * 36, top]];
    for (let i = 1; i < segs; i++) { const f = i / segs; pts.push([this.x + (pts[0][0] - this.x) * (1 - f) + (rnd() - 0.5) * 16 * (1 - f * 0.4), top + (this.y - top) * f]); }
    pts.push([this.x, this.y]);
    const path = list => { ctx.beginPath(); list.forEach(([x, y], i) => i ? ctx.lineTo(Math.round(x), Math.round(y)) : ctx.moveTo(Math.round(x), Math.round(y))); };
    const fork = pts[3 + Math.floor(rnd() * 3)], branch = [fork, [fork[0] + (rnd() - 0.5) * 40, fork[1] + 18], [fork[0] + (rnd() - 0.5) * 50, fork[1] + 38]];
    ctx.save();
    ctx.lineJoin = "round";
    for (const [thin, c] of [[6, `rgba(120,160,255,${a * 0.28})`], [3, `rgba(170,205,255,${a * 0.7})`], [1.2, `rgba(255,255,255,${a})`]]) {
      const w = this.big ? thin * 3 : thin;                  // the Thunderbolt
      ctx.strokeStyle = c; ctx.lineWidth = w; path(pts); ctx.stroke();
      ctx.lineWidth = Math.max(1, w * 0.6); path(branch); ctx.stroke();
    }
    // Burst where it lands.
    ctx.fillStyle = `rgba(190,215,255,${a * 0.55})`; ctx.beginPath(); ctx.ellipse(this.x, this.y, 5 + 12 * k, 2.5 + 6 * k, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.beginPath(); ctx.ellipse(this.x, this.y, 3 * (1 - k * 0.5), 1.5, 0, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 5; i++) { const an = rnd() * Math.PI * 2, d = 4 + rnd() * 14 * k + 3; ctx.fillRect(Math.round(this.x + Math.cos(an) * d), Math.round(this.y + Math.sin(an) * d * 0.5), 1, 1); }
    ctx.restore();
  }
}
// Small puff of dust at the feet (a hero stopping after a run). dir: -1 / 1, the
// way the hero was running; the dust rolls on a little in that direction.
class Dust {
  constructor(x, y, dir) {
    this.x = x; this.y = y; this.t = 0; this.dur = 0.45; this.removed = false;
    this.parts = Array.from({ length: typeof Perf !== "undefined" && Perf.low ? 3 : 6 }, (_, i) => ({
      x: x + (Math.random() - 0.5) * 8, y: y - Math.random() * 2,
      vx: dir * (10 + Math.random() * 18) + (Math.random() - 0.5) * 14, vy: -(4 + Math.random() * 9),
      s: Math.random() < 0.4 ? 2 : 1
    }));
  }
  update(dt) {
    this.t += dt;
    for (const p of this.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.9; p.vy *= 0.92; }
    if (this.t >= this.dur) this.removed = true;
  }
  draw(ctx) {
    const a = 1 - this.t / this.dur;
    ctx.fillStyle = `rgba(190,170,150,${0.55 * a})`;
    for (const p of this.parts) ctx.fillRect(Math.round(p.x), Math.round(p.y), p.s, p.s);
  }
}

const Fx = {
  ring(world, x, y, r, color) { if (world.effects) world.effects.push(new Ring(x, y, r, color || "#fff")); },
  dust(world, x, y, dir) { if (world.effects) world.effects.push(new Dust(x, y, dir)); }
};

// Barrel launches: the engine throws heroes and enemies through the air.
// ent.air = { vx, vy, t, dur, peak } while flying; ent.z = height above the floor.
// On landing the entity is dizzy (ent.dizzy seconds): no moving or attacking.
const Launch = {
  DIZZY: 1,
  // Throw ent away from (fx, fy) by dist pixels.
  start(ent, fx, fy, dist) {
    let dx = ent.x - fx, dy = ent.y - 8 - fy, l = Math.hypot(dx, dy);
    if (l < 1) { const a = Math.random() * Math.PI * 2; dx = Math.cos(a); dy = Math.sin(a); l = 1; }
    const dur = 0.35 + dist / 220;
    ent.air = { vx: dx / l * dist / dur, vy: dy / l * dist / dur, t: 0, dur, peak: 8 + dist * 0.35 };
    ent.z = 0; ent.dizzy = 0;
    Sound.play("launch", ent);
  },
  // Move a flying entity. Each axis stops at walls. Returns true while airborne.
  update(ent, dt) {
    const a = ent.air;
    if (!a) return false;
    a.t += dt;
    const nx = ent.x + a.vx * dt;
    if (Room.boxBlocked(nx, ent.y, 10, 6)) a.vx = 0; else ent.x = nx;
    const ny = ent.y + a.vy * dt;
    if (Room.boxBlocked(ent.x, ny, 10, 6)) a.vy = 0; else ent.y = ny;
    const k = Math.min(1, a.t / a.dur);
    ent.z = 4 * a.peak * k * (1 - k);
    if (k >= 1) { ent.air = null; ent.z = 0; ent.dizzy = this.DIZZY; Sound.play("land", ent); }
    return !!ent.air;
  },
  // Shadow on the floor under a flying entity.
  drawShadow(ctx, ent) {
    const s = Math.max(0.4, 1 - (ent.z || 0) / 40);
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.beginPath(); ctx.ellipse(ent.x, ent.y, 6 * s, 2.5 * s, 0, 0, Math.PI * 2); ctx.fill();
  },
  // Stars circling over a dizzy entity's head. top: height of the head above the feet.
  drawDizzy(ctx, ent, time, top = 24) {
    for (let i = 0; i < 3; i++) {
      const a = time * 6 + i * Math.PI * 2 / 3, x = ent.x + Math.cos(a) * 7, y = ent.y - top - (ent.z || 0) + Math.sin(a) * 2.5;
      ctx.fillStyle = Math.sin(a) > 0 ? "#ffe08a" : "#c9a640";
      ctx.fillRect(Math.round(x) - 1, Math.round(y), 3, 1); ctx.fillRect(Math.round(x), Math.round(y) - 1, 1, 3);
    }
  }
};
