# Game contract (read before writing code)

Plain browser JavaScript. No modules, no imports, no libraries. Every file is
loaded with a <script> tag and uses these globals. Do not redefine them.

## Coordinates
- Pixels. Tiles are 16x16. Screen is 480x272.
- An entity's (x, y) is the bottom-center of its feet. Its body center is (x, y - 8).
- Collision box for walking characters: width 10, height 6, at the feet.

## Globals you can use

GameData                        (js/data.js)
  GameData.enemies[type]        -> { sprite, hp, speed, damage, sight, ai, shot }
                                   shot (casters only): "fireball" or "ice"; missing means "fireball"
  GameData.slime                -> { scale: [1.5, 1, 0.6], damage: [3, 2, 1], ... }
                                   splitter slime sizes 0 (big), 1 (medium), 2 (small)

Sprites                         (js/sprites.js)
  Sprites.frameName(key, anim, i)   anim = "idle" | "run" | "hit"; returns a frame name
  Sprites.draw(ctx, name, x, y, { flip, rot, alpha, scale })   anchored bottom-center

Room                            (js/room.js)
  Room.solidAt(px, py)          -> true if that pixel is solid
  Room.boxBlocked(x, y, w, h)   -> true if a w x h box with bottom-center (x, y) is blocked

Hero                            one per player, in world.heroes
  hero.x, hero.y, hero.dead, hero.hp, hero.maxHp
  hero.hurt(dmg)                damage the hero (hero handles invulnerability)
  hero.heal(amount)             restore health
  hero.buff(name, seconds)      name: "haste" (faster), "rally" (more damage), "shield" (no damage)

Enemy                           in world.enemies (class written in js/enemies.js)
  enemy.x, enemy.y, enemy.dying, enemy.removed
  enemy.hurt(dmg, fromX, fromY) called by the engine when the enemy is hit (also once a second while burning, from
                                its own position: dist 0 must not divide by zero; lightning also sets enemy.stun)
  enemy.slow(seconds)           slows the enemy
  class Caster extends Enemy    (js/caster.js) ranged enemy; inherits hurt, slow, draw
  class Slime extends Enemy     (js/slime.js) splitter slime. enemy.size (0, 1, 2) and
                                enemy.scale (draw scale) are set by the engine when it
                                splits; the engine does the splitting, not the slime.
  class Mimic extends Enemy     (js/mimic.js) created by the engine when a fake
                                treasure chest wakes up. The engine drops its loot.
  class Bomber extends Enemy    (js/bomber.js) powder goblin: keeps its distance, lobs bombs.
  class Wraith extends Enemy    (js/wraith.js) ghost. It ignores walls: it does NOT call
                                Room.boxBlocked when moving (the engine keeps it on the map,
                                draws it only where light reaches, halves sword/arrow damage).
                                You draw it semi-transparent: alpha GameData.wraith.alpha.
                                Uses hero.face (-1 or 1) to appear "behind" a hero.
  class Gulper extends Enemy    (js/gulper.js) slow jelly blob. Walks toward the nearest enemy
                                (to swallow it) or hero, whichever is closer. You write ONLY its
                                constructor and update (movement + target choice). The ENGINE
                                (js/gulper_engine.js) does swallowing, growing, merging, popping and
                                drawing, and sets these fields: this.scale (size, 1 = normal),
                                this.boxW / this.boxH (walk box, grows with scale), this.holding (truthy
                                while a hero is inside it), this.swelling (seconds > 0 while it
                                swells before popping). Your update sets this.moving, this.face and
                                this.wantX / this.wantY (unit direction it is trying to walk, 0 if none).
                                Hero fields: hero.swallowed (truthy while inside a Gulper),
                                hero.noSwallow (seconds > 0: cannot be swallowed). Enemy fields: boss, floats
                                (true for wraiths), air, fall (truthy while launched / falling).
  GameData.wraith              -> { teleport: 5, fade: 0.4, warn: 0.5, alpha: 0.6 }

Sound                           (js/sound.js)
  Sound.play(name, pos)         pos is any object with x, y. Example: Sound.play("windup", this)

Fx                              (js/effects.js)
  Fx.ring(world, x, y, radius, color)   expanding ring effect

  class Worm / Spider / Phantom extends Enemy  (js/worm.js, js/spider.js, js/phantom.js). You write movement,
                                decisions and draw; the ENGINE handles hits, hatching and the webs.
  enemy.untouchable             true: attacks and traps pass through it (burrowed worm, the phantom)
  hero.reap()                   the phantom's touch: kills at once (Stone Skin and the trap-door blink protect)
  GameData.worm    -> { range: 34, rise: 0.35, out: 3, rest: 1.5, bite: 1 }
  GameData.spider  -> { pause: 0.7, dash: 0.35, web: 3.5, webRange: 130 }
  GameData.phantom -> { reach: 11 }

## The world object
Entities get update(dt, world) every frame. dt is seconds.
  world.heroes, world.enemies
  world.lineOfSight(x1, y1, x2, y2)  -> true if no wall, column, closed door or
                                        crate is between the two points
  world.enemyShot(kind, x, y, tx, ty)  fire a slow enemy shot from (x, y) toward
                                       (tx, ty). kind: "fireball" or "ice". The engine
                                       moves it, lights it, and decides who it hits
                                       (heroes only; ice freezes them).
  world.throwBomb(x, y, tx, ty)      lob a bomb from (x, y) (the hand) that lands at (tx, ty) on
                                       the floor after an arc over any walls, fizzes 1 s and explodes
                                       like a barrel. The engine does all of it. Cooldown is yours.
  world.enemyShot("web", x, y, tx, ty)  a spider's web: slows the hero it hits
  world.enemyFireball(x, y, tx, ty)    same as world.enemyShot("fireball", ...)
The ENGINE decides when enemies are hit and calls enemy.hurt(). Enemy code must
not read world.attacks or world.projectiles.

## Engine-controlled states
The engine handles barrel launches, dizzy stun after landing, and falling into
trap doors. While an enemy is launched or falling the engine does not call its
update(); while it is dizzy the engine keeps enemy.stun above 0. Enemy code does
not need to handle these.

## Entity rules
Every entity has: x, y, update(dt, world), draw(ctx).
Set `removed = true` when it should be deleted. Do not clear the canvas.
