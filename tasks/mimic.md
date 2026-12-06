output: js/mimic.js
---
Write the file js/mimic.js. It must define one global class:

class Mimic extends Enemy

Enemy already has: x, y, t, face, moving, flash, stun, slowTime, attackCd,
dying, removed, speed, damage, sight, sprite, hurt(), slow(), draw(ctx).
A mimic is a treasure chest monster. The engine creates it when a fake chest
wakes up. It sits still for a moment, then chases heroes in short HOPS, and
bites with a quick LUNGE. Do NOT read world.attacks or world.projectiles.

constructor(type, x, y)
1. Call super(type, x, y).
2. Set this.wakeT = 0.4, this.hopCd = 0, this.hopT = 0, this.hop = 0,
   this.hopDx = 0, this.hopDy = 0, this.lungeT = 0, this.lungeDx = 0,
   this.lungeDy = 0.

A helper method that moves by (mx, my), each axis separately:
  step(mx, my) {
    if (!Room.boxBlocked(this.x + mx, this.y, 10, 6)) this.x += mx;
    if (!Room.boxBlocked(this.x, this.y + my, 10, 6)) this.y += my;
  }

update(dt, world)
1. If this.dying > 0: this.dying -= dt. If this.dying <= 0, set this.removed = true.
   Return.
2. this.t += dt. Subtract dt from this.flash, this.stun, this.slowTime,
   this.attackCd and this.hopCd, each with a minimum of 0
   (use Math.max(value - dt, 0)).
3. If this.stun > 0: set this.moving = false, this.hopT = 0, this.hop = 0,
   this.lungeT = 0. Return.
4. Find the NEAREST hero: loop over world.heroes, skip heroes whose dead is
   true, and keep the one with the smallest Math.hypot(h.x - this.x, h.y - this.y).
   Store it in a variable named hero. If there is none: this.moving = false. Return.
5. Let dx = hero.x - this.x and dy = hero.y - this.y (this points FROM the mimic
   TO the hero). Let dist = Math.hypot(dx, dy) || 1.
6. If dx < 0 set this.face = -1, otherwise this.face = 1.
7. Just woke up: if this.wakeT > 0: this.wakeT -= dt, this.moving = false. Return.
8. Lunge in progress: if this.lungeT > 0:
   a. this.lungeT -= dt.
   b. this.step(this.lungeDx * dt, this.lungeDy * dt).
   c. If this.lungeT <= 0: set this.lungeT = 0, and if
      Math.hypot(hero.x - this.x, hero.y - this.y) < 18 call hero.hurt(this.damage).
   d. Return.
9. Hop in progress: if this.hopT > 0:
   a. this.hopT -= dt.
   b. this.step(this.hopDx * dt, this.hopDy * dt).
   c. this.hop = Math.sin((1 - this.hopT / 0.3) * Math.PI) * 6 (height in pixels).
   d. If this.hopT <= 0: set this.hopT = 0, this.hop = 0, this.hopCd = 0.25,
      this.moving = false.
   e. Return.
10. If dist > this.sight: this.moving = false. Return.
11. Start a bite lunge: if dist < 26 and this.attackCd <= 0:
    set this.lungeT = 0.15, this.lungeDx = dx / dist * 160,
    this.lungeDy = dy / dist * 160 (TOWARD the hero), this.attackCd = 1.2,
    this.moving = true, and call Sound.play("mimicBite", this). Return.
12. Start a hop: if this.hopCd <= 0 and dist >= 18:
    let speed = this.speed * 2.2, times 0.4 if this.slowTime > 0.
    Set this.hopT = 0.3, this.hopDx = dx / dist * speed,
    this.hopDy = dy / dist * speed (TOWARD the hero), this.moving = true.
    Return.
13. Otherwise this.moving = false.

draw(ctx)
1. Let anim = (this.hopT > 0 || this.lungeT > 0) ? "run" : "idle".
   Let frame = Sprites.frameName(this.sprite, anim, Math.floor(this.t * 8)).
2. If this.dying > 0: call
   Sprites.draw(ctx, frame, this.x, this.y + 1, { alpha: this.dying / 0.4 }) and return.
3. If this.hop > 0, draw a shadow on the floor first:
   ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.beginPath();
   ctx.ellipse(this.x, this.y, 7, 2.5, 0, 0, Math.PI * 2); ctx.fill();
4. Sprites.draw(ctx, frame, this.x, this.y + 1 - this.hop,
   { flip: this.face < 0, alpha: this.flash > 0 ? 0.4 : 1 })
5. If this.slowTime > 0: ctx.strokeStyle = "#7fd4ff"; ctx.beginPath();
   ctx.ellipse(this.x, this.y, 7, 3, 0, 0, Math.PI * 2); ctx.stroke();

Keep it under 100 lines. No other globals.
