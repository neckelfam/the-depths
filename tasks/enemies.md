output: js/enemies.js
---
Rewrite js/enemies.js. Define one global class named Enemy.
The engine decides when the enemy is hit and calls hurt(). The enemy must NOT
read world.attacks or world.projectiles.

constructor(type, x, y)
- Read sprite, hp, speed, damage, sight from GameData.enemies[type] and store them.
- Store x and y. Set t = 0, face = 1, moving = false, flash = 0, stun = 0,
  slowTime = 0, attackCd = 0.5, dying = 0, removed = false.

hurt(dmg, fromX, fromY)
- If dying > 0, return.
- hp -= dmg. flash = 0.15. stun = 0.3.
- Knockback: push the enemy 8 pixels directly away from (fromX, fromY). Move x
  and y separately, each only if Room.boxBlocked(newX, newY, 10, 6) is false.
- If hp <= 0, set dying = 0.4.

slow(seconds)
- slowTime = Math.max(slowTime, seconds).

update(dt, world)
1. If dying > 0: dying -= dt. If dying <= 0, set removed = true. Return.
2. t += dt. Subtract dt from flash, stun, slowTime, and attackCd (each minimum 0).
3. If stun > 0: moving = false. Return.
4. Find the nearest hero in world.heroes whose dead is false. If none:
   moving = false. Return.
5. d = distance from (x, y) to that hero's (x, y).
6. If d < 14: moving = false. If attackCd <= 0, call hero.hurt(damage) and set
   attackCd = 1.0. Return.
7. If d < sight: move toward the hero at speed pixels per second, times 0.4 if
   slowTime > 0. Move x and y separately, each only if
   Room.boxBlocked(newX, newY, 10, 6) is false. moving = true. face = -1 when
   moving left, 1 when moving right. Otherwise moving = false.

draw(ctx)
- If dying > 0: draw Sprites.frameName(sprite, "idle", 0) at (x, y + 1) with
  { alpha: dying / 0.4 }. Return.
- frame = Sprites.frameName(sprite, moving ? "run" : "idle", Math.floor(t * 8)).
- Sprites.draw(ctx, frame, x, y + 1, { flip: face < 0, alpha: flash > 0 ? 0.4 : 1 }).
- If slowTime > 0, draw a light blue ellipse outline under the feet:
  ctx.strokeStyle = "#7fd4ff"; ctx.beginPath();
  ctx.ellipse(x, y, 7, 3, 0, 0, Math.PI * 2); ctx.stroke();

Keep it under 100 lines.
