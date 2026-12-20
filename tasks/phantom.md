output: js/phantom.js
---
Write the file js/phantom.js. It must define one global class:

class Phantom extends Enemy

Enemy already has: x, y, t, face, moving, speed, dying, removed. The phantom is a
large ghost that cannot be killed. It slowly drifts toward the nearest hero,
THROUGH WALLS: do NOT call Room.boxBlocked or world.lineOfSight for movement.
Touching it kills a hero. Settings: GameData.phantom (reach 11).

constructor(type, x, y)
1. Call super(type, x, y).
2. Set this.untouchable = true.

hurt(dmg, fromX, fromY)
  An empty method (attacks pass through it).

slow(seconds)
  An empty method.

update(dt, world)
1. this.t += dt.
2. Find the NEAREST hero: loop over world.heroes, skip heroes whose dead is true
   and heroes whose swallowed or fall field is truthy, keep the one with the
   smallest Math.hypot(h.x - this.x, h.y - this.y). Store it in a variable named
   hero. If there is none: this.moving = false. Return.
3. Let dx = hero.x - this.x and dy = hero.y - this.y (FROM the phantom TO the
   hero). Let dist = Math.hypot(dx, dy) || 1.
4. If dx < 0 set this.face = -1, otherwise this.face = 1.
5. Move both axes at once, ignoring walls: let step = Math.min(this.speed * dt, dist).
   this.x += dx / dist * step; this.y += dy / dist * step; this.moving = true.
6. Touch: loop over ALL world.heroes; for each one that is not dead and whose
   Math.hypot(h.x - this.x, h.y - this.y) < GameData.phantom.reach, call h.reap().

draw(ctx)
1. Let f = Math.floor(this.t * 5) % 4.
2. Let bob = Math.sin(this.t * 2) * 2.
3. A faint glow behind it: let g = ctx.createRadialGradient(this.x, this.y - 20 + bob, 2,
   this.x, this.y - 20 + bob, 30); g.addColorStop(0, "rgba(150,175,255,0.35)");
   g.addColorStop(1, "rgba(150,175,255,0)"); ctx.fillStyle = g;
   ctx.fillRect(this.x - 30, this.y - 50 + bob, 60, 60).
4. Sprites.draw(ctx, "phantom_anim_f" + f, this.x, this.y + bob, { flip: this.face < 0, alpha: 0.85 }).

Keep it under 60 lines. No other globals.
