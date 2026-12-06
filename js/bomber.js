class Bomber extends Enemy {
  constructor(type, x, y) {
    super(type, x, y);
    this.throwCd = 1.5;
  }

  update(dt, world) {
    if (this.dying > 0) {
      this.dying -= dt;
      if (this.dying <= 0) this.removed = true;
      return;
    }
    this.t += dt;
    this.flash = Math.max(this.flash - dt, 0);
    this.stun = Math.max(this.stun - dt, 0);
    this.slowTime = Math.max(this.slowTime - dt, 0);
    this.throwCd = Math.max(this.throwCd - dt, 0);

    if (this.stun > 0) {
      this.moving = false;
      return;
    }

    let hero = null;
    for (const h of world.heroes) {
      if (!h.dead) {
        const dist = Math.hypot(h.x - this.x, h.y - this.y) || 1;
        if (!hero || dist < Math.hypot(hero.x - this.x, hero.y - this.y)) {
          hero = h;
        }
      }
    }

    if (!hero) {
      this.moving = false;
      return;
    }

    const dx = hero.x - this.x;
    const dy = hero.y - this.y;
    const dist = Math.hypot(dx, dy) || 1;
    this.face = dx < 0 ? -1 : 1;

    if (dist > this.sight) {
      this.moving = false;
      return;
    }

    if (this.throwCd <= 0) {
      world.throwBomb(this.x + this.face * 6, this.y - 10, hero.x, hero.y);
      this.throwCd = 3;
    }

    const speed = this.speed * dt * (this.slowTime > 0 ? 0.4 : 1);
    let mx = 0, my = 0;

    if (dist < 90) {
      mx = -dx / dist * speed;
      my = -dy / dist * speed;
    } else if (dist > 140) {
      mx = dx / dist * speed;
      my = dy / dist * speed;
    }

    if (mx !== 0 && !Room.boxBlocked(this.x + mx, this.y, 10, 6)) this.x += mx;
    if (my !== 0 && !Room.boxBlocked(this.x, this.y + my, 10, 6)) this.y += my;

    this.moving = (mx !== 0 || my !== 0);
  }
}
