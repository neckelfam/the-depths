class Mimic extends Enemy {
  constructor(type, x, y) {
    super(type, x, y);
    this.wakeT = 0.4;
    this.hopCd = 0;
    this.hopT = 0;
    this.hop = 0;
    this.hopDx = 0;
    this.hopDy = 0;
    this.lungeT = 0;
    this.lungeDx = 0;
    this.lungeDy = 0;
  }

  step(mx, my) {
    if (!Room.boxBlocked(this.x + mx, this.y, 10, 6)) this.x += mx;
    if (!Room.boxBlocked(this.x, this.y + my, 10, 6)) this.y += my;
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
    this.hopCd = Math.max(this.hopCd - dt, 0);

    if (this.stun > 0) {
      this.moving = false;
      this.hopT = 0;
      this.hop = 0;
      this.lungeT = 0;
      return;
    }

    let hero = null;
    for (const h of world.heroes) {
      if (!h.dead) {
        const dist = Math.hypot(h.x - this.x, h.y - this.y);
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

    if (this.wakeT > 0) {
      this.wakeT -= dt;
      this.moving = false;
      return;
    }

    if (this.lungeT > 0) {
      this.lungeT -= dt;
      this.step(this.lungeDx * dt, this.lungeDy * dt);
      if (this.lungeT <= 0) {
        this.lungeT = 0;
        if (Math.hypot(hero.x - this.x, hero.y - this.y) < 18 && world.lineOfSight(this.x, this.y - 8, hero.x, hero.y - 8)) {
          hero.hurt(this.damage);
        }
      }
      return;
    }

    if (this.hopT > 0) {
      this.hopT -= dt;
      this.step(this.hopDx * dt, this.hopDy * dt);
      this.hop = Math.sin((1 - this.hopT / 0.3) * Math.PI) * 6;
      if (this.hopT <= 0) {
        this.hopT = 0;
        this.hop = 0;
        this.hopCd = 0.25;
        this.moving = false;
      }
      return;
    }

    if (dist > this.sight) {
      this.moving = false;
      return;
    }

    if (dist < 26 && this.attackCd <= 0 && world.lineOfSight(this.x, this.y - 8, hero.x, hero.y - 8)) {
      this.lungeT = 0.15;
      this.lungeDx = dx / dist * 160;
      this.lungeDy = dy / dist * 160;
      this.attackCd = 1.2;
      this.moving = true;
      Sound.play("mimicBite", this);
      return;
    }

    if (this.hopCd <= 0 && dist >= 18) {
      const speed = this.speed * 2.2 * (this.slowTime > 0 ? 0.4 : 1);
      this.hopT = 0.3;
      this.hopDx = dx / dist * speed;
      this.hopDy = dy / dist * speed;
      this.moving = true;
      return;
    }

    this.moving = false;
  }

  draw(ctx) {
    const anim = this.hopT > 0 || this.lungeT > 0 ? "run" : "idle";
    const frame = Sprites.frameName(this.sprite, anim, Math.floor(this.t * 8));

    if (this.dying > 0) {
      Sprites.draw(ctx, frame, this.x, this.y + 1, { alpha: this.dying / 0.4 });
      return;
    }

    if (this.hop > 0) {
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.beginPath();
      ctx.ellipse(this.x, this.y, 7, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    Sprites.draw(ctx, frame, this.x, this.y + 1 - this.hop, {
      flip: this.face < 0,
      alpha: this.flash > 0 ? 0.4 : 1
    });

    if (this.slowTime > 0) {
      ctx.strokeStyle = "#7fd4ff";
      ctx.beginPath();
      ctx.ellipse(this.x, this.y, 7, 3, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}
