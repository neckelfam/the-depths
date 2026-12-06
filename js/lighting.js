// Darkness and fog of war.
// Fog of war: a black fog canvas at 1/4 of world resolution. reveal() erases a
// soft-edged circle from it, and drawFog() draws it upscaled with smoothing, so
// the edge of the explored area is round and feathered, not tile steps.
// Game logic (torches, stairs glow, tests) still uses the per-tile explored grid.
// Explored tiles stay dimly visible.
// Light sources cut holes in the darkness; fire lights add a warm glow.
// The darkness only covers what the level draws (floor, walls, doors, torches):
// setMask() takes a level-sized canvas of those pixels, so the starry void
// behind the level is never darkened or fogged.
const Lighting = (() => {
  const T = 16;
  let explored = [], lights = [], layer = null, lctx = null, mask = null;

  // Build the mask by calling drawFn(ctx) on a canvas the size of the level.
  function setMask(wPx, hPx, drawFn) {
    if (typeof document === "undefined") return;
    mask = document.createElement("canvas"); mask.width = wPx; mask.height = hPx;
    drawFn(mask.getContext("2d"));
  }

  const FOG_SCALE = 4, FEATHER = 10;          // fog px per world px, soft edge width (world px)
  let fog = null, fctx = null, painted = new Set(), paints = 0;

  function reset(w, h) {
    explored = Array.from({ length: h }, () => new Uint8Array(w));
    painted = new Set(); paints = 0; fog = null;
    if (typeof document === "undefined") return;
    fog = document.createElement("canvas");
    fog.width = Math.ceil(w * T / FOG_SCALE); fog.height = Math.ceil(h * T / FOG_SCALE);
    fctx = fog.getContext("2d");
    fctx.fillStyle = "#000"; fctx.fillRect(0, 0, fog.width, fog.height);
  }

  // Erase a feathered circle from the fog. Skips spots already painted (snapped
  // to 8 px), so standing still or walking back over explored ground costs nothing.
  function paintFog(x, y, r) {
    if (!fctx) return;
    const key = Math.round(x / 8) + "," + Math.round(y / 8) + "," + Math.round(r / 8);
    if (painted.has(key)) return;
    painted.add(key); paints++;
    const fx = x / FOG_SCALE, fy = y / FOG_SCALE, fr = r / FOG_SCALE;
    fctx.globalCompositeOperation = "destination-out";
    if (typeof Perf !== "undefined" && Perf.low) {          // low detail: a plain disc, no feathered edge (cheaper)
      fctx.fillStyle = "#000"; fctx.beginPath(); fctx.arc(fx, fy, fr * 0.92, 0, Math.PI * 2); fctx.fill();
    } else {
      const g = fctx.createRadialGradient(fx, fy, Math.max(0, (r - FEATHER) / FOG_SCALE), fx, fy, fr);
      g.addColorStop(0, "rgba(0,0,0,1)"); g.addColorStop(1, "rgba(0,0,0,0)");
      fctx.fillStyle = g; fctx.fillRect(fx - fr, fy - fr, fr * 2, fr * 2);
    }
    fctx.globalCompositeOperation = "source-over";
  }

  // Draw the fog over the screen (smoothly upscaled); off the map is black too.
  function drawFog(ctx, camX, camY, W, H) {
    const mw = explored[0] ? explored[0].length * T : 0, mh = explored.length * T;
    ctx.save();
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, Math.max(0, -camY)); ctx.fillRect(0, mh - camY, W, H);
    ctx.fillRect(0, 0, Math.max(0, -camX), H); ctx.fillRect(mw - camX, 0, W, H);
    if (fog) { ctx.imageSmoothingEnabled = true; ctx.drawImage(fog, -camX, -camY, mw, mh); }
    ctx.restore();
  }

  function begin() { lights.length = 0; }

  // r: radius in px. warm: true adds an orange glow (fire), "cold" a blue one (ice).
  // i: strength 0..1.
  function add(x, y, r, warm = false, i = 1) { lights.push({ x, y, r, warm, i }); }

  function isExplored(c, r) { return !!(explored[r] && explored[r][c]); }

  // Mark tiles within radius r of (x, y) as explored.
  function reveal(x, y, r) {
    paintFog(x, y, r);
    const c0 = Math.floor((x - r) / T), c1 = Math.floor((x + r) / T);
    const r0 = Math.floor((y - r) / T), r1 = Math.floor((y + r) / T);
    for (let row = r0; row <= r1; row++) {
      if (!explored[row]) continue;
      for (let c = c0; c <= c1; c++) {
        if (c < 0 || c >= explored[row].length) continue;
        const dx = c * T + 8 - x, dy = row * T + 8 - y;
        if (dx * dx + dy * dy <= r * r) explored[row][c] = 1;
      }
    }
  }

  // Add a rect for each unexplored tile on screen (reaching 8 px up over wall
  // tops) to ctx's current path. Returns how many were added.
  function unexploredPath(ctx, camX, camY, W, H) {
    let n = 0;
    const c0 = Math.floor(camX / T), r0 = Math.floor(camY / T);
    for (let r = r0; r <= r0 + Math.ceil(H / T) + 1; r++) {
      for (let c = c0; c <= c0 + Math.ceil(W / T) + 1; c++) {
        if (!isExplored(c, r)) { ctx.rect(c * T - camX, r * T - camY - 8, T, T + 8); n++; }
      }
    }
    return n;
  }

  function draw(ctx, camX, camY, W, H) {
    if (!layer) {
      layer = document.createElement("canvas");
      layer.width = W; layer.height = H;
      lctx = layer.getContext("2d");
    }
    lctx.globalCompositeOperation = "source-over";
    lctx.clearRect(0, 0, W, H);

    // Base darkness (the fog is drawn over everything afterwards).
    lctx.fillStyle = "rgba(6, 3, 10, 0.86)";
    lctx.fillRect(0, 0, W, H);

    // Cut light holes.
    lctx.globalCompositeOperation = "destination-out";
    const low = typeof Perf !== "undefined" && Perf.low;
    for (const l of lights) {
      const x = l.x - camX, y = l.y - camY;
      if (x + l.r < 0 || y + l.r < 0 || x - l.r > W || y - l.r > H) continue;      // off screen: nothing to cut
      if (low) {                                              // low detail: a flat disc instead of a gradient
        lctx.fillStyle = `rgba(0,0,0,${l.i * 0.8})`; lctx.beginPath(); lctx.arc(x, y, l.r * 0.8, 0, Math.PI * 2); lctx.fill();
        continue;
      }
      const g = lctx.createRadialGradient(x, y, 0, x, y, l.r);
      g.addColorStop(0, `rgba(0,0,0,${l.i})`);
      g.addColorStop(0.55, `rgba(0,0,0,${l.i * 0.7})`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      lctx.fillStyle = g;
      lctx.fillRect(x - l.r, y - l.r, l.r * 2, l.r * 2);
    }
    // Keep darkness only where the level has pixels; the void stays clear.
    if (mask) { lctx.globalCompositeOperation = "destination-in"; lctx.drawImage(mask, -camX, -camY); }
    ctx.drawImage(layer, 0, 0);

    // Warm glow from fire (skipped in low detail).
    if (low) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const l of lights) {
      if (!l.warm) continue;
      const x = l.x - camX, y = l.y - camY, r = l.r * 0.6;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r), col = l.warm === "cold" ? "90,170,255" : "255,120,30";
      g.addColorStop(0, `rgba(${col},${0.22 * l.i})`);
      g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.restore();
  }

  return { reset, begin, add, reveal, isExplored, draw, drawFog, setMask, unexploredPath,
           fogCanvas: () => fog, fogPaints: () => paints, maskSize: () => mask && [mask.width, mask.height] };
})();
