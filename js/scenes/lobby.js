// Lobby: players join and pick a hero look. The race decides the class (GameData.raceClass).

// Lobby text for each race (the ability itself comes from js/abilities.js).
const LOBBY_RACES = {
  knight:  { name: "Knight", desc: "Rallies the party: +50% damage" },
  elf:     { name: "Elf",    desc: "Bursts of extra speed" },
  wizzard: { name: "Wizard", desc: "Heals allies nearby" },
  lizard:  { name: "Lizard", desc: "Roar that slows enemies" },
  dwarf:   { name: "Dwarf",  desc: "Turns to stone: no damage" }
};

// The second line under "Hold: ...": what the upgrades can turn the power attack into.
const LOBBY_ALT = { warrior: "or Crushing Blow", mage: "or Thunderbolt", berserker: "or Axe Throw", beast: "later: Frenzy / Crush", ranger: "later: Volley / Pierce" };

// A player's look and the class that comes with it.
const lobbyHero = look => ({ look, cls: GameData.classOf(look) });

function wrapText(str, x, y, maxW, color, size) {
  ctx.font = size + "px monospace";
  const words = String(str).split(" "), lines = [];
  let line = "";
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test;
  }
  if (line) lines.push(line);
  lines.forEach((l, i) => text(l, x, y + i * (size + 2), color, size));
}

const Lobby = {
  enter() { Game.players = []; this.cont = null; this.saved = RunSave.read(); this.t = 0; this.countdown = 3; Controls.close(); HighScores.close(); NetMenu.close(); Net.probe(); Touch.takeTaps(); Sound.level({}); Sound.music("explore"); },

  // Panel geometry (shared by drawing and taps).
  PW: 110, GAP: 6, PY: 49, PH: 192,
  panelX(i) { return (W - (this.PW * 4 + this.GAP * 3)) / 2 + i * (this.PW + this.GAP); },

  join(device) {
    const p = Object.assign({ device, ready: false }, lobbyHero(GameData.looks[(Game.players.length * 2) % GameData.looks.length]));
    Game.players.push(p);
    if (this.cont) this.takeSaved(p);
    Sound.play("join");
  },

  // ---- Continue the saved run ----
  CONTINUE: { x: W - 112, y: 4, w: 108, h: 11 },
  canContinue() { return !!this.saved && !NetHost.active && Game.scene === this; },
  // Give a player the first saved hero nobody has (none left: they keep their own and start fresh).
  takeSaved(p) {
    const taken = Game.players.map(o => o.saved), i = this.cont.heroes.findIndex((h, k) => !taken.includes(k));
    if (i >= 0) Object.assign(p, lobbyHero(this.cont.heroes[i].look), { saved: i });
  },
  toggleContinue() {
    if (!this.canContinue()) return;
    this.cont = this.cont ? null : this.saved;
    for (const p of Game.players) { p.ready = false; delete p.saved; }
    if (this.cont) for (const p of Game.players) this.takeSaved(p);
    Sound.play("tick");
  },
  // Left / right: the next hero look, or in a continued run the next saved hero nobody has.
  turn(p, dir) {
    if (p.saved === undefined) { Object.assign(p, lobbyHero(cycle(GameData.looks, p.look, dir))); return; }
    const free = this.cont.heroes.map((h, k) => k).filter(k => k === p.saved || !Game.players.some(o => o.saved === k));
    p.saved = cycle(free, p.saved, dir);
    Object.assign(p, lobbyHero(this.cont.heroes[p.saved].look));
  },

  // Taps (phones): tap an empty panel to join; on your own panel tap the arrows to change hero,
  // the bar at the bottom to ready up (tap it again to undo), the x in the corner to leave.
  tap(t) {
    const dev = t.device || "touch", B = NetMenu.BUTTON;
    // The buttons belong to the screen they are on: network players can't open them.
    if (!t.device && (Net.available || NetHost.active) && t.x >= B.x && t.x <= B.x + B.w && t.y >= B.y && t.y <= B.y + B.h + 6) { NetMenu.open(); return; }
    if (!t.device && t.x >= W - 92 && t.x <= W - 4 && t.y >= 242 && t.y <= 258) { Controls.open("touch"); return; }
    if (!t.device && t.x >= 4 && t.x <= 92 && t.y >= 242 && t.y <= 258) { HighScores.open(); return; }
    const C = this.CONTINUE;
    if (!t.device && this.canContinue() && t.x >= C.x && t.x <= C.x + C.w && t.y >= C.y && t.y <= C.y + C.h + 6) { this.toggleContinue(); return; }
    const mine = Game.players.find(p => p.device === dev);
    for (let i = 0; i < 4; i++) {
      const x = this.panelX(i);
      if (t.x < x || t.x > x + this.PW || t.y < this.PY || t.y > this.PY + this.PH) continue;
      const p = Game.players[i];
      if (!p) {
        if (!mine && Game.players.length < 4) this.join(dev);
        return;
      }
      if (p !== mine) return;
      const rx = t.x - x, ry = t.y - this.PY;
      if (p.ready) { if (ry > this.PH - 24) { p.ready = false; Sound.play("tick"); } return; }
      if (rx > this.PW - 18 && ry < 14) { Game.players.splice(i, 1); return; }
      if (ry > this.PH - 24) { p.ready = true; Sound.play("ready"); return; }
      const dir = rx < this.PW * 0.4 ? -1 : rx > this.PW * 0.6 ? 1 : 0;
      if (ry >= 28 && ry <= 112 && dir) { this.turn(p, dir); Sound.play("tick"); }
      return;
    }
  },

  update(dt) {
    this.t += dt;
    // The Controls page (C or Select) takes over the lobby while it is open.
    if (Controls.active) { Controls.update(dt, Input.devices().filter(d => !Input.isRemote(d) && Input.get(d))); return; }
    if (HighScores.active) { HighScores.update(dt); return; }
    if (NetMenu.active) { NetMenu.update(); return; }
    for (const t of Touch.takeTaps()) { this.tap(t); if (Controls.active || HighScores.active || NetMenu.active) return; }
    for (const d of Input.devices()) {
      const i = Input.get(d);
      if (i && i.controlsPressed) { Controls.open(d); return; }
      if (i && i.continuePressed && !Input.isRemote(d)) { this.toggleContinue(); return; }
      if (i && i.scoresPressed) { HighScores.open(); return; }
      if (i && i.networkPressed && (Net.available || NetHost.active)) { NetMenu.open(); return; }
    }
    for (const d of Input.devices()) {
      const inp = Input.get(d);
      if (!inp) continue;
      const p = Game.players.find(p => p.device === d);
      if (!p) {
        if (inp.attackPressed && Game.players.length < 4) this.join(d);
        continue;
      }
      if (p.ready) { if (inp.skillPressed) p.ready = false; continue; }
      if (inp.leftPressed) this.turn(p, -1);
      if (inp.rightPressed) this.turn(p, 1);
      if (inp.leftPressed || inp.rightPressed) Sound.play("tick");
      if (inp.attackPressed) { p.ready = true; Sound.play("ready"); }
      else if (inp.skillPressed) Game.players.splice(Game.players.indexOf(p), 1);
    }
    Game.players = Game.players.filter(p => Input.get(p.device));
    const allReady = Game.players.length > 0 && Game.players.every(p => p.ready);
    this.countdown = allReady ? this.countdown - dt : 3;
    if (this.countdown <= 0) {
      Game.resume = this.cont && Game.players.some(p => p.saved !== undefined) && !NetHost.active ? this.cont : null;
      setScene(Dungeon);
    }
  },

  draw() {
    const t = this.t;
    // Dungeon backdrop: floor, a lit wall with torches, dark vignette.
    for (let y = 0; y < H; y += 16) for (let x = 0; x < W; x += 16) {
      Sprites.draw(ctx, ((x * 7 + y * 13) % 11) < 8 ? "floor_1" : "floor_" + (2 + (x + y) % 7), x, y, { ax: 0, ay: 0 });
    }
    for (let x = 0; x < W; x += 16) {
      Sprites.draw(ctx, "wall_top_mid", x, 0, { ax: 0, ay: 0 });
      Sprites.draw(ctx, "wall_mid", x, 16, { ax: 0, ay: 0 });
    }
    for (const tx of [32, 144, 320, 432]) Sprites.draw(ctx, "torch_f" + (Math.floor(t * 10 + tx) % 8), tx, 10, { ax: 0, ay: 0 });
    const g = ctx.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, 300);
    g.addColorStop(0, "rgba(10,6,14,0.55)"); g.addColorStop(1, "rgba(10,6,14,0.92)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    // Title: pixel-art logo (js/logo.js) with a slow shimmer.
    Logo.title(W / 2, 1.5, 0.3, { t, shimmer: t, glow: 0.6, glowSize: 0.7 });

    const pw = 110, gap = 6, x0 = (W - (pw * 4 + gap * 3)) / 2, py = 49, ph = 192;
    for (let i = 0; i < 4; i++) {
      const x = x0 + i * (pw + gap), col = GameData.playerColors[i], p = Game.players[i];
      // Panel
      ctx.fillStyle = "rgba(18,12,22,0.88)"; ctx.fillRect(x, py, pw, ph);
      ctx.strokeStyle = p ? col : "#3a2f42"; ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, py + 0.5, pw - 1, ph - 1);
      ctx.strokeStyle = p ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.03)";
      ctx.strokeRect(x + 2.5, py + 2.5, pw - 5, ph - 5);
      ctx.fillStyle = p ? col : "#3a2f42"; ctx.fillRect(x, py, pw, 12);
      text("PLAYER " + (i + 1), x + pw / 2, py + 9, p ? "#120c16" : "#6b5d73", 7);
      if (p && Input.kindOf(p.device) === "touch" && !p.ready) text("x", x + pw - 8, py + 9, "#120c16", 8);       // tap to leave
      if (p) text(Input.label(p.device), x + pw / 2, py + 22, "#8c7d94", 6);
      if (p && Input.isRemote(p.device)) NetMenu.icon(x + 5, py + 17, col);

      if (!p) {
        const a = 0.45 + 0.4 * Math.sin(t * 3 + i);
        const tapJoin = Touch.available && !Game.players.some(q => q.device === "touch");
        text(tapJoin ? "TAP HERE" : "PRESS ATTACK", x + pw / 2, py + 90, `rgba(232,220,200,${a})`, 8);
        text("TO JOIN", x + pw / 2, py + 102, `rgba(232,220,200,${a})`, 8);
        text("Keyboard: " + Input.describe("kb1", "attack") + " / " + Input.describe("kb2", "attack"), x + pw / 2, py + 140, "#6b5d73", 6);
        text("Controller: " + Input.describe("pad", "attack"), x + pw / 2, py + 150, "#6b5d73", 6);
        continue;
      }

      const cls = GameData.classes[p.cls], race = p.look.split("_")[0];
      const info = LOBBY_RACES[race] || { name: race, desc: "" };
      const ab = typeof Abilities !== "undefined" ? Abilities[race] : null;

      // Hero on a lit spot, with arrows to change the look.
      const hx = x + pw / 2, hy = py + 74;
      const spot = ctx.createRadialGradient(hx, hy, 2, hx, hy, 34);
      spot.addColorStop(0, "rgba(255,190,110,0.28)"); spot.addColorStop(1, "rgba(255,190,110,0)");
      ctx.fillStyle = spot; ctx.fillRect(hx - 34, hy - 50, 68, 64);
      ctx.fillStyle = "rgba(0,0,0,0.35)"; ctx.beginPath(); ctx.ellipse(hx, hy, 14, 4, 0, 0, Math.PI * 2); ctx.fill();
      Sprites.draw(ctx, Sprites.frameName(p.look, "idle", Math.floor(t * 6)), hx, hy + 1, { scale: 2 });
      if (cls.weapon) Sprites.draw(ctx, cls.weapon, hx + 16, hy - 12, { rot: 0.25, ay: 0.85, scale: 2 });
      else new Chomp(hx + 20, hy - 14, 0, 0, true).draw(ctx);       // the Beast fights with its jaws
      if (!p.ready) {
        const nudge = Math.sin(t * 5) > 0 ? 1 : 0;
        text("<", x + 10 - nudge, hy - 18, "#e8dcc8", 10);
        text(">", x + pw - 10 + nudge, hy - 18, "#e8dcc8", 10);
      }

      text(info.name + (p.look.endsWith("_f") ? " (F)" : " (M)"), hx, py + 91, "#e8dcc8", 8);
      text(cls.name, hx, py + 102, col, 9);

      // Stats: hearts, then the weapon and the class bar.
      const hearts = Math.ceil(cls.hp / 2), RES = { armor: ["Armor", "#a9bccf"], mana: ["Mana", "#4ea8ff"], ammo: ["Arrows", "#ffd23f"], fury: ["Fury", "#ff7a2e"] };
      for (let k = 0; k < hearts; k++) Sprites.draw(ctx, "ui_heart_full", hx - hearts * 5 + k * 10, py + 106, { ax: 0, ay: 0 });
      const rs = RES[cls.resource] || ["", "#fff"];
      ctx.fillStyle = rs[1]; ctx.fillRect(hx - 24, py + 119, 48, 3);
      text(cls.arms + "  -  " + rs[0], hx, py + 129, rs[1], 6);

      // Ability.
      text(ab ? ab.name : "Ability", hx, py + 140, ab ? (ab.color || "#e8dcc8") : "#6b5d73", 8);
      wrapText(info.desc, hx, py + 148, pw - 12, "#8c7d94", 6);
      // The class's charged attack (hold attack, release when the bar is full).
      const pd = GameData.power[p.cls];
      if (pd) {
        ctx.font = "6px monospace";
        const label = "Hold: " + pd.name, tw = ctx.measureText(label).width, lx = hx - (tw + 11 + 16) / 2;
        Power.drawIcon(ctx, p.cls, Math.round(lx), py + 158, true);
        text(label, lx + 11, py + 165, "#e8dcc8", 6, "left");
        text("Lv 0", lx + tw + 15, py + 165, "#ffd23f", 6, "left");      // every run starts unupgraded
        text(LOBBY_ALT[p.cls], hx, py + 172, "#8c7d94", 6);
      }

      if (p.ready) {
        ctx.fillStyle = col; ctx.fillRect(x + 1, py + ph - 18, pw - 2, 17);
        text("READY", hx, py + ph - 6, "#120c16", 9);
      } else if (Input.kindOf(p.device) === "touch") {
        ctx.fillStyle = col; ctx.fillRect(x + 1, py + ph - 18, pw - 2, 17);
        text("TAP: READY", hx, py + ph - 6, "#120c16", 9);
      } else {
        text("Attack: ready", hx, py + ph - 6, "#6b5d73", 6);
      }
    }

    if (this.canContinue()) {
      const C = this.CONTINUE;
      ctx.fillStyle = this.cont ? "#ffd23f" : "rgba(18,12,22,0.88)"; ctx.fillRect(C.x, C.y, C.w, C.h);
      ctx.strokeStyle = "#ffd23f"; ctx.strokeRect(C.x + 0.5, C.y + 0.5, C.w - 1, C.h - 1);
      text((this.cont ? "New game" : "Continue: level " + this.saved.level) + (Touch.available ? "" : " (V)"), C.x + C.w / 2, C.y + 8, this.cont ? "#120c16" : "#ffd23f", 7);
    }
    const ready = Game.players.length && Game.players.every(p => p.ready);
    if (ready) text("Descending in " + Math.ceil(this.countdown) + "...", W / 2, 253, "#ffd23f", 10);
    else if (this.cont && this.canContinue()) text("Continuing at level " + this.cont.level + ": press attack when ready", W / 2, 253, "#5ee07a", 7);
    else if (Game.players.length) text("Everyone press attack when ready", W / 2, 253, "#8c7d94", 7);
    else text("100 levels down. How far can you go?", W / 2, 253, "#8c7d94", 7);
    const D = a => ["kb1", "kb2", "pad"].map(k => Input.describe(k, a)).join(" | ");
    text("Left/Right: hero    Attack: ready    Back: " + D("skill") + "    M: mute", W / 2, 259, "#5a4d63", 6);
    text("Pause: " + Input.describe("kb1", "pause") + " | " + Input.describe("pad", "pause") + "    Reload: " + D("start") + "    C / Select: Controls", W / 2, 267, "#5a4d63", 6);
    // The Controls option.
    ctx.fillStyle = "rgba(18,12,22,0.88)"; ctx.fillRect(W - 92, 242, 88, 11);
    ctx.strokeStyle = "#ffd23f"; ctx.strokeRect(W - 91.5, 242.5, 87, 10);
    text("Controls (C)", W - 48, 250, "#ffd23f", 7);
    // The High Scores option.
    ctx.fillStyle = "rgba(18,12,22,0.88)"; ctx.fillRect(4, 242, 88, 11);
    ctx.strokeStyle = "#ffd23f"; ctx.strokeRect(4.5, 242.5, 87, 10);
    text("High Scores (H)", 48, 250, "#ffd23f", 7);
    NetMenu.drawLobby();
    if (NetMenu.active) NetMenu.draw();
    if (HighScores.active) HighScores.draw();
    if (Controls.active) Controls.draw();
  }
};
