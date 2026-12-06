# Game contract (read before writing code)

Plain browser JavaScript. No modules, no imports, no libraries. Every file is
loaded with a <script> tag and uses these globals. Do not redefine them.

## Coordinates
- Pixels. Tiles are 16x16. Screen is 480x272.
- An entity's (x, y) is the bottom-center of its feet. Its body center is (x, y - 8).
- Collision box for walking characters: width 10, height 6, at the feet.

## Globals you can use

GameData                        (js/data.js)
  GameData.enemies[type]        -> { sprite, hp, speed, damage, sight }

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
  enemy.hurt(dmg, fromX, fromY) called by the engine when the enemy is hit
  enemy.slow(seconds)           slows the enemy

Fx                              (js/effects.js)
  Fx.ring(world, x, y, radius, color)   expanding ring effect

## The world object
Entities get update(dt, world) every frame. dt is seconds.
  world.heroes, world.enemies
The ENGINE decides when enemies are hit and calls enemy.hurt(). Enemy code must
not read world.attacks or world.projectiles.

## Entity rules
Every entity has: x, y, update(dt, world), draw(ctx).
Set `removed = true` when it should be deleted. Do not clear the canvas.
