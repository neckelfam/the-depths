// Bomb: lobbed by the powder goblin (world.throwBomb). It flies in an arc OVER walls to the
// spot where the hero stood, with a shadow on the landing spot during the flight. It lands,
// fizzes for GameData.bomb.fuse seconds (blinking faster and faster), then explodes exactly
// like a barrel (launch, stun, chain reactions, hurts enemies too). The engine updates it
// (Dungeon.updateBombs); another explosion next to a fizzing bomb sets it off early.
class Bomb {
  constructor(x, y, tx, ty) {
    const B = GameData.bomb;
    this.sx = x; this.sy = y + 10;                 // ground point under the hand
    this.tx = tx; this.ty = ty;
    this.x = this.sx; this.y = this.sy; this.h = 10;
    this.dur = Math.max(0.5, Math.hypot(tx - this.sx, ty - this.sy) / B.speed);
    this.t = 0; this.fuse = B.fuse; this.blinkT = 0; this.landed = false; this.removed = false;
    this.spin = Math.random() * 6;
  }

  update(dt, world) {
    const B = GameData.bomb;
    if (!this.landed) {                              // flying: nothing stops it, not even walls
      this.t += dt;
      const k = Math.min(1, this.t / this.dur);
      this.x = this.sx + (this.tx - this.sx) * k;
      this.y = this.sy + (this.ty - this.sy) * k;
      this.h = 10 * (1 - k) + 4 * B.arc * k * (1 - k);
      if (k >= 1) { this.landed = true; this.h = 0; Sound.play("bombFizz", this); }
      return;
    }
    this.fuse -= dt;
    this.blinkT += dt * (6 + 24 * (1 - Math.max(0, this.fuse) / B.fuse));
    if (this.fuse <= 0) {
      const G = GameData.barrel;
      world.explosions.push(new Explosion(this.x, this.y - 6, G.damage + world.level, { r: G.blast, hurtsHeroes: true, launch: true }));
      world.addShake("barrel");
      this.removed = true;
    }
  }

  get lit() { return this.landed && Math.floor(this.blinkT) % 2 === 1; }

  draw(ctx) {
    if (!this.landed) {                              // shadow marking the landing spot
      const k = Math.min(1, this.t / this.dur);
      ctx.fillStyle = "rgba(0,0,0," + (0.25 + 0.3 * k) + ")";
      ctx.beginPath(); ctx.ellipse(this.tx, this.ty, 3 + 4 * k, 1.5 + 2 * k, 0, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = "rgba(0,0,0,0.4)";
      ctx.beginPath(); ctx.ellipse(this.x, this.y, 6, 2.5, 0, 0, Math.PI * 2); ctx.fill();
    }
    const rot = this.landed ? 0 : this.spin + this.t * 9;
    Sprites.draw(ctx, this.lit ? "powder_bomb_f1" : "powder_bomb_f0", this.x, this.y - this.h - 6, { ax: 0.5, ay: 0.5, rot });
    if (this.landed && Math.random() < 0.6) {        // fuse sparks
      ctx.fillStyle = Math.random() < 0.5 ? "#ffe08a" : "#ff9a3c";
      ctx.fillRect(Math.round(this.x - 5 + Math.random() * 3), Math.round(this.y - 14 - Math.random() * 3), 1, 1);
    }
  }
}
