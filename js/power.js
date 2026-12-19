// Charged power attacks: hold attack past GameData.power.holdDelay and a bar fills over chargeTime;
// release when it is full to fire the class's power attack (Hero.updateCharge does the holding and releasing).
//   ranger  Fire Arrow       a burning arrow that pierces up to 3 enemies and sets them on fire
//   mage    Lightning Storm  bolts strike every enemy close to the mage (stun)
//   warrior Whirlwind        two spins with the sword hit everything around the warrior
// Everything here runs on the host only; joined devices draw what the snapshots show (js/netstate.js).
const Power = {
  data(hero) { return GameData.power[hero.p.cls]; },
  name(hero) { const d = this.data(hero); return d ? d.name : ""; },

  // Does the hero have what the power attack costs? (warrior: nothing)
  hasResources(hero) {
    const d = this.data(hero);
    if (!d) return false;
    if (hero.p.cls === "ranger") return hero.reloading <= 0 && hero.res >= d.arrows;
    if (hero.p.cls === "mage") return hero.res >= d.mana;
    return true;
  },
  // Can a charge start now? Also drives the HUD icon (grey = no).
  usable(hero) { return !hero.dead && !(hero.powerCd > 0) && !(hero.spin > 0) && this.hasResources(hero); },

  fire(hero, world) {
    const cls = hero.p.cls;
    if (cls === "ranger") this.fireArrow(hero, world);
    else if (cls === "mage") this.lightning(hero, world);
    else if (cls === "warrior") this.whirlwind(hero, world);
  },

  // ---- Ranger ----
  fireArrow(hero, world) {
    const d = GameData.power.ranger;
    if (!hero.stickAim) hero.autoAim(world);
    const a = hero.aim;
    hero.res -= d.arrows;
    hero.use = 0.3;
    Sound.play("bow", hero); Sound.play("fireArrow", hero);
    world.projectiles.push(new Projectile("fire", hero.x + a.x * 8, hero.y - 8 + a.y * 8, a.x, a.y, hero.cls.damage * d.dmgMul * hero.dmgMult));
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
    hero.res -= d.mana;
    hero.use = 0.5;
    const dmg = hero.cls.damage * d.dmgMul * hero.dmgMult;
    const targets = world.enemies
      .filter(e => !e.removed && !(e.dying > 0) && !e.fall && !e.untouchable && Math.hypot(e.x - cx, e.y - 8 - cy) <= d.radius && world.reaches({ x: cx, y: cy }, e.x, e.y - 8, e))
      .sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))
      .slice(0, d.targets);
    for (const e of targets) {
      world.effects.push(new Bolt(e.x, e.y + 1));
      world.hurtEnemy(e, dmg, cx, cy, "magic");
      if (!e.boss && !(e.dying > 0)) e.stun = Math.max(e.stun || 0, d.stun);
      Sound.play(world.hurtSound(e), e);
    }
    if (!targets.length) {                      // nothing in reach: a few harmless bolts for show
      for (let i = 0, made = 0; i < 12 && made < 3; i++) {
        const a = Math.random() * Math.PI * 2, r = 25 + Math.random() * (d.radius - 30), x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        if (!world.lineOfSight(cx, cy, x, y)) continue;
        world.effects.push(new Bolt(x, y + 8)); made++;
      }
    }
    Fx.ring(world, hero.x, hero.y, 30, "#bcd8ff");
    world.flash = 1;
    world.addShake("fireball");
    Sound.play("thunder", hero); Sound.play("crackle", hero);
  },

  // ---- Warrior ----
  whirlwind(hero, world) {
    hero.spin = GameData.power.warrior.time; hero.spinHits = 0;
    hero.swing = 0;
    this.spinStep(hero, world);
  },
  // Each spin hits everything within `radius` once (the first at the start, the next halfway). Ordinary
  // melee hits: the engine applies knockback, the wall rule and the wraith's half damage.
  spinStep(hero, world) {
    const d = GameData.power.warrior, per = d.time / d.spins, elapsed = d.time - hero.spin;
    while (hero.spinHits < d.spins && elapsed >= hero.spinHits * per - 1e-6) {
      hero.spinHits++;
      Sound.play("whoosh", hero);
      world.attacks.push({ x: hero.x, y: hero.y - 8, r: d.radius - 10, dmg: hero.cls.damage * d.dmgMul * hero.dmgMult, melee: true, ox: hero.x, oy: hero.y - 8, noKnock: hero.spinHits < d.spins });   // knockback on the last spin
    }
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
  spinAngle(h) { const d = GameData.power.warrior; return -Math.PI / 2 + (1 - h.spin / d.time) * d.spins * Math.PI * 2; },
  drawSpin(ctx, h) {
    if (!(h.spin > 0)) return;
    const d = GameData.power.warrior, ang = this.spinAngle(h), cx = h.x, cy = h.y - 8, rx = d.radius - 2, ry = (d.radius - 2) * 0.8;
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
    const main = on ? "#ffffff" : "#5a4d63", hot = on ? { ranger: "#ff9a2e", mage: "#9fd0ff", warrior: "#cfe3f5" }[cls] || "#fff" : "#4a3f52";
    if (cls === "ranger") {          // a flaming arrow
      ctx.strokeStyle = main; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(1, 7); ctx.lineTo(6, 2); ctx.stroke();
      ctx.fillStyle = main; ctx.beginPath(); ctx.moveTo(7.5, 0.5); ctx.lineTo(4.2, 1.4); ctx.lineTo(6.6, 3.8); ctx.closePath(); ctx.fill();
      ctx.fillStyle = hot; ctx.fillRect(0, 5, 2, 2); ctx.fillRect(1, 3, 1, 2);
    } else if (cls === "mage") {     // lightning bolt
      ctx.fillStyle = hot; ctx.beginPath(); ctx.moveTo(5, 0); ctx.lineTo(1.5, 4.4); ctx.lineTo(3.8, 4.4); ctx.lineTo(2.6, 8); ctx.lineTo(6.8, 3.2); ctx.lineTo(4.4, 3.2); ctx.lineTo(5.6, 0); ctx.closePath(); ctx.fill();
    } else {                         // whirlwind: a circular slash with a point
      ctx.strokeStyle = hot; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(4, 4, 2.8, -0.4, Math.PI * 1.55); ctx.stroke();
      ctx.fillStyle = main; ctx.beginPath(); ctx.moveTo(5.2, 0.6); ctx.lineTo(7.6, 2.4); ctx.lineTo(4.4, 2.8); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
};
