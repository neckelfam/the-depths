// Explosion: splash damage on its first frame, then a burst of embers.
// Options: r (blast radius, default 20), hurtsHeroes (barrels hurt everyone).
class Explosion {
  constructor(x, y, dmg, opts = {}) {
    this.x = x; this.y = y; this.dmg = dmg;
    this.r = opts.r || 20; this.hurtsHeroes = !!opts.hurtsHeroes;
    Sound.play(this.r > 24 ? "boomBig" : "boom", this);
    this.t = 0; this.dur = 0.4; this.hit = false; this.removed = false;
    this.parts = Array.from({ length: Math.round(this.r * 0.8) }, () => {
      const a = Math.random() * Math.PI * 2, s = (30 + Math.random() * 70) * this.r / 20;
      return { x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s };
    });
  }

  update(dt, world) {
    if (!this.hit) {
      world.attacks.push({ x: this.x, y: this.y, r: this.r, dmg: this.dmg, hurtsHeroes: this.hurtsHeroes });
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
    ctx.fillStyle = `rgba(255,${Math.floor(210 - 140 * k)},60,${a * 0.85})`;
    ctx.beginPath(); ctx.arc(this.x, this.y, 4 + (this.r - 4) * k, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(255,240,170,${a})`;
    ctx.beginPath(); ctx.arc(this.x, this.y, Math.max(0, (this.r * 0.3) * (1 - 1.3 * k)), 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(255,150,40,${a})`;
    for (const p of this.parts) ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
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
const Fx = {
  ring(world, x, y, r, color) { if (world.effects) world.effects.push(new Ring(x, y, r, color || "#fff")); }
};
