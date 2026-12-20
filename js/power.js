// Charged power attacks: hold attack past GameData.power.holdDelay and a bar fills over chargeTime;
// release when it is full to fire the class's power attack (Hero.updateCharge does the holding and releasing).
//   ranger  Fire Arrow       a burning arrow that pierces up to 3 enemies and sets them on fire
//   mage    Lightning Storm  bolts strike every enemy close to the mage (stun)
//   warrior Whirlwind        two spins with the sword hit everything around the warrior
//   berserker Ground Slam    a shockwave knocks back and stuns everything around
//   beast   Tail Sweep       one spin of the tail
// Upgrades (hero.up, js/scenes/upgrade.js) add damage or cut the cost, and pick an area or focused style:
// Whirlwind / Crushing Blow, Arrow Volley / Piercing Shot, Lightning Storm / Thunderbolt,
// Ground Slam / Axe Throw, Tail Sweep / Savage Pounce.
// Everything here runs on the host only; joined devices draw what the snapshots show (js/netstate.js).
const Power = {
  data(hero) { return GameData.power[hero.p.cls]; },
  name(hero) {
    const d = this.data(hero), style = hero.up && hero.up.style;
    return style ? GameData.upgrade.styles[hero.p.cls][style].name : d ? d.name : "";
  },

  // ---- Upgrades ----
  level(hero) { return hero.up ? hero.up.dmg + hero.up.cheap : 0; },
  boost(hero) { return 1 + GameData.upgrade.damage * (hero.up ? hero.up.dmg : 0); },
  manaCost(hero) { return Math.max(1, Math.round(GameData.power.mage.mana * Math.pow(1 - GameData.upgrade.manaSave, hero.up.cheap))); },
  arrowCost(hero) { return hero.up.cheap ? 0 : GameData.power.ranger.arrows; },
  chargeTime(hero) {
    const t = GameData.power.chargeTime;
    return hero.p.cls === "ranger" || hero.p.cls === "mage" ? t : t / (1 + GameData.upgrade.chargeFaster * hero.up.cheap);
  },
  radius(hero, base) {
    const G = GameData.upgrade;
    return hero.up.style === "area" ? base * Math.min(G.areaMax, 1 + G.areaGrow * this.level(hero)) : base;
  },
  // The weapon to draw: a better one at every upgrade. extra: look that many levels ahead.
  weapon(hero, extra = 0) {
    const steps = GameData.weaponSteps[hero.p.cls];
    return steps[Math.min(steps.length - 1, this.level(hero) + extra)];
  },

  // Does the hero have what the power attack costs? (warrior: nothing)
  hasResources(hero) {
    const d = this.data(hero);
    if (!d) return false;
    if (hero.p.cls === "ranger") return !this.arrowCost(hero) || (hero.reloading <= 0 && hero.res >= this.arrowCost(hero));
    if (hero.p.cls === "mage") return hero.res >= this.manaCost(hero);
    return true;
  },
  // Can a charge start now? Also drives the HUD icon (grey = no).
  usable(hero) { return !hero.dead && !(hero.powerCd > 0) && !(hero.spin > 0) && !hero.thrown && !hero.pounce && this.hasResources(hero); },

  fire(hero, world) {
    const cls = hero.p.cls, focus = hero.up.style === "focus";
    if (cls === "ranger") this.fireArrow(hero, world);
    else if (cls === "mage") { if (focus) this.thunderbolt(hero, world); else this.lightning(hero, world); }
    else if (cls === "warrior") { if (focus) this.crush(hero, world); else this.whirlwind(hero, world); }
    else if (cls === "berserker") { if (focus) this.axeThrow(hero, world); else this.slam(hero, world); }
    else if (cls === "beast") { hero.growl(); if (focus) this.pounce(hero, world); else this.whirlwind(hero, world); }
  },

  // ---- Ranger ----
  fireArrow(hero, world) {
    const d = GameData.power.ranger;
    if (!hero.stickAim) hero.autoAim(world);
    const a = hero.aim;
    hero.res -= this.arrowCost(hero);
    hero.use = 0.3;
    Sound.play("bow", hero); Sound.play("fireArrow", hero);
    const dmg = hero.cls.damage * d.dmgMul * hero.dmgMult * this.boost(hero);
    const shoot = (angle, damage) => {
      const p = new Projectile("fire", hero.x + a.x * 8, hero.y - 8 + a.y * 8, Math.cos(angle), Math.sin(angle), damage);
      world.projectiles.push(p);
      return p;
    };
    const aim = Math.atan2(a.y, a.x);
    if (hero.up.style === "area") {                  // Arrow Volley: a fan; one enemy takes only one of them
      const V = GameData.upgrade.volley, hit = new Set();
      for (let i = 0; i < V.arrows; i++) Object.assign(shoot(aim + (i / (V.arrows - 1) - 0.5) * V.spread, dmg), { pierce: V.pierce, hits: hit });
    } else if (hero.up.style === "focus") {          // Piercing Shot: everything in the line, until a wall
      const P = GameData.upgrade.piercing, p = shoot(aim, dmg * P.dmgMul);
      Object.assign(p, { pierce: 999, big: true, vx: a.x * P.speed, vy: a.y * P.speed });
    } else shoot(aim, dmg);
  },
  // The arrow hit an enemy: it burns for burnTime seconds (burnDmg per second). Hitting it again restarts the burn.
  ignite(e) {
    const d = GameData.power.ranger;
    e.burnTicks = d.burnTime; e.burnTick = 1; e.burn = d.burnTime;
    Sound.play("ignite", e);
  },
  // Burning damage, once a second. No knockback and no extra stun.
  burnUpdate(world, dt) {
    const d = GameData.power.ranger;
    for (const e of world.enemies) {
      if (!(e.burnTicks > 0)) continue;
      if (e.removed || e.dying > 0 || e.untouchable) { e.burnTicks = 0; e.burn = 0; continue; }
      if (e.fall) continue;
      e.burnTick -= dt;
      if (e.burnTick <= 0) {
        e.burnTick += 1; e.burnTicks--;
        const stun = e.stun || 0;
        world.hurtEnemy(e, d.burnDmg, e.x, e.y - 8, "arrow");
        e.stun = Math.min(e.stun || 0, stun);
        Sound.play("sizzle", e);
      }
      e.burn = e.burnTicks > 0 ? e.burnTicks - 1 + Math.max(0, e.burnTick) : 0;
    }
  },
  // Fire arrow flying: sets off fizzing bombs it touches.
  touchBombs(world) {
    for (const p of world.projectiles) {
      if (p.kind !== "fire" || p.dead) continue;
      for (const b of world.bombs) if (b.landed && b.fuse > 0.15 && Math.hypot(b.x - p.x, b.y - 6 - p.y) < 10) b.fuse = 0.15;
    }
  },

  // ---- Mage ----
  lightning(hero, world) {
    const d = GameData.power.mage, cx = hero.x, cy = hero.y - 8;
    const radius = this.radius(hero, d.radius), count = d.targets + (hero.up.style === "area" ? this.level(hero) : 0);
    hero.res -= this.manaCost(hero);
    hero.use = 0.5;
    const dmg = hero.cls.damage * d.dmgMul * hero.dmgMult * this.boost(hero);
    const targets = world.enemies
      .filter(e => !e.removed && !(e.dying > 0) && !e.fall && !e.untouchable && Math.hypot(e.x - cx, e.y - 8 - cy) <= radius && world.reaches({ x: cx, y: cy }, e.x, e.y - 8, e))
      .sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))
      .slice(0, count);
    for (const e of targets) {
      world.effects.push(new Bolt(e.x, e.y + 1));
      world.hurtEnemy(e, dmg, cx, cy, "magic");
      if (!e.boss && !(e.dying > 0)) e.stun = Math.max(e.stun || 0, d.stun);
      Sound.play(world.hurtSound(e), e);
    }
    if (!targets.length) {                      // nothing in reach: a few harmless bolts for show
      for (let i = 0, made = 0; i < 12 && made < 3; i++) {
        const a = Math.random() * Math.PI * 2, r = 25 + Math.random() * (radius - 30), x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        if (!world.lineOfSight(cx, cy, x, y)) continue;
        world.effects.push(new Bolt(x, y + 8)); made++;
      }
    }
    Fx.ring(world, hero.x, hero.y, 30, "#bcd8ff");
    world.flash = 1;
    world.addShake("fireball");
    Sound.play("thunder", hero); Sound.play("crackle", hero);
  },

  // Focused mage: one massive bolt on the nearest enemy in sight.
  thunderbolt(hero, world) {
    const G = GameData.upgrade.thunder, cx = hero.x, cy = hero.y - 8;
    hero.res -= this.manaCost(hero);
    hero.use = 0.5;
    let best = null, near = G.range;
    for (const e of world.enemies) {
      if (e.removed || e.dying > 0 || e.fall || e.untouchable) continue;
      const d = Math.hypot(e.x - cx, e.y - 8 - cy);
      if (d <= near && world.reaches({ x: cx, y: cy }, e.x, e.y - 8, e)) { best = e; near = d; }
    }
    let x = hero.x + hero.aim.x * 40, y = hero.y + hero.aim.y * 40;      // nobody near: a harmless one ahead
    if (best) { x = best.x; y = best.y; } else if (!world.lineOfSight(cx, cy, x, y - 8)) { x = hero.x; y = hero.y; }
    const bolt = new Bolt(x, y + 1); bolt.big = true; world.effects.push(bolt);
    if (best) {
      world.hurtEnemy(best, hero.cls.damage * G.dmgMul * hero.dmgMult * this.boost(hero), cx, cy, "magic");
      if (!best.boss && !(best.dying > 0)) best.stun = Math.max(best.stun || 0, G.stun);
      Sound.play(world.hurtSound(best), best);
    }
    Fx.ring(world, x, y, 26, "#ffffff");
    world.flash = 1;
    world.addShake("barrel");
    Sound.play("thunder", hero); Sound.play("crackle", hero);
  },

  // ---- Warrior ----
  // Focused warrior: one huge hit in front (and whatever touches the hero, like any sword hit).
  crush(hero, world) {
    const G = GameData.upgrade.crush;
    if (!hero.stickAim) hero.autoAim(world);
    const a = hero.aim, x = hero.x + a.x * 16, y = hero.y - 8 + a.y * 14;
    hero.swing = 0.2;
    world.attacks.push({ x, y, r: G.r, dmg: hero.cls.damage * G.dmgMul * hero.dmgMult * this.boost(hero), melee: true, ox: hero.x, oy: hero.y - 8 });
    Fx.ring(world, x, y + 6, 22, "#ffffff"); Fx.ring(world, x, y + 6, 13, "#ffd23f");
    world.addShake("barrel");
    Sound.play("whoosh", hero); Sound.play("crush", hero);
  },
  whirlwind(hero, world) {
    hero.spin = this.data(hero).time; hero.spinHits = 0;
    hero.swing = 0;
    this.spinStep(hero, world);
  },
  // Each spin hits everything within `radius` once (the first at the start, the next halfway). Ordinary
  // melee hits: the engine applies knockback, the wall rule and the wraith's half damage.
  spinStep(hero, world) {
    const d = this.data(hero), per = d.time / d.spins, elapsed = d.time - hero.spin;
    while (hero.spinHits < d.spins && elapsed >= hero.spinHits * per - 1e-6) {
      hero.spinHits++;
      Sound.play("whoosh", hero);
      world.attacks.push({ x: hero.x, y: hero.y - 8, r: this.radius(hero, d.radius) - 10, dmg: hero.cls.damage * d.dmgMul * hero.dmgMult * this.boost(hero), melee: true, ox: hero.x, oy: hero.y - 8, noKnock: hero.spinHits < d.spins });   // knockback on the last spin
    }
  },

  // ---- Berserker ----
  slam(hero, world) {
    const d = GameData.power.berserker, r = this.radius(hero, d.radius);
    hero.swing = hero.cls.swingTime;
    world.attacks.push({ x: hero.x, y: hero.y - 8, r: r - 10, dmg: hero.cls.damage * d.dmgMul * hero.dmgMult * this.boost(hero),
                         melee: true, ox: hero.x, oy: hero.y - 8, stun: d.stun, push: d.push, spark: "wood", sound: "chopHit" });
    Fx.ring(world, hero.x, hero.y, r, "#ffffff"); Fx.ring(world, hero.x, hero.y, r * 0.7, "#c98a4b");
    for (let i = 0; i < 6; i++) Fx.dust(world, hero.x + Math.cos(i) * r * 0.6, hero.y + Math.sin(i) * r * 0.35, Math.cos(i) < 0 ? -1 : 1);
    world.addShake("barrel");
    Sound.play("slam", hero);
  },
  // Focused berserker: the axe spins out and comes back, hitting each enemy once each way (Projectile.updateAxe).
  axeThrow(hero, world) {
    const G = GameData.upgrade.axethrow, look = this.weapon(hero);
    if (!hero.stickAim) hero.autoAim(world);
    const a = hero.aim, p = new Projectile("axe", hero.x + a.x * 8, hero.y - 8 + a.y * 8, a.x, a.y, hero.cls.damage * G.dmgMul * hero.dmgMult * this.boost(hero));
    Object.assign(p, { owner: hero, sprite: look.sprite, outline: look.outline, range: G.range, vx: a.x * G.speed, vy: a.y * G.speed, hits: new Set(), life: 5 });
    world.projectiles.push(p);
    hero.thrown = true;
    Sound.play("axeThrow", hero);
  },

  // ---- Beast ----
  // Focused beast: leap onto the nearest enemy in reach (or straight ahead) and bite hard.
  pounce(hero, world) {
    const G = GameData.upgrade.pounce, from = { x: hero.x, y: hero.y - 8 };
    let best = null, near = G.range;
    for (const e of world.enemies) {
      if (e.removed || e.dying > 0 || e.fall || e.untouchable) continue;
      const d = Math.hypot(e.x - hero.x, e.y - hero.y);
      if (d <= near && world.reaches(from, e.x, e.y - 8, e)) { best = e; near = d; }
    }
    if (best) {
      const l = Math.hypot(best.x - hero.x, best.y - hero.y) || 1;
      hero.aim = { x: (best.x - hero.x) / l, y: (best.y - hero.y) / l };
      if (Math.abs(best.x - hero.x) > 1) hero.face = best.x < hero.x ? -1 : 1;
    }
    const a = hero.aim;
    hero.pounce = { t: 0, x: hero.x, y: hero.y, tx: best ? best.x - a.x * 10 : hero.x + a.x * 50, ty: best ? best.y - a.y * 8 : hero.y + a.y * 50 };
    hero.inv = Math.max(hero.inv, G.time + 0.1);
    Sound.play("pounce", hero);
  },
  pounceStep(hero, dt, world) {
    const G = GameData.upgrade.pounce, p = hero.pounce;
    p.t += dt;
    const k = Math.min(1, p.t / G.time), x = p.x + (p.tx - p.x) * k, y = p.y + (p.ty - p.y) * k;
    if (!p.stopped && !Room.boxBlocked(x, y, 10, 6)) { hero.x = x; hero.y = y; } else p.stopped = true;
    hero.z = Math.sin(Math.PI * k) * 16;
    if (k < 1) return;
    hero.pounce = null; hero.z = 0;
    const a = hero.aim;
    world.attacks.push({ x: hero.x + a.x * 10, y: hero.y - 8 + a.y * 8, r: G.r, dmg: hero.cls.damage * G.dmgMul * hero.dmgMult * this.boost(hero), melee: true, ox: hero.x, oy: hero.y - 8 });
    world.effects.push(new Chomp(hero.x + a.x * 12, hero.y + 4, 12 - a.y * 10, Math.atan2(a.y, a.x), true));
    world.addShake("barrel");
    Sound.play("chompBig", hero);
  },

  // ---- Drawing ----
  // The charge bar above the hero, in the player's color: fills, then glows and pulses when full.
  drawCharge(ctx, h, time) {
    if (!(h.charge > 0) || h.dead) return;
    const col = GameData.playerColors[h.slot], full = h.charge >= 1, f = Math.min(1, h.charge);
    const w = 24, bh = 4, x = Math.round(h.x - w / 2), y = Math.round(Math.max(h.y - 38, (typeof Dungeon !== "undefined" && Dungeon.camY || 0) + 2));
    const pulse = 0.5 + 0.5 * Math.sin(time * 18);
    // Aura on the floor.
    ctx.strokeStyle = col; ctx.globalAlpha = (full ? 0.5 + 0.4 * pulse : 0.15 + 0.35 * f);
    ctx.beginPath(); ctx.ellipse(h.x, h.y, 7 + 6 * f + (full ? pulse * 2 : 0), 3 + 2.5 * f + (full ? pulse : 0), 0, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;
    if (full) { ctx.fillStyle = col; ctx.globalAlpha = 0.18 + 0.22 * pulse; ctx.fillRect(x - 3, y - 3, w + 6, bh + 6); ctx.globalAlpha = 1; }
    ctx.fillStyle = "rgba(10,6,14,0.85)"; ctx.fillRect(x - 1, y - 1, w + 2, bh + 2);
    ctx.fillStyle = col; ctx.fillRect(x, y, Math.round(w * f), bh);
    if (full) {
      ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.5 * pulse})`; ctx.fillRect(x, y, w, bh);
      ctx.strokeStyle = `rgba(255,255,255,${0.6 + 0.4 * pulse})`; ctx.strokeRect(x - 0.5, y - 0.5, w + 1, bh + 1);
      for (let i = 0; i < 3; i++) {       // sparkles
        const a = time * 5 + i * 2.1, sx = Math.round(h.x + Math.cos(a) * 13), sy = Math.round(y + 2 + Math.sin(a * 1.3) * 5);
        ctx.fillStyle = "#fff"; ctx.fillRect(sx, sy, 1, 1); ctx.fillRect(sx - 1, sy, 3, 1);
      }
    } else {
      ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.fillRect(x, y, Math.round(w * f), 1);
    }
  },

  // The whirlwind's circular slash, around the hero. p: 0..1 through the spin.
  spinAngle(h) { const d = this.data(h); return -Math.PI / 2 + (1 - h.spin / d.time) * d.spins * Math.PI * 2; },
  drawSpin(ctx, h) {
    if (!(h.spin > 0)) return;
    const d = this.data(h), ang = this.spinAngle(h), cx = h.x, cy = h.y - 8, rx = this.radius(h, d.radius) - 2, ry = rx * 0.8;
    if (h.p.cls === "beast") {             // the tail: thick at the body, curling behind the sweep
      drawSlash(ctx, cx, cy, ang - 1.8, ang, rx, "#8fe08f", 3);
      for (let i = 4; i <= 12; i++) {          // from behind the body out to the tip
        const s = i / 12, a = ang - s * s * 0.9;
        ctx.fillStyle = i % 3 ? "#5fae4f" : "#3d7a38";
        ctx.beginPath(); ctx.arc(cx + Math.cos(a) * rx * s, cy + 3 + Math.sin(a) * rx * s * 0.8, 3.5 - 2.5 * s, 0, Math.PI * 2); ctx.fill();
      }
      return;
    }
    ctx.save(); ctx.lineCap = "round";
    for (let j = 0; j < 10; j++) {
      const a1 = ang - j * 0.22, a0 = a1 - 0.26, k = 1 - j / 10;
      ctx.strokeStyle = `rgba(${j < 2 ? "255,255,255" : "205,225,245"},${0.85 * k})`; ctx.lineWidth = 1 + 3 * k;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, a0, a1); ctx.stroke();
    }
    ctx.restore();
  },

  // Burning enemy: flames licking up from the feet, flickering.
  drawFlames(ctx, e, time) {
    const top = e.boss ? 34 : 18, wide = e.boss ? 9 : 5, n = e.boss ? 8 : 5;
    for (let i = 0; i < n; i++) {
      const u = (time * 2.4 + i * 0.37) % 1, fx = Math.round(e.x + Math.sin(i * 2.7 + time * 6) * wide), fy = Math.round(e.y - 3 - u * top);
      const w = Math.max(1, Math.round((e.boss ? 4 : 3) * (1 - u) + 1)), h = w + 2;
      ctx.fillStyle = `rgba(255,${Math.round(150 - 110 * u)},25,${0.95 - 0.55 * u})`;
      ctx.fillRect(fx - (w >> 1), fy - h, w, h);                                   // body
      if (w > 2) ctx.fillRect(fx - ((w - 2) >> 1), fy - h - 1, w - 2, 1);          // pointed tip
      if (u < 0.45) { ctx.fillStyle = "rgba(255,225,110,0.95)"; ctx.fillRect(fx, fy - 2, 1, 2); }
    }
  },

  // HUD icon for a class's power attack (8x8), bright when it can be used, grey when not.
  drawIcon(ctx, cls, x, y, on) {
    ctx.save(); ctx.translate(x, y); ctx.lineCap = "round"; ctx.lineJoin = "round";
    const main = on ? "#ffffff" : "#5a4d63", hot = on ? { ranger: "#ff9a2e", mage: "#9fd0ff", warrior: "#cfe3f5", berserker: "#ffb35c", beast: "#8fe08f" }[cls] || "#fff" : "#4a3f52";
    if (cls === "ranger") {          // a flaming arrow
      ctx.strokeStyle = main; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(1, 7); ctx.lineTo(6, 2); ctx.stroke();
      ctx.fillStyle = main; ctx.beginPath(); ctx.moveTo(7.5, 0.5); ctx.lineTo(4.2, 1.4); ctx.lineTo(6.6, 3.8); ctx.closePath(); ctx.fill();
      ctx.fillStyle = hot; ctx.fillRect(0, 5, 2, 2); ctx.fillRect(1, 3, 1, 2);
    } else if (cls === "mage") {     // lightning bolt
      ctx.fillStyle = hot; ctx.beginPath(); ctx.moveTo(5, 0); ctx.lineTo(1.5, 4.4); ctx.lineTo(3.8, 4.4); ctx.lineTo(2.6, 8); ctx.lineTo(6.8, 3.2); ctx.lineTo(4.4, 3.2); ctx.lineTo(5.6, 0); ctx.closePath(); ctx.fill();
    } else if (cls === "berserker") {  // an axe
      ctx.strokeStyle = main; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(1, 8); ctx.lineTo(6, 2); ctx.stroke();
      ctx.fillStyle = hot; ctx.beginPath(); ctx.arc(5, 3, 3, -Math.PI * 0.75, Math.PI * 0.25); ctx.closePath(); ctx.fill();
    } else if (cls === "beast") {      // two rows of teeth
      ctx.fillStyle = hot; ctx.fillRect(0, 0, 8, 1); ctx.fillRect(0, 7, 8, 1);
      ctx.fillStyle = main;
      for (const x of [1, 4, 7]) { ctx.fillRect(x - 1, 1, 2, 1); ctx.fillRect(x - 1, 2, 1, 1); ctx.fillRect(x - 1, 6, 2, 1); ctx.fillRect(x - 1, 5, 1, 1); }
    } else {                         // whirlwind: a circular slash with a point
      ctx.strokeStyle = hot; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(4, 4, 2.8, -0.4, Math.PI * 1.55); ctx.stroke();
      ctx.fillStyle = main; ctx.beginPath(); ctx.moveTo(5.2, 0.6); ctx.lineTo(7.6, 2.4); ctx.lineTo(4.4, 2.8); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
};
