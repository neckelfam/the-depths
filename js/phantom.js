class Phantom extends Enemy {
  constructor(type, x, y) {
    super(type, x, y);
    this.untouchable = true;
  }

  hurt(dmg, fromX, fromY) {}

  slow(seconds) {}

  update(dt, world) {
    this.t += dt;
    let hero = null;
    for (let h of world.heroes) {
      if (!h.dead && !h.swallowed && !h.fall) {
        let d = Math.hypot(h.x - this.x, h.y - this.y);
        if (!hero || d < Math.hypot(hero.x - this.x, hero.y - this.y)) {
          hero = h;
        }
      }
    }
    if (!hero) {
      this.moving = false;
      return;
    }
    let dx = hero.x - this.x, dy = hero.y - this.y;
    let dist = Math.hypot(dx, dy) || 1;
    this.face = dx < 0 ? -1 : 1;
    let step = Math.min(this.speed * dt, dist);
    this.x += dx / dist * step;
    this.y += dy / dist * step;
    this.moving = true;
    for (let h of world.heroes) {
      if (!h.dead && !h.swallowed && !h.fall) {
        let d = Math.hypot(h.x - this.x, h.y - this.y);
        if (d < GameData.phantom.reach) {
          h.reap();
        }
      }
    }
  }

  draw(ctx) {
    let f = Math.floor(this.t * 5) % 4;
    let bob = Math.sin(this.t * 2) * 2;
    let g = ctx.createRadialGradient(this.x, this.y - 20 + bob, 2, this.x, this.y - 20 + bob, 30);
    g.addColorStop(0, "rgba(150,175,255,0.35)");
    g.addColorStop(1, "rgba(150,175,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(this.x - 30, this.y - 50 + bob, 60, 60);
    Sprites.draw(ctx, "phantom_anim_f" + f, this.x, this.y + bob, { flip: this.face < 0, alpha: 0.85 });
  }
}
