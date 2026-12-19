// Gulper engine side: absorbing, merging, growing, swallowing heroes, swelling and popping, and drawing.
// (js/gulper.js, written by the local model, only walks and picks a target.)
// Fields on a Gulper: absorbed (list of swallowed sprites, drawn faintly inside), count (how many it
// swallowed, merges included), holding ({ hero, t }) while a hero is inside, swelling (s left before the
// pop), tooWideT (s it has been blocked by its own width). Hero: swallowed (the Gulper), noSwallow (s).
const GulperEngine = {
  cfg: () => GameData.gulper,

  init(g) {
    if (g.absorbed) return;
    g.absorbed = []; g.count = 0; g.tooWideT = 0; g.baseSpeed = g.speed; g.baseHp = g.hp;
    this.resize(g);
  },

  // Size from the number swallowed: bigger and slower. Nudges the Gulper off a wall if it now overlaps one.
  resize(g) {
    const C = this.cfg();
    g.scale = 1 + C.grow * g.count;
    g.boxW = 10 * g.scale; g.boxH = 6 * g.scale;
    g.speed = g.baseSpeed * Math.max(C.minSpeedMul, 1 - C.slowPer * g.count);
    if (Room.boxBlocked(g.x, g.y, g.boxW, g.boxH)) {
      for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2], [4, 0], [-4, 0], [0, 4], [0, -4], [6, 6], [-6, 6], [6, -6], [-6, -6]]) {
        if (!Room.boxBlocked(g.x + dx, g.y + dy, g.boxW, g.boxH)) { g.x += dx; g.y += dy; break; }
      }
    }
  },

  // Body center and clear-line origin (inside the walk box, so it is never in a wall).
  center: g => ({ x: g.x, y: g.y - Math.min(8 * g.scale, g.boxH / 2 + 1) }),
  touching(g, x, y, r, world) {
    const c = this.center(g);
    return Math.hypot(x - g.x, y - (g.y - 8 * g.scale * 0.6)) < 6 * g.scale + r && world.lineOfSight(c.x, c.y, x, y);
  },

  swell(world, g) {
    if (g.swelling > 0) return;
    g.swelling = this.cfg().warn; g.tooWideT = 0;
    Sound.play("gulperGroan", g);
  },

  // g eats e (an enemy or another Gulper): HP and max HP are added, it grows.
  absorb(world, g, e) {
    const C = this.cfg();
    g.hp += e.hp; g.fullHp = (g.fullHp || g.hp) + e.hp;
    const merged = e instanceof Gulper;
    g.absorbed.push(...(merged ? e.absorbed : []), { sprite: e.sprite, scale: merged ? e.scale : (e.scale || 1) });
    g.count += 1 + (merged ? e.count : 0);
    e.removed = true;
    this.resize(g);
    Fx.ring(world, g.x, g.y, 10 * g.scale, "#e060e8");
    Sound.play("gulp", g); Sound.play("gulperGroan", g, 0.5);
    if (g.scale >= C.maxScale) this.swell(world, g);   // too big: swell, then pop
  },

  swallowHero(world, g, h) {
    h.swallowed = g; g.holding = { hero: h, t: this.cfg().hold };
    h.x = g.x; h.y = g.y; h.air = null; h.z = 0;
    Input.rumble(h.p.device, 0.6, 200);
    Sound.play("gulp", g);
  },

  // Throw the held hero out in a random open direction: damage, launched, dizzy (like a barrel blast).
  spit(world, g) {
    const C = this.cfg(), h = g.holding.hero, c = this.center(g);
    g.holding = null; h.swallowed = null; h.noSwallow = C.immune;
    const dirs = [];
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, d = { x: Math.cos(a), y: Math.sin(a) };
      if (world.lineOfSight(c.x, c.y, c.x + d.x * (6 * g.scale + 20), c.y + d.y * (6 * g.scale + 20))) dirs.push(d);
    }
    const pool = dirs.length ? dirs : [{ x: Math.cos(Math.random() * 6.28), y: Math.sin(Math.random() * 6.28) }];
    const d = pool[Math.floor(Math.random() * pool.length)];
    h.x = g.x; h.y = g.y; h.inv = 0;
    h.hurt(C.spitDamage);
    Launch.start(h, h.x - d.x, h.y - 8 - d.y, C.spitDist);
    Input.rumble(h.p.device, 0.9, 250);
    Fx.ring(world, g.x, g.y, 12 * g.scale, "#e060e8");
    Sound.play("spit", g);
  },

  update(world, dt) {
    const C = this.cfg();
    const list = world.enemies.filter(e => e instanceof Gulper && !e.removed && !(e.dying > 0));
    for (const g of list) {
      this.init(g);
      if (g.removed) continue;
      if (!g.air && Room.boxBlocked(g.x, g.y, g.boxW, g.boxH)) this.resize(g);   // knocked into a wall: nudge out
      if (g.holding) {
        const h = g.holding.hero;
        if (h.dead) { g.holding = null; h.swallowed = null; }
        else { h.x = g.x; h.y = g.y; g.holding.t -= dt; if (g.holding.t <= 0) this.spit(world, g); }
      }
      if (g.swelling > 0) {                       // warning: swell and shake, then burst
        g.swelling -= dt;
        if (g.swelling <= 0) { g.swelling = 0; g.hp = 0; g.dying = 0.4; }
        continue;
      }
      // Blocked by its own width: it wants to move, cannot, but a normal-sized body could.
      const wx = Math.abs(g.wantX) > 0.01 ? Math.sign(g.wantX) * 3 : 0, wy = Math.abs(g.wantY) > 0.01 ? Math.sign(g.wantY) * 3 : 0;
      const narrowFree = (wx && !Room.boxBlocked(g.x + wx, g.y, 10, 6)) || (wy && !Room.boxBlocked(g.x, g.y + wy, 10, 6));
      if ((wx || wy) && !g.moving && !(g.stun > 0) && !g.holding && !g.air && narrowFree) g.tooWideT += dt;
      else g.tooWideT = 0;
      if (g.tooWideT >= C.tooWide) { this.swell(world, g); continue; }
      if (g.air || g.fall || g.stun > 0) continue;

      // Swallow other enemies it touches (not bosses or wraiths); two Gulpers merge.
      for (const e of world.enemies) {
        if (e === g || e.removed || e.dying > 0 || e.boss || e.floats || e.rooted || e.untouchable || e.air || e.fall) continue;
        const other = e instanceof Gulper;
        if (other) { this.init(e); if (e.swelling > 0 || e.holding) continue; }
        if (!this.touching(g, e.x, e.y - 8 * (e.scale || 1) * 0.6, 5 * (e.scale || 1), world)) continue;
        this.absorb(world, g, e);
        if (g.swelling > 0) break;
      }
      // Swallow a hero it touches.
      if (!g.holding && !(g.swelling > 0)) for (const h of world.heroes) {
        if (h.dead || h.swallowed || h.air || h.fall || h.noSwallow > 0) continue;
        if (this.touching(g, h.x, h.y - 5, 5, world)) { this.swallowHero(world, g, h); break; }
      }
    }
  },

  // The burst: a barrel-style blast that grows with size, a splat, a shake. Whatever it swallowed is digested.
  pop(world, g) {
    this.init(g);
    const P = this.cfg().pop, s = g.scale, big = s - 1, c = this.center(g);
    if (g.holding) { const h = g.holding.hero; g.holding = null; h.swallowed = null; h.noSwallow = this.cfg().immune; h.x = g.x; h.y = g.y; }
    const dmg = Math.round(P.damage + P.damageGrow * big) + world.level;
    const heroDmg = P.heroDamage + Math.round(P.heroGrow * big), r = P.radius + P.radiusGrow * big;
    world.explosions.push(new Explosion(c.x, c.y, dmg, { r, hurtsHeroes: true, launch: true, heroDmg, silent: true, color: [224, 120, 240] }));
    world.addShake("barrel"); if (s > 1.8) world.addShake("barrel");
    Fx.ring(world, g.x, g.y, r * 0.7, "#e060e8"); Fx.ring(world, g.x, g.y, r * 0.45, "#ffd6fa");
    Sound.play("gulperPop", g);
    g.removed = true;
  },

  // ---- Drawing: a wobbly translucent blob; what it ate drifts faintly inside ----
  draw(g, ctx) {
    this.init(g);
    const t = g.t, S = g.scale, moving = g.moving;
    let sx = 1, sy = 1, ox = 0;
    if (g.swelling > 0) {                            // warning: swells up and shakes
      const k = 1 - g.swelling / this.cfg().warn;
      sx = sy = 1 + 0.3 * k; ox = Math.round(Math.sin(t * 90) * (1 + 1.5 * k));
    } else {
      const w = Math.sin(t * (moving ? 10 : 3.5)) * (moving ? 0.14 : 0.06);
      sy = 1 + w; sx = 1 - w * 0.8;                   // squash and stretch
    }
    const flash = g.flash > 0;
    ctx.save();
    ctx.translate(g.x + ox, g.y + 1); ctx.scale(sx * S * (g.face < 0 ? -1 : 1), sy * S);
    Sprites.draw(ctx, Sprites.frameName(g.sprite, "idle", Math.floor(t * 8)), 0, 0, { alpha: flash ? 0.5 : 1 });
    ctx.restore();
    // Swallowed enemies, shrunken, drifting slowly (last 8).
    const items = g.absorbed.slice(-8);
    items.forEach((it, i) => {
      const a = t * 0.6 + i * 2.1, bx = g.x + Math.cos(a) * 3.2 * S, by = g.y - 3 * S + Math.sin(t * 0.5 + i * 1.7) * 2 * S;
      Sprites.draw(ctx, Sprites.frameName(it.sprite, "idle", 0), bx, by, { alpha: 0.35, scale: Math.min(0.55, 0.38 * S) * (it.scale || 1) });
    });
    // A swallowed hero, faint inside.
    if (g.holding) {
      const h = g.holding.hero;
      Sprites.draw(ctx, Sprites.frameName(h.p.look, "idle", Math.floor(t * 6)), g.x + Math.sin(t * 3) * 1.5, g.y - 2 * S, { alpha: 0.45, scale: Math.min(0.9, 0.6 * S), flip: h.face < 0 });
    }
    if (g.slowTime > 0) { ctx.strokeStyle = "#7fd4ff"; ctx.beginPath(); ctx.ellipse(g.x, g.y, 7 * S, 3 * S, 0, 0, Math.PI * 2); ctx.stroke(); }
  }
};
Gulper.prototype.draw = function (ctx) { GulperEngine.draw(this, ctx); };
