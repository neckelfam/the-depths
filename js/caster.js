class Caster extends Enemy {
  constructor(type, x, y) {
    super(type, x, y);
    this.shootCd = 2.5;
    this.windup = 0;
    this.shot = GameData.enemies[type].shot || "fireball";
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
    this.shootCd = Math.max(this.shootCd - dt, 0);
    if (this.stun > 0) {
      this.moving = false;
      this.windup = 0;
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
    if (this.windup > 0) {
      this.windup -= dt;
      if (this.windup <= 0) {
        this.windup = 0;
        this.shootCd = 2.5;
        if (world.lineOfSight(this.x, this.y - 8, hero.x, hero.y - 8)) {
          world.enemyShot(this.shot, this.x, this.y - 8, hero.x, hero.y - 8);
        }
      }
      return;
    }
    if (dist > this.sight) {
      this.moving = false;
      return;
    }
    if (this.shootCd <= 0 && world.lineOfSight(this.x, this.y - 8, hero.x, hero.y - 8)) {
      this.windup = 0.4;
      this.moving = false;
      Sound.play(this.shot === "ice" ? "windupIce" : "windup", this);
      return;
    }
    const speed = this.speed * dt * (this.slowTime > 0 ? 0.4 : 1);
    let mx = 0, my = 0;
    if (dist < 80) {
      mx = -dx / dist * speed;
      my = -dy / dist * speed;
    } else if (dist > 120) {
      mx = dx / dist * speed;
      my = dy / dist * speed;
    }
    if (mx !== 0 && !Room.boxBlocked(this.x + mx, this.y, 10, 6)) this.x += mx;
    if (my !== 0 && !Room.boxBlocked(this.x, this.y + my, 10, 6)) this.y += my;
    this.moving = (mx !== 0 || my !== 0);
  }

  draw(ctx) {
    super.draw(ctx);
    if (this.windup > 0 && this.dying <= 0) {
      const ice = this.shot === "ice";
      const k = 1 - this.windup / 0.4;
      ctx.fillStyle = ice ? "rgba(120,200,255,0.5)" : "rgba(255,140,40,0.5)";
      ctx.beginPath();
      ctx.arc(this.x + this.face * 6, this.y - 14, 2 + k * 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = ice ? "#e6f7ff" : "#ffe08a";
      ctx.beginPath();
      ctx.arc(this.x + this.face * 6, this.y - 14, 1 + k * 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
