// Line of sight for light and fog: what can be seen from a point, stopping at walls and closed doors.
// A "shape" is a polygon over the floor plus the wall tiles (and doors) its edge lands on, so wall
// faces are lit too. Shapes are cached by position until a door opens or a new level loads, so things
// that don't move (torches, braziers, a hero standing still) cost nothing after the first frame.
const Sight = (() => {
  const T = 16;
  let cache = new Map(), stamp = "";

  // Walk the tile grid from (x, y) along the unit vector (dx, dy), at most R px.
  // Returns { t: distance, c, r } of the first tile that blocks sight (c undefined: nothing did).
  function cast(x, y, dx, dy, R) {
    let c = Math.floor(x / T), r = Math.floor(y / T);
    const sc = dx < 0 ? -1 : 1, sr = dy < 0 ? -1 : 1;
    const stepX = dx ? T / Math.abs(dx) : Infinity, stepY = dy ? T / Math.abs(dy) : Infinity;
    let tx = dx ? ((c + (sc > 0 ? 1 : 0)) * T - x) / dx : Infinity;
    let ty = dy ? ((r + (sr > 0 ? 1 : 0)) * T - y) / dy : Infinity;
    for (;;) {
      let t;
      if (tx < ty) { t = tx; tx += stepX; c += sc; } else { t = ty; ty += stepY; r += sr; }
      if (t >= R) return { t: R };
      if (Room.blocksSight(c, r)) return { t, c, r };
    }
  }

  // Directions to the wall corners within R: casting just either side of each gives crisp,
  // steady shadow edges instead of ones that jump as a hero moves.
  function cornerAngles(x, y, R, out) {
    for (let j = Math.ceil((y - R) / T); j * T <= y + R; j++) {
      for (let i = Math.ceil((x - R) / T); i * T <= x + R; i++) {
        if (Math.hypot(i * T - x, j * T - y) > R) continue;
        const a = Room.blocksSight(i - 1, j - 1), b = Room.blocksSight(i, j - 1), c = Room.blocksSight(i - 1, j), d = Room.blocksSight(i, j);
        const n = a + b + c + d;
        if (n === 0 || n === 4 || (n === 2 && a !== d)) continue;       // open floor, deep rock or a straight wall
        const ang = Math.atan2(j * T - y, i * T - x);
        for (const e of [-0.0005, 0.0005]) out.push((ang + e + Math.PI * 3) % (Math.PI * 2) - Math.PI);
      }
    }
  }

  // low: fewer rays and no corner rays (low-detail mode).
  function build(x, y, R, low) {
    const n = low ? 48 : 72, angles = [];
    for (let i = 0; i < n; i++) angles.push(i / n * Math.PI * 2 - Math.PI);
    if (!low) { cornerAngles(x, y, R, angles); angles.sort((a, b) => a - b); }
    const pts = [], hit = new Set();
    for (const a of angles) {
      const dx = Math.cos(a), dy = Math.sin(a), h = cast(x, y, dx, dy, R);
      pts.push(x + dx * h.t, y + dy * h.t);
      if (h.c !== undefined) hit.add(h.c + "," + h.r);
    }
    // Room corners: the diagonal tile between two visible walls.
    for (const k of [...hit]) {
      const [c, r] = k.split(",").map(Number);
      for (const dc of [-1, 1]) for (const dr of [-1, 1])
        if (hit.has((c + dc) + "," + (r + dr))) for (const [cc, rr] of [[c + dc, r], [c, r + dr]]) if (Room.blocksSight(cc, rr)) hit.add(cc + "," + rr);
    }
    const rects = [], doors = Room.closedDoors();
    for (const k of hit) {
      const [c, r] = k.split(",").map(Number);
      if (doors.some(d => d.cells.some(([dc, dr]) => dc === c && dr === r))) continue;
      // A brick face also has its lip on the rock above it.
      const lip = !Room.blocksSight(c, r + 1) && Room.blocksSight(c, r - 1) ? 6 : 0;
      rects.push([c * T, r * T - lip, T, T + lip]);
    }
    // A door that is seen is seen whole (a top door's arch is 2 tiles tall).
    for (const d of doors) {
      if (!d.cells.some(([c, r]) => hit.has(c + "," + r))) continue;
      rects.push(d.side ? [d.c * T, d.r * T - 3, T, 2 * T + 6] : [d.c * T - 1, (d.r - 1) * T, 2 * T + 2, 2 * T]);
    }
    return { x, y, pts, rects, hit };
  }

  // The (cached) shape visible from (x, y) out to R px.
  function shape(x, y, R, low = false) {
    const s = Room.sightStamp();
    if (s !== stamp || cache.size > 600) { stamp = s; cache = new Map(); }
    x = Math.round(x); y = Math.round(y);
    const key = x + "," + y + "," + R + (low ? "l" : "");
    let out = cache.get(key);
    if (!out) cache.set(key, out = build(x, y, R, low));
    return out;
  }

  // A light can sit just inside a wall (a blast against it): look from the nearest open spot. null if none.
  function origin(x, y) {
    for (const [dx, dy] of [[0, 0], [0, 8], [0, -8], [8, 0], [-8, 0], [0, 16]])
      if (!Room.blocksSight(Math.floor((x + dx) / T), Math.floor((y + dy) / T))) return { x: x + dx, y: y + dy };
    return null;
  }

  // Is (x2, y2) visible from (x1, y1)? A target inside the first wall tile in the way counts as seen.
  function sees(x1, y1, x2, y2) {
    const d = Math.hypot(x2 - x1, y2 - y1);
    if (d < 1) return true;
    const h = cast(x1, y1, (x2 - x1) / d, (y2 - y1) / d, d);
    return h.c === undefined || (h.c === Math.floor(x2 / T) && h.r === Math.floor(y2 / T));
  }

  // Put the shape on g's current path. (ox, oy): g's top-left in world px, k: world px per g px.
  function trace(g, s, ox, oy, k) {
    g.beginPath();
    g.moveTo((s.pts[0] - ox) / k, (s.pts[1] - oy) / k);
    for (let i = 2; i < s.pts.length; i += 2) g.lineTo((s.pts[i] - ox) / k, (s.pts[i + 1] - oy) / k);
    g.closePath();
    for (const [x, y, w, h] of s.rects) g.rect((x - ox) / k, (y - oy) / k, w / k, h / k);
  }

  return { shape, origin, sees, cast, trace };
})();
