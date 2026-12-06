output: js/bomber.js
---
Write the file js/bomber.js. It must define one global class:

class Bomber extends Enemy

Enemy already has: x, y, t, face, moving, flash, stun, slowTime, attackCd,
dying, removed, speed, sight, hurt(), slow(), draw(ctx).
Bomber is the powder goblin. It keeps 90 to 140 pixels away from the nearest
hero and every 3 seconds lobs a bomb at that hero. It does NOT melee. The bomb
flies over walls, so it needs NO line of sight. The ENGINE moves, lands and
explodes the bomb: you only call world.throwBomb. Do NOT read world.attacks or
world.projectiles. Do not override draw (the inherited one is fine).

constructor(type, x, y)
1. Call super(type, x, y).
2. Set this.throwCd = 1.5.

update(dt, world)
1. If this.dying > 0: this.dying -= dt. If this.dying <= 0, set this.removed = true.
   Return.
2. this.t += dt. Subtract dt from this.flash, this.stun, this.slowTime and
   this.throwCd, each with a minimum of 0 (use Math.max(value - dt, 0)).
3. If this.stun > 0: set this.moving = false. Return.
4. Find the NEAREST hero: loop over world.heroes, skip heroes whose dead is
   true, and keep the one with the smallest Math.hypot(h.x - this.x, h.y - this.y).
   Store it in a variable named hero. If there is none: this.moving = false. Return.
5. Let dx = hero.x - this.x and dy = hero.y - this.y (this points FROM the goblin
   TO the hero). Let dist = Math.hypot(dx, dy). If dist is 0, use 1 instead:
   const dist = Math.hypot(dx, dy) || 1;
6. Face the hero: if dx < 0 set this.face = -1, otherwise this.face = 1.
7. If dist > this.sight: this.moving = false. Return.
8. Throw: if this.throwCd <= 0:
   call world.throwBomb(this.x + this.face * 6, this.y - 10, hero.x, hero.y)
   and set this.throwCd = 3. (Do not return: it may still move this frame.)
9. Keep distance. Let speed = this.speed * dt, times 0.4 if this.slowTime > 0.
   - If dist < 90: move AWAY from the hero. mx = -dx / dist * speed,
     my = -dy / dist * speed.
   - Else if dist > 140: move TOWARD the hero. mx = dx / dist * speed,
     my = dy / dist * speed.
   - Else: mx = 0, my = 0.
   Move the two axes separately, one after the other:
     if (mx !== 0 && !Room.boxBlocked(this.x + mx, this.y, 10, 6)) this.x += mx;
     if (my !== 0 && !Room.boxBlocked(this.x, this.y + my, 10, 6)) this.y += my;
   Set this.moving = (mx !== 0 || my !== 0).

Keep it under 50 lines. No other globals.
