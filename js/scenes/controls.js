// Controls page: shows and rebinds the controls (Keyboard 1, Keyboard 2, Controller).
// An overlay used by the lobby (C or Select) and the pause menu. Bindings live in js/input.js.
// Up/Down pick an action, Left/Right switch device, Attack starts rebinding ("Press a key..."),
// Back (or Esc) closes. Esc / B cancel a rebind. If the new input is already used by another
// action on that device, the two actions swap. Menu Confirm = Attack and Back = Ability.
const Controls = {
  active: false, tab: 0, sel: 0, capturing: null, msg: "", msgT: 0, t: 0, escPrev: false,
  TABS: [{ kind: "kb1", name: "Keyboard 1" }, { kind: "kb2", name: "Keyboard 2" }, { kind: "pad", name: "Controller" }, { kind: "touch", name: "Touch" }, { kind: "data", name: "Save data" }],
  // The Save data tab: move scores, settings and the saved run to another device.
  DATA: [{ key: "export", label: "Export save", y: 62 }, { key: "import", label: "Import save", y: 82 }],
  tabW() { return Math.floor(424 / this.TABS.length); },

  // Selectable rows: the 8 actions, then "reset". (The Touch tab only shows the layout.)
  rows() { const k = this.TABS[this.tab].kind; return k === "touch" ? [] : k === "data" ? this.DATA.map(d => d.key) : Input.ACTIONS.concat("reset"); },
  transfer(key) {
    this.say("...");
    (key === "export" ? Save.exportFile() : Save.importFile()).then(m => { this.say(m); Sound.play("ready"); }, e => { this.say(e.message); Sound.play("deny"); });
  },

  // Taps (phones): a tab, a row, or Close. Returns true if the tap was used.
  tap(t) {
    if (this.capturing) return false;
    const x = 20, y = 14, w = 440, h = 244;
    if (t.x >= x + w - 62 && t.x <= x + w - 6 && t.y >= y + h - 18 && t.y <= y + h - 4) { this.close(); return true; }
    if (t.y >= y + 16 && t.y <= y + 28) {
      const tw = this.tabW(), i = Math.floor((t.x - (x + 8)) / tw);
      if (i >= 0 && i < this.TABS.length && t.x - (x + 8) - i * tw <= tw - 4) { this.tab = i; this.sel = 0; Sound.play("tick"); return true; }
    }
    if (this.TABS[this.tab].kind === "data") {
      const k = this.DATA.findIndex(d => t.x >= x + 8 && t.x <= x + 200 && t.y >= y + d.y - 12 && t.y <= y + d.y + 6);
      if (k >= 0) { this.sel = k; this.transfer(this.DATA[k].key); return true; }
      return false;
    }
    const rows = this.rows(), ly0 = y + 42, LH = 12;
    if (rows.length && t.x >= x + 8 && t.x <= x + 190) {
      const resetLine = 8 + 2 + (this.TABS[this.tab].kind === "pad" ? 2 : 0);
      for (let k = 0; k < rows.length; k++) {
        const ry = k < 8 ? ly0 + k * LH : ly0 + resetLine * LH + 2;
        if (t.y >= ry - 8 && t.y <= ry + 3) {
          this.sel = k; Sound.play("tick");
          if (rows[k] === "reset") { Input.reset(this.TABS[this.tab].kind); this.say(this.TABS[this.tab].name + " reset to defaults"); }
          else { this.capturing = { action: rows[k] }; Input.captureStart(this.TABS[this.tab].kind); }
          return true;
        }
      }
    }
    return false;
  },

  open(device) {
    this.active = true; this.capturing = null; this.msg = ""; this.msgT = 0; this.sel = 0; this.t = 0;
    const k = Input.kindOf(device || "kb1");
    this.tab = Math.max(0, this.TABS.findIndex(t => t.kind === k));
    this.escPrev = Input.keyHeld("Escape");
  },
  close() { this.active = false; if (this.capturing) Input.captureStop(); this.capturing = null; },
  say(m) { this.msg = m; this.msgT = 2.5; },

  // `devs`: the devices that may drive the page (everyone in the lobby, the players when paused).
  update(dt, devs) {
    this.t += dt; this.msgT = Math.max(0, this.msgT - dt);
    const esc = Input.keyHeld("Escape"), escPressed = esc && !this.escPrev; this.escPrev = esc;
    const kind = this.TABS[this.tab].kind;
    if (this.capturing) {
      const r = Input.captured();
      if (r === null) return;
      const act = this.capturing.action;
      Input.captureStop(); this.capturing = null;
      if ((kind === "pad" && r === 1) || (kind !== "pad" && r === "Escape")) { this.say("Cancelled"); return; }
      const res = Input.setBinding(kind, act, r);
      Sound.play("tick");
      this.say(res.swapped ? Input.name(kind, r) + " was " + Input.LABELS[res.swapped] + ": swapped" : Input.LABELS[act] + " = " + Input.name(kind, r));
      return;
    }
    if (escPressed) { this.close(); return; }
    for (const t of Touch.takeTaps()) { this.tap(t); if (!this.active) return; }
    const rows = this.rows();
    if (!rows.length) {                                         // Touch tab: nothing to pick, only switch tabs or leave
      for (const dev of devs) {
        const i = Input.get(dev);
        if (!i) continue;
        if (i.leftPressed || i.rightPressed) { this.tab = (this.tab + (i.rightPressed ? 1 : this.TABS.length - 1)) % this.TABS.length; Sound.play("tick"); return; }
        if (i.skillPressed) { this.close(); return; }
      }
      return;
    }
    for (const dev of devs) {
      const i = Input.get(dev);
      if (!i) continue;
      if (i.upPressed) { this.sel = (this.sel + rows.length - 1) % rows.length; Sound.play("tick"); return; }
      if (i.downPressed) { this.sel = (this.sel + 1) % rows.length; Sound.play("tick"); return; }
      if (i.leftPressed || i.rightPressed) { this.tab = (this.tab + (i.rightPressed ? 1 : this.TABS.length - 1)) % this.TABS.length; Sound.play("tick"); return; }
      if (i.skillPressed) { this.close(); return; }
      if (i.attackPressed) {
        if (kind === "data") this.transfer(rows[this.sel]);
        else if (rows[this.sel] === "reset") { Input.reset(kind); this.say(this.TABS[this.tab].name + " reset to defaults"); Sound.play("ready"); }
        else { this.capturing = { action: rows[this.sel] }; Input.captureStart(kind); }
        return;
      }
    }
  },

  // ---- Drawing ----
  panel(x, y, w, h, title) {
    ctx.fillStyle = "rgba(18,12,22,0.95)"; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "#ffd23f"; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    ctx.strokeStyle = "rgba(255,255,255,0.08)"; ctx.strokeRect(x + 2.5, y + 2.5, w - 5, h - 5);
    ctx.fillStyle = "#ffd23f"; ctx.fillRect(x, y, w, 12);
    text(title, x + w / 2, y + 9, "#120c16", 8);
  },

  draw() {
    ctx.fillStyle = "rgba(6,3,10,0.7)"; ctx.fillRect(0, 0, W, H);
    const x = 20, y = 14, w = 440, h = 244, kind = this.TABS[this.tab].kind, sel = this.rows()[this.sel];
    this.panel(x, y, w, h, "CONTROLS");
    // Tabs.
    this.TABS.forEach((t, i) => {
      const on = i === this.tab, tw = this.tabW(), tx = x + 8 + i * tw;
      ctx.fillStyle = on ? "#ffd23f" : "#2a2230"; ctx.fillRect(tx, y + 16, tw - 4, 12);
      text(t.name, tx + (tw - 4) / 2, y + 25, on ? "#120c16" : "#8c7d94", 7);
    });
    // A Close button for touch screens.
    if (Touch.available) { ctx.fillStyle = "#2a2230"; ctx.fillRect(x + w - 62, y + h - 18, 56, 14); text("Close", x + w - 34, y + h - 8, "#ffd23f", 7); }
    if (kind === "touch") { this.drawTouch(); if (this.msgT <= 0) text("Tap a tab to switch    Close: back", W / 2, y + h - 6, "#6b5d73", 6); return; }

    if (kind === "data") {
      this.DATA.forEach((d, i) => {
        const on = this.sel === i;
        if (on) { ctx.fillStyle = "rgba(255,210,63,0.14)"; ctx.fillRect(x + 12, y + d.y - 10, 180, 15); }
        text(d.label, x + 20, y + d.y, on ? "#ffd23f" : "#e8dcc8", 9, "left");
      });
      ["Export writes your high scores, settings, controls, recent hosts and saved run to one file.",
       "Import on another device: scores and hosts are added to what is there,",
       "settings and the saved run are replaced."].forEach((l, i) => text(l, W / 2, y + 130 + i * 12, "#8c7d94", 7));
      text(this.msgT > 0 ? this.msg : "Up/Down: choose    Left/Right: tab    Attack: do it    Back / Esc: close", W / 2, y + h - 6, this.msgT > 0 ? "#7bd66b" : "#6b5d73", 7);
      return;
    }
    // Action list.
    const lx = x + 12, bx = x + 92, ly0 = y + 42, LH = 12;
    let line = 0;
    const rowAt = () => ly0 + (line++) * LH;
    for (const a of Input.ACTIONS) {
      const ry = rowAt(), on = sel === a;
      if (on) { ctx.fillStyle = "rgba(255,210,63,0.14)"; ctx.fillRect(lx - 4, ry - 8, 176, 11); }
      text(Input.LABELS[a], lx, ry, on ? "#ffd23f" : "#e8dcc8", 7, "left");
      text(this.capturing && this.capturing.action === a ? "..." : Input.describe(kind, a), bx, ry, on ? "#ffd23f" : "#9fd6ff", 7, "left");
    }
    const alias = (label, of) => { const ry = rowAt(); text(label, lx, ry, "#6b5d73", 6, "left"); text("same as " + of, bx, ry, "#6b5d73", 6, "left"); };
    alias("Confirm", "Attack"); alias("Back", "Ability");
    if (kind === "pad") {
      let ry = rowAt(); text("Move", lx, ry, "#6b5d73", 6, "left"); text("Left stick (fixed)", bx, ry, "#6b5d73", 6, "left");
      ry = rowAt(); text("Aim", lx, ry, "#6b5d73", 6, "left"); text("Right stick (fixed)", bx, ry, "#6b5d73", 6, "left");
    }
    const ry = rowAt() + 2, on = sel === "reset";
    if (on) { ctx.fillStyle = "rgba(255,210,63,0.14)"; ctx.fillRect(lx - 4, ry - 8, 176, 11); }
    text("Reset " + this.TABS[this.tab].name + " to defaults", lx, ry, on ? "#ffd23f" : "#e8dcc8", 7, "left");
    this.drawPower(lx, y + 201);

    // Right side: gamepad diagram, or a few notes for keyboards.
    if (kind === "pad") this.drawPad(sel);
    else {
      const nx = x + 224;
      text(this.TABS[this.tab].name, nx + 100, y + 56, "#e8dcc8", 8);
      ["Pick an action, press Attack,", "then press the new key.", "Esc cancels.", "", "If the key is already used,", "the two actions swap.", "", "M mutes the sound (fixed)."]
        .forEach((l, i) => text(l, nx + 100, y + 76 + i * 12, "#8c7d94", 6));
    }

    // Footer: message or hints.
    if (this.msgT > 0) text(this.msg, W / 2, y + h - 6, "#7bd66b", 7);
    else text("Up/Down: action    Left/Right: device    Attack: change    Back / Esc: close", W / 2, y + h - 6, "#6b5d73", 6);

    if (this.capturing) {
      ctx.fillStyle = "rgba(6,3,10,0.8)"; ctx.fillRect(W / 2 - 110, H / 2 - 28, 220, 56);
      ctx.strokeStyle = "#ffd23f"; ctx.strokeRect(W / 2 - 109.5, H / 2 - 27.5, 219, 55);
      text(Input.LABELS[this.capturing.action], W / 2, H / 2 - 12, "#ffd23f", 8);
      const pad = kind === "pad";
      text(pad ? "Press a button..." : "Press a key...", W / 2, H / 2 + 4, "#e8dcc8", 9);
      text(pad ? "B cancels" : "Esc cancels", W / 2, H / 2 + 18, "#8c7d94", 6);
    }
  },

  // Power attacks: how to charge them, and what each class does (all keyboards, controllers and touch).
  drawPower(lx, y) {
    text("Power attack: hold Attack, release when the bar is full", lx, y, "#ffd23f", 6, "left");
    [["warrior", "Knight: Whirlwind, free"], ["ranger", "Elf: Fire Arrow, 1 arrow"], ["mage", "Wizard: Lightning Storm, 20 mana"],
     ["berserker", "Dwarf: Ground Slam, free"], ["beast", "Lizard: Triple Chomp, instant at full Fury"]].forEach(([c, label], i) => {
      const x = lx + Math.floor(i / 3) * 200, row = y + (i % 3) * 9;       // two columns
      Power.drawIcon(ctx, c, x, row + 3, true);
      text(label, x + 12, row + 9, "#e8dcc8", 6, "left");
    });
  },

  // The touch layout (js/touch.js): what is on the screen of a phone and what each part does.
  drawTouch() {
    const x = 20, y = 14, lx = x + 12;
    [["Move", "Left thumb: a joystick appears"], ["Attack", "Tap: attack.  Hold: charge a power attack"], ["Ability", "Button; the ring fills when ready"],
     ["Reload", "Rangers only"], ["Pause", "Small button, top right"], ["Fullscreen", "Button next to it (if supported)"]]
      .forEach(([a, d], i) => { text(a, lx, y + 50 + i * 20, "#e8dcc8", 7, "left"); text(d, lx, y + 59 + i * 20, "#9fd6ff", 6, "left"); });
    this.drawPower(lx, y + 162);
    text("Menus: tap panels, arrows and buttons", lx, y + 206, "#8c7d94", 6, "left");
    text("The controls hide when a keyboard or", lx, y + 214, "#6b5d73", 6, "left");
    text("controller is used.  Not rebindable.", lx, y + 222, "#6b5d73", 6, "left");
    // A phone in landscape.
    const px = x + 226, py = y + 48, pw = 200, ph = 110;
    ctx.fillStyle = "#1c1424"; ctx.fillRect(px, py, pw, ph); ctx.strokeStyle = "#8c7d94"; ctx.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);
    ctx.fillStyle = "rgba(255,210,63,0.12)"; ctx.fillRect(px + 4, py + 4, pw / 2 - 6, ph - 8);
    const k = pw / 800, L = Touch.layout(800, 800 * ph / pw), sc = b => ({ x: b.x * k, y: b.y * k, r: b.r * k });   // a typical phone, scaled down
    const B = { attack: sc(L.attack), skill: sc(L.skill), start: sc(L.start), pause: sc(L.pause) }, disc = (cx, cy, r, col, a) => { ctx.fillStyle = a; ctx.beginPath(); ctx.arc(px + cx, py + cy, r, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = col; ctx.stroke(); };
    disc(36, 70, 20, "#ffd23f", "rgba(18,12,22,0.5)"); disc(36, 70, 8, "#ffd23f", "rgba(18,12,22,0.8)");
    text("MOVE", px + 36, py + 100, "#ffd23f", 6);
    disc(B.attack.x, B.attack.y, B.attack.r, "#ffd23f", "rgba(18,12,22,0.5)"); text("ATTACK", px + B.attack.x, py + B.attack.y + 2, "#e8dcc8", 6);
    disc(B.skill.x, B.skill.y, B.skill.r, "#ffd23f", "rgba(18,12,22,0.5)"); text("ABILITY", px + B.skill.x, py + B.skill.y + 2, "#e8dcc8", 5);
    disc(B.start.x, B.start.y, B.start.r, "#9fd6ff", "rgba(18,12,22,0.5)"); text("RELOAD", px + B.start.x, py + B.start.y + 2, "#e8dcc8", 5);
    disc(B.pause.x, B.pause.y, Math.max(5, B.pause.r), "#ffd23f", "rgba(18,12,22,0.5)"); text("II", px + B.pause.x, py + B.pause.y + 2, "#e8dcc8", 6);
  },

  // A generic gamepad, drawn in code: sticks, D-pad, colored face buttons, bumpers, triggers, Select / Menu.
  // Each control has a leader line to a label showing what it does now; the selected action is highlighted.
  drawPad(sel) {
    const B = Input.bindings.pad, hi = sel && sel !== "reset" ? B[sel] : [];
    const acts = btn => Input.ACTIONS.filter(a => B[a].includes(btn)).map(a => Input.LABELS[a].replace("Move ", ""));
    const ox = 340, oy = 108;                                   // diagram center
    const P = (dx, dy) => [ox + dx, oy + dy];
    const body = () => {
      ctx.fillStyle = "#3a3042"; ctx.strokeStyle = "#6b5d73"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(ox - 40, oy - 22); ctx.lineTo(ox + 40, oy - 22);
      ctx.quadraticCurveTo(ox + 56, oy - 18, ox + 54, oy + 8); ctx.quadraticCurveTo(ox + 52, oy + 40, ox + 38, oy + 40);
      ctx.quadraticCurveTo(ox + 28, oy + 40, ox + 22, oy + 22); ctx.lineTo(ox - 22, oy + 22);
      ctx.quadraticCurveTo(ox - 28, oy + 40, ox - 38, oy + 40); ctx.quadraticCurveTo(ox - 52, oy + 40, ox - 54, oy + 8);
      ctx.quadraticCurveTo(ox - 56, oy - 18, ox - 40, oy - 22); ctx.closePath(); ctx.fill(); ctx.stroke();
    };
    body();
    // Controls: btn (button number or null for the fixed sticks), shape, anchor, label side and y.
    const face = (btn, dx, dy, color, name) => ({ btn, name, kind: "dot", dx, dy, color });
    const items = [
      { btn: 6, name: "LT", kind: "rect", dx: -36, dy: -30, w: 20, h: 7, side: -1, ly: -44 },
      { btn: 4, name: "LB", kind: "rect", dx: -36, dy: -22, w: 24, h: 5, side: -1, ly: -30 },
      { btn: 7, name: "RT", kind: "rect", dx: 16, dy: -30, w: 20, h: 7, side: 1, ly: -44 },
      { btn: 5, name: "RB", kind: "rect", dx: 12, dy: -22, w: 24, h: 5, side: 1, ly: -30 },
      { btn: null, name: "L-stick", fixed: "Move", kind: "stick", dx: -28, dy: -6, side: -1, ly: -14 },
      { btn: null, name: "R-stick", fixed: "Aim", kind: "stick", dx: 14, dy: 20, side: 1, ly: 38 },
      { btn: 8, name: "Select", kind: "rect", dx: -10, dy: -8, w: 8, h: 4, side: -1, ly: 4 },
      { btn: 9, name: "Menu", kind: "rect", dx: 2, dy: -8, w: 8, h: 4, side: 1, ly: -4 },
      face(3, 28, -14, "#e8c13f", "Y"), face(0, 28, 6, "#4fc16a", "A"), face(2, 18, -4, "#4f86e0", "X"), face(1, 38, -4, "#e05050", "B")
    ];
    const lines = [];
    for (const it of items) {
      const [cx, cy] = P(it.dx + (it.w ? it.w / 2 : 0), it.dy + (it.h ? it.h / 2 : 0));
      const on = it.btn !== null && hi.includes(it.btn), list = it.btn === null ? [it.fixed] : acts(it.btn);
      ctx.fillStyle = on ? "#ffd23f" : it.color || (it.kind === "stick" ? "#241c2b" : "#55485e");
      ctx.strokeStyle = on ? "#fff3b0" : "#8c7d94";
      if (it.kind === "rect") { ctx.fillRect(ox + it.dx, oy + it.dy, it.w, it.h); }
      else if (it.kind === "stick") { ctx.beginPath(); ctx.arc(cx, cy, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
      else { ctx.beginPath(); ctx.arc(cx, cy, 4.5, 0, Math.PI * 2); ctx.fill(); if (on) ctx.stroke(); }
      if (it.kind === "dot") text(it.name, cx, cy + 2, on ? "#120c16" : "#120c16", 5);
      const lx = ox + it.side * 62, ly = oy + it.ly;
      ctx.strokeStyle = on ? "#ffd23f" : "rgba(140,125,148,0.55)";
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(lx - it.side * 2, ly - 2); ctx.stroke();
      lines.push({ txt: it.name + ": " + (list.length ? list.join("/") : "-"), x: lx, y: ly, side: it.side, on });
    }
    // D-pad: a cross; one label showing what the four directions do.
    const dx0 = ox - 20, dy0 = oy + 16, dp = [[12, 0, -1], [13, 0, 1], [14, -1, 0], [15, 1, 0]];
    ctx.fillStyle = "#55485e"; ctx.fillRect(dx0 - 3, dy0 - 9, 6, 18); ctx.fillRect(dx0 - 9, dy0 - 3, 18, 6);
    for (const [b, ax, ay] of dp) if (hi.includes(b)) { ctx.fillStyle = "#ffd23f"; ctx.fillRect(dx0 - 2 + ax * 6, dy0 - 2 + ay * 6, 4, 4); }
    const dpAct = dp.map(([b]) => acts(b)[0] || "-"), stock = dpAct.join() === "Up,Down,Left,Right";
    const dpOn = dp.some(([b]) => hi.includes(b));
    ctx.strokeStyle = dpOn ? "#ffd23f" : "rgba(140,125,148,0.55)"; ctx.beginPath(); ctx.moveTo(dx0, dy0); ctx.lineTo(ox - 64, oy + 30); ctx.stroke();
    lines.push({ txt: "D-pad: " + (stock ? "Move" : dpAct.join("/")), x: ox - 62, y: oy + 30, side: -1, on: dpOn });
    for (const l of lines) text(l.txt.slice(0, l.side < 0 ? 22 : 16), l.x, l.y, l.on ? "#ffd23f" : "#c9bfd0", 6, l.side < 0 ? "right" : "left");
    text("Sticks are fixed", ox, oy + 62, "#6b5d73", 6);
    text("One layout for all controllers", ox, oy + 72, "#6b5d73", 6);
  }
};
