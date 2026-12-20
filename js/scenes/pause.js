// Pause menu: an overlay on the dungeon. While Pause.active, Dungeon.update returns early,
// so enemies, projectiles, timers and cooldowns freeze; main.js also freezes the music fade.
// Any joined player can pause (Esc / P / Menu button), navigate (up/down + attack), and
// go back (ability button or the pause button again).
// Auto-pauses when the tab loses focus, or a controller in use disconnects.
const Pause = {
  active: false, screen: "menu", sel: 0, reason: null, auto: false, t: 0, confirmSel: 0,

  reset() { Controls.close(); if (this.active) Sound.pause(false); this.active = false; this.reason = null; this.auto = false; },

  items() { return ["Resume", "Controls", "Sound: " + (Sound.isMuted() ? "Off" : "On"), Perf.label(), "Quit to lobby"]; },
  QUIT: 4,

  devices() { return Game.players.map(p => p.device); },
  missing() { return this.devices().filter(d => d.startsWith("pad") && !Input.get(d)); },

  open(reason) {
    this.active = true; this.screen = "menu"; this.sel = 0; this.confirmSel = 0; this.reason = reason || null; this.t = 0;
    Sound.pause(true);
  },
  close() { this.active = false; this.reason = null; Controls.close(); Sound.pause(false); },

  // Called first thing in Dungeon.update. Returns true when the game must not advance.
  update(d) {
    const devs = this.devices();
    if (!this.active) {
      const auto = this.auto; this.auto = false;
      // (In the shop a missing controller never holds up the party, so it doesn't pause there.)
      if (!d.shop && !d.upgrade && this.missing().length) this.open("disconnect");
      else if (auto || devs.some(dev => { const i = Input.get(dev); return i && i.pausePressed; })) this.open(null);
      else return false;
      return true;
    }
    this.t += 1 / 60;
    const present = devs.filter(dev => Input.get(dev));
    if (Controls.active) { Controls.update(1 / 60, present.filter(dev => !Input.isRemote(dev))); return true; }   // rebinding page is open
    for (const t of Touch.takeTaps()) this.tap(t);
    if (!this.active || Controls.active) return true;
    const gone = this.missing().length > 0;
    if (this.reason === "disconnect" && !gone) {
      // Everybody is back: press A to continue.
      if (present.some(dev => Input.get(dev).attackPressed)) { Sound.play("ready"); this.close(); }
      return true;
    }
    // First player with an input this frame drives the menu.
    for (const dev of present) {
      const i = Input.get(dev);
      const back = i.skillPressed || i.pausePressed, ok = i.attackPressed, dy = (i.downPressed ? 1 : 0) - (i.upPressed ? 1 : 0);
      if (this.screen === "menu") {
        if (dy) { const n = this.items().length; this.sel = (this.sel + dy + n) % n; Sound.play("tick"); return true; }
        if (back) { if (gone) Sound.play("deny"); else { this.close(); } return true; }
        if (ok) { this.actor = dev; this.choose(); return true; }
      } else if (this.screen === "confirm") {
        if (dy || i.leftPressed || i.rightPressed) { this.confirmSel ^= 1; Sound.play("tick"); return true; }
        if (back) { this.screen = "menu"; return true; }
        if (ok) {
          if (this.confirmSel === 1) this.quit(dev); else this.screen = "menu";
          return true;
        }
      }
    }
    return true;
  },

  // Taps (phones): tap a menu item. Tapping outside the panel goes back (resume / cancel).
  tap(t) {
    const w = 200, h = 150, x = (W - w) / 2, y = 55, by = y + 26;
    this.actor = t.device || "touch";
    if (this.screen === "confirm") {
      for (let i = 0; i < 2; i++) if (t.x >= x + 8 && t.x <= x + w - 8 && t.y >= by + 41 + i * 18 && t.y <= by + 57 + i * 18) {
        this.confirmSel = i; if (i === 1) this.quit(this.actor); else this.screen = "menu"; return;
      }
      if (t.x < x || t.x > x + w || t.y < y || t.y > y + h) this.screen = "menu";
      return;
    }
    const n = this.items().length;
    for (let i = 0; i < n; i++) if (t.x >= x + 8 && t.x <= x + w - 8 && t.y >= by - 9 + i * 20 && t.y <= by + 7 + i * 20) { this.sel = i; this.choose(); return; }
    if ((t.x < x || t.x > x + w || t.y < y || t.y > y + h) && !this.missing().length) { Sound.play("tick"); this.close(); }
  },

  // A network player who quits only leaves; anyone playing on the host ends the run.
  quit(device) {
    if (Input.isRemote(device)) { this.screen = "menu"; NetHost.dismiss(device); return; }
    this.close(); setScene(Lobby);
  },

  choose() {
    // Controls, sound and detail are settings of the host's own screen.
    if (Input.isRemote(this.actor) && this.sel > 0 && this.sel < this.QUIT) { Sound.play("deny"); return; }
    if (this.sel === 0) {
      // Can't resume while a controller is missing; the other players can still quit.
      if (this.missing().length) Sound.play("deny"); else { Sound.play("ready"); this.close(); }
    } else if (this.sel === 1) { Controls.open(this.actor); Sound.play("tick"); }
    else if (this.sel === 2) { Sound.toggleMute(); Sound.play("tick"); }
    else if (this.sel === 3) { Perf.cycle(); Sound.play("tick"); }   // Detail: Auto / Low / High
    else { this.screen = "confirm"; this.confirmSel = 0; Sound.play("tick"); }
  },

  panel(x, y, w, h, title) {
    ctx.fillStyle = "rgba(18,12,22,0.92)"; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "#ffd23f"; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    ctx.strokeStyle = "rgba(255,255,255,0.08)"; ctx.strokeRect(x + 2.5, y + 2.5, w - 5, h - 5);
    ctx.fillStyle = "#ffd23f"; ctx.fillRect(x, y, w, 12);
    text(title, x + w / 2, y + 9, "#120c16", 8);
  },

  draw() {
    ctx.fillStyle = "rgba(6,3,10,0.65)"; ctx.fillRect(0, 0, W, H);
    if (Controls.active) return Controls.draw();
    const w = 200, h = 150, x = (W - w) / 2, y = 55;
    this.panel(x, y, w, h, "PAUSED");
    let by = y + 26;
    if (this.reason === "disconnect" && this.missing().length) {
      text("Controller disconnected — reconnect and press A", W / 2, y - 6, "#ff5a4e", 7);
    } else if (this.reason === "disconnect") {
      text("Controller back — press A to continue", W / 2, y - 6, "#7bd66b", 7);
    }
    if (this.screen === "confirm") {
      text("Quit to lobby?", W / 2, by + 8, "#e8dcc8", 9);
      text(Dungeon.keepRun ? "You can continue from the start of this level." : "The run is lost.", W / 2, by + 22, "#8c7d94", 7);
      ["No", "Yes"].forEach((l, i) => {
        const on = i === this.confirmSel;
        text((on ? "▶ " : "  ") + l, W / 2, by + 50 + i * 18, on ? "#ffd23f" : "#e8dcc8", 9);
      });
      text("Up/Down + attack    Back: cancel", W / 2, y + h - 8, "#6b5d73", 6);
      return;
    }
    this.items().forEach((l, i) => {
      const on = i === this.sel, dim = i === 0 && this.missing().length;
      if (on) { ctx.fillStyle = "rgba(255,210,63,0.12)"; ctx.fillRect(x + 8, by - 9 + i * 20, w - 16, 16); }
      text((on ? "▶ " : "  ") + l, W / 2, by + i * 20, dim ? "#6b5d73" : on ? "#ffd23f" : "#e8dcc8", 9);
    });
    text("Up/Down + attack    Back / " + Input.describe("kb1", "pause") + " / " + Input.describe("pad", "pause") + ": resume", W / 2, y + h - 8, "#6b5d73", 6);
  }
};

// Losing focus pauses (checked by Pause.update during the dungeon).
if (typeof addEventListener !== "undefined") addEventListener("blur", () => { Pause.auto = true; });
if (typeof document !== "undefined" && document.addEventListener)
  document.addEventListener("visibilitychange", () => { if (document.hidden) Pause.auto = true; });
