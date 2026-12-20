// Game over: the team score counts up, each player's stats for the game are shown, then (if the score
// makes the top 10) every player enters 3 characters at the same time. Ends on the High Scores board.
// Phases: "count" -> "stats" -> "entry" (new high score) or the board.
const GameOver = {
  CHARS: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
  COUNT_TIME: 2,

  enter() {
    const d = Dungeon;
    this.score = d.score(); this.level = d.level; this.won = !!d.won; this.run = Object.assign({}, d.run);
    this.qualifies = !d.shortcut && Scores.rankOf(this.score) >= 0;
    this.players = d.heroes.map((h, i) => ({ device: h.p.device, index: i, chars: [0, 0, 0], slot: 0, done: false }));
    this.stats = d.heroes.map(h => Object.assign({ slot: h.slot, name: h.cls.name }, h.stats));
    this.phase = "count"; this.t = 0; this.shown = 0; this.tickT = 0; this.allDone = 0;
    Touch.releaseAll(); Touch.takeTaps();
    Sound.music("explore");
  },

  initials(p) { return p.chars.map(c => this.CHARS[c]).join(""); },
  anyPressed() {
    // Only this device's controls move on; network players have their own board.
    return Input.devices().some(d => { const i = Input.get(d); return !Input.isRemote(d) && i && i.attackPressed; });
  },
  go(phase) { this.phase = phase; this.t = 0; Touch.takeTaps(); },

  // One player's actions (from buttons or taps).
  cycleChar(p, dir) { const n = this.CHARS.length; p.chars[p.slot] = (p.chars[p.slot] + dir + n) % n; Sound.play("tick"); },
  moveSlot(p, dir) { p.slot = (p.slot + dir + 3) % 3; Sound.play("tick"); },
  confirm(p) { p.done = true; Sound.play("ready"); },

  // Panel geometry (shared by drawing and taps): panel i, three slots 30 px apart.
  PW: 112, GAP: 6, PY: 78,
  panelX(i) { const n = this.players.length; return (W - (this.PW * n + this.GAP * (n - 1))) / 2 + i * (this.PW + this.GAP); },
  slotX(i, k) { return this.panelX(i) + this.PW / 2 + (k - 1) * 30; },

  // Taps (phones): above a letter = next, below = previous, on it = select; OK confirms.
  tap(t) {
    const i = this.players.findIndex(p => p.device === (t.device || "touch"));
    if (i < 0) return;
    const p = this.players[i], x = this.panelX(i), ry = t.y - this.PY;
    if (t.x < x || t.x > x + this.PW || ry < 0 || ry > 160) return;
    if (p.done) { if (ry >= 118) p.done = false; return; }
    if (ry >= 118) { this.confirm(p); return; }
    if (ry < 18) return;
    p.slot = Math.max(0, Math.min(2, Math.round((t.x - this.slotX(i, 0)) / 30)));
    if (ry < 52) this.cycleChar(p, 1);
    else if (ry > 80) this.cycleChar(p, -1);
    else Sound.play("tick");
  },

  update(dt) {
    this.t += dt;
    const taps = Touch.takeTaps();
    if (this.phase === "count") {
      const k = Math.min(1, this.t / this.COUNT_TIME);
      this.shown = Math.round(this.score * (1 - Math.pow(1 - k, 3)));
      this.tickT -= dt;
      if (k < 1 && this.tickT <= 0) { Sound.play("tick"); this.tickT = 0.08; }
      // Attack or a tap skips the counting (not in the first moment: players are still mashing).
      if (k < 1 && this.t > 0.5 && (taps.length || this.anyPressed())) { this.t = this.COUNT_TIME; this.shown = this.score; return; }
      if (this.t > this.COUNT_TIME + 1.2) this.go("stats");
      return;
    }
    if (this.phase === "stats") {
      // Any player in the party, on this device or joined, can move on.
      if (this.t > 1 && (taps.length || this.anyPressed() || this.players.some(p => Input.get(p.device) && Input.get(p.device).attackPressed))) {
        if (this.qualifies) this.go("entry"); else this.finish(-1);
      }
      return;
    }
    if (this.t < 0.6) return;
    for (const t of taps) this.tap(t);
    for (const p of this.players) {
      const inp = Input.get(p.device);
      // An unplugged controller doesn't hold up the party.
      if (!inp) { if (!p.done) p.done = p.away = true; continue; }
      if (p.away) { p.done = p.away = false; }
      if (p.done) { if (inp.skillPressed) p.done = false; continue; }
      if (inp.upPressed) this.cycleChar(p, 1);
      if (inp.downPressed) this.cycleChar(p, -1);
      if (inp.leftPressed) this.moveSlot(p, -1);
      if (inp.rightPressed) this.moveSlot(p, 1);
      if (inp.attackPressed) this.confirm(p);
    }
    // A short pause after the last OK, so it can still be undone.
    this.allDone = this.players.every(p => p.done) ? this.allDone + dt : 0;
    if (this.allDone > 1) {
      const entry = { names: this.players.map(p => this.initials(p)), score: this.score, level: this.level, date: Scores.today() };
      NetHost.score(entry);
      this.finish(Scores.submit(entry));
    }
  },

  finish(rank) { setScene(Lobby); HighScores.open(rank); },

  draw() {
    ctx.fillStyle = "#0b0710"; ctx.fillRect(0, 0, W, H);
    const title = this.won ? "YOU CONQUERED THE DEPTHS" : "GAME OVER";
    if (this.phase === "entry") return this.drawEntry();
    if (this.phase === "stats") return this.drawStats();
    text(title, W / 2, 52, this.won ? "#ffd23f" : "#ff5a4e", 20);
    const S = GameData.score, r = this.run;
    const lines = [
      ["Level " + this.level, this.level * S.perLevel],
      [r.kills + (r.kills === 1 ? " kill" : " kills"), r.kills * S.perKill],
      [r.gold + " gold", r.gold * S.perGold],
      [r.bosses + (r.bosses === 1 ? " boss" : " bosses"), r.bosses * S.perBoss]
    ];
    lines.forEach((l, i) => {
      text(l[0], W / 2 - 70, 88 + i * 14, "#8c7d94", 9, "left");
      text(String(l[1]), W / 2 + 70, 88 + i * 14, "#e8dcc8", 9, "right");
    });
    text("TEAM SCORE", W / 2, 162, "#8c7d94", 9);
    text(String(this.shown), W / 2, 194, "#ffd23f", 28);
    if (this.shown === this.score && this.qualifies) text("NEW HIGH SCORE!", W / 2, 228, Math.floor(this.t * 6) % 2 ? "#5ee07a" : "#ffd23f", 12);
  },

  // A column per player and one for the party. Health is shown in hearts.
  drawStats() {
    const rows = [["Gold collected", "gold", 1], ["Damage dealt", "damage", 1], ["Healing received", "healed", 2], ["Healing given", "given", 2], ["Kills", "kills", 1]];
    const list = this.stats || [], cw = 70, lw = 96, x0 = Math.round((W - lw - cw * (list.length + 1)) / 2);
    const fmt = (v, div) => String(div === 2 ? v / 2 : Math.round(v));
    text("THIS GAME", W / 2, 46, "#ffd23f", 18);
    const cx = i => x0 + lw + cw * i + cw / 2;
    ctx.fillStyle = "rgba(255,210,63,0.08)"; ctx.fillRect(cx(list.length) - cw / 2, 66, cw, 122);
    list.forEach((s, i) => { const col = GameData.playerColors[s.slot]; text("P" + (s.slot + 1), cx(i), 80, col, 11); text(s.name, cx(i), 92, col, 7); });
    text("PARTY", cx(list.length), 80, "#e8dcc8", 11);
    rows.forEach(([label, key, div], r) => {
      const y = 112 + r * 17;
      text(label + (div === 2 ? " (hearts)" : ""), x0 + lw - 2, y, "#8c7d94", 7, "right");
      list.forEach((s, i) => text(fmt(s[key], div), cx(i), y, "#e8dcc8", 10));
      // Party kills include the ones nobody struck: traps and falls.
      text(fmt(key === "kills" ? this.run.kills : list.reduce((a, s) => a + s[key], 0), div), cx(list.length), y, "#ffd23f", 10);
    });
    text("Party kills include traps and falls", W / 2, 204, "#6b5d73", 6);
    text(Touch.available ? "Tap to continue" : "Press attack to continue", W / 2, 240, "#e8dcc8", 9);
  },

  drawEntry() {
    text("NEW HIGH SCORE!", W / 2, 32, Math.floor(this.t * 4) % 2 ? "#5ee07a" : "#ffd23f", 18);
    text(this.score + "  -  level " + this.level, W / 2, 50, "#e8dcc8", 10);
    text("Enter your initials", W / 2, 66, "#8c7d94", 8);
    const y = this.PY;
    this.players.forEach((p, i) => {
      const x = this.panelX(i), col = GameData.playerColors[p.index];
      ctx.fillStyle = "rgba(18,12,22,0.95)"; ctx.fillRect(x, y, this.PW, 150);
      ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, this.PW - 1, 149);
      text("PLAYER " + (p.index + 1), x + this.PW / 2, y + 13, col, 8);
      for (let k = 0; k < 3; k++) {
        const sx = this.slotX(i, k), on = !p.done && p.slot === k;
        if (on) { ctx.fillStyle = "rgba(255,210,63,0.15)"; ctx.fillRect(sx - 13, y + 52, 26, 28); }
        if (!p.done && (on || Input.kindOf(p.device) === "touch")) {
          text("▲", sx, y + 42, on ? "#ffd23f" : "#6b5d73", 10);
          text("▼", sx, y + 97, on ? "#ffd23f" : "#6b5d73", 10);
        }
        text(this.CHARS[p.chars[k]], sx, y + 74, p.done ? col : "#e8dcc8", 24);
        ctx.fillStyle = on && Math.floor(this.t * 4) % 2 ? "#ffd23f" : "#3a2f42"; ctx.fillRect(sx - 10, y + 79, 20, 2);
      }
      if (p.done) { ctx.fillStyle = col; ctx.fillRect(x + 8, y + 122, this.PW - 16, 20); text("DONE", x + this.PW / 2, y + 136, "#120c16", 10); }
      else if (Input.kindOf(p.device) === "touch") { ctx.strokeStyle = col; ctx.strokeRect(x + 8.5, y + 122.5, this.PW - 17, 19); text("TAP: OK", x + this.PW / 2, y + 136, col, 10); }
      else text(Input.describe(p.device, "attack") + ": OK", x + this.PW / 2, y + 136, "#8c7d94", 7);
    });
    text("Up/Down: letter    Left/Right: move    Attack: OK    Ability: undo", W / 2, H - 14, "#6b5d73", 7);
  }
};
