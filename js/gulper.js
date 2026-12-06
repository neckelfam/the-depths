class Gulper extends Enemy {
  constructor(type, x, y) {
    super(type, x, y);
    this.scale = 1;
    this.boxW = 10;
    this.boxH = 6;
    this.holding = null;
    this.swelling = 0;
    this.wantX = 0;
    this.wantY = 0;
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
    if (this.stun > 0 || this.holding || this.swelling > 0) {
      this.moving = false;
      this.wantX = 0;
      this.wantY = 0;
      return;
    }
    let best = null, bestDist = this.sight;
    for (let hero of world.heroes) {
      if (!hero.dead && !hero.swallowed && !(hero.noSwallow > 0)) {
        let d = Math.hypot(hero.x - this.x, hero.y - this.y);
        if (d < bestDist) { best = hero; bestDist = d; }
      }
    }
    for (let enemy of world.enemies) {
      if (enemy !== this && !enemy.removed && !enemy.dying && !enemy.boss && !enemy.floats && !enemy.air && !enemy.fall) {
        let d = Math.hypot(enemy.x - this.x, enemy.y - this.y);
        if (d < bestDist) { best = enemy; bestDist = d; }
      }
    }
    if (!best) {
      this.moving = false;
      this.wantX = 0;
      this.wantY = 0;
      return;
    }
    let dx = best.x - this.x, dy = best.y - this.y;
    let dist = Math.hypot(dx, dy) || 1;
    this.face = dx < 0 ? -1 : 1;
    this.wantX = dx / dist;
    this.wantY = dy / dist;
    let speed = this.speed * dt * (this.slowTime > 0 ? 0.4 : 1);
    let mx = this.wantX * speed, my = this.wantY * speed;
    let moved = false;
    if (mx !== 0 && !Room.boxBlocked(this.x + mx, this.y, this.boxW, this.boxH)) { 
      this.x += mx; 
      moved = true; 
    }
    if (my !== 0 && !Room.boxBlocked(this.x, this.y + my, this.boxW, this.boxH)) { 
      this.y += my; 
      moved = true; 
    }
    this.moving = moved;
  }
}
