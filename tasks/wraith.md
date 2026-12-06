output: js/wraith.js
---
Write the file js/wraith.js. It must define one global class:

class Wraith extends Enemy

Enemy already has: x, y, t, face, moving, flash, stun, slowTime, attackCd,
dying, removed, speed, damage, sight, sprite, hurt(), slow(), draw(ctx).
A wraith is a ghost. It DRIFTS THROUGH WALLS: when it moves it must NOT call
Room.boxBlocked at all (the engine keeps it on the map). Every 5 seconds it fades
out and reappears BEHIND the nearest hero, flickers for 0.5 seconds as a warning,
then strikes. The engine handles damage types and decides where it is visible.
Do NOT read world.attacks or world.projectiles. The settings are in
GameData.wraith: teleport (5), fade (0.4), warn (0.5), alpha (0.6).

constructor(type, x, y)
1. Call super(type, x, y).
2. Set this.state = "drift", this.stateT = 0, this.teleCd = GameData.wraith.teleport,
   this.whisperCd = 2, this.alpha = 1.

update(dt, world)
1. If this.dying > 0: this.dying -= dt. If this.dying <= 0, set this.removed = true.
   Return.
2. this.t += dt. Subtract dt from this.flash, this.stun, this.slowTime,
   this.attackCd and this.whisperCd, each with a minimum of 0
   (use Math.max(value - dt, 0)).
3. If this.stun > 0: set this.moving = false. Return.
4. Find the NEAREST hero: loop over world.heroes, skip heroes whose dead is
   true, and keep the one with the smallest Math.hypot(h.x - this.x, h.y - this.y).
   Store it in a variable named hero. If there is none: this.moving = false,
   this.state = "drift", this.alpha = 1. Return.
5. Let dx = hero.x - this.x and dy = hero.y - this.y (this points FROM the wraith
   TO the hero). Let dist = Math.hypot(dx, dy) || 1.
6. If dx < 0 set this.face = -1, otherwise this.face = 1.
7. If this.state === "fade":
   a. this.moving = false. this.stateT += dt.
   b. this.alpha = Math.max(0, 1 - this.stateT / GameData.wraith.fade).
   c. If this.stateT >= GameData.wraith.fade: reappear behind the hero. Set
      this.x = hero.x - hero.face * 18 and this.y = hero.y (no wall check),
      this.state = "warn", this.stateT = 0, this.alpha = 1, and call
      Sound.play("wraithTeleport", this).
   d. Return.
8. If this.state === "warn":
   a. this.moving = false. this.stateT += dt.
   b. If this.stateT >= GameData.wraith.warn: if
      Math.hypot(hero.x - this.x, hero.y - this.y) < 24 call hero.hurt(this.damage).
      Then set this.state = "drift", this.teleCd = GameData.wraith.teleport,
      this.attackCd = 1.
   c. Return.
9. Otherwise (state is "drift"):
   a. this.teleCd = Math.max(this.teleCd - dt, 0). If this.teleCd <= 0:
      set this.state = "fade", this.stateT = 0, call
      Sound.play("wraithTeleport", this), and return.
   b. If dist <= this.sight and this.whisperCd <= 0: call
      Sound.play("wraithWhisper", this) and set this.whisperCd = 4.
   c. If dist > this.sight: this.moving = false. Return.
   d. If dist < 14: this.moving = false. If this.attackCd <= 0: call
      hero.hurt(this.damage) and set this.attackCd = 1.2. Return.
   e. Otherwise move straight TOWARD the hero, ignoring walls, both axes at once
      is fine here: let speed = this.speed * dt, times 0.4 if this.slowTime > 0.
      this.x += dx / dist * speed; this.y += dy / dist * speed;
      this.moving = true.

draw(ctx)
1. Let frame = Sprites.frameName(this.sprite, this.moving ? "run" : "idle", Math.floor(this.t * 8)).
2. Let a = GameData.wraith.alpha * this.alpha.
   If this.state === "warn": a = a * (Math.floor(this.t * 24) % 2 === 0 ? 1 : 0.25) (flicker).
   If this.flash > 0: a = a * 0.6.
   If this.dying > 0: a = a * (this.dying / 0.4).
3. Let bob = Math.sin(this.t * 3) * 1.5 (it floats).
4. Call Sprites.draw(ctx, frame, this.x, this.y + 1 + bob, { flip: this.face < 0, alpha: a }).
5. If this.slowTime > 0 and this.dying <= 0: ctx.strokeStyle = "#7fd4ff"; ctx.beginPath();
   ctx.ellipse(this.x, this.y, 7, 3, 0, 0, Math.PI * 2); ctx.stroke();

Keep it under 100 lines. No other globals.
