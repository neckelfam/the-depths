// Spider egg sac (engine): sits still, and hatches small spiders when a hero comes close (after it
// cracks for a moment) or the instant it is hit. hatching: seconds left once it has started to crack.
class EggSac extends Enemy {
  hurt() { if (!(this.hatching < 0.01 && this.hatching > 0)) this.hatching = 0.001; }
  slow() {}

  update(dt, world) {
    const G = GameData.eggs;
    this.t += dt;
    if (!(this.hatching > 0)) {
      const near = world.heroes.some(h => !h.dead && Math.hypot(h.x - this.x, h.y - this.y) < G.wake && world.lineOfSight(this.x, this.y - 4, h.x, h.y - 8));
      if (near) { this.hatching = G.crack; Sound.play("eggCrack", this); }
      return;
    }
    this.hatching -= dt;
    if (this.hatching > 0) return;
    this.removed = true;
    world.hatchEggs(this);
  }

  draw(ctx) {
    const cracking = this.hatching > 0, shake = cracking ? Math.round(Math.sin(this.t * 60)) : 0;
    Sprites.draw(ctx, "spider_egg_anim_f" + (cracking ? 1 : 0), this.x + shake, this.y + 2);
  }
}
