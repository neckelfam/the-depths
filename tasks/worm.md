output: js/worm.js
---
Write the file js/worm.js. It must define one global class:

class Worm extends Enemy

Enemy already has: x, y, t, flash, stun, slowTime, attackCd, dying, removed,
damage, hurt(), slow(). A worm hides under the floor as a dirt mound and NEVER
moves: do not change this.x or this.y anywhere. While hidden this.untouchable is
true (attacks pass through it). When a hero comes near it bursts out, bites, and
after a few seconds burrows again. Settings: GameData.worm (range 34, rise 0.35,
out 3, rest 1.5, bite 1).

constructor(type, x, y)
1. Call super(type, x, y).
2. Set this.state = "hidden", this.stateT = 0, this.restCd = 0, this.untouchable = true.

update(dt, world)
1. If this.dying > 0: this.dying -= dt. If this.dying <= 0, set this.removed = true.
   Return.
2. this.t += dt. this.stateT += dt. Subtract dt from this.flash, this.stun,
   this.slowTime, this.attackCd and this.restCd, each with a minimum of 0
   (use Math.max(value - dt, 0)).
3. this.moving = false.
4. Find the NEAREST hero: loop over world.heroes, skip heroes whose dead is true,
   keep the one with the smallest Math.hypot(h.x - this.x, h.y - this.y). Store it
   in a variable named hero (null if none). Let dist = its distance, or Infinity.
5. Let sees = hero !== null && world.lineOfSight(this.x, this.y - 4, hero.x, hero.y - 8).
6. If this.state === "hidden":
   if dist < GameData.worm.range and sees and this.restCd <= 0: set
   this.state = "rise", this.stateT = 0, this.untouchable = false, call
   Sound.play("wormBurst", this). Return.
7. If this.state === "rise":
   if this.stateT >= GameData.worm.rise: set this.state = "out", this.stateT = 0,
   this.attackCd = 0. Return.
8. Otherwise the state is "out":
   a. If this.stateT >= GameData.worm.out: set this.state = "hidden",
      this.stateT = 0, this.restCd = GameData.worm.rest, this.untouchable = true,
      call Sound.play("wormBurrow", this). Return.
   b. If this.stun <= 0 and this.attackCd <= 0 and dist < 22 and sees: call
      hero.hurt(this.damage), call Sound.play("wormBite", this), set
      this.attackCd = GameData.worm.bite.

draw(ctx)
1. Let f = Math.floor(this.t * 6) % 4.
2. If this.state === "hidden": Sprites.draw(ctx, "worm_mound_anim_f" + f, this.x, this.y + 2).
   Return.
3. Let grow = this.state === "rise" ? Math.min(1, 0.3 + this.stateT / GameData.worm.rise) : 1.
4. Let a = 1. If this.flash > 0: a = 0.4. If this.dying > 0: a = this.dying / 0.4.
5. Sprites.draw(ctx, "worm_mound_anim_f0", this.x, this.y + 3).
6. Sprites.draw(ctx, "worm_anim_f" + f, this.x, this.y + 1, { scale: grow, alpha: a }).

Keep it under 80 lines. No other globals.
