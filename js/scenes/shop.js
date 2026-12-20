// Shop between levels. Drawn over the dungeon while Dungeon.shop is set.
const Shop = {
  RES_NAMES: { armor: "Armor +1", mana: "Max mana +10", ammo: "Quiver +2 arrows", fury: "Faster Fury gain" },

  open(d) {
    d.shop = { sel: d.heroes.map(() => 0), ready: d.heroes.map(() => false) };
  },

  items(h) {
    const P = GameData.shop, price = k => P[k].base + P[k].step * h.bought[k];
    const C = P.cast, cast = h.cls.resource !== "mana" ? [] :
      [{ key: "cast", label: "Faster casting", cost: price("cast"), disabled: h.bought.cast >= C.max, off: "Max" }];
    return [
      { key: "health", label: "Max health +1 heart", cost: price("health") },
      { key: "resource", label: this.RES_NAMES[h.cls.resource], cost: price("resource") },
      ...cast,
      { key: "heal", label: "Refill health", cost: price("heal"), disabled: h.hp >= h.maxHp && !h.dead },
      { key: "done", label: "Continue", cost: 0 }
    ];
  },

  buy(h, key) {
    if (key === "health") { h.maxHp += 2; h.hp += 2; }
    if (key === "resource") {
      const r = h.cls.resource;
      h.resMax += { armor: 1, mana: 10, ammo: 2, fury: 0 }[r];      // Fury: bought.resource speeds the gain (Hero.fed)
    }
    if (key === "heal") { h.stats.healed += h.maxHp - (h.dead ? 0 : h.hp); h.dead = false; h.hp = h.maxHp; }
    h.bought[key]++;
  },

  // Buy the selected item, or get ready ("Continue").
  activate(h, i, s) {
    const it = this.items(h)[s.sel[i]];
    if (it.key === "done") { s.ready[i] = true; Sound.play("ready"); }
    else if (!it.disabled && h.gold >= it.cost) { h.gold -= it.cost; this.buy(h, it.key); Sound.play("buy"); }
    else Sound.play("deny");
  },

  // Rows are closer together when there are five (the mage).
  step(items) { return items.length > 4 ? 26 : 30; },

  // Panel geometry (shared by drawing and taps): panel i, items at y + 50 + k * step.
  layout(d) { const pw = 112, gap = 6, n = d.heroes.length, x0 = (W - (pw * n + gap * (n - 1))) / 2; return { pw, x0, gap, y: 50 }; },

  update(d) {
    const s = d.shop;
    // Taps (phones): tap an item of your panel to buy it, tap Continue to get ready (tap Ready to undo).
    const L = this.layout(d);
    for (const t of Touch.takeTaps()) {
      const i = d.heroes.findIndex(h => h.p.device === (t.device || "touch"));
      if (i < 0) continue;
      const x = L.x0 + i * (L.pw + L.gap);
      if (t.x < x || t.x > x + L.pw || t.y < L.y || t.y > L.y + 190) continue;
      if (s.ready[i]) { if (t.y > L.y + 150) s.ready[i] = false; continue; }
      const items = this.items(d.heroes[i]), k = Math.floor((t.y - (L.y + 40)) / this.step(items));
      if (k >= 0 && k < items.length) { s.sel[i] = k; this.activate(d.heroes[i], i, s); }
    }
    d.heroes.forEach((h, i) => {
      const inp = Input.get(h.p.device);
      if (!inp) return;
      if (s.ready[i]) { if (inp.skillPressed) s.ready[i] = false; return; }
      const items = this.items(h);
      if (inp.upPressed) { s.sel[i] = (s.sel[i] + items.length - 1) % items.length; Sound.play("tick"); }
      if (inp.downPressed) { s.sel[i] = (s.sel[i] + 1) % items.length; Sound.play("tick"); }
      if (inp.attackPressed) this.activate(h, i, s);
    });
    // A player whose controller is unplugged doesn't hold up the party.
    if (s.ready.every((r, i) => r || !Input.get(d.heroes[i].p.device))) { d.shop = null; d.nextLevel(); }
  },

  draw(d) {
    const s = d.shop;
    ctx.fillStyle = "rgba(12,8,16,0.88)"; ctx.fillRect(0, 0, W, H);
    text("Level " + d.level + " cleared", W / 2, 24, "#ffd23f", 12);
    text("Spend your gold, then choose Continue", W / 2, 38, "#8c7d94", 7);
    const pw = 112, gap = 6, n = d.heroes.length, x0 = (W - (pw * n + gap * (n - 1))) / 2;
    d.heroes.forEach((h, i) => {
      const x = x0 + i * (pw + gap), y = 50, col = GameData.playerColors[h.slot];
      ctx.strokeStyle = col; ctx.strokeRect(x + 0.5, y + 0.5, pw - 1, 190);
      text("P" + (h.slot + 1) + "  " + h.cls.name, x + pw / 2, y + 14, col, 8);
      text(h.gold + " gold", x + pw / 2, y + 28, "#ffd23f", 8);
      const items = this.items(h), step = this.step(items);
      items.forEach((it, k) => {
        const iy = y + 50 + k * step, selected = s.sel[i] === k && !s.ready[i];
        const afford = it.key === "done" || (!it.disabled && h.gold >= it.cost);
        if (selected) { ctx.fillStyle = "rgba(255,255,255,0.08)"; ctx.fillRect(x + 4, iy - 10, pw - 8, step - 4); }
        text(it.label, x + pw / 2, iy, afford ? "#e8dcc8" : "#6b5d73", 7);
        if (it.key !== "done") text(it.disabled ? it.off || "Full" : it.cost + "g", x + pw / 2, iy + 10, afford ? "#ffd23f" : "#6b5d73", 7);
      });
      if (s.ready[i]) text("Ready", x + pw / 2, y + 180, col, 9);
    });
    text(Touch.available ? "Tap an item to buy it, Continue when done" : "Up/down to choose, attack to buy", W / 2, H - 8, "#8c7d94", 7);
  }
};
