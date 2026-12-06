// Logo: chunky cartoon title art in pixel-art style, drawn straight onto the game canvas so it
// sits on the same pixel grid as everything else. Each piece is drawn once at game resolution
// into a cached canvas, then posterized: hard 1-bit edges (no anti-aliasing), colors snapped to
// a small palette, hard offset shadow, stepped (banded) torch glow.
//
//   Logo.title(x, top, k, { t, alpha, scale, shimmer, glow, glowSize })
//        "THE DEPTHS" on an iron plaque with a wood-and-metal frame, ribbon underneath.
//   Logo.studio(x, top, k, { t, alpha, scale })    the NeckelFam Games card, same style.
//
// x, top: game pixels (480 x 272). k: size (1 = a 300 px wide plaque). t: seconds (torch flicker).
// alpha / scale: fade and scale-in. glow / glowSize: torch glow strength and size (default 1).
// shimmer: seconds; a pixel streak sweeps across the highlight band.
// Font: Lilita One (SIL OFL), loaded from fonts/ (see index.html), never from the internet.
const Logo = (() => {
  const FONT = '"Lilita One", "Arial Rounded MT Bold", "Trebuchet MS", sans-serif';
  const GOLD = "#ffd23f", ORANGE = "#ffb347", EMBER = "#c2410c", INK = "#2a1408";
  let cache = {};

  // The palette everything is snapped to: ink, gold -> ember, cream, wood, iron, stone.
  const PAL = ["#2a1408", "#3f1204", "#6a1f04", "#9a3209", "#a23508", "#c2410c", "#e8601f", "#ef6a26", "#f08a2a", "#ffb347",
    "#ffd23f", "#ffe27a", "#fff2b0", "#fff1d0", "#ffffff", "#8a5628", "#6b3f1d", "#5e381a", "#3a1f0e", "#9aa0ad", "#6a6f7c",
    "#4a4e5a", "#3a3d48", "#24262e", "#33293d", "#2b2233", "#231b2b", "#1d1622", "#161019", "#120d16"]
    .map(h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);

  const canvasOf = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
  const rng = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const vgrad = (g, y0, y1, stops) => { const gr = g.createLinearGradient(0, y0, 0, y1); stops.forEach(([o, c]) => gr.addColorStop(o, c)); return gr; };
  function rr(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }

  // Posterize: every pixel is either fully transparent or fully opaque (alpha >= 128), and its
  // color snaps to the nearest palette color (pal = true), so the result has hard pixel edges.
  function post(c, pal) {
    const g = c.getContext("2d"), id = g.getImageData && g.getImageData(0, 0, c.width, c.height);
    if (!id || !id.data) return c;
    const d = id.data, memo = {};
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) { d[i + 3] = 0; continue; }
      d[i + 3] = 255;
      if (!pal) continue;
      const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
      let best = memo[key];
      if (!best) {
        let bd = 1e9;
        for (const p of PAL) { const e = (p[0] - d[i]) ** 2 + (p[1] - d[i + 1]) ** 2 + (p[2] - d[i + 2]) ** 2; if (e < bd) { bd = e; best = p; } }
        memo[key] = best;
      }
      d[i] = best[0]; d[i + 1] = best[1]; d[i + 2] = best[2];
    }
    g.putImageData(id, 0, 0);
    return c;
  }
  // The same silhouette in translucent black: a hard drop shadow.
  function shadowOf(c) {
    const s = canvasOf(c.width, c.height), g = s.getContext("2d");
    g.drawImage(c, 0, 0); g.globalCompositeOperation = "source-in"; g.fillStyle = "rgba(0,0,0,0.42)"; g.fillRect(0, 0, s.width, s.height);
    return s;
  }

  // ---- Letters on a slight arch ----
  // Each letter sits on a circle of radius R (center below the word) and is rotated to match.
  function layout(g, str, size, R, spacing) {
    g.font = size + "px " + FONT;
    const chars = [...str], ws = chars.map(c => g.measureText(c).width || size * 0.6);
    const total = ws.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1);
    const capH = g.measureText("H").actualBoundingBoxAscent || size * 0.7;
    let s = -total / 2;
    return { size, capH, letters: chars.map((ch, i) => {
      const th = (s + ws[i] / 2) / R; s += ws[i] + spacing;
      return { ch, w: ws[i], th, x: R * Math.sin(th), y: R * (1 - Math.cos(th)) };
    }) };
  }
  function eachLetter(g, lay, by, fn) {
    for (const L of lay.letters) { g.save(); g.translate(L.x, by + L.y); g.rotate(L.th); g.font = lay.size + "px " + FONT; fn(L, lay); g.restore(); }
  }
  // Highlight shape across the upper half of a letter (in the letter's own frame).
  function glossPath(g, L, d) {
    const hw = L.w / 2 + 3, top = -d.capH - 3, mid = -d.capH * 0.52;
    g.beginPath(); g.moveTo(-hw, top); g.lineTo(hw, top); g.lineTo(hw, mid); g.quadraticCurveTo(0, mid + d.capH * 0.16, -hw, mid); g.closePath();
  }

  // Draws the words into three same-size layers: dark outline, gradient fill + gloss, and a mask
  // of the gloss band (for the shimmer). place(g) sets the du -> pixel transform. outline: du.
  function bakeWords(w, h, place, words, outline) {
    const A = canvasOf(w, h), B = canvasOf(w, h), M = canvasOf(w, h), H = canvasOf(w, h);
    const [ga, gb, gm, gh] = [A, B, M, H].map(c => c.getContext("2d"));
    for (const g of [ga, gb, gm, gh]) { place(g); g.textBaseline = "alphabetic"; g.lineJoin = "round"; g.lineCap = "round"; }
    for (const wd of words) {
      const lay = layout(ga, wd.str, wd.size, wd.R, wd.sp);
      ga.fillStyle = INK; ga.strokeStyle = INK; ga.lineWidth = 2 * outline;
      eachLetter(ga, lay, wd.by, L => { ga.strokeText(L.ch, -L.w / 2, 0); ga.fillText(L.ch, -L.w / 2, 0); });
      eachLetter(gb, lay, wd.by, (L, d) => { gb.fillStyle = vgrad(gb, -d.capH, 0, [[0, GOLD], [0.5, ORANGE], [1, EMBER]]); gb.fillText(L.ch, -L.w / 2, 0); });
      eachLetter(gm, lay, wd.by, L => { gm.fillStyle = "#fff"; gm.fillText(L.ch, -L.w / 2, 0); });
      eachLetter(gh, lay, wd.by, (L, d) => { glossPath(gh, L, d); gh.fillStyle = "#fff"; gh.fill(); });
      gb.globalCompositeOperation = "source-atop";          // glossy band: only where the fill is
      eachLetter(gb, lay, wd.by, (L, d) => { glossPath(gb, L, d); gb.fillStyle = vgrad(gb, -d.capH, -d.capH * 0.4, [[0, "rgba(255,255,255,0.75)"], [1, "rgba(255,255,255,0.2)"]]); gb.fill(); });
      gb.globalCompositeOperation = "source-over";
    }
    gm.setTransform(1, 0, 0, 1, 0, 0); gm.globalCompositeOperation = "destination-in"; gm.drawImage(H, 0, 0);
    return { A: post(A, false), B: post(B, true), M: post(M, false) };
  }

  // ---- Plaque: wood frame, iron rim, dark stone face, steel corner plates, gold rivets ----
  function paintPlaque(g, w, h) {
    const x0 = -w / 2, r = 18, rnd = rng(7);
    rr(g, x0, 0, w, h, r); g.fillStyle = vgrad(g, 0, h, [[0, "#8a5628"], [0.5, "#5e381a"], [1, "#3a1f0e"]]); g.fill();
    g.save(); rr(g, x0, 0, w, h, r); g.clip();                       // wood grain
    for (let i = 0; i < 50; i++) { g.fillStyle = rnd() < 0.5 ? "rgba(0,0,0,0.2)" : "rgba(255,205,140,0.12)"; g.fillRect(x0 + rnd() * w, rnd() * h, 30 + rnd() * 90, 1.5); }
    g.restore();
    g.lineWidth = 3; g.strokeStyle = INK; rr(g, x0, 0, w, h, r); g.stroke();
    rr(g, x0 + 11, 11, w - 22, h - 22, 10);                          // iron rim
    g.fillStyle = vgrad(g, 11, h - 11, [[0, "#6a6f7c"], [0.5, "#3a3d48"], [1, "#24262e"]]); g.fill(); g.lineWidth = 2; g.stroke();
    const fx = x0 + 17, fy = 17, fw = w - 34, fh = h - 34;           // stone face
    rr(g, fx, fy, fw, fh, 6); g.fillStyle = vgrad(g, fy, fy + fh, [[0, "#2b2233"], [1, "#161019"]]); g.fill();
    g.save(); rr(g, fx, fy, fw, fh, 6); g.clip();
    for (let i = 0; i < 170; i++) { g.fillStyle = rnd() < 0.5 ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.3)"; const s = 1 + rnd() * 3; g.fillRect(fx + rnd() * fw, fy + rnd() * fh, s, s); }
    for (const [cx, cy, dx, dy] of [[-96, 30, 14, 20], [88, 88, -16, 18]]) {      // cracks
      g.strokeStyle = "rgba(0,0,0,0.45)"; g.lineWidth = 1.6; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + dx, cy + dy * 0.5); g.lineTo(cx + dx * 0.6, cy + dy); g.stroke();
    }
    g.restore();
    g.lineWidth = 2; g.strokeStyle = INK; rr(g, fx, fy, fw, fh, 6); g.stroke();
    const rivet = (cx, cy, rad) => {
      g.beginPath(); g.arc(cx, cy, rad, 0, Math.PI * 2); g.fillStyle = GOLD; g.fill(); g.lineWidth = 1.6; g.strokeStyle = INK; g.stroke();
      g.fillStyle = "rgba(255,255,255,0.8)"; g.fillRect(cx - rad * 0.45, cy - rad * 0.5, rad * 0.5, rad * 0.4);
    };
    for (const sx of [-1, 1]) {                                      // steel corner plates (top; the ribbon hides the bottom)
      const cx = sx * (w / 2 - 14), cy = 14;
      rr(g, cx - 12, cy - 12, 24, 24, 5); g.fillStyle = vgrad(g, cy - 12, cy + 12, [[0, "#9aa0ad"], [1, "#4a4e5a"]]); g.fill(); g.lineWidth = 2; g.strokeStyle = INK; g.stroke();
      rivet(cx, cy, 3.6);
    }
    for (const mx of [-70, 0, 70]) rivet(mx, 5.5, 2.4);
  }

  // ---- Ribbon banner: ember panel, folded darker tails with a V notch ----
  function paintRibbon(g, label, size, cy, minW, h, small) {
    g.font = size + "px " + FONT; g.textAlign = "center"; g.textBaseline = "alphabetic";
    const pw = Math.max(minW, (g.measureText(label).width || size * label.length * 0.5) + 44);
    const y0 = cy - h / 2, tail = 34, drop = 10;
    for (const sg of [-1, 1]) {
      const xi = sg * (pw / 2 - 6), xo = sg * (pw / 2 + tail), ya = y0 + drop, yb = ya + h;
      g.beginPath(); g.moveTo(xi, ya); g.lineTo(xo, ya); g.lineTo(xo - sg * 14, ya + h / 2); g.lineTo(xo, yb); g.lineTo(xi, yb); g.closePath();
      g.fillStyle = vgrad(g, ya, yb, [[0, "#9a3209"], [1, "#6a1f04"]]); g.fill(); g.lineWidth = 2.4; g.strokeStyle = INK; g.stroke();
      g.beginPath(); g.moveTo(sg * (pw / 2 - 6), y0 + h); g.lineTo(sg * (pw / 2), y0 + h); g.lineTo(sg * (pw / 2 - 6), y0 + h + drop); g.closePath();
      g.fillStyle = "#3f1204"; g.fill(); g.stroke();                  // the fold
    }
    rr(g, -pw / 2, y0, pw, h, 4); g.fillStyle = vgrad(g, y0, y0 + h, [[0, "#ef6a26"], [0.5, "#c2410c"], [1, "#a23508"]]); g.fill();
    g.lineWidth = 2.6; g.strokeStyle = INK; g.stroke();
    g.fillStyle = "rgba(255,225,160,0.6)"; g.fillRect(-pw / 2 + 4, y0 + 3, pw - 8, 2.4);
    g.fillStyle = "#fff1d0"; g.strokeStyle = INK; g.lineJoin = "round"; g.lineWidth = 4;
    const by = cy + size * 0.35;
    if (!small) g.strokeText(label, 0, by);                          // small sizes: no outline, it would eat the letters
    g.fillText(label, 0, by);
  }

  // ---- Baked blocks ----
  // spec: { bw, bh, padY, mid, glowR, words, plaque: [w, h] | null, ribbon: [label, size, cy, minW, h] }
  function bake(name, k, spec) {
    const key = name + "|" + k;
    if (cache[key]) return cache[key];
    const w = 2 * Math.ceil(spec.bw * k / 2), h = Math.ceil(spec.bh * k), padPx = Math.round(spec.padY * k);
    const place = g => { g.setTransform(1, 0, 0, 1, 0, 0); g.translate(w / 2, padPx); g.scale(k, k); };
    const layer = paint => { const c = canvasOf(w, h), g = c.getContext("2d"); place(g); if (paint) paint(g); return c; };
    const px = k < 0.5 ? 1.5 : 2;                                    // outline: 1.5 - 2 game pixels
    const { A, B, M } = bakeWords(w, h, place, spec.words, px / k);
    const PL = spec.plaque ? post(layer(g => paintPlaque(g, spec.plaque[0], spec.plaque[1])), true) : null;
    const RB = spec.ribbon ? post(layer(g => paintRibbon(g, ...spec.ribbon, k < 0.5)), true) : null;
    const sil = layer(), gs = sil.getContext("2d");                  // everything's outline: for the shadow
    gs.setTransform(1, 0, 0, 1, 0, 0);
    for (const c of [PL, A, RB]) if (c) gs.drawImage(c, 0, 0);
    const base = canvasOf(w, h), gb = base.getContext("2d");
    gb.drawImage(shadowOf(sil), 0, Math.max(1, Math.round(3 * k)));
    for (const c of [PL, A, B, RB]) if (c) gb.drawImage(c, 0, 0);    // plaque, outline, fill + gloss, ribbon
    return (cache[key] = { base, gloss: M, tmp: canvasOf(w, h), band: canvasOf(w, h), k, w, padPx, spec });
  }

  // Torch glow: warm flickering light behind the block, in hard steps (no smooth gradient).
  function glow(cx, cy, r, t, a) {
    const f = 1 + Math.sin(t * 13) * 0.07 + Math.sin(t * 29 + 1) * 0.05, steps = 9;
    ctx.save();
    for (let i = 0; i < steps; i++) {
      ctx.fillStyle = `rgba(255,${120 + i * 6},40,${0.05 * a})`;
      ctx.beginPath(); ctx.ellipse(Math.round(cx), Math.round(cy), Math.round(r * 0.75 * f * (1 - i / steps)), Math.round(r * 0.75 * f * (1 - i / steps) * 0.8), 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function blit(L, x, top, o) {
    const a = o.alpha === undefined ? 1 : o.alpha, sc = o.scale || 1, t = o.t || 0, k = L.k, sp = L.spec;
    if (a <= 0) return;
    const midPx = Math.round(sp.mid * k), cy = Math.round(top) + midPx;
    glow(x, cy, sp.glowR * k * (o.glowSize || 1), t, Math.min(1, a) * (o.glow === undefined ? 1 : o.glow));
    ctx.save();
    ctx.globalAlpha = Math.min(1, a); ctx.translate(Math.round(x), cy); ctx.scale(sc, sc);
    const dx = -L.w / 2, dy = -L.padPx - midPx;
    ctx.drawImage(L.base, dx, dy);
    if (o.shimmer !== undefined) {                       // a hard-edged streak sweeps the highlight band
      const cyc = 4.2, run = 0.5, u = (o.shimmer % cyc) / cyc;
      if (u < run) {
        const { tmp: T, band: Bd } = L, tg = T.getContext("2d"), bg = Bd.getContext("2d");
        const bandW = Math.max(3, Math.round(22 * k)), bx = (-0.15 + 1.3 * (u / run)) * T.width;
        bg.clearRect(0, 0, Bd.width, Bd.height); bg.fillStyle = "rgba(255,255,255,0.85)";
        for (let y = 0; y < Bd.height; y++) bg.fillRect(Math.round(bx + y * 0.3), y, bandW, 1);
        tg.setTransform(1, 0, 0, 1, 0, 0); tg.globalCompositeOperation = "source-over"; tg.clearRect(0, 0, T.width, T.height);
        tg.drawImage(L.gloss, 0, 0); tg.globalCompositeOperation = "source-in"; tg.drawImage(Bd, 0, 0);
        ctx.drawImage(T, dx, dy);
      }
    }
    ctx.restore();
  }

  // "THE" (small) over "DEPTHS", both on concentric arches; plaque behind; ribbon underneath.
  function title(x, top, k, o = {}) {
    blit(bake("title", k, {
      bw: 420, bh: 190, padY: 24, mid: 66, glowR: 250, plaque: [300, 128],
      words: [{ str: "THE", size: 26, R: 702, sp: 7, by: 36 }, { str: "DEPTHS", size: 66, R: 640, sp: 3, by: 98 }],
      ribbon: ["A NeckelFam Games Production", k < 0.5 ? 25 : 20, 133, 320, 30]
    }), x, top, o);
  }
  // The studio card: big NECKELFAM on a gold arch, GAMES on a ribbon.
  function studio(x, top, k, o = {}) {
    blit(bake("studio", k, {
      bw: 460, bh: 160, padY: 24, mid: 70, glowR: 210, plaque: null,
      words: [{ str: "NECKELFAM", size: 62, R: 1100, sp: 3, by: 64 }],
      ribbon: ["GAMES", 28, 98, 170, 34]
    }), x, top, o);
  }

  return { title, studio };
})();
