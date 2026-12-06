// Starry void drawn behind the level, where solid rock is left transparent.
// Static layers (haze, clouds, star fields) are pre-rendered once into tileable
// canvases; each frame only blits them with parallax and draws a few twinkles.
// Void.draw(ctx, camX, camY, time, W, H)
const Void = (() => {
  const TILE = 512;
  let layers = null, twinkles = [];

  // Small seeded random so the sky looks the same every run.
  function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

  function canvas(w, h) {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    return [c, c.getContext("2d")];
  }

  // Draw fn at (x, y) and at wrapped copies so the tile repeats seamlessly.
  function wrapped(x, y, r, fn) {
    for (const dx of [0, -TILE, TILE]) for (const dy of [0, -TILE, TILE]) {
      const px = x + dx, py = y + dy;
      if (px + r >= 0 && px - r <= TILE && py + r >= 0 && py - r <= TILE) fn(px, py);
    }
  }

  function build(W, H) {
    const rand = rng(90210);
    // Haze: deep night blue at the top to dark teal at the bottom (screen-fixed).
    const [haze, hc] = canvas(W, H);
    const g = hc.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#050817"); g.addColorStop(0.55, "#0a1630"); g.addColorStop(1, "#0b2b35");
    hc.fillStyle = g; hc.fillRect(0, 0, W, H);

    // Soft clouds: many faint radial blobs in blue and teal.
    const [clouds, cc] = canvas(TILE, TILE);
    for (let i = 0; i < 26; i++) {
      const x = rand() * TILE, y = rand() * TILE, r = 40 + rand() * 90, teal = rand() < 0.5;
      wrapped(x, y, r, (px, py) => {
        const cg = cc.createRadialGradient(px, py, 0, px, py, r);
        cg.addColorStop(0, teal ? "rgba(40,120,130,0.10)" : "rgba(60,80,160,0.10)");
        cg.addColorStop(1, "rgba(0,0,0,0)");
        cc.fillStyle = cg; cc.fillRect(px - r, py - r, r * 2, r * 2);
      });
    }

    // Two star fields (far = dim and dense, near = fewer and brighter).
    const stars = (count, bright) => {
      const [c, sc] = canvas(TILE, TILE);
      for (let i = 0; i < count; i++) {
        const x = Math.floor(rand() * TILE), y = Math.floor(rand() * TILE), b = bright * (0.4 + rand() * 0.6);
        const tint = rand();
        sc.fillStyle = tint < 0.15 ? `rgba(255,230,190,${b})` : tint < 0.35 ? `rgba(170,220,255,${b})` : `rgba(235,240,255,${b})`;
        sc.fillRect(x, y, 1, 1);
      }
      return c;
    };
    layers = { haze, clouds, far: stars(420, 0.55), near: stars(110, 0.95) };

    // Live twinklers: a few big four-point stars and some small ones.
    twinkles = [];
    for (let i = 0; i < 10; i++) twinkles.push({ x: rand() * TILE, y: rand() * TILE, big: true, ph: rand() * 7, sp: 1 + rand() * 1.5 });
    for (let i = 0; i < 40; i++) twinkles.push({ x: rand() * TILE, y: rand() * TILE, big: false, ph: rand() * 7, sp: 2 + rand() * 3 });
  }

  // Blit a tile layer with an offset, covering the screen (at most 4 draws).
  function blitTile(ctx, img, ox, oy, W, H) {
    const sx = -(((ox % TILE) + TILE) % TILE), sy = -(((oy % TILE) + TILE) % TILE);
    for (let x = sx; x < W; x += TILE) for (let y = sy; y < H; y += TILE) ctx.drawImage(img, Math.round(x), Math.round(y));
  }

  function draw(ctx, camX, camY, time, W, H) {
    if (!layers) build(W, H);
    ctx.drawImage(layers.haze, 0, 0);
    if (typeof Perf !== "undefined" && Perf.low) { blitTile(ctx, layers.far, camX * 0.15 + time * 0.8, camY * 0.15, W, H); return; }   // low detail: haze + far stars only
    blitTile(ctx, layers.clouds, camX * 0.08 + time * 2, camY * 0.08 + time * 0.6, W, H);
    blitTile(ctx, layers.far, camX * 0.15 + time * 0.8, camY * 0.15, W, H);
    blitTile(ctx, layers.near, camX * 0.3 + time * 1.2, camY * 0.3, W, H);
    // Twinkling stars ride with the near layer.
    const ox = camX * 0.3 + time * 1.2, oy = camY * 0.3;
    for (const s of twinkles) {
      const x = ((s.x - ox) % TILE + TILE) % TILE, y = ((s.y - oy) % TILE + TILE) % TILE;
      for (const px of [x, x + TILE]) for (const py of [y, y + TILE]) {
        if (px > W + 4 || py > H + 4) continue;
        const a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(time * s.sp + s.ph)), X = Math.round(px), Y = Math.round(py);
        if (s.big) {
          const len = 1 + Math.round(a * 2);
          ctx.fillStyle = `rgba(200,235,255,${a * 0.5})`;
          ctx.fillRect(X - len, Y, len * 2 + 1, 1); ctx.fillRect(X, Y - len, 1, len * 2 + 1);
          ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.fillRect(X, Y, 1, 1);
        } else {
          ctx.fillStyle = `rgba(230,240,255,${a * 0.8})`; ctx.fillRect(X, Y, 1, 1);
        }
      }
    }
  }

  return { draw };
})();
