// Darkness and fog of war.
// Unexplored tiles (void included) are plain black (the dungeon fills
// unexploredPath). Explored tiles stay dimly visible.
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

  function reset(w, h) { explored = Array.from({ length: h }, () => new Uint8Array(w)); }

  function begin() { lights.length = 0; }

  // r: radius in px. warm: true adds an orange glow (fire), "cold" a blue one (ice).
  // i: strength 0..1.
  function add(x, y, r, warm = false, i = 1) { lights.push({ x, y, r, warm, i }); }

  function isExplored(c, r) { return !!(explored[r] && explored[r][c]); }

  // Mark tiles within radius r of (x, y) as explored.
  function reveal(x, y, r) {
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

    // Base darkness (unexplored tiles are cut out below: the dungeon blacks them out).
    lctx.fillStyle = "rgba(6, 3, 10, 0.86)";
    lctx.fillRect(0, 0, W, H);

    // Cut light holes.
    lctx.globalCompositeOperation = "destination-out";
    for (const l of lights) {
      const x = l.x - camX, y = l.y - camY;
      const g = lctx.createRadialGradient(x, y, 0, x, y, l.r);
      g.addColorStop(0, `rgba(0,0,0,${l.i})`);
      g.addColorStop(0.55, `rgba(0,0,0,${l.i * 0.7})`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      lctx.fillStyle = g;
      lctx.fillRect(x - l.r, y - l.r, l.r * 2, l.r * 2);
    }
    // Keep darkness only where the level has pixels; the void stays clear.
    if (mask) { lctx.globalCompositeOperation = "destination-in"; lctx.drawImage(mask, -camX, -camY); }
    lctx.globalCompositeOperation = "destination-out";
    lctx.beginPath();
    if (unexploredPath(lctx, camX, camY, W, H)) { lctx.fillStyle = "#000"; lctx.fill(); }
    ctx.drawImage(layer, 0, 0);

    // Warm glow from fire.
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

  return { reset, begin, add, reveal, isExplored, draw, setMask, unexploredPath, maskSize: () => mask && [mask.width, mask.height] };
})();
