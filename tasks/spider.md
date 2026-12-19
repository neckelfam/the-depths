output: js/spider.js
---
Write the file js/spider.js. It must define one global class:

class Spider extends Enemy

Enemy already has: x, y, t, face, moving, flash, stun, slowTime, attackCd, dying,
removed, speed, damage, sight, hurt(), slow(). A spider skitters in short bursts:
it waits, dashes toward the nearest hero (a bit off to one side), waits again. It
bites when close and sometimes spits a web. The ENGINE moves the web. Do NOT read
world.attacks or world.projectiles. Settings: GameData.spider (pause 0.7,
dash 0.35, web 3.5, webRange 130).

constructor(type, x, y)
1. Call super(type, x, y).
2. Set this.webs = !!GameData.enemies[type].webs  (small spiders cannot spit).
3. Set this.state = "pause", this.stateT = Math.random() * GameData.spider.pause,
   this.webCd = 1.5, this.dirX = 0, this.dirY = 0.

update(dt, world)
1. If this.dying > 0: this.dying -= dt. If this.dying <= 0, set this.removed = true.
   Return.
2. this.t += dt. Subtract dt from this.flash, this.stun, this.slowTime,
   this.attackCd and this.webCd, each with a minimum of 0
   (use Math.max(value - dt, 0)).
3. If this.stun > 0: set this.moving = false. Return.
4. Find the NEAREST hero: loop over world.heroes, skip heroes whose dead is true,
   keep the one with the smallest Math.hypot(h.x - this.x, h.y - this.y). Store it
   in a variable named hero. If there is none: this.moving = false. Return.
5. Let dx = hero.x - this.x and dy = hero.y - this.y (FROM the spider TO the
   hero). Let dist = Math.hypot(dx, dy) || 1.
6. If dx < 0 set this.face = -1, otherwise this.face = 1.
7. Let sees = world.lineOfSight(this.x, this.y - 6, hero.x, hero.y - 8).
8. Bite: if dist < 14 and sees: this.moving = false. If this.attackCd <= 0: call
   hero.hurt(this.damage) and set this.attackCd = 1. Return.
9. If dist > this.sight: this.moving = false. Return.
10. Web: if this.webs and this.webCd <= 0 and sees and dist <= GameData.spider.webRange:
    call world.enemyShot("web", this.x, this.y - 6, hero.x, hero.y - 8), set
    this.webCd = GameData.spider.web.
11. this.stateT += dt.
12. If this.state === "pause":
    this.moving = false. If this.stateT >= GameData.spider.pause: set
    this.state = "dash", this.stateT = 0. Pick the direction: let a =
    Math.atan2(dy, dx) + (Math.random() - 0.5) * 1.6; this.dirX = Math.cos(a);
    this.dirY = Math.sin(a). Call Sound.play("skitter", this). Return.
13. Otherwise (state is "dash"):
    Let step = this.speed * dt, times 0.4 if this.slowTime > 0.
    Let mx = this.dirX * step and my = this.dirY * step.
    Move the two axes separately, one after the other:
      if (!Room.boxBlocked(this.x + mx, this.y, 10, 6)) this.x += mx;
      if (!Room.boxBlocked(this.x, this.y + my, 10, 6)) this.y += my;
    this.moving = true. If this.stateT >= GameData.spider.dash: set
    this.state = "pause", this.stateT = 0.

draw(ctx)
1. Let f = this.moving ? Math.floor(this.t * 16) % 4 : 0.
2. Let a = 1. If this.flash > 0: a = 0.4. If this.dying > 0: a = this.dying / 0.4.
3. Let s = this.scale || 1.
4. Sprites.draw(ctx, "spider_anim_f" + f, this.x, this.y + 2, { scale: s, alpha: a, flip: this.face < 0 }).
5. If this.slowTime > 0 and this.dying <= 0: ctx.strokeStyle = "#7fd4ff"; ctx.beginPath();
   ctx.ellipse(this.x, this.y, 8 * s, 3 * s, 0, 0, Math.PI * 2); ctx.stroke();

Keep it under 100 lines. No other globals.
