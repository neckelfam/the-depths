class Wraith extends Enemy {
  constructor(type, x, y) {
    super(type, x, y);
    this.state = "drift";
    this.stateT = 0;
    this.teleCd = GameData.wraith.teleport;
    this.whisperCd = 2;
    this.alpha = 1;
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
    this.whisperCd = Math.max(this.whisperCd - dt, 0);

    if (this.stun > 0) {
      this.moving = false;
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
      this.state = "drift";
      this.alpha = 1;
      return;
    }

    const dx = hero.x - this.x;
    const dy = hero.y - this.y;
    const dist = Math.hypot(dx, dy) || 1;
    this.face = dx < 0 ? -1 : 1;

    if (this.state === "fade") {
      this.moving = false;
      this.stateT += dt;
      this.alpha = Math.max(0, 1 - this.stateT / GameData.wraith.fade);
      if (this.stateT >= GameData.wraith.fade) {
        this.x = hero.x - hero.face * 18;
        this.y = hero.y;
        this.state = "warn";
        this.stateT = 0;
        this.alpha = 1;
        Sound.play("wraithTeleport", this);
      }
      return;
    }

    if (this.state === "warn") {
      this.moving = false;
      this.stateT += dt;
      if (this.stateT >= GameData.wraith.warn) {
        if (Math.hypot(hero.x - this.x, hero.y - this.y) < 24) {
          hero.hurt(this.damage);
        }
        this.state = "drift";
        this.teleCd = GameData.wraith.teleport;
        this.attackCd = 1;
      }
      return;
    }

    this.teleCd = Math.max(this.teleCd - dt, 0);
    if (this.teleCd <= 0) {
      this.state = "fade";
      this.stateT = 0;
      Sound.play("wraithTeleport", this);
      return;
    }

    if (dist <= this.sight && this.whisperCd <= 0) {
      Sound.play("wraithWhisper", this);
      this.whisperCd = 4;
    }

    if (dist > this.sight) {
      this.moving = false;
      return;
    }

    if (dist < 14) {
      this.moving = false;
      if (this.attackCd <= 0) {
        hero.hurt(this.damage);
        this.attackCd = 1.2;
      }
      return;
    }

    const speed = this.speed * dt * (this.slowTime > 0 ? 0.4 : 1);
    this.x += dx / dist * speed;
    this.y += dy / dist * speed;
    this.moving = true;
  }

  draw(ctx) {
    const frame = Sprites.frameName(this.sprite, this.moving ? "run" : "idle", Math.floor(this.t * 8));
    let a = GameData.wraith.alpha * this.alpha;
    if (this.state === "warn") {
      a *= Math.floor(this.t * 24) % 2 === 0 ? 1 : 0.25;
    }
    if (this.flash > 0) a *= 0.6;
    if (this.dying > 0) a *= this.dying / 0.4;
    const bob = Math.sin(this.t * 3) * 1.5;
    Sprites.draw(ctx, frame, this.x, this.y + 1 + bob, { flip: this.face < 0, alpha: a });
    if (this.slowTime > 0 && this.dying <= 0) {
      ctx.strokeStyle = "#7fd4ff";
      ctx.beginPath();
      ctx.ellipse(this.x, this.y, 7, 3, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}
