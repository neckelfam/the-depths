output: js/gulper.js
---
Write the file js/gulper.js. It must define one global class:

class Gulper extends Enemy

Enemy already has: x, y, t, face, moving, flash, stun, slowTime, attackCd,
dying, removed, speed, sight, hurt(), slow(), draw(ctx).
The Gulper is a slow jelly blob. It never hurts anything by itself: it only walks.
It heads toward the NEAREST target: another enemy to swallow, or a hero, whichever
is closer. The ENGINE does the swallowing, growing and drawing. Do NOT override
draw. Do NOT read world.attacks or world.projectiles.

constructor(type, x, y)
1. Call super(type, x, y).
2. Set this.scale = 1, this.boxW = 10, this.boxH = 6, this.holding = null,
   this.swelling = 0, this.wantX = 0, this.wantY = 0.

update(dt, world)
1. If this.dying > 0: this.dying -= dt. If this.dying <= 0, set this.removed = true.
   Return.
2. this.t += dt. Subtract dt from this.flash, this.stun, this.slowTime and
   this.attackCd, each with a minimum of 0 (use Math.max(value - dt, 0)).
3. If this.stun > 0 or this.holding or this.swelling > 0: set this.moving = false,
   this.wantX = 0, this.wantY = 0. Return.
4. Find the NEAREST target. Start with let best = null, bestDist = this.sight.
   a) Loop over world.heroes. Skip a hero if hero.dead, hero.swallowed, or
      hero.noSwallow > 0. Let d = Math.hypot(hero.x - this.x, hero.y - this.y).
      If d < bestDist: best = hero, bestDist = d.
   b) Loop over world.enemies. Skip an enemy e if e === this, e.removed,
      e.dying > 0, e.boss, e.floats, e.air or e.fall.
      Let d = Math.hypot(e.x - this.x, e.y - this.y). If d < bestDist:
      best = e, bestDist = d.
5. If best is null: this.moving = false, this.wantX = 0, this.wantY = 0. Return.
6. Let dx = best.x - this.x and dy = best.y - this.y (this points FROM the
   gulper TO the target). Let dist = Math.hypot(dx, dy) || 1.
   Face the target: this.face = dx < 0 ? -1 : 1.
   Set this.wantX = dx / dist and this.wantY = dy / dist.
7. Let speed = this.speed * dt, times 0.4 if this.slowTime > 0.
   Let mx = this.wantX * speed and my = this.wantY * speed.
8. Move the two axes separately, one after the other, using the walk box
   this.boxW by this.boxH:
     let moved = false;
     if (!Room.boxBlocked(this.x + mx, this.y, this.boxW, this.boxH)) { this.x += mx; moved = true; }
     if (!Room.boxBlocked(this.x, this.y + my, this.boxW, this.boxH)) { this.y += my; moved = true; }
   Set this.moving = moved.

Keep it under 50 lines. No other globals.
