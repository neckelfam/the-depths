class Slime extends Enemy {
  constructor(type, x, y) {
    super(type, x, y);
    this.size = 0;
    this.scale = GameData.slime.scale[0];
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
    this.attackCd = Math.max(this.attackCd - dt, 0);

    if (this.stun > 0) {
      this.moving = false;
      return;
    }

    let hero = null;
    for (const h of world.heroes) {
      if (!h.dead) {
        const dx = h.x - this.x;
        const dy = h.y - this.y;
        const dist = Math.hypot(dx, dy) || 1;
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
    const reach = 8 + 6 * this.scale;
    if (dist < reach && world.lineOfSight(this.x, this.y - 8, hero.x, hero.y - 8)) {
      this.moving = false;
      if (this.attackCd <= 0) {
        hero.hurt(this.damage);
        this.attackCd = 1.0;
        Sound.play("slimeSquish", this);
      }
      return;
    }

    if (dist > this.sight) {
      this.moving = false;
      return;
    }

    const pulse = 0.3 + 0.7 * Math.abs(Math.sin(this.t * 5));
    const speed = this.speed * pulse * dt * (this.slowTime > 0 ? 0.4 : 1);
    const mx = dx / dist * speed;
    const my = dy / dist * speed;

    if (!Room.boxBlocked(this.x + mx, this.y, 10, 6)) this.x += mx;
    if (!Room.boxBlocked(this.x, this.y + my, 10, 6)) this.y += my;

    this.moving = true;
    this.face = dx < 0 ? -1 : 1;
  }

  draw(ctx) {
    const frame = Sprites.frameName(this.sprite, "idle", Math.floor(this.t * 8));
    if (this.dying > 0) {
      Sprites.draw(ctx, frame, this.x, this.y + 1, { scale: this.scale, alpha: this.dying / 0.4 });
      return;
    }
    Sprites.draw(ctx, frame, this.x, this.y + 1, { flip: this.face < 0, scale: this.scale, alpha: this.flash > 0 ? 0.4 : 1 });
    if (this.slowTime > 0) {
      ctx.strokeStyle = "#7fd4ff";
      ctx.beginPath();
      ctx.ellipse(this.x, this.y, 7 * this.scale, 3 * this.scale, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}
