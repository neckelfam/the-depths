class Spider extends Enemy {
  constructor(type, x, y) {
    super(type, x, y);
    this.webs = !!GameData.enemies[type].webs;
    this.state = "pause";
    this.stateT = Math.random() * GameData.spider.pause;
    this.webCd = 1.5;
    this.dirX = 0;
    this.dirY = 0;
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
    this.webCd = Math.max(this.webCd - dt, 0);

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
      return;
    }

    const dx = hero.x - this.x;
    const dy = hero.y - this.y;
    const dist = Math.hypot(dx, dy) || 1;
    this.face = dx < 0 ? -1 : 1;

    const sees = world.lineOfSight(this.x, this.y - 6, hero.x, hero.y - 8);

    if (dist < 14 && sees) {
      this.moving = false;
      if (this.attackCd <= 0) {
        hero.hurt(this.damage);
        this.attackCd = 1;
      }
      return;
    }

    if (dist > this.sight) {
      this.moving = false;
      return;
    }

    if (this.webs && this.webCd <= 0 && sees && dist <= GameData.spider.webRange) {
      world.enemyShot("web", this.x, this.y - 6, hero.x, hero.y - 8);
      this.webCd = GameData.spider.web;
    }

    this.stateT += dt;

    if (this.state === "pause") {
      this.moving = false;
      if (this.stateT >= GameData.spider.pause) {
        this.state = "dash";
        this.stateT = 0;
        const a = Math.atan2(dy, dx) + (Math.random() - 0.5) * 1.6;
        this.dirX = Math.cos(a);
        this.dirY = Math.sin(a);
        Sound.play("skitter", this);
      }
      return;
    }

    const step = this.speed * dt * (this.slowTime > 0 ? 0.4 : 1);
    const mx = this.dirX * step;
    const my = this.dirY * step;

    if (!Room.boxBlocked(this.x + mx, this.y, 10, 6)) this.x += mx;
    if (!Room.boxBlocked(this.x, this.y + my, 10, 6)) this.y += my;

    this.moving = true;
    if (this.stateT >= GameData.spider.dash) {
      this.state = "pause";
      this.stateT = 0;
    }
  }

  draw(ctx) {
    const f = this.moving ? Math.floor(this.t * 16) % 4 : 0;
    let a = 1;
    if (this.flash > 0) a = 0.4;
    if (this.dying > 0) a = this.dying / 0.4;
    const s = this.scale || 1;
    Sprites.draw(ctx, "spider_anim_f" + f, this.x, this.y + 2, { scale: s, alpha: a, flip: this.face < 0 });
    if (this.slowTime > 0 && this.dying <= 0) {
      ctx.strokeStyle = "#7fd4ff";
      ctx.beginPath();
      ctx.ellipse(this.x, this.y, 8 * s, 3 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}
