// "Network game" in the lobby (N / LB / tap): host a game, or join one by its address and 4-letter code.
// Screens: menu -> join (address, room code, join, test, recent hosts, scan) -> address / code entry -> wait.
//          hosting: wait -> hostinfo (room code, address, QR code).
//          relay (plain browsers): the address of a home-server relay, saved on this device.
// Everything on a screen is a "widget" (button or field) so keyboard, controller and touch all work it.
const NetMenu = {
  active: false, screen: "menu", focus: 0, code: [0, 0, 0, 0], slot: 0,
  addr: "", text: "", entry: "join",           // join address; the address being typed; what it is for ("join" or "relay")
  error: "", status: null, message: "", messageUntil: 0, token: 0, qr: {},
  LETTERS: "ABCDEFGHJKLMNPQRSTUVWXYZ",       // same as the relay: no I or O
  BUTTON: { x: 4, y: 4, w: 104, h: 11 },     // the lobby button
  BOX: { x: 90, y: 12, w: 300, h: 248 },
  KEYS: ["7", "8", "9", "⌫", "4", "5", "6", ".", "1", "2", "3", ":", "0", "Clear", "Cancel", "OK"],   // the number pad, 4 x 4

  open() {
    this.active = true; this.screen = "menu"; this.focus = !NetHost.active && !Net.canHost() ? 1 : 0;
    this.error = ""; this.status = null;
    if (!this.addr) this.addr = Net.defaultJoin();
    Touch.takeTaps(); Sound.play("tick");
  },
  close() { this.active = false; this.token++; },
  notice(text) { this.message = text; this.messageUntil = performance.now() + 5000; },
  go(screen, focus = 0) { this.screen = screen; this.focus = focus; this.error = ""; this.status = null; Sound.play("tick"); },
  say(text, ok) { this.status = { text, ok }; },
  code4() { return this.code.map(i => this.LETTERS[i]).join(""); },
  setCode(c) { this.code = [...c].map(ch => Math.max(0, this.LETTERS.indexOf(ch))); },

  // ---- Widgets: { kind, label, value, x, y, w, h, r, c, off, act } ----
  items() {
    if (NetHost.active) return ["Join info", "Stop hosting", "Back"];
    return Net.app() ? ["Host network game", "Join game", "Back"] : ["Host network game", "Join game", "Relay server", "Back"];
  },
  disabled(label) { return label === "Host network game" && !Net.canHost(); },

  layout() {
    const B = this.BOX, x = B.x + 14, w = B.w - 28, out = [];
    const add = o => { out.push(o); return o; };
    if (this.screen === "menu") {
      this.items().forEach((l, i) => add({ kind: "btn", label: l, x, y: B.y + 34 + i * 26, w, h: 21, r: i, c: 0, off: this.disabled(l), act: () => this.choose(l) }));
    } else if (this.screen === "join") {
      add({ kind: "field", label: "Address", value: this.addr || "tap to enter", x, y: B.y + 30, w, h: 20, r: 0, c: 0, act: () => this.edit("join") });
      add({ kind: "field", label: "Room code", value: this.code4(), x, y: B.y + 54, w, h: 20, r: 1, c: 0, act: () => this.go("code", 0) });
      const half = (w - 6) / 2;
      add({ kind: "btn", label: "Join", x, y: B.y + 78, w: half, h: 20, r: 2, c: 0, act: () => this.join() });
      add({ kind: "btn", label: "Test connection", x: x + half + 6, y: B.y + 78, w: half, h: 20, r: 2, c: 1, act: () => this.test() });
      Net.recent().forEach((a, i) => add({ kind: "small", label: a, x, y: B.y + 116 + i * 13, w, h: 12, r: 3 + i, c: 0, act: () => { this.addr = a; this.go("join", 1); } }));
      const n = Net.recent().length, by = B.y + 116 + n * 13 + 6, scan = Net.app() && Net.app().scanQr;
      if (scan) add({ kind: "btn", label: "Scan QR code", x, y: by, w: half, h: 20, r: 3 + n, c: 0, act: () => this.scan() });
      add({ kind: "btn", label: "Back", x: scan ? x + half + 6 : x, y: by, w: scan ? half : w, h: 20, r: 3 + n, c: scan ? 1 : 0, act: () => this.go("menu", 1) });
    } else if (this.screen === "address") {
      this.KEYS.forEach((k, i) => add({ kind: "key", label: k, x: x + 20 + (i % 4) * 62, y: B.y + 70 + Math.floor(i / 4) * 28, w: 56, h: 24, r: Math.floor(i / 4), c: i % 4, act: () => this.press(k) }));
    } else if (this.screen === "hostinfo") {
      add({ kind: "btn", label: "OK", x: x + 70, y: B.y + B.h - 30, w: w - 140, h: 20, r: 0, c: 0, act: () => this.close() });
    } else if (this.screen === "code") {
      add({ kind: "btn", label: "Back", x, y: B.y + 150, w: (w - 6) / 2, h: 20, r: 0, c: 0, act: () => this.go("join", 1) });
      add({ kind: "btn", label: "OK", x: x + (w - 6) / 2 + 6, y: B.y + 150, w: (w - 6) / 2, h: 20, r: 0, c: 1, act: () => this.go("join", 2) });
    }
    return out;
  },
  cur() { const l = this.layout(); this.focus = Math.max(0, Math.min(l.length - 1, this.focus)); return l[this.focus]; },
  // Arrow keys / d-pad over the widgets' rows and columns.
  move(dr, dc) {
    const l = this.layout(), w = l[Math.max(0, Math.min(l.length - 1, this.focus))];
    if (!w) return;
    if (dc) {
      const row = l.filter(o => o.r === w.r);
      if (row.length > 1) this.focus = l.indexOf(row[(row.indexOf(w) + dc + row.length) % row.length]);
    } else {
      const rows = [...new Set(l.map(o => o.r))].sort((a, b) => a - b);
      const r = rows[(rows.indexOf(w.r) + dr + rows.length) % rows.length];
      const cand = l.filter(o => o.r === r).sort((a, b) => Math.abs(a.c - w.c) - Math.abs(b.c - w.c));
      this.focus = l.indexOf(cand[0]);
    }
    Sound.play("tick");
  },

  // ---- Actions ----
  choose(label) {
    this.error = "";
    if (this.disabled(label)) { this.error = Net.HOST_NOTE; Sound.play("deny"); return; }
    Sound.play("tick");
    if (label === "Host network game") this.host();
    else if (label === "Join game") this.go("join", 0);
    else if (label === "Join info") this.go("hostinfo");
    else if (label === "Relay server") this.edit("relay");
    else if (label === "Stop hosting") { NetHost.stop(); this.close(); }
    else this.close();
  },

  host() {
    const app = Net.app(), fail = e => { NetHost.stop(); this.screen = "menu"; this.error = "Could not host: " + e; Sound.play("deny"); };
    const begin = address => {
      Net.address = address; NetHost.address = address || Net.relayText();
      this.screen = "wait";
      NetHost.start(err => { if (err) fail(err); else this.go("hostinfo"); });
    };
    this.screen = "wait";
    if (app && app.startRelay) app.startRelay().then(r => begin(r.address), e => fail(String(e && e.message || e)));
    else if (!Net.relayText()) fail("set the relay server first (Network game > Relay server)");
    else begin(null);
  },

  join() {
    const a = Net.parseAddress(this.addr);
    if (a.error) { this.say(a.error, false); this.focus = 0; Sound.play("deny"); return; }
    this.screen = "wait"; this.error = ""; this.status = null;
    Net.address = a.text;
    NetClient.join(this.code4(), err => {
      if (!err || err === "no such room") Net.remember(a.text);          // the host answered
      if (err) {
        this.screen = "join"; this.focus = 1;
        this.say(err === "no such room" ? "No game with that code on " + a.text : err === "can't reach the relay" ? "Could not reach " + a.text + ". Use Test connection" : "Could not join: " + err, false);
        Sound.play("deny");
      } else this.close();
    });
  },

  test() {
    const a = Net.parseAddress(this.addr);
    if (a.error) { this.say(a.error, false); this.focus = 0; Sound.play("deny"); return; }
    const token = ++this.token;
    this.say("Testing " + a.text + "...", true);
    Net.test(a.text, r => {
      if (token !== this.token || this.screen !== "join") return;
      this.say(r.message, r.ok);
      if (r.ok) Net.remember(a.text);
      Sound.play(r.ok ? "tick" : "deny");
    });
  },

  scan() {
    const token = ++this.token;
    this.say("Opening the camera...", true);
    Net.app().scanQr().then(text => {
      if (token !== this.token) return;
      const l = Net.parseLink(text);
      if (l.error) { this.say(l.error, false); Sound.play("deny"); return; }
      this.addr = l.text; this.setCode(l.code);
      this.join();
    }, e => { if (token === this.token) this.say(/cancel/i.test(String(e && (e.message || e))) || !e ? "Scan cancelled" : String(e.message || e).slice(0, 60), false); });
  },

  // The address entry: for "join" the host's address, for "relay" a home-server relay (saved on this device).
  edit(entry) {
    this.entry = entry; this.text = entry === "relay" ? Net.relayText() : this.addr;
    this.go("address", 15);
  },
  press(k) {
    Sound.play("tick");
    if (k === "OK") this.accept();
    else if (k === "Cancel") this.leaveEntry();
    else if (k === "Clear") this.text = "";
    else if (k === "⌫") this.text = this.text.slice(0, -1);
    else if (this.text.length < 40) this.text += k;
    this.error = "";
  },
  accept() {
    const a = Net.parseAddress(this.text);
    if (a.error) { this.error = a.error; Sound.play("deny"); return; }
    if (this.entry === "relay") { Net.setRelay(a.text); this.leaveEntry(); this.notice("Relay server saved: " + a.text); }
    else { this.addr = a.text; this.leaveEntry(); }
  },
  leaveEntry() { if (this.entry === "relay") this.go("menu", 2); else this.go("join", this.focusAfterEntry()); },
  focusAfterEntry() { return Net.parseAddress(this.addr).error ? 0 : 1; },

  // ---- Input ----
  tap(t) {
    const B = this.BOX;
    if (t.x < B.x || t.x > B.x + B.w || t.y < B.y || t.y > B.y + B.h) { if (this.screen === "wait") return; this.close(); return; }
    if (this.screen === "code" && t.y < B.y + 146) {
      this.slot = Math.max(0, Math.min(3, Math.round((t.x - this.slotX(0)) / 34)));
      if (t.y < B.y + 78) this.cycleLetter(1); else if (t.y > B.y + 104) this.cycleLetter(-1);
      return;
    }
    const l = this.layout();
    for (let i = 0; i < l.length; i++) {
      const o = l[i];
      if (!o.off && t.x >= o.x && t.x <= o.x + o.w && t.y >= o.y - 1 && t.y <= o.y + o.h + 1) { this.focus = i; o.act(); return; }
    }
  },
  cycleLetter(dir) { const n = this.LETTERS.length; this.code[this.slot] = (this.code[this.slot] + dir + n) % n; Sound.play("tick"); },
  slotX(k) { return W / 2 + (k - 1.5) * 34; },

  // Typing on a keyboard: addresses on the address screen, letters on the code screen.
  typed(e) {
    if (!this.active || (this.screen !== "address" && this.screen !== "code") || e.ctrlKey || e.metaKey || e.altKey) return false;
    const k = e.key;
    if (this.screen === "address") {
      if (k === "Enter") this.accept();
      else if (k === "Escape") this.leaveEntry();
      else if (k === "Backspace") { this.text = this.text.slice(0, -1); this.error = ""; }
      else if (k.length === 1 && /[0-9a-zA-Z.:\-]/.test(k) && this.text.length < 40) { this.text += k.toLowerCase(); this.error = ""; }
      else return false;
    } else {
      if (k === "Enter" || k === "Escape") this.go("join", k === "Enter" ? 2 : 1);
      else if (k === "Backspace" || k === "ArrowLeft") this.slot = (this.slot + 3) % 4;
      else if (k === "ArrowRight") this.slot = (this.slot + 1) % 4;
      else if (k === "ArrowUp") this.cycleLetter(1);
      else if (k === "ArrowDown") this.cycleLetter(-1);
      else if (k.length === 1 && this.LETTERS.includes(k.toUpperCase())) { this.code[this.slot] = this.LETTERS.indexOf(k.toUpperCase()); this.slot = Math.min(3, this.slot + 1); }
      else return false;
    }
    if (e.preventDefault) e.preventDefault();
    return true;
  },

  // Only this device's own controls work the menu. Keyboards type on the address and code screens.
  update() {
    for (const t of Touch.takeTaps()) { if (!t.device) this.tap(t); if (!this.active) return; }
    const typing = this.screen === "address" || this.screen === "code";
    for (const d of Input.devices()) {
      const i = Input.get(d);
      if (!i || Input.isRemote(d)) continue;
      if (typing && /^kb/.test(Input.kindOf(d))) continue;
      const back = i.skillPressed || i.pausePressed || i.networkPressed;
      if (this.screen === "wait") { if (back) { this.close(); if (!NetHost.active) Net.close(); else this.go("menu"); } continue; }
      if (this.screen === "code") {
        if (i.upPressed) this.cycleLetter(1);
        else if (i.downPressed) this.cycleLetter(-1);
        else if (i.leftPressed || i.rightPressed) { this.slot = (this.slot + (i.rightPressed ? 1 : 3)) % 4; Sound.play("tick"); }
        else if (i.attackPressed) this.go("join", 2);
        else if (back) this.go("join", 1);
      } else {
        if (i.upPressed || i.downPressed) this.move(i.downPressed ? 1 : -1, 0);
        else if (i.leftPressed || i.rightPressed) this.move(0, i.rightPressed ? 1 : -1);
        else if (i.attackPressed) { const o = this.cur(); if (o && !o.off) o.act(); else if (o) { this.error = Net.HOST_NOTE; Sound.play("deny"); } }
        else if (back) {
          if (this.screen === "menu" || this.screen === "hostinfo") this.close();
          else if (this.screen === "address") this.leaveEntry();
          else this.go("menu", 1);
        }
      }
      if (!this.active) return;
    }
  },

  // ---- Drawing ----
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
      text("ROOM " + NetHost.code, mid, 28, "#5ee07a", 14);
      if (NetHost.address) text(NetHost.address, mid, 36, "#e8dcc8", 6);
      const n = NetHost.peers.size;
      text(n ? n + (n === 1 ? " device joined" : " devices joined") : "Waiting for others to join", mid, 44, "#8c7d94", 6);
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

  // A QR code for `s`, `size` pixels square, on a white square with a quiet border.
  drawQr(s, x, y, size) {
    if (typeof qrcode === "undefined") return;
    let q = this.qr[s];
    if (!q) { q = qrcode(0, "M"); q.addData(s); q.make(); this.qr = { [s]: q }; }    // keeps just the latest code
    const n = q.getModuleCount(), cell = Math.floor(size / (n + 4)), pad = Math.floor((size - cell * n) / 2);
    ctx.fillStyle = "#ffffff"; ctx.fillRect(x, y, size, size);
    ctx.fillStyle = "#000000";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) ctx.fillRect(x + pad + c * cell, y + pad + r * cell, cell, cell);
  },

  drawWidget(o, on) {
    const fill = o.kind === "key" ? 0.08 : 0.05;
    ctx.fillStyle = on ? "rgba(255,210,63,0.18)" : "rgba(255,255,255," + fill + ")"; ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.strokeStyle = on ? "#ffd23f" : "#4a3d52"; ctx.lineWidth = 1; ctx.strokeRect(o.x + 0.5, o.y + 0.5, o.w - 1, o.h - 1);
    const col = o.off ? "#6b5d73" : on ? "#ffd23f" : "#e8dcc8", my = o.y + o.h / 2 + 3;
    if (o.kind === "field") {
      text(o.label, o.x + 6, my, "#8c7d94", 7, "left");
      text(o.value, o.x + o.w - 6, my, o.value === "tap to enter" ? "#6b5d73" : col, 9, "right");
    } else if (o.kind === "small") text(o.label, o.x + 8, my - 1, col, 7, "left");
    else text(o.label, o.x + o.w / 2, my, col, o.kind === "key" ? 9 : 8);
  },

  draw() {
    const B = this.BOX, mid = W / 2;
    ctx.fillStyle = "rgba(6,3,10,0.65)"; ctx.fillRect(0, 0, W, H);
    Pause.panel(B.x, B.y, B.w, B.h, this.screen === "address" && this.entry === "relay" ? "RELAY SERVER" : "NETWORK GAME");
    const widgets = this.layout(), cur = this.cur();
    if (this.screen === "wait") {
      text("Connecting...", mid, B.y + 100, "#e8dcc8", 10);
    } else if (this.screen === "menu") {
      widgets.forEach(o => this.drawWidget(o, o === cur));
      if (NetHost.active) text("Room code: " + NetHost.code, mid, B.y + 150, "#5ee07a", 10);
      else if (!Net.canHost()) text(Net.HOST_NOTE + ". This device can join.", mid, B.y + 160, "#8c7d94", 7);
      if (!NetHost.active && !Net.app()) text(Net.relayText() ? "Relay server: " + Net.relayText() : "No relay server set", mid, B.y + B.h - 22, "#8c7d94", 6);
    } else if (this.screen === "join") {
      widgets.forEach(o => this.drawWidget(o, o === cur));
      if (Net.recent().length) text("Recent hosts", B.x + 16, B.y + 112, "#8c7d94", 6, "left");
      else text("Hosts that worked are remembered here", B.x + 16, B.y + 112, "#6b5d73", 6, "left");
      if (this.status) text(this.status.text, mid, B.y + B.h - 9, this.status.ok ? "#5ee07a" : "#ff5a4e", 7);
    } else if (this.screen === "address") {
      text(this.entry === "relay" ? "Address of the relay server" : "Address of the host", mid, B.y + 28, "#e8dcc8", 8);
      ctx.fillStyle = "rgba(0,0,0,0.5)"; ctx.fillRect(B.x + 20, B.y + 36, B.w - 40, 24);
      ctx.strokeStyle = "#ffd23f"; ctx.strokeRect(B.x + 20.5, B.y + 36.5, B.w - 41, 23);
      const blink = Math.floor(performance.now() / 500) % 2 ? "_" : " ";
      text(this.text + blink, mid, B.y + 53, "#ffd23f", 11);
      widgets.forEach(o => this.drawWidget(o, o === cur));
      text("Example: 192.168.0.10:" + Net.DEFAULT_PORT, mid, B.y + 190, "#8c7d94", 7);
      text(Touch.available ? "Tap the number pad" : "Type the address, Enter to accept", mid, B.y + 202, "#6b5d73", 6);
    } else if (this.screen === "hostinfo") {
      text("Room code", B.x + 80, B.y + 34, "#8c7d94", 8);
      text(NetHost.code, B.x + 80, B.y + 66, "#5ee07a", 26);
      text("Address", B.x + 80, B.y + 92, "#8c7d94", 8);
      text(NetHost.address || "?", B.x + 80, B.y + 108, "#ffd23f", 10);
      const n = NetHost.peers.size;
      text(n ? n + (n === 1 ? " device joined" : " devices joined") : "Waiting for others", B.x + 80, B.y + 128, "#e8dcc8", 7);
      text("Join game on the other device,", B.x + 80, B.y + 150, "#8c7d94", 6);
      text("type the address and code,", B.x + 80, B.y + 159, "#8c7d94", 6);
      text("or scan the QR code.", B.x + 80, B.y + 168, "#8c7d94", 6);
      if (NetHost.address) this.drawQr(Net.makeLink(NetHost.address, NetHost.code), B.x + B.w - 128, B.y + 30, 116);
      if (NetHost.address && /^127\./.test(NetHost.address)) text("No home network found: only this device can join", mid, B.y + B.h - 38, "#ff5a4e", 6);
      widgets.forEach(o => this.drawWidget(o, o === cur));
    } else if (this.screen === "code") {
      text("Enter the host's room code", mid, B.y + 30, "#e8dcc8", 8);
      for (let k = 0; k < 4; k++) {
        const x = this.slotX(k), on = k === this.slot;
        if (on) { ctx.fillStyle = "rgba(255,210,63,0.15)"; ctx.fillRect(x - 14, B.y + 66, 28, 28); }
        text("▲", x, B.y + 58, on ? "#ffd23f" : "#6b5d73", 10);
        text(this.LETTERS[this.code[k]], x, B.y + 88, "#e8dcc8", 24);
        text("▼", x, B.y + 111, on ? "#ffd23f" : "#6b5d73", 10);
      }
      widgets.forEach(o => this.drawWidget(o, o === cur));
      text(Touch.available ? "Tap a letter's arrows" : "Type letters, or Up/Down and Left/Right", mid, B.y + 186, "#6b5d73", 6);
    }
    if (this.error) text(this.error, mid, B.y + B.h - 9, "#ff5a4e", 7);
  }
};
if (typeof addEventListener !== "undefined") addEventListener("keydown", e => NetMenu.typed(e));
