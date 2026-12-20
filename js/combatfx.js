// Attack effects: the slash trail that follows a swing, impact sparks, and arrows that stay stuck.
// Spark and StuckArrow are Dungeon.effects entries, so network games show them too (netKind).
// (x, y) is the floor point they sort by; h is how high above it they are drawn.
const lowDetail = () => typeof Perf !== "undefined" && Perf.low;

// A curved blade trail round (cx, cy) from angle `from` to `to` (the blade is at `to`):
// a white edge over a band in the hero's color, both fading toward the tail.
function drawSlash(ctx, cx, cy, from, to, r, color, width = 4) {
  const n = lowDetail() ? 4 : 9, step = (to - from) / n;
  if (!step) return;
  ctx.save();
  ctx.lineCap = "butt";
  for (let i = 0; i < n; i++) {
    const k = (i + 1) / n, a0 = from + step * i, a1 = a0 + step, back = step < 0;
    ctx.globalAlpha = 0.75 * k * k;
    ctx.strokeStyle = color; ctx.lineWidth = 1 + width * k;
    ctx.beginPath(); ctx.arc(cx, cy, r - 1.5, a0, a1, back); ctx.stroke();
    ctx.globalAlpha = k;
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1 + k;
    ctx.beginPath(); ctx.arc(cx, cy, r + 1, a0, a1, back); ctx.stroke();
  }
  ctx.restore();
}

// A small burst where a blow lands. kind: "steel" (white sparks) or "wood" (the axe: chips and sparks).
class Spark {
  constructor(x, y, h, kind, seed) {
    Object.assign(this, { x, y, h, kind: kind || "steel", seed: seed || 1 + Math.floor(Math.random() * 1e6), t: 0, dur: 0.22, removed: false, netKind: "spark" });
  }
  update(dt) { this.t += dt; if (this.t >= this.dur) this.removed = true; }
  draw(ctx) {
    const k = Math.min(1, this.t / this.dur), wood = this.kind === "wood", x = this.x, y = this.y - this.h;
    const n = lowDetail() ? 3 : wood ? 9 : 6;
    ctx.save();
    if (k < 0.45) {                                  // the flash at the point of contact
      ctx.globalAlpha = 1 - k; ctx.fillStyle = "#ffffff";
      ctx.fillRect(Math.round(x) - 3, Math.round(y), 7, 1); ctx.fillRect(Math.round(x), Math.round(y) - 3, 1, 7); ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, 3, 3);
    }
    ctx.globalAlpha = 1 - k;
    for (let i = 0; i < n; i++) {
      const a = (this.seed % 97) + i * 2.4, d = 3 + (8 + (this.seed + i * 13) % 7) * k;
      const chip = wood && i % 3 > 0, fall = chip ? 14 * k * k : 0;
      ctx.fillStyle = chip ? (i % 2 ? "#c98a4b" : "#8a5a2e") : wood ? "#ffd23f" : "#ffffff";
      const s = chip ? 2 : 1;
      ctx.fillRect(Math.round(x + Math.cos(a) * d), Math.round(y + Math.sin(a) * d * 0.7 + fall), s, s);
    }
    ctx.restore();
  }
}

// The Beast's bite: two jaws snapping shut, facing `angle`. big: the Triple Chomp (twice the size).
class Chomp {
  constructor(x, y, h, angle, big) { Object.assign(this, { x, y, h, angle, big: big ? 1 : 0, t: 0, dur: 0.2, removed: false, netKind: "chomp" }); }
  update(dt) { this.t += dt; if (this.t >= this.dur) this.removed = true; }
  draw(ctx) {
    const k = Math.min(1, this.t / this.dur), gap = Math.max(0, 1 - k * 1.8) * 5, teeth = lowDetail() ? 2 : 4;
    ctx.save();
    ctx.translate(Math.round(this.x), Math.round(this.y - this.h));
    ctx.rotate(this.angle);
    ctx.scale(this.big ? 2 : 1, this.big ? 2 : 1);
    ctx.globalAlpha = k < 0.6 ? 1 : (1 - k) / 0.4;
    for (const s of [-1, 1]) {
      ctx.fillStyle = "#c0262b"; ctx.fillRect(-5, s * (gap + 4) - 1, 10, 2);
      ctx.fillStyle = "#ffffff";
      for (let i = 0; i < teeth; i++) {
        const tx = -5 + (i + 0.5) * 10 / teeth;
        ctx.beginPath(); ctx.moveTo(tx - 1.5, s * (gap + 3.5)); ctx.lineTo(tx + 1.5, s * (gap + 3.5)); ctx.lineTo(tx, s * gap); ctx.closePath(); ctx.fill();
      }
    }
    ctx.restore();
  }
}

// An arrow left in an enemy (it follows them, then drops to the floor when they die) or in a wall.
// angle: the way it was flying. fire: a Fire Arrow, which smolders.
class StuckArrow {
  constructor(x, y, h, angle, fire, dur) {
    Object.assign(this, { x, y, h, angle, fire: fire ? 1 : 0, t: 0, dur: dur || 4, removed: false, netKind: "stuck" });
  }
  // Ride along with the enemy it hit.
  follow(e, ox, oh) { this.host = e; this.ox = ox; this.oh = oh; this.lightOnly = !!e.lightOnly; return this; }
  update(dt) {
    this.t += dt;
    const e = this.host;
    if (e) {
      if (e.dying > 0) { this.host = null; this.vh = 0; this.falling = true; }
      else if (e.removed || e.fall || e.untouchable) this.removed = true;      // swallowed, dropped down a trap, burrowed
      else { this.x = e.x + this.ox; this.y = e.y + 0.5; this.h = this.oh + (e.z || 0); }
    }
    if (this.falling) {
      this.vh += 260 * dt; this.h -= this.vh * dt;
      if (this.h <= 0) { this.h = 0; this.falling = false; this.angle = Math.cos(this.angle) < 0 ? Math.PI - 0.15 : 0.15; }
    }
    if (this.t >= this.dur) this.removed = true;
  }
  draw(ctx) {
    const ux = Math.cos(this.angle), uy = Math.sin(this.angle), x = this.x, y = this.y - this.h;
    const tx = x - ux * 8, ty = y - uy * 8;                  // the tail: the head is buried
    ctx.save();
    ctx.globalAlpha = Math.min(1, (this.dur - this.t) / Math.min(1, this.dur * 0.4));
    ctx.lineWidth = 1; ctx.strokeStyle = this.fire ? "#4a2a1c" : "#b07a45";
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.fillStyle = this.fire ? "#ff7a2e" : "#e8e8f0";        // fletching
    for (const s of [-1, 1]) ctx.fillRect(Math.round(tx - uy * s * 1.5), Math.round(ty + ux * s * 1.5), 1, 1);
    ctx.fillRect(Math.round(tx), Math.round(ty), 1, 1);
    if (this.fire) {
      ctx.fillStyle = Math.floor(this.t * 14) % 2 ? "#ffd23f" : "#ff5a1c";
      ctx.fillRect(Math.round(x - ux * 2) - 1, Math.round(y - uy * 2) - 1, 2, 2);
      const fade = ctx.globalAlpha, n = lowDetail() ? 1 : 3;
      for (let i = 0; i < n; i++) {                           // smoke curling up
        const u = (this.t * 1.3 + i / n) % 1;
        ctx.globalAlpha = fade * 0.5 * (1 - u); ctx.fillStyle = "#9a909c";
        ctx.fillRect(Math.round(x - ux * 3 + Math.sin(u * 7 + i) * 2), Math.round(y - uy * 3 - 2 - u * 10), 2, 2);
      }
    }
    ctx.restore();
  }
}
