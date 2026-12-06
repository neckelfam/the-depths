output: js/slime.js
---
Write the file js/slime.js. It must define one global class:

class Slime extends Enemy

Enemy already has: x, y, t, face, moving, flash, stun, slowTime, attackCd,
dying, removed, speed, damage, sight, sprite, hurt(), slow(), draw(ctx).
The slime is a blob that chases heroes in squishy pulses and bites them.
The ENGINE splits it into smaller slimes when it dies. Do NOT split it yourself,
do NOT create enemies, and do NOT read world.attacks or world.projectiles.

constructor(type, x, y)
1. Call super(type, x, y).
2. Set this.size = 0 and this.scale = GameData.slime.scale[0].

update(dt, world)
1. If this.dying > 0: this.dying -= dt. If this.dying <= 0, set this.removed = true.
   Return.
2. this.t += dt. Subtract dt from this.flash, this.stun, this.slowTime and
   this.attackCd, each with a minimum of 0 (use Math.max(value - dt, 0)).
3. If this.stun > 0: set this.moving = false. Return.
4. Find the NEAREST hero: loop over world.heroes, skip heroes whose dead is
   true, and keep the one with the smallest Math.hypot(h.x - this.x, h.y - this.y).
   Store it in a variable named hero. If there is none: this.moving = false. Return.
5. Let dx = hero.x - this.x and dy = hero.y - this.y (this points FROM the slime
   TO the hero). Let dist = Math.hypot(dx, dy). If dist is 0, set dist = 1.
6. Bite: let reach = 8 + 6 * this.scale. If dist < reach:
   this.moving = false. If this.attackCd <= 0: call hero.hurt(this.damage),
   set this.attackCd = 1.0 and call Sound.play("slimeSquish", this). Return.
7. If dist > this.sight: this.moving = false. Return.
8. Squishy pulse: let pulse = 0.3 + 0.7 * Math.abs(Math.sin(this.t * 5)).
   Let speed = this.speed * pulse * dt, times 0.4 if this.slowTime > 0.
   mx = dx / dist * speed, my = dy / dist * speed (TOWARD the hero).
   Move the two axes separately, one after the other:
     if (!Room.boxBlocked(this.x + mx, this.y, 10, 6)) this.x += mx;
     if (!Room.boxBlocked(this.x, this.y + my, 10, 6)) this.y += my;
   Set this.moving = true. If dx < 0 set this.face = -1, otherwise this.face = 1.

draw(ctx)
1. Let frame = Sprites.frameName(this.sprite, "idle", Math.floor(this.t * 8)).
2. If this.dying > 0: call
   Sprites.draw(ctx, frame, this.x, this.y + 1, { scale: this.scale, alpha: this.dying / 0.4 })
   and return.
3. Otherwise call
   Sprites.draw(ctx, frame, this.x, this.y + 1, { flip: this.face < 0, scale: this.scale, alpha: this.flash > 0 ? 0.4 : 1 })
4. If this.slowTime > 0, draw a light blue ring at the feet:
   ctx.strokeStyle = "#7fd4ff"; ctx.beginPath();
   ctx.ellipse(this.x, this.y, 7 * this.scale, 3 * this.scale, 0, 0, Math.PI * 2); ctx.stroke();

Keep it under 70 lines. No other globals.
