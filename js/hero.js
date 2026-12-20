// Hero (one per player) and Projectile.
class Hero {
  constructor(slot, player, x, y) {
    this.slot = slot; this.p = player; this.x = x; this.y = y;
    this.cls = GameData.classes[player.cls];
    this.hp = this.cls.hp; this.maxHp = this.cls.hp;
    this.resMax = this.cls.resMax;
    this.gold = 0;
    this.race = player.look.split("_")[0];   // knight, elf, wizzard, lizard, dwarf
    this.buffs = { haste: 0, rally: 0, shield: 0 };
    this.abilityCd = 0;
    this.bought = { health: 0, resource: 0, heal: 0, cast: 0 };
    this.up = { dmg: 0, cheap: 0, style: null };     // power attack upgrades (js/scenes/upgrade.js)
    this.face = 1; this.aim = { x: 1, y: 0 }; this.moving = false;
    this.t = 0; this.cd = 0; this.swing = 0; this.use = 0; this.inv = 0; this.dead = false;
    this.charge = 0; this.powerCd = 0; this.spin = 0; this.holdT = 0; this.holdLock = false; this.buf = 0; this.humT = 0;
    this.stats = { gold: 0, damage: 0, healed: 0, given: 0, kills: 0 };     // this game only (GameOver)
    this.bites = 0; this.thrown = false; this.snapAim = { x: 1, y: 0 };
    this.refill();
  }

  // Full resource and cleared timers (used on spawn and each new level).
  refill() {
    this.res = this.cls.resource === "fury" ? 0 : this.resMax;
    this.sinceBite = 99; this.instant = false; this.dashT = 0; this.growlT = 0; this.thrown = false;
    this.reloading = 0;
    this.sinceHit = 99;
    this.armorTimer = 0;
    this.charge = 0; this.powerCd = 0; this.spin = 0; this.holdT = 0; this.buf = 0;
    this.burn = 0; this.burnTicks = 0; this.webbed = 0;
  }

  // 0..1 for the HUD bar.
  resFrac() {
    if (this.cls.resource === "ammo" && this.reloading > 0) return 1 - this.reloading / this.cls.reloadTime;
    return this.resMax ? this.res / this.resMax : 0;
  }

  // The Beast's mouth is busy: a bite or the Triple Chomp.
  get biting() { return this.cls.attack === "bite" && (this.swing > 0 || this.spin > 0); }
  // Armor absorbs damage first. 1 second of invulnerability. Enemy code calls it for bites and touches
  // (no `from`); the engine says "shot", "blast" or "trap", which a biting Beast is not safe from.
  hurt(dmg, from) {
    if (this.dead || this.inv > 0 || this.fall || this.swallowed || this.frozen > 0) return;     // frozen solid: nothing hurts
    if (!from && this.biting) return;
    if (this.buffs.shield > 0) { Sound.play("block", this); return; }
    if (this.cls.resource === "armor") {
      const absorbed = Math.min(this.res, dmg);
      this.res -= absorbed; dmg -= absorbed;
    }
    this.inv = 1.0;
    this.lose(dmg);
  }
  // The phantom's touch: kills at once, through armor and hurt invulnerability. Stone Skin and the
  // trap-door blink protect.
  reap() {
    if (this.dead || this.fall || this.swallowed || this.buffs.shield > 0 || this.blink > 0 || this.frozen > 0) return;
    Sound.play("reap", this);
    this.lose(this.hp);
  }
  // Health lost (after armor): a hurt or death sound and rumble.
  lose(dmg) {
    this.hp = Math.max(0, this.hp - dmg);
    this.sinceHit = 0;
    if (this.hp <= 0) { this.dead = true; this.air = null; this.z = 0; this.dizzy = 0; this.burn = 0; this.burnTicks = 0; this.cancelCharge(true); Sound.play("heroDie", this); Input.rumble(this.p.device, 1, 600); }
    else { Sound.play(dmg > 0 ? "heroHurt" : "block", this); Input.rumble(this.p.device, dmg > 0 ? 0.7 : 0.3, 160); }
  }

  // Set on fire: the Fire Arrow's burn (once a second, no knockback or invulnerability). Stone Skin
  // and the trap-door blink protect; catching fire again restarts it.
  ignite(seconds = GameData.power.ranger.burnTime) {
    if (this.dead || this.fall || this.swallowed || this.buffs.shield > 0 || this.blink > 0 || this.frozen > 0) return false;
    const d = GameData.power.ranger;
    this.burnTicks = seconds; this.burnTick = 1; this.burn = seconds;
    Sound.play("ignite", this);
    return true;
  }
  updateBurn(dt) {
    if (!(this.burnTicks > 0) || this.fall || this.swallowed) return;
    this.burnTick -= dt;
    if (this.burnTick <= 0) {
      this.burnTick += 1; this.burnTicks--;
      if (!(this.buffs.shield > 0) && !(this.frozen > 0)) {
        let dmg = GameData.power.ranger.burnDmg;
        if (this.cls.resource === "armor") { const a = Math.min(this.res, dmg); this.res -= a; dmg -= a; }
        this.lose(dmg);
      }
    }
    this.burn = this.burnTicks > 0 ? this.burnTicks - 1 + Math.max(0, this.burnTick) : 0;
  }

  // Hit by an ice bolt: can't move or attack for a moment. Stone Skin and the
  // trap-door respawn blink protect.
  freeze(seconds) {
    if (this.dead || this.fall || this.buffs.shield > 0 || this.blink > 0) return false;
    this.frozen = Math.max(this.frozen || 0, seconds);
    this.cancelCharge(true);
    this.moving = false;
    Sound.play("freeze", this);
    Input.rumble(this.p.device, 0.6, 300);
    return true;
  }

  // Caught by a spider's web: slow for a while. Stone Skin and the trap-door blink protect.
  web(seconds) {
    if (this.dead || this.fall || this.buffs.shield > 0 || this.blink > 0) return false;
    this.webbed = Math.max(this.webbed || 0, seconds);
    Sound.play("webHit", this);
    return true;
  }

  // Beast: a bite landed. Fury builds, and every few bites heal a little.
  fed() {
    const c = this.cls;
    this.res = Math.min(this.resMax, this.res + c.furyGain * (1 + c.furyShop * this.bought.resource));
    this.sinceBite = 0;
    if (++this.bites % c.healEvery === 0) this.heal(1);
  }
  // Beast: a growl with an attack, now and then.
  growl() {
    if (this.growlT > 0) return;
    Sound.play("rawr", this);
    this.growlT = 3 + Math.random() * 2;
  }

  // by: who did the healing, if it was someone else (for the end-of-game stats).
  heal(n, by) {
    if (this.dead) return;
    const gain = Math.max(0, Math.min(this.maxHp - this.hp, n));
    this.hp += gain; this.stats.healed += gain;
    if (by && by !== this) by.stats.given += gain;
  }

  // Timed buffs used by abilities: "haste" (faster), "rally" (more damage), "shield" (no damage).
  buff(name, seconds) { this.buffs[name] = Math.max(this.buffs[name] || 0, seconds); }
  get speedMult() { return this.buffs.haste > 0 ? 1.6 : 1; }
  get dmgMult() { return this.buffs.rally > 0 ? 1.5 : 1; }
  get castMult() { return 1 - GameData.shop.cast.cut * this.bought.cast; }     // the mage's Faster casting
  ability() { return typeof Abilities !== "undefined" ? Abilities[this.race] : null; }

  update(dt, world) {
    this.inv = Math.max(0, this.inv - dt);
    this.blink = Math.max(0, (this.blink || 0) - dt);
    if (this.dead) return;
    this.updateBurn(dt);
    if (this.dead) return;
    // Launched by a barrel, dizzy after landing, or falling through a trap door: no control.
    this.dizzy = Math.max(0, (this.dizzy || 0) - dt);
    this.frozen = Math.max(0, (this.frozen || 0) - dt);
    this.webbed = Math.max(0, (this.webbed || 0) - dt);
    this.noSwallow = Math.max(0, (this.noSwallow || 0) - dt);
    let busy = Launch.update(this, dt) || this.dizzy > 0 || !!this.fall || this.frozen > 0 || !!this.swallowed;   // swallowed: inside a Gulper
    const raw = Input.get(this.p.device) || { x: 0, y: 0 };
    const inp = busy ? { x: 0, y: 0 } : raw;
    let dx = inp.x, dy = inp.y;
    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    // Kick up dust when stopping after a run (at least a third of a second).
    const wasRunning = this.moving && (this.runT || 0) > 0.3;
    this.moving = len > 0.1;
    this.runT = this.moving ? (this.runT || 0) + dt : 0;
    if (wasRunning && !this.moving && !busy) { Fx.dust(world, this.x, this.y, this.face); Sound.play("dust", this); }
    const aimLen = Math.hypot(inp.ax || 0, inp.ay || 0);
    this.stickAim = aimLen > 0.4;                    // right stick held: aim with it
    if (this.stickAim) {
      this.aim = { x: inp.ax / aimLen, y: inp.ay / aimLen };
      if (Math.abs(inp.ax) > 0.2) this.face = inp.ax < 0 ? -1 : 1;
    } else if (this.moving) {
      const l = Math.hypot(dx, dy);
      this.aim = { x: dx / l, y: dy / l };
      if (dx) this.face = dx < 0 ? -1 : 1;
    }
    const PW = GameData.power;
    this.spin = Math.max(0, this.spin - dt);
    this.powerCd = Math.max(0, this.powerCd - dt);
    const sp = this.cls.speed * this.speedMult * (this.charge > 0 ? PW.moveMul : 1) * (this.spin > 0 ? Power.data(this).moveMul : 1) * (this.webbed > 0 ? GameData.web.slowMul : 1) * dt;
    const nx = this.x + dx * sp;
    if (!Room.boxBlocked(nx, this.y, 10, 6)) this.x = nx;
    const ny = this.y + dy * sp;
    if (!Room.boxBlocked(this.x, ny, 10, 6)) this.y = ny;

    this.t += dt;
    this.cd -= dt;
    this.growlT = Math.max(0, this.growlT - dt);
    if (this.dashT > 0) {                   // the short lunge of a bite
      const step = this.cls.lunge * Math.min(dt, this.dashT) / 0.1;
      this.dashT -= dt;
      if (!Room.boxBlocked(this.x + this.aim.x * step, this.y, 10, 6)) this.x += this.aim.x * step;
      if (!Room.boxBlocked(this.x, this.y + this.aim.y * step, 10, 6)) this.y += this.aim.y * step;
    }
    if (this.moving) {                      // footsteps
      this.stepT = (this.stepT || 0) - dt * this.speedMult;
      if (this.stepT <= 0) { Sound.play("step", this); this.stepT = 0.32; }
    }
    this.swing = Math.max(0, this.swing - dt);
    this.use = Math.max(0, this.use - dt);
    this.updateResource(dt, inp);
    for (const k in this.buffs) this.buffs[k] = Math.max(0, this.buffs[k] - dt);
    this.abilityCd = Math.max(0, this.abilityCd - dt);
    const ab = this.ability();
    if (inp.skillPressed && ab && this.abilityCd <= 0) {
      try { ab.use(this, world); this.abilityCd = ab.cooldown * this.castMult; Sound.play("ab_" + this.race, this); }
      catch (e) { console.error("Ability failed:", this.race, e); }
    }

    this.updateCharge(dt, raw, busy, world);
  }

  // Attack: a press fires a normal attack at once (a press just before the cooldown ends still counts).
  // Holding past holdDelay starts charging; releasing with a full bar fires the power attack, releasing
  // early does nothing. Being frozen, stunned, launched, swallowed or dropped through a trap door cancels
  // the charge (ordinary hits don't), and the button has to be let go before another one can start.
  updateCharge(dt, raw, busy, world) {
    const P = GameData.power;
    if (!raw.attack) { this.holdLock = false; this.holdT = 0; }
    this.buf = Math.max(0, this.buf - dt);
    if (busy) {
      this.cancelCharge(true);
      this.buf = 0;
      return;
    }
    if (this.spin > 0) Power.spinStep(this, world);
    if (raw.attackPressed) this.buf = 0.12;
    if (this.buf > 0 && this.cd <= 0 && !(this.spin > 0) && this.canAttack()) {
      this.buf = 0;
      this.cd = this.cls.cooldown;
      this.attack(world);
    }
    const held = !!raw.attack && !this.holdLock;
    if (held) this.holdT += dt;
    if (!(this.charge > 0) && held && this.holdT >= P.holdDelay && Power.usable(this)) {
      this.instant = this.cls.resource === "fury" && this.res >= this.resMax;        // full Fury: no wait
      this.charge = this.instant ? 1 : 0.0001; this.full = false; this.humT = 0;
    }
    if (!(this.charge > 0)) return;
    if (held) {
      if (!Power.hasResources(this)) { this.cancelCharge(true); return; }     // e.g. the quiver ran dry
      this.charge = Math.min(1, this.charge + dt / Power.chargeTime(this));
      if (this.charge >= 1) {
        if (!this.full) { this.full = true; Sound.play("chargeReady", this); }
      } else {
        this.humT -= dt;
        if (this.humT <= 0) { this.humT = 0.11; Sound.play("hum" + Math.min(4, Math.floor(this.charge * 5)), this); }
      }
      return;
    }
    // Let go.
    const fire = this.charge >= 1 && Power.hasResources(this);
    this.cancelCharge(false);
    if (fire) { if (this.instant) { this.res = 0; this.instant = false; } Power.fire(this, world); this.powerCd = P.cooldown * this.castMult; this.cd = Math.max(this.cd, 0.3); }
  }

  cancelCharge(lock) {
    if (this.charge > 0) { this.charge = 0; this.full = false; }
    if (lock) this.holdLock = true;
    this.holdT = 0;
  }

  updateResource(dt, inp) {
    const c = this.cls;
    this.sinceHit += dt;
    if (c.resource === "armor" && this.res < this.resMax && this.sinceHit > 3) {
      this.armorTimer += dt;
      if (this.armorTimer >= c.armorRegen) { this.res++; this.armorTimer = 0; }
    }
    if (c.resource === "fury") {
      this.sinceBite += dt;
      if (this.sinceBite > c.drainDelay) this.res = Math.max(0, this.res - c.furyDrain * dt);
    }
    if (c.resource === "mana") this.res = Math.min(this.resMax, this.res + c.manaRegen * dt);
    if (c.resource === "ammo") {
      if (this.reloading > 0) {
        this.reloading -= dt;
        if (this.reloading <= 0) { this.reloading = 0; this.res = this.resMax; }
      } else if ((inp.startPressed && this.res < this.resMax) || this.res <= 0) {
        this.reloading = c.reloadTime;
        Sound.play("reload", this);
      }
    }
  }

  canAttack() {
    const c = this.cls;
    if (c.resource === "mana") return this.res >= c.manaCost;
    if (c.resource === "ammo") return this.reloading <= 0 && this.res > 0;
    return true;
  }

  // Turn toward the nearest enemy in range, so attacks land when enemies are
  // beside or behind you (and gamepad players don't need perfect aim).
  autoAim(world) {
    const range = this.cls.attack === "melee" || this.cls.attack === "bite" ? 40 : 200;
    let best = null, bd = range;
    for (const e of world.enemies || []) {
      if (e.removed || e.dying > 0 || e.untouchable) continue;
      if (!e.floats && !world.lineOfSight(this.x, this.y - 8, e.x, e.y - 8)) continue;   // behind a wall: not a target
      const d = Math.hypot(e.x - this.x, e.y - this.y);
      if (d < bd) { bd = d; best = e; }
    }
    if (!best) return;
    const dx = best.x - this.x, dy = best.y - this.y, l = Math.hypot(dx, dy) || 1;
    this.aim = { x: dx / l, y: dy / l };
    if (Math.abs(dx) > 1) this.face = dx < 0 ? -1 : 1;
  }

  attack(world) {
    if (!this.stickAim) this.autoAim(world);
    const a = this.aim, c = this.cls;
    if (c.attack === "melee" || c.attack === "bite") {
      const bite = c.attack === "bite", axe = this.p.cls === "berserker";
      this.swing = c.swingTime;
      // Hit circle in front, plus "melee" so anything touching the hero is hit too (engine rule).
      const hit = { x: this.x + a.x * c.offset, y: this.y - 8 + a.y * (c.offset - 2), r: c.reach, dmg: c.damage * this.dmgMult,
                    melee: true, ox: this.x, oy: this.y - 8, by: this };
      if (bite) {
        this.dashT = 0.1;
        Sound.play("chomp", this); this.growl();
        world.effects.push(new Chomp(this.x + a.x * 16, this.y + 4, 12 - a.y * 12, Math.atan2(a.y, a.x)));
        hit.feed = this;
      } else Sound.play(axe ? "chop" : "swing", this);
      if (axe) { hit.spark = "wood"; hit.sound = "chopHit"; }
      world.attacks.push(hit);
      return;
    }
    if (c.resource === "mana") this.res -= c.manaCost;
    if (c.resource === "ammo") this.res--;
    this.use = 0.25;
    if (c.attack === "arrow") Sound.play("bow", this);
    else { Sound.play("cast", this); Sound.play("fire", this); }
    world.projectiles.push(Object.assign(new Projectile(c.attack, this.x + a.x * 8, this.y - 8 + a.y * 8, a.x, a.y, c.damage * this.dmgMult), { by: this }));
  }

  draw(ctx) {
    if (this.swallowed) return;                  // the Gulper draws the hero faintly inside itself
    const col = GameData.playerColors[this.slot];
    ctx.strokeStyle = col; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(this.x, this.y, 7, 3, 0, 0, Math.PI * 2); ctx.stroke();
    if (this.dead) { Sprites.draw(ctx, "skull", this.x, this.y + 1); return; }
    if (this.fall) {   // dropping through a trap door: shrink and fade
      const k = Math.min(1, this.fall.t / 0.6);
      Sprites.draw(ctx, Sprites.frameName(this.p.look, "hit", 0), this.x, this.y + 1 + k * 3, { flip: this.face < 0, alpha: 1 - k, scale: 1 - 0.8 * k });
      return;
    }
    const pulse = 0.5 + 0.5 * Math.sin(this.t * 10);
    if (this.buffs.rally > 0) { ctx.strokeStyle = `rgba(255,210,63,${0.5 + 0.4 * pulse})`; ctx.beginPath(); ctx.ellipse(this.x, this.y, 10, 4.5, 0, 0, Math.PI * 2); ctx.stroke(); }
    if (this.buffs.haste > 0 && this.moving) { ctx.fillStyle = "rgba(94,224,122,0.35)"; ctx.fillRect(this.x - this.aim.x * 8 - 3, this.y - 12 - this.aim.y * 4, 6, 10); }
    if (this.buffs.shield > 0) { ctx.strokeStyle = `rgba(201,184,160,${0.6 + 0.3 * pulse})`; ctx.beginPath(); ctx.arc(this.x, this.y - 12, 13, 0, Math.PI * 2); ctx.stroke(); }

    // Weapons rest upright at the hero's side and only turn toward the aim
    // direction while being used. Weapon sprites point up, hence +PI/2.
    const ang = Math.atan2(this.aim.y, this.aim.x);
    const kind = this.cls.attack, swingTime = this.cls.swingTime || 0.2, arc = this.cls.arc || 1.2, spinning = this.spin > 0, using = this.swing > 0 || this.use > 0 || spinning;
    let rot, hx, hy, flip = false;
    const sa = spinning ? Power.spinAngle(this) : 0;
    if (spinning) {                        // whirlwind: the sword goes round the hero
      rot = sa + Math.PI / 2; hx = this.x + Math.cos(sa) * 9; hy = this.y - 9 + Math.sin(sa) * 7;
    } else if (!using) {
      rot = kind === "arrow" ? 0 : this.face * 0.12;
      flip = kind === "arrow" && this.face < 0;
      hx = this.x + this.face * 6; hy = this.y - 6;
    } else if (kind === "melee") {
      rot = ang + Math.PI / 2 + (-arc + (1 - this.swing / swingTime) * 2 * arc) * this.face;
      hx = this.x + this.aim.x * 6; hy = this.y - 9 + this.aim.y * 5;
    } else if (kind === "arrow") {
      rot = ang;  // bow turns side-on to the shot
      hx = this.x + this.aim.x * 7; hy = this.y - 9 + this.aim.y * 5;
    } else {
      rot = ang + Math.PI / 2; // staff points at the target
      hx = this.x + this.aim.x * 6; hy = this.y - 9 + this.aim.y * 5;
    }
    if (this.cls.flips) flip = this.face < 0;    // a one-bladed axe leads with its edge either way
    const look = Power.weapon(this);
    const weapon = () => look.sprite && !this.thrown && Sprites.draw(ctx, look.sprite, hx, hy, { rot, flip, ay: kind === "arrow" ? 0.5 : 0.85, outline: look.outline });
    const behind = spinning ? Math.sin(sa) < -0.3 : using && this.aim.y < -0.5; // aiming up: weapon behind the body

    if (behind) weapon();
    const f = Math.floor(this.t * 8);
    const anim = this.inv > 0.8 ? "hit" : this.moving ? "run" : "idle";
    // After climbing out of a trap door: 3 slow blinks. Otherwise the quick hurt flicker.
    const blink = this.blink > 0 ? Math.floor(this.blink / 0.2) % 2 === 1 : this.inv > 0 && Math.floor(this.inv * 12) % 2 === 0;
    const ice = this.frozen > 0 ? { tint: "rgba(110,190,255,0.55)", outline: "#d8f4ff" } : {};
    Sprites.draw(ctx, Sprites.frameName(this.p.look, this.frozen > 0 ? "idle" : anim, this.frozen > 0 ? 0 : f), this.x, this.y + 1,
                 Object.assign({ flip: this.face < 0, alpha: blink ? 0.35 : 1 }, ice));
    if (this.frozen > 0) {   // a shell of ice (nothing hurts) and a few crystals glinting on the hero
      ctx.fillStyle = "rgba(150,210,255,0.16)"; ctx.strokeStyle = "rgba(216,244,255,0.9)"; ctx.lineWidth = 1;
      ctx.beginPath();
      [[-9, 1], [-11, -12], [-6, -24], [1, -27], [8, -22], [11, -9], [8, 1]].forEach(([px, py], i) => i ? ctx.lineTo(this.x + px, this.y + py) : ctx.moveTo(this.x + px, this.y + py));
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "rgba(230,248,255,0.9)";
      for (const [cx, cy] of [[-4, -6], [3, -14], [-2, -20], [5, -4]]) if (Math.floor(this.t * 6 + cx) % 3) ctx.fillRect(this.x + cx, this.y + cy, 1, 1);
    }
    if (!behind) weapon();
    if (!spinning && !this.thrown && this.swing > 0 && kind === "melee") {       // the slash trail, following the blade
      const k = 1 - this.swing / swingTime, head = ang + (-arc + k * 2 * arc) * this.face, heavy = this.p.cls === "berserker";
      drawSlash(ctx, hx, hy, head - Math.min(k * 2 * arc, arc * 1.7) * this.face, head, heavy ? 15 : 13, col, heavy ? 7 : 4);
    }
    if (this.webbed > 0) {   // sticky strands across the body and feet
      ctx.strokeStyle = "rgba(225,232,245,0.85)"; ctx.lineWidth = 1; ctx.beginPath();
      for (const [x1, y1, x2, y2] of [[-7, -2, 6, -11], [-6, -10, 7, -3], [-8, 0, 0, -6], [8, 0, 1, -7], [-5, -15, 5, -14]]) { ctx.moveTo(this.x + x1, this.y + y1); ctx.lineTo(this.x + x2, this.y + y2); }
      ctx.stroke();
    }
    if (spinning) Power.drawSpin(ctx, this);

    if (this.charge > 0) { Power.drawCharge(ctx, this, this.t); return; }    // the charge bar takes the place of the name
    ctx.fillStyle = col; ctx.font = "6px monospace"; ctx.textAlign = "center";
    ctx.fillText("P" + (this.slot + 1), this.x, this.y - 31);
  }
}

class Projectile {
  constructor(kind, x, y, vx, vy, dmg) {
    const sp = kind === "arrow" ? 220 : kind === "fire" ? GameData.power.ranger.speed : 150;
    Object.assign(this, { kind, x, y, dmg, vx: vx * sp, vy: vy * sp, life: 1.5, dead: false, t: 0 });
    if (kind === "fire") { this.pierce = GameData.power.ranger.pierce; this.hits = new Set(); }   // enemies it can still go through
  }

  // Thrown axe: out until `range` or a wall, then back to its owner.
  updateAxe(dt) {
    this.t += dt; this.life -= dt;
    const o = this.owner;
    if (!this.back) {
      this.x += this.vx * dt; this.y += this.vy * dt;
      this.range -= Math.hypot(this.vx, this.vy) * dt;
      const wall = Room.solidAt(this.x, this.y);
      if (wall) { this.hitAt = { x: this.x, y: this.y }; this.x -= this.vx * dt; this.y -= this.vy * dt; }
      if (wall || this.range <= 0) { this.back = true; this.hits.clear(); }
    } else {
      const dx = o.x - this.x, dy = o.y - 8 - this.y, l = Math.hypot(dx, dy), sp = GameData.upgrade.axethrow.speed * 1.1;
      if (l <= sp * dt + 6) this.dead = true;
      else { this.vx = dx / l * sp; this.vy = dy / l * sp; this.x += this.vx * dt; this.y += this.vy * dt; }
    }
    if (o.dead || this.life <= 0) this.dead = true;
    if (this.dead) o.thrown = false;
  }

  update(dt) {
    if (this.kind === "axe") { this.updateAxe(dt); return; }
    this.t += dt;
    this.x += this.vx * dt; this.y += this.vy * dt; this.life -= dt;
    if (this.life <= 0 || Room.solidAt(this.x, this.y)) { this.dead = true; this.walled = this.life > 0; }
  }

  draw(ctx) {
    if (this.kind === "fire") {           // burning arrow with a flame trail (drawn from position and time, so every screen matches)
      const l = Math.hypot(this.vx, this.vy) || 1, ux = this.vx / l, uy = this.vy / l;
      for (let i = 9; i >= 1; i--) {
        const k = i / 9, wob = Math.sin(this.t * 40 + i * 1.9) * 1.6 * k, px = this.x - ux * i * 3.2 - uy * wob, py = this.y - uy * i * 3.2 + ux * wob;
        const s = Math.max(1, Math.round(4 * (1 - k) + 1));
        ctx.fillStyle = `rgba(255,${Math.round(220 - 170 * k)},40,${0.9 * (1 - k)})`; ctx.fillRect(Math.round(px) - (s >> 1), Math.round(py) - (s >> 1), s, s);
      }
      ctx.fillStyle = "rgba(255,150,40,0.35)"; ctx.beginPath(); ctx.arc(this.x, this.y, 5 + Math.sin(this.t * 30), 0, Math.PI * 2); ctx.fill();
      Sprites.draw(ctx, "weapon_arrow", this.x, this.y, { rot: Math.atan2(this.vy, this.vx) + Math.PI / 2, ay: 0.5, scale: this.big ? 1.7 : 1 });
      ctx.fillStyle = "#fff3b0"; ctx.fillRect(Math.round(this.x + ux * 4) - 1, Math.round(this.y + uy * 4) - 1, 2, 2);
    } else if (this.kind === "axe") {
      Sprites.draw(ctx, this.sprite, this.x, this.y, { rot: this.t * 18, ay: 0.5, outline: this.outline, scale: 1.2 });
    } else if (this.kind === "arrow") {
      Sprites.draw(ctx, "weapon_arrow", this.x, this.y, { rot: Math.atan2(this.vy, this.vx) + Math.PI / 2, ay: 0.5 });
    } else {
      ctx.fillStyle = "#ff6b3d"; ctx.beginPath(); ctx.arc(this.x, this.y, 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#ffe08a"; ctx.beginPath(); ctx.arc(this.x, this.y, 1.5, 0, Math.PI * 2); ctx.fill();
    }
  }
}

// Shots that hurt heroes: trap arrows (also hit enemies) and enemy fireballs.
// The engine (Dungeon.updateHostile) decides what they hit.
class HostileShot {
  constructor(kind, x, y, dx, dy, opts = {}) {
    const l = Math.hypot(dx, dy) || 1, sp = opts.speed || 200;
    Object.assign(this, { kind, x, y, vx: dx / l * sp, vy: dy / l * sp, life: opts.life || 4, dead: false,
                          heroDmg: opts.heroDmg || 2, dmg: opts.dmg || 0, hurtsEnemies: !!opts.hurtsEnemies, t: 0 });
  }

  update(dt) {
    this.x += this.vx * dt; this.y += this.vy * dt; this.life -= dt; this.t += dt;
    if (this.life <= 0 || Room.solidAt(this.x, this.y)) { this.dead = true; this.walled = this.life > 0; }
    if (this.kind === "ice") {    // frosty trail: flakes left behind that drift and fade
      this.trail = this.trail || [];
      this.trail.push({ x: this.x + (Math.random() - 0.5) * 4, y: this.y + (Math.random() - 0.5) * 4, a: 1 });
      for (const f of this.trail) { f.a -= dt * 2.2; f.y += dt * 6; }
      this.trail = this.trail.filter(f => f.a > 0);
    }
  }

  draw(ctx) {
    if (this.kind === "ice") {
      for (const f of this.trail || []) { ctx.fillStyle = `rgba(200,235,255,${f.a * 0.7})`; ctx.fillRect(Math.round(f.x), Math.round(f.y), 1, 1); }
      const f = 1 + Math.sin(this.t * 24) * 0.12;
      ctx.fillStyle = "rgba(120,200,255,0.4)"; ctx.beginPath(); ctx.arc(this.x, this.y, 5 * f, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#9fd8ff"; ctx.beginPath(); ctx.arc(this.x, this.y, 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#f2fbff"; ctx.fillRect(Math.round(this.x) - 1, Math.round(this.y) - 1, 2, 2);
      return;
    }
    if (this.kind === "web") { Sprites.draw(ctx, "spider_web_f0", this.x, this.y, { rot: this.t * 9, ay: 0.5 }); return; }
    if (this.kind === "trapArrow") {
      Sprites.draw(ctx, "weapon_arrow", this.x, this.y, { rot: Math.atan2(this.vy, this.vx) + Math.PI / 2, ay: 0.5 });
      return;
    }
    // Enemy fireball: bigger and redder than the hero's, with a flickering core.
    const f = 1 + Math.sin(this.t * 30) * 0.15;
    ctx.fillStyle = "rgba(255,60,20,0.45)"; ctx.beginPath(); ctx.arc(this.x, this.y, 5.5 * f, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ff4a1c"; ctx.beginPath(); ctx.arc(this.x, this.y, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffd07a"; ctx.beginPath(); ctx.arc(this.x, this.y, 1.8 * f, 0, Math.PI * 2); ctx.fill();
  }
}
