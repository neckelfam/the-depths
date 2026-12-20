// Pickups dropped by crates. Any living hero who touches one collects it.
// gold / bag: added to that hero's gold. health: heals 2 hp (1 heart), only if hurt.
class Pickup {
  constructor(kind, x, y, amount) {
    this.kind = kind; this.x = x; this.y = y; this.amount = amount;
    this.t = Math.random() * 3; this.removed = false;
    this.pop = 0.3; // short hop when it appears
  }

  update(dt, world) {
    this.t += dt;
    this.pop = Math.max(0, this.pop - dt);
    if (this.pop > 0) return;
    for (const h of world.heroes) {
      if (h.dead || Math.hypot(h.x - this.x, h.y - this.y) > 12) continue;
      if (this.kind === "gold" || this.kind === "bag") {
        h.gold += this.amount; h.stats.gold += this.amount; this.removed = true;
        if (world.run) world.run.gold += this.amount;
        Sound.play("coin", this); if (this.kind === "bag") Sound.play("bag", this);
        return;
      }
      if (this.kind === "health" && h.hp < h.maxHp) { h.heal(this.amount); this.removed = true; Sound.play("potion", this); return; }
    }
  }

  draw(ctx) {
    const hop = this.pop > 0 ? Math.sin((this.pop / 0.3) * Math.PI) * 8 : 0;
    const bob = Math.sin(this.t * 4) * 1;
    if (this.kind === "bag") {
      Sprites.draw(ctx, "gold_bag", this.x, this.y - hop + bob);
    } else if (this.kind === "gold") {
      Sprites.draw(ctx, "coin_anim_f" + (Math.floor(this.t * 8) % 4), this.x, this.y - hop + bob);
    } else {
      Sprites.draw(ctx, "flask_big_red", this.x, this.y - hop + bob);
    }
  }
}
