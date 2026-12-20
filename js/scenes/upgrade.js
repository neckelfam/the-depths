// Weapon upgrade screen: after every 5th level, before the shop. Every player picks, all at once, one
// strength (more damage or cheaper) and a style (area or focused) for their power attack.
const Upgrade = {
  // Rows of a panel: where each starts and how tall it is (px from the panel's top), for drawing and taps.
  ROWS: [{ key: "dmg", y: 40, h: 17 }, { key: "cheap", y: 58, h: 17 }, { key: "area", y: 91, h: 24 }, { key: "focus", y: 117, h: 24 }, { key: "done", y: 150, h: 18 }],
  LOCK: 0.6,        // seconds before input counts, so a player still mashing attack picks nothing by accident

  // Test shortcut: ?upgrades=1 shows the screen after every level.
  due(level) {
    const every = typeof location !== "undefined" && /[?&]upgrades=1/.test(location.search || "") ? 1 : GameData.upgrade.every;
    return level % every === 0;
  },

  open(d) {
    d.upgrade = { wait: this.LOCK, sel: d.heroes.map(() => 0), ready: d.heroes.map(() => false),
                  pick: d.heroes.map(h => ({ strength: null, style: h.up.style })) };
  },

  cheapLabel(h) {
    const G = GameData.upgrade;
    if (h.p.cls === "mage") return "-" + Math.round(G.manaSave * 100) + "% mana cost";
    if (h.p.cls === "ranger") return h.up.cheap ? "Arrows already free" : "Costs no arrows";
    return "Charges " + Math.round(G.chargeFaster * 100) + "% faster";
  },
  items(h) {
    const S = GameData.upgrade.styles[h.p.cls];
    return [
      { key: "dmg", label: "+" + Math.round(GameData.upgrade.damage * 100) + "% damage" },
      { key: "cheap", label: this.cheapLabel(h), disabled: h.p.cls === "ranger" && h.up.cheap > 0 },
      { key: "area", label: S.area.name, desc: S.area.desc },
      { key: "focus", label: S.focus.name, desc: S.focus.desc },
      { key: "done", label: "Done" }
    ];
  },

  choose(h, i, u, key) {
    const it = this.items(h).find(o => o.key === key), pick = u.pick[i];
    if (key === "done") {
      if (pick.strength && pick.style) { u.ready[i] = true; Sound.play("ready"); } else Sound.play("deny");
    } else if (it.disabled) Sound.play("deny");
    else {
      if (key === "dmg" || key === "cheap") pick.strength = key; else pick.style = key;
      u.sel[i] = this.ROWS.findIndex(r => r.key === key);
      Sound.play("buy");
    }
  },

  layout(d) { const pw = 112, gap = 6, n = d.heroes.length, x0 = (W - (pw * n + gap * (n - 1))) / 2; return { pw, x0, gap, y: 46, h: 196 }; },

  update(d, dt) {
    const u = d.upgrade, L = this.layout(d), taps = Touch.takeTaps();
    if (u.wait > 0) { u.wait = Math.max(0, u.wait - dt); return; }
    for (const t of taps) {
      const i = d.heroes.findIndex(h => h.p.device === (t.device || "touch"));
      if (i < 0) continue;
      const x = L.x0 + i * (L.pw + L.gap);
      if (t.x < x || t.x > x + L.pw || t.y < L.y || t.y > L.y + L.h) continue;
      if (u.ready[i]) { if (t.y > L.y + 170) u.ready[i] = false; continue; }
      const row = this.ROWS.find(r => t.y >= L.y + r.y && t.y < L.y + r.y + r.h);
      if (row) this.choose(d.heroes[i], i, u, row.key);
    }
    d.heroes.forEach((h, i) => {
      const inp = Input.get(h.p.device);
      if (!inp) return;
      if (u.ready[i]) { if (inp.skillPressed) u.ready[i] = false; return; }
      const n = this.ROWS.length;
      if (inp.upPressed) { u.sel[i] = (u.sel[i] + n - 1) % n; Sound.play("tick"); }
      if (inp.downPressed) { u.sel[i] = (u.sel[i] + 1) % n; Sound.play("tick"); }
      if (inp.attackPressed) this.choose(h, i, u, this.ROWS[u.sel[i]].key);
    });
    // A player whose controller is unplugged doesn't hold up the party: they get damage and keep their style.
    if (u.ready.every((r, i) => r || !Input.get(d.heroes[i].p.device))) this.finish(d);
  },

  finish(d) {
    d.heroes.forEach((h, i) => {
      const pick = d.upgrade.pick[i];
      h.up[pick.strength || "dmg"]++;
      h.up.style = pick.style || "area";
    });
    d.upgrade = null;
    Shop.open(d);
  },

  draw(d) {
    const u = d.upgrade, L = this.layout(d);
    ctx.fillStyle = "rgba(12,8,16,0.92)"; ctx.fillRect(0, 0, W, H);
    text("Weapon upgrade!", W / 2, 22, "#ffd23f", 14);
    text("Pick one strength and one style for your power attack", W / 2, 36, "#8c7d94", 7);
    d.heroes.forEach((h, i) => {
      const x = L.x0 + i * (L.pw + L.gap), y = L.y, cx = x + L.pw / 2, col = GameData.playerColors[h.slot], pick = u.pick[i];
      ctx.strokeStyle = col; ctx.strokeRect(x + 0.5, y + 0.5, L.pw - 1, L.h - 1);
      text("P" + (h.slot + 1) + "  " + h.cls.name, cx, y + 13, col, 8);
      const w = Power.weapon(h, 1);                                   // the weapon this upgrade brings
      if (w.sprite) Sprites.draw(ctx, w.sprite, x + 14, y + 40, { rot: 0.5, ay: 0.85, outline: w.outline });
      else Power.drawIcon(ctx, h.p.cls, Math.round(x + 10), y + 22, true);
      text("Lv " + (Power.level(h) + 1), x + L.pw - 16, y + 27, "#e8dcc8", 7);
      text("STRENGTH", cx, y + 37, "#6b5d73", 6);
      text("STYLE", cx, y + 87, "#6b5d73", 6);
      this.items(h).forEach((it, k) => {
        const r = this.ROWS[k], top = y + r.y, chosen = pick.strength === it.key || pick.style === it.key;
        if (chosen) { ctx.fillStyle = "rgba(255,210,63,0.18)"; ctx.fillRect(x + 4, top, L.pw - 8, r.h - 1); ctx.strokeStyle = "#ffd23f"; ctx.strokeRect(x + 4.5, top + 0.5, L.pw - 9, r.h - 2); }
        if (u.sel[i] === k && !u.ready[i]) { ctx.strokeStyle = col; ctx.strokeRect(x + 2.5, top - 0.5, L.pw - 5, r.h); }
        const dim = it.disabled || (it.key === "done" && !(pick.strength && pick.style));
        text(it.label, cx, top + 11, dim ? "#6b5d73" : chosen ? "#ffd23f" : "#e8dcc8", it.key === "done" ? 8 : 7);
        if (it.desc) text(it.desc, cx, top + 20, "#8c7d94", 6);
      });
      if (u.ready[i]) text("Ready", cx, y + 186, col, 9);
    });
    text(Touch.available ? "Tap your choices, then Done" : "Up/down, attack to choose, then Done (ability: undo)", W / 2, H - 10, "#8c7d94", 7);
  }
};
