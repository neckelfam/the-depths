output: js/caster.js
---
Write the file js/caster.js. It must define one global class:

class Caster extends Enemy

Enemy already has: x, y, t, face, moving, flash, stun, slowTime, attackCd,
dying, removed, speed, sight, hurt(), slow(), draw(ctx).
Caster is a ranged caster. It keeps its distance from heroes and shoots at
them. It does NOT melee. What it shoots comes from GameData: "fireball" or "ice". It must NOT read world.attacks or
world.projectiles.

constructor(type, x, y)
1. Call super(type, x, y).
2. Set this.shootCd = 2.5 and this.windup = 0.
3. Set this.shot = GameData.enemies[type].shot || "fireball".

update(dt, world)
1. If this.dying > 0: this.dying -= dt. If this.dying <= 0, set this.removed = true.
   Return.
2. this.t += dt. Subtract dt from this.flash, this.stun, this.slowTime and
   this.shootCd, each with a minimum of 0 (use Math.max(value - dt, 0)).
3. If this.stun > 0: set this.moving = false and this.windup = 0. Return.
4. Find the NEAREST hero: loop over world.heroes, skip heroes whose dead is
   true, and keep the one with the smallest Math.hypot(h.x - this.x, h.y - this.y).
   Store it in a variable named hero. If there is none: this.moving = false. Return.
5. Let dx = hero.x - this.x and dy = hero.y - this.y (this points FROM the caster
   TO the hero). Let dist = Math.hypot(dx, dy). If dist is 0, set dist = 1.
6. Face the hero: if dx < 0 set this.face = -1, otherwise this.face = 1.
7. Wind-up: if this.windup > 0:
   a. this.moving = false.
   b. this.windup -= dt.
   c. If this.windup <= 0: set this.windup = 0 and this.shootCd = 2.5. Then if
      world.lineOfSight(this.x, this.y - 8, hero.x, hero.y - 8) is true, call
      world.enemyShot(this.shot, this.x, this.y - 8, hero.x, hero.y - 8).
   d. Return.
8. If dist > this.sight: this.moving = false. Return.
9. Start a wind-up: if this.shootCd <= 0 and
   world.lineOfSight(this.x, this.y - 8, hero.x, hero.y - 8) is true:
   set this.windup = 0.4, this.moving = false, call
   Sound.play(this.shot === "ice" ? "windupIce" : "windup", this), and return.
10. Keep distance. Let speed = this.speed * dt, times 0.4 if this.slowTime > 0.
    - If dist < 80: move AWAY from the hero. mx = -dx / dist * speed,
      my = -dy / dist * speed.
    - Else if dist > 120: move TOWARD the hero. mx = dx / dist * speed,
      my = dy / dist * speed.
    - Else: mx = 0, my = 0.
    Move the two axes separately, one after the other:
      if (mx !== 0 && !Room.boxBlocked(this.x + mx, this.y, 10, 6)) this.x += mx;
      if (my !== 0 && !Room.boxBlocked(this.x, this.y + my, 10, 6)) this.y += my;
    Set this.moving = (mx !== 0 || my !== 0).

draw(ctx)
1. Call super.draw(ctx).
2. If this.windup > 0 and this.dying <= 0, draw a glowing orb above the
   caster's hand that grows during the wind-up. Orange for fireballs, pale blue
   for ice:
   const ice = this.shot === "ice";
   const k = 1 - this.windup / 0.4;
   ctx.fillStyle = ice ? "rgba(120,200,255,0.5)" : "rgba(255,140,40,0.5)"; ctx.beginPath();
   ctx.arc(this.x + this.face * 6, this.y - 14, 2 + k * 4, 0, Math.PI * 2); ctx.fill();
   ctx.fillStyle = ice ? "#e6f7ff" : "#ffe08a"; ctx.beginPath();
   ctx.arc(this.x + this.face * 6, this.y - 14, 1 + k * 2, 0, Math.PI * 2); ctx.fill();

Keep it under 80 lines. No other globals.
