class Worm extends Enemy {
  constructor(type, x, y) {
    super(type, x, y);
    this.state = "hidden";
    this.stateT = 0;
    this.restCd = 0;
    this.untouchable = true;
  }

  update(dt, world) {
    if (this.dying > 0) {
      this.dying -= dt;
      if (this.dying <= 0) this.removed = true;
      return;
    }
    this.t += dt;
    this.stateT += dt;
    this.flash = Math.max(this.flash - dt, 0);
    this.stun = Math.max(this.stun - dt, 0);
    this.slowTime = Math.max(this.slowTime - dt, 0);
    this.attackCd = Math.max(this.attackCd - dt, 0);
    this.restCd = Math.max(this.restCd - dt, 0);

    let hero = null;
    let dist = Infinity;
    for (const h of world.heroes) {
      if (!h.dead) {
        const d = Math.hypot(h.x - this.x, h.y - this.y);
        if (d < dist) {
          dist = d;
          hero = h;
        }
      }
    }

    if (this.state === "hidden") {
      if (dist < GameData.worm.range && world.lineOfSight(this.x, this.y - 4, hero.x, hero.y - 8) && this.restCd <= 0) {
        this.state = "rise";
        this.stateT = 0;
        this.untouchable = false;
        Sound.play("wormBurst", this);
      }
    } else if (this.state === "rise") {
      if (this.stateT >= GameData.worm.rise) {
        this.state = "out";
        this.stateT = 0;
        this.attackCd = 0;
      }
    } else {
      if (this.stateT >= GameData.worm.out) {
        this.state = "hidden";
        this.stateT = 0;
        this.restCd = GameData.worm.rest;
        this.untouchable = true;
        Sound.play("wormBurrow", this);
      } else if (this.stun <= 0 && this.attackCd <= 0 && dist < 22 && world.lineOfSight(this.x, this.y - 4, hero.x, hero.y - 8)) {
        hero.hurt(this.damage);
        Sound.play("wormBite", this);
        this.attackCd = GameData.worm.bite;
      }
    }
  }

  draw(ctx) {
    const f = Math.floor(this.t * 6) % 4;
    if (this.state === "hidden") {
      Sprites.draw(ctx, "worm_mound_anim_f" + f, this.x, this.y + 2);
      return;
    }
    const grow = this.state === "rise" ? Math.min(1, 0.3 + this.stateT / GameData.worm.rise) : 1;
    let a = 1;
    if (this.flash > 0) a = 0.4;
    if (this.dying > 0) a = this.dying / 0.4;
    Sprites.draw(ctx, "worm_mound_anim_f0", this.x, this.y + 3);
    Sprites.draw(ctx, "worm_anim_f" + f, this.x, this.y + 1, { scale: grow, alpha: a });
  }
}
