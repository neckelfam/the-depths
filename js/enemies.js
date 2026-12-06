class Enemy {
  constructor(type, x, y) {
    this.sprite = GameData.enemies[type].sprite;
    this.hp = GameData.enemies[type].hp;
    this.speed = GameData.enemies[type].speed;
    this.damage = GameData.enemies[type].damage;
    this.sight = GameData.enemies[type].sight;
    this.x = x;
    this.y = y;
    this.t = 0;
    this.face = 1;
    this.moving = false;
    this.flash = 0;
    this.stun = 0;
    this.slowTime = 0;
    this.attackCd = 0.5;
    this.dying = 0;
    this.removed = false;
  }

  hurt(dmg, fromX, fromY) {
    if (this.dying > 0) return;
    this.hp -= dmg;
    this.flash = 0.15;
    this.stun = 0.3;
    const dx = this.x - fromX;
    const dy = (this.y - 8) - fromY;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = dx / dist * 8;
    const ny = dy / dist * 8;
    if (!Room.boxBlocked(this.x + nx, this.y, 10, 6)) {
      this.x += nx;
    }
    if (!Room.boxBlocked(this.x, this.y + ny, 10, 6)) {
      this.y += ny;
    }
    if (this.hp <= 0) this.dying = 0.4;
  }

  slow(seconds) {
    this.slowTime = Math.max(this.slowTime, seconds);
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
    let nearest = null;
    for (const hero of world.heroes) {
      if (!hero.dead) {
        const d = Math.hypot(this.x - hero.x, this.y - hero.y);
        if (!nearest || d < nearest.dist) {
          nearest = { dist: d, hero };
        }
      }
    }
    if (!nearest) {
      this.moving = false;
      return;
    }
    const dx = nearest.hero.x - this.x;
    const dy = nearest.hero.y - this.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 14 && (this.floats || world.lineOfSight(this.x, this.y - 8, nearest.hero.x, nearest.hero.y - 8))) {
      this.moving = false;
      if (this.attackCd <= 0) {
        nearest.hero.hurt(this.damage);
        this.attackCd = 1.0;
      }
      return;
    }
    if (dist < this.sight) {
      const speed = this.speed * (this.slowTime > 0 ? 0.4 : 1);
      const nx = dx / dist * speed * dt;
      const ny = dy / dist * speed * dt;
      if (!Room.boxBlocked(this.x + nx, this.y, 10, 6)) {
        this.x += nx;
      }
      if (!Room.boxBlocked(this.x, this.y + ny, 10, 6)) {
        this.y += ny;
      }
      this.moving = true;
      this.face = dx < 0 ? -1 : 1;
    } else {
      this.moving = false;
    }
  }

  draw(ctx) {
    if (this.dying > 0) {
      Sprites.draw(ctx, Sprites.frameName(this.sprite, "idle", 0), this.x, this.y + 1, { alpha: this.dying / 0.4 });
      return;
    }
    const frame = Sprites.frameName(this.sprite, this.moving ? "run" : "idle", Math.floor(this.t * 8));
    Sprites.draw(ctx, frame, this.x, this.y + 1, { flip: this.face < 0, alpha: this.flash > 0 ? 0.4 : 1 });
    if (this.slowTime > 0) {
      ctx.strokeStyle = "#7fd4ff";
      ctx.beginPath();
      ctx.ellipse(this.x, this.y, 7, 3, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}
