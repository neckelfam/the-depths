// "Network game" in the lobby (N / LB / tap): host a game, or join one with its 4-letter code.
// Only shown when the relay is reachable. Screens: menu -> (host) or code -> wait.
const NetMenu = {
  active: false, screen: "menu", sel: 0, code: [0, 0, 0, 0], slot: 0, error: "", message: "", messageUntil: 0,
  LETTERS: "ABCDEFGHJKLMNPQRSTUVWXYZ",       // same as the relay: no I or O
  BUTTON: { x: 4, y: 4, w: 104, h: 11 },     // the lobby button
  BOX: { x: 130, y: 52, w: 220, h: 168 },

  open() { this.active = true; this.screen = "menu"; this.sel = !NetHost.active && !Net.canHost() ? 1 : 0; this.error = ""; Touch.takeTaps(); Sound.play("tick"); },
  close() { this.active = false; },
  notice(text) { this.message = text; this.messageUntil = performance.now() + 5000; },

  items() {
    return NetHost.active ? ["Stop hosting", "Back"] : ["Host network game", "Join game", "Back"];
  },
  disabled(label) { return label === "Host network game" && !Net.canHost(); },

  choose() {
    const label = this.items()[this.sel];
    this.error = "";
    if (this.disabled(label)) { this.error = Net.HOST_NOTE; Sound.play("deny"); return; }
    Sound.play("tick");
    if (label === "Host network game") {
      this.screen = "wait";
      NetHost.start(err => {
        if (err) { this.screen = "menu"; this.error = "Could not host: " + err; }
        else this.close();
      });
    } else if (label === "Join game") { this.screen = "code"; this.slot = 0; }
    else if (label === "Stop hosting") { NetHost.stop(); this.close(); }
    else this.close();
  },

  join() {
    this.screen = "wait"; this.error = "";
    const code = this.code.map(i => this.LETTERS[i]).join("");
    NetClient.join(code, err => {
      if (err) { this.screen = "code"; this.error = err === "no such room" ? "No game with that code" : "Could not join: " + err; Sound.play("deny"); }
      else this.close();
    });
  },

  cycleLetter(dir) { const n = this.LETTERS.length; this.code[this.slot] = (this.code[this.slot] + dir + n) % n; this.error = ""; Sound.play("tick"); },
  slotX(k) { return W / 2 + (k - 1.5) * 34; },

  tap(t) {
    const B = this.BOX;
    if (t.x < B.x || t.x > B.x + B.w || t.y < B.y || t.y > B.y + B.h) { this.close(); return; }
    if (this.screen === "menu") {
      this.items().forEach((l, i) => { if (Math.abs(t.y - (B.y + 40 + i * 24)) <= 11) { this.sel = i; this.choose(); } });
    } else if (this.screen === "code") {
      if (t.y > B.y + 130) { if (t.x < W / 2) this.screen = "menu"; else this.join(); return; }
      this.slot = Math.max(0, Math.min(3, Math.round((t.x - this.slotX(0)) / 34)));
      if (t.y < B.y + 66) this.cycleLetter(1);
      else if (t.y > B.y + 92) this.cycleLetter(-1);
    }
  },

  // Only this device's own controls work the menu.
  update() {
    for (const t of Touch.takeTaps()) { if (!t.device) this.tap(t); if (!this.active) return; }
    for (const d of Input.devices()) {
      const i = Input.get(d);
      if (!i || Input.isRemote(d)) continue;
      const back = i.skillPressed || i.pausePressed || i.networkPressed;
      if (this.screen === "wait") { if (back) { this.close(); if (!NetHost.active) Net.close(); } continue; }
      if (this.screen === "menu") {
        const n = this.items().length;
        if (i.upPressed || i.downPressed) { this.sel = (this.sel + (i.downPressed ? 1 : n - 1)) % n; Sound.play("tick"); }
        else if (i.attackPressed) this.choose();
        else if (back) this.close();
      } else {
        if (i.upPressed) this.cycleLetter(1);
        else if (i.downPressed) this.cycleLetter(-1);
        else if (i.leftPressed || i.rightPressed) { this.slot = (this.slot + (i.rightPressed ? 1 : 3)) % 4; Sound.play("tick"); }
        else if (i.attackPressed) this.join();
        else if (back) this.screen = "menu";
      }
      if (!this.active) return;
    }
  },

  button(label) {
    const B = this.BUTTON;
    ctx.fillStyle = "rgba(18,12,22,0.88)"; ctx.fillRect(B.x, B.y, B.w, B.h);
    ctx.strokeStyle = "#ffd23f"; ctx.lineWidth = 1; ctx.strokeRect(B.x + 0.5, B.y + 0.5, B.w - 1, B.h - 1);
    text(label, B.x + B.w / 2, B.y + 8, "#ffd23f", 7);
  },

  // The lobby's top-left corner: the button, the room code while hosting, or "Leave" when joined.
  drawLobby() {
    const mid = this.BUTTON.x + this.BUTTON.w / 2;
    if (Game.scene === NetClient) {
      this.button(Touch.available ? "Leave game" : "Leave game (Esc)");
      text("Joined room " + NetClient.code, mid, 26, "#e8dcc8", 8);
    } else if (NetHost.active) {
      this.button("Network (N)");
      text("ROOM " + NetHost.code, mid, 30, "#5ee07a", 14);
      const n = NetHost.peers.size;
      text(n ? n + (n === 1 ? " device joined" : " devices joined") : "Waiting for others to join", mid, 41, "#8c7d94", 6);
    } else if (Net.available) {
      this.button("Network game (N)");
      ctx.fillStyle = "rgba(18,12,22,0.88)"; ctx.fillRect(this.BUTTON.x, 17, this.BUTTON.w + 18, 11);
      text(Net.HOST_NOTE, this.BUTTON.x + 4, 25, "#e8dcc8", 6, "left");
    }
    if (this.message && performance.now() < this.messageUntil) {
      ctx.fillStyle = "rgba(6,3,10,0.92)"; ctx.fillRect(90, 118, W - 180, 22);
      text(this.message, W / 2, 132, "#ffd23f", 9);
    }
  },

  // Three rising bars: marks a player on another device.
  icon(x, y, color) {
    ctx.fillStyle = color;
    for (let k = 0; k < 3; k++) ctx.fillRect(x + k * 3, y + 4 - k * 2, 2, 2 + k * 2);
  },

  draw() {
    const B = this.BOX;
    ctx.fillStyle = "rgba(6,3,10,0.65)"; ctx.fillRect(0, 0, W, H);
    Pause.panel(B.x, B.y, B.w, B.h, "NETWORK GAME");
    if (this.screen === "wait") {
      text("Connecting...", W / 2, B.y + 80, "#e8dcc8", 10);
    } else if (this.screen === "menu") {
      this.items().forEach((l, i) => {
        const on = i === this.sel, y = B.y + 40 + i * 24;
        if (on) { ctx.fillStyle = "rgba(255,210,63,0.12)"; ctx.fillRect(B.x + 8, y - 11, B.w - 16, 18); }
        text((on ? "▶ " : "  ") + l, W / 2, y + 1, this.disabled(l) ? "#6b5d73" : on ? "#ffd23f" : "#e8dcc8", 9);
      });
      if (NetHost.active) text("Room code: " + NetHost.code, W / 2, B.y + 112, "#5ee07a", 10);
      else {
        text(Net.HOST_NOTE + ".", W / 2, B.y + 122, "#e8dcc8", 7);
        text("Phones and tablets can join.", W / 2, B.y + 133, "#8c7d94", 7);
      }
    } else {
      text("Enter the host's room code", W / 2, B.y + 30, "#e8dcc8", 8);
      for (let k = 0; k < 4; k++) {
        const x = this.slotX(k), on = k === this.slot;
        if (on) { ctx.fillStyle = "rgba(255,210,63,0.15)"; ctx.fillRect(x - 14, B.y + 66, 28, 28); }
        text("▲", x, B.y + 58, on ? "#ffd23f" : "#6b5d73", 10);
        text(this.LETTERS[this.code[k]], x, B.y + 88, "#e8dcc8", 24);
        text("▼", x, B.y + 111, on ? "#ffd23f" : "#6b5d73", 10);
      }
      if (Touch.available) {
        ctx.strokeStyle = "#ffd23f";
        ctx.strokeRect(B.x + 12.5, B.y + 134.5, 88, 20); ctx.strokeRect(B.x + 119.5, B.y + 134.5, 88, 20);
        text("BACK", B.x + 57, B.y + 148, "#e8dcc8", 9); text("JOIN", B.x + 164, B.y + 148, "#ffd23f", 9);
      } else text("Up/Down: letter   Left/Right: move   Attack: join", W / 2, B.y + 140, "#6b5d73", 6);
    }
    if (this.error) text(this.error, W / 2, B.y + B.h - 7, "#ff5a4e", 7);
  }
};
