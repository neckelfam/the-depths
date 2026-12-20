// Darkness and fog of war.
// Fog of war: a black fog canvas at 1/4 of world resolution. reveal() erases a
// soft-edged circle from it, and drawFog() draws it upscaled with smoothing, so
// the edge of the explored area is round and feathered, not tile steps.
// Game logic (torches, stairs glow, tests) still uses the per-tile explored grid.
// Explored tiles stay dimly visible.
// Light sources cut holes in the darkness; fire lights add a warm glow. Both the fog and the
// light follow line of sight (sight.js): they stop at walls and closed doors. Light is painted
// into maps at 1/4 resolution and scaled up smoothly, which softens the shadow edges.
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
  let fog = null, fctx = null, painted = new Set(), paints = 0, stamp = "";
  const MAP_SCALE = 4;
  let lmap = null, mctx = null, gmap = null, gctx = null;

  function reset(w, h) {
    explored = Array.from({ length: h }, () => new Uint8Array(w));
    painted = new Set(); paints = 0; fog = null; stamp = "";
    if (typeof document === "undefined") return;
    fog = document.createElement("canvas");
    fog.width = Math.ceil(w * T / FOG_SCALE); fog.height = Math.ceil(h * T / FOG_SCALE);
    fctx = fog.getContext("2d");
    fctx.fillStyle = "#000"; fctx.fillRect(0, 0, fog.width, fog.height);
  }

  // Erase what can be seen of a feathered circle from the fog.
  function paintFog(x, y, r, shape) {
    if (!fctx) return;
    paints++;
    const fx = x / FOG_SCALE, fy = y / FOG_SCALE, fr = r / FOG_SCALE;
    fctx.globalCompositeOperation = "destination-out";
    Sight.trace(fctx, shape, 0, 0, FOG_SCALE);
    for (let row = Math.floor((y - r) / T); row <= Math.floor((y + r) / T); row++)    // the void has no secrets
      for (let c = Math.floor((x - r) / T); c <= Math.floor((x + r) / T); c++) if (Room.isVoid(c, row)) fctx.rect(c * T / FOG_SCALE, row * T / FOG_SCALE, T / FOG_SCALE, T / FOG_SCALE);
    if (typeof Perf !== "undefined" && Perf.low) {          // low detail: a flat shape, no feathered edge (cheaper)
      fctx.fillStyle = "#000";
    } else {
      const g = fctx.createRadialGradient(fx, fy, Math.max(0, (r - FEATHER) / FOG_SCALE), fx, fy, fr);
      g.addColorStop(0, "rgba(0,0,0,1)"); g.addColorStop(1, "rgba(0,0,0,0)");
      fctx.fillStyle = g;
    }
    fctx.fill();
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
  // i: strength 0..1. (ox, oy): where the light is seen from, if not its middle (a torch
  // hangs on the wall but shines from the floor below it).
  function add(x, y, r, warm = false, i = 1, ox = x, oy = y) { lights.push({ x, y, r, warm, i, ox, oy }); }

  function isExplored(c, r) { return !!(explored[r] && explored[r][c]); }

  // Mark what can be seen within radius r of (x, y) as explored. (ox, oy) as for add().
  function reveal(x, y, r, ox = x, oy = y) {
    const s = Room.sightStamp();
    if (s !== stamp) { stamp = s; painted.clear(); }          // a door opened: more can be seen
    // Spots already done are skipped (snapped to 4 px), so standing still costs nothing.
    const key = Math.round(x / 4) + "," + Math.round(y / 4) + "," + Math.round(r / 8);
    if (painted.has(key)) return;
    const o = Sight.origin(ox, oy);
    if (!o) return;
    painted.add(key);
    const low = typeof Perf !== "undefined" && Perf.low;
    const shape = Sight.shape(o.x, o.y, Math.ceil(r / 8) * 8, low);
    paintFog(x, y, r, shape);
    const c0 = Math.floor((x - r) / T), c1 = Math.floor((x + r) / T);
    const r0 = Math.floor((y - r) / T), r1 = Math.floor((y + r) / T);
    for (let row = r0; row <= r1; row++) {
      if (!explored[row]) continue;
      for (let c = c0; c <= c1; c++) {
        if (c < 0 || c >= explored[row].length || explored[row][c]) continue;
        const dx = c * T + 8 - x, dy = row * T + 8 - y;
        if (dx * dx + dy * dy > r * r) continue;
        if (Room.isVoid(c, row) || (Room.blocksSight(c, row) ? shape.hit.has(c + "," + row) : Sight.sees(o.x, o.y, c * T + 8, row * T + 8))) explored[row][c] = 1;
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

    // Cut light holes: all lights go into one small map, each only where it can be seen from.
    const low = typeof Perf !== "undefined" && Perf.low, k = MAP_SCALE;
    if (!lmap) {
      lmap = document.createElement("canvas"); gmap = document.createElement("canvas");
      lmap.width = gmap.width = Math.ceil(W / k) + 2; lmap.height = gmap.height = Math.ceil(H / k) + 2;
      mctx = lmap.getContext("2d"); gctx = gmap.getContext("2d");
    }
    const mx = Math.floor(camX / k) * k, my = Math.floor(camY / k) * k;     // map pixels stay put in the world
    mctx.clearRect(0, 0, lmap.width, lmap.height);
    gctx.clearRect(0, 0, gmap.width, gmap.height);
    gctx.globalCompositeOperation = "lighter";
    let glows = false;
    for (const l of lights) {
      if (l.x + l.r < camX || l.y + l.r < camY || l.x - l.r > camX + W || l.y - l.r > camY + H) continue;   // off screen
      const o = Sight.origin(l.ox, l.oy);
      if (!o) continue;
      // The radius is rounded up so a flickering light keeps one cached shape.
      const s = Sight.shape(o.x, o.y, Math.ceil((low ? l.r * 0.8 : l.r * 1.08) / 16) * 16, low);
      const x = (l.x - mx) / k, y = (l.y - my) / k;
      Sight.trace(mctx, s, mx, my, k);
      if (low) mctx.fillStyle = `rgba(0,0,0,${l.i * 0.8})`;                   // low detail: a flat shape, no glow
      else {
        const g = mctx.createRadialGradient(x, y, 0, x, y, l.r / k);
        g.addColorStop(0, `rgba(0,0,0,${l.i})`);
        g.addColorStop(0.55, `rgba(0,0,0,${l.i * 0.7})`);
        g.addColorStop(1, "rgba(0,0,0,0)");
        mctx.fillStyle = g;
      }
      mctx.fill();
      if (low || !l.warm) continue;
      const g = gctx.createRadialGradient(x, y, 0, x, y, l.r * 0.6 / k), col = l.warm === "cold" ? "90,170,255" : "255,120,30";
      g.addColorStop(0, `rgba(${col},${0.22 * l.i})`);
      g.addColorStop(1, `rgba(${col},0)`);
      gctx.fillStyle = g;
      Sight.trace(gctx, s, mx, my, k);
      gctx.fill();
      glows = true;
    }
    lctx.globalCompositeOperation = "destination-out";
    lctx.imageSmoothingEnabled = true;
    lctx.drawImage(lmap, mx - camX, my - camY, lmap.width * k, lmap.height * k);
    // Keep darkness only where the level has pixels; the void stays clear.
    if (mask) { lctx.globalCompositeOperation = "destination-in"; lctx.drawImage(mask, -camX, -camY); }
    ctx.drawImage(layer, 0, 0);

    // Warm glow from fire.
    if (!glows) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(gmap, mx - camX, my - camY, gmap.width * k, gmap.height * k);
    ctx.restore();
  }

  return { reset, begin, add, reveal, isExplored, draw, drawFog, setMask, unexploredPath,
           fogCanvas: () => fog, fogPaints: () => paints, maskSize: () => mask && [mask.width, mask.height] };
})();
