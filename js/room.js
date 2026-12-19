// Tile room: collision, drawing, torches, doors, and blocking objects.
// Tiles are 16x16. Map chars: "#" wall, "." floor, "C" column, "S" exit stairs, "U" entry ladder.
// Crates, braziers, and chests are "blockers": solid objects that live in their own map.
const Room = (() => {
  const T = 16;
  let grid = [], floor = [], props = [], torches = [], blockers = new Map(), doors = [];

  // opts.torches: "all" | "rooms" (no torches in narrow corridors) | "none"
  function load(rows, opts = {}) {
    const rule = opts.torches || "all";
    grid = rows.map(r => r.split(""));
    floor = grid.map(r => r.map(() =>
      Math.random() < 0.75 ? "floor_1" : "floor_" + (2 + Math.floor(Math.random() * 7))));
    torches = []; blockers = new Map(); doors = [];
    buildColumns();
    grid.forEach((row, r) => row.forEach((ch, c) => {
      // Torches on wall faces (wall with floor below), spaced apart.
      const roomy = isOpen(cell(c - 1, r + 1)) && isOpen(cell(c + 1, r + 1)) && isOpen(cell(c, r + 2));
      if (rule !== "none" && (rule === "all" || roomy) &&
          ch === "#" && isOpen(cell(c, r + 1)) && Math.random() < (rule === "rooms" ? 0.35 : 0.18) &&
          !torches.some(t => t.r === r && Math.abs(t.c - c) < 4)) {
        torches.push({ c, r, x: c * T + 8, y: r * T + 3, seed: Math.floor(Math.random() * 8) });
      }
    }));
    buildWalls();
  }

  function buildColumns() {
    props = [];
    grid.forEach((row, r) => row.forEach((ch, c) => {
      if (ch !== "C") return;
      const x = c * T + T / 2, y = (r + 1) * T;
      props.push({ y, draw: ctx => Sprites.draw(ctx, "column", x, y) });
    }));
  }

  // Network play: the map as data (without blockers, which change during a level) and back.
  function exportMap() {
    return { rows: grid.map(r => r.join("")), floor, torches, doors: doors.map(d => [d.c, d.r, d.side]) };
  }
  function importMap(m) {
    grid = m.rows.map(r => r.split(""));
    floor = m.floor; torches = m.torches; blockers = new Map(); doors = [];
    buildColumns();
    for (const [c, r, side] of m.doors) addDoor(c, r, side);
    buildWalls();
  }
  const doorStates = () => doors.map(d => d.open ? 1 : d.shake > 0 ? 2 : 0);      // 2: closed and rattling
  function setDoorStates(list) { doors.forEach((d, i) => { d.open = !!list && list[i] === 1; d.shake = list && list[i] === 2 ? 1 : 0; }); }
  // Sideways offset of a rattling door (px), for drawing.
  const rattle = d => d.shake > 0 && !d.open ? (Math.floor(performance.now() / 45) % 2 ? 1 : -1) : 0;

  // ---- Closed doors block sight (used by lighting.js) ----
  const closedDoors = () => doors.filter(d => !d.open);
  // The line a closed door cuts sight along, seen from (x, y): the far edge of the door's
  // graphic, so the door itself stays visible. null if (x, y) is level with the door.
  function sightLine(d, x, y) {
    if (d.side) {
      const lx = x < d.c * T ? (d.c + 1) * T : x > (d.c + 1) * T ? d.c * T : null;
      return lx === null ? null : [lx, d.r * T, lx, (d.r + 2) * T];
    }
    const ly = y >= (d.r + 1) * T ? (d.r - 1) * T : y < d.r * T ? (d.r + 1) * T : null;    // the arch is 2 tiles tall
    return ly === null ? null : [d.c * T, ly, (d.c + 2) * T, ly];
  }
  // Does a closed door stand between the two points?
  function doorBetween(x1, y1, x2, y2) {
    const side = (ax, ay, bx, by, px, py) => (bx - ax) * (py - ay) - (by - ay) * (px - ax);
    return closedDoors().some(d => {
      const l = sightLine(d, x1, y1);
      return !!l && side(...l, x1, y1) * side(...l, x2, y2) < 0 && side(x1, y1, x2, y2, l[0], l[1]) * side(x1, y1, x2, y2, l[2], l[3]) <= 0;
    });
  }
  // Tiles ("c,r") that can only be reached from the viewers [{x, y}] by going through a closed door.
  function sealedTiles(viewers) {
    const sealed = new Set(), closed = closedDoors();
    if (!closed.length || !viewers.length) return sealed;
    const shut = new Set(closed.flatMap(d => d.cells.map(([c, r]) => c + "," + r)));
    const flood = blocked => {
      const seen = new Set(), q = [];
      const visit = (c, r) => { const k = c + "," + r; if (open(c, r) && !seen.has(k) && !blocked.has(k)) { seen.add(k); q.push([c, r]); } };
      for (const v of viewers) visit(Math.floor(v.x / T), Math.floor((v.y - 1) / T));
      for (let i = 0; i < q.length; i++) { const [c, r] = q[i]; visit(c + 1, r); visit(c - 1, r); visit(c, r + 1); visit(c, r - 1); }
      return seen;
    };
    const near = flood(shut);
    for (const k of flood(new Set())) if (!near.has(k) && !shut.has(k)) sealed.add(k);
    // Walls that only touch sealed floor are hidden with it.
    const walls = [];
    for (let r = 0; r < grid.length; r++) for (let c = 0; c < grid[r].length; c++) {
      if (open(c, r)) continue;
      let hidden = false, seenFromHere = false;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const k = (c + dx) + "," + (r + dy);
        if (sealed.has(k)) hidden = true;
        if (near.has(k) || shut.has(k)) seenFromHere = true;
      }
      if (hidden && !seenFromHere) walls.push(c + "," + r);
    }
    for (const k of walls) sealed.add(k);
    // A top door's arch reaches into the row above it: that stays visible from below.
    for (const d of closed) if (!d.side) for (const [c] of d.cells) sealed.delete(c + "," + (d.r - 1));
    return sealed;
  }

  function cell(c, r) { return grid[r] ? grid[r][c] : undefined; }
  function isOpen(ch) { return ch !== undefined && ch !== "#"; }
  function open(c, r) { return isOpen(cell(c, r)); }

  function solidAt(px, py) {
    const c = Math.floor(px / T), r = Math.floor(py / T), ch = cell(c, r);
    if (ch === undefined || ch === "#" || ch === "C") return true;
    if (blockers.has(c + "," + r)) return true;
    return doors.some(d => !d.open && d.cells.some(([dc, dr]) => dc === c && dr === r));
  }

  // Box of width w and height h whose bottom-center is (x, y).
  function boxBlocked(x, y, w, h) {
    const l = x - w / 2, r = x + w / 2 - 0.01, t = y - h, b = y - 0.01;
    return solidAt(l, t) || solidAt(r, t) || solidAt(l, b) || solidAt(r, b);
  }

  // ---- Blockers: crates, braziers, chests ----
  // obj needs a draw(ctx); x/y/cx/cy/c/r/kind are filled in here.
  function addBlocker(c, r, kind, extra = {}) {
    const o = Object.assign({ c, r, kind, x: c * T + 8, y: (r + 1) * T, cx: c * T + 8, cy: r * T + 8 }, extra);
    blockers.set(c + "," + r, o);
    return o;
  }
  function blockerAt(px, py) { return blockers.get(Math.floor(px / T) + "," + Math.floor(py / T)) || null; }
  function removeBlocker(o) { blockers.delete(o.c + "," + o.r); }
  function blockerList(kind) { const all = [...blockers.values()]; return kind ? all.filter(o => o.kind === kind) : all; }

  // ---- Doors ----
  // "top" doors fill a 2-wide gap in a room's top wall (corridor coming from above).
  // "side" doors fill a 2-tall gap in a room's left or right wall (corridor from the side).
  function findDoorSpots() {
    const spots = [];
    for (let r = 2; r < grid.length - 2; r++) {
      for (let c = 2; c < grid[r].length - 3; c++) {
        // Top door
        if (open(c, r) && open(c + 1, r) && !open(c - 1, r) && !open(c + 2, r) &&
            !open(c - 2, r) && !open(c + 3, r) && open(c, r - 1) && open(c + 1, r - 1) &&
            (open(c - 1, r + 1) || open(c + 2, r + 1))) {
          spots.push({ c, r, side: false });
        }
        // Side door
        if (open(c, r) && open(c, r + 1) && !open(c, r - 1) && !open(c, r + 2) &&
            !open(c, r - 2) && !open(c, r + 3)) {
          const corr = dc => open(c + dc, r) && open(c + dc, r + 1) && !open(c + dc, r - 1) && !open(c + dc, r + 2);
          const room = dc => open(c + dc, r - 1) || open(c + dc, r + 2);
          if ((corr(-1) && room(1)) || (corr(1) && room(-1))) spots.push({ c, r, side: true });
        }
      }
    }
    return spots;
  }
  function addDoor(c, r, side) {
    doors.push(side
      ? { c, r, side, open: false, cells: [[c, r], [c, r + 1]], x: c * T + 8, y: r * T + 16 }
      : { c, r, side, open: false, cells: [[c, r], [c + 1, r]], x: c * T + 16, y: r * T + 8 });
  }
  function updateDoors(heroes) {
    for (const d of doors) {
      if (!d.open && heroes.some(h => !h.dead && Math.hypot(h.x - d.x, h.y - d.y) < 28)) {
        d.open = true;
        if (typeof Sound !== "undefined") Sound.play("door", d);
      }
    }
  }
  function drawDoors(ctx) {
    for (const d of doors) {
      if (d.side) drawSideDoor(ctx, d);
      else Sprites.draw(ctx, d.open ? "arch_door_open" : "arch_door_closed", d.c * T + 16 + rattle(d), (d.r + 1) * T);
    }
  }

  // Side doors seen from above: a wooden door edge-on in the wall gap.
  // Closed: a plank across the 2-tile gap. Open: swung against the wall.
  function drawSideDoor(ctx, d) {
    const x = d.c * T + rattle(d), y = d.r * T;
    ctx.fillStyle = "#3a2a22";                       // stone posts at both ends
    ctx.fillRect(x + 4, y - 3, 8, 4); ctx.fillRect(x + 4, y + 31, 8, 4);
    if (!d.open) {
      ctx.fillStyle = "#1c120d"; ctx.fillRect(x + 5, y, 6, 32);
      ctx.fillStyle = "#7a4a2a"; ctx.fillRect(x + 6, y, 4, 32);
      ctx.fillStyle = "#9a6038"; ctx.fillRect(x + 6, y, 1, 32);
      ctx.fillStyle = "#8fa3b0"; ctx.fillRect(x + 5, y + 6, 6, 2); ctx.fillRect(x + 5, y + 24, 6, 2);
    } else {
      ctx.fillStyle = "#1c120d"; ctx.fillRect(x + 11, y - 1, 12, 5);
      ctx.fillStyle = "#7a4a2a"; ctx.fillRect(x + 12, y, 10, 3);
    }
  }

  function drawFloor(ctx) {
    grid.forEach((row, r) => row.forEach((ch, c) => {
      if (ch === "#") return;
      const name = ch === "S" ? "floor_stairs" : ch === "U" ? "floor_ladder" : floor[r][c];
      Sprites.draw(ctx, name, c * T, r * T, { ax: 0, ay: 0 });
    }));
  }

  // ---- Wall pieces (DungeonTileset II edge set) ----
  // Only rock that touches floor is drawn; deep rock stays transparent (the void
  // shows through). Rims are 5 px strips along the rock's side; a lip (bottom 4 px
  // of the *_top_* frames) caps each brick face from above.
  //   face:  rock with floor below       -> wall_mid / wall_edge_left / wall_edge_right
  //   lip:   tile above a face           -> wall_top_mid, ends wall_top_left/right,
  //                                         rim corners wall_edge_bottom_left/right
  //   rims:  rock with floor left/right  -> wall_outer_mid_right / wall_outer_mid_left
  //   inner top corners: rim continues beside the face, capped by wall_outer_top_*
  //   bottom edge: rock with floor above gets one row of wall top (stone slabs in
  //                the tileset's colors, ending in the wall_top_mid lip), so rooms
  //                look closed off; inner bottom corners get a 5 px slice of it
  let pieces = [];
  function buildWalls() {
    pieces = [];
    const rock = (c, r) => cell(c, r) === undefined || cell(c, r) === "#";
    const flr = (c, r) => !rock(c, r);
    const face = (c, r) => rock(c, r) && flr(c, r + 1);
    const add = (n, c, r, dx = 0, dy = 0, clip = null) => pieces.push({ n, x: c * T + dx, y: r * T + dy, clip });
    // Right rim continues up beside a face to its right (room's top-left inner corner), and mirrored.
    const contR = (c, r) => rock(c, r) && rock(c, r + 1) && !flr(c + 1, r) && face(c + 1, r) && flr(c + 1, r + 1);
    const contL = (c, r) => rock(c, r) && rock(c, r + 1) && !flr(c - 1, r) && face(c - 1, r) && flr(c - 1, r + 1);
    for (let r = -1; r <= grid.length; r++) {
      for (let c = -1; c <= (grid[0] || []).length; c++) {
        const L = flr(c - 1, r), R = flr(c + 1, r);
        if (rock(c, r)) {
          if (face(c, r)) {
            add(L ? "wall_edge_left" : R ? "wall_edge_right" : "wall_mid", c, r);
            if (L && R) add("wall_outer_mid_left", c, r);
          } else if (face(c, r + 1)) {
            // Lip over the face below, joined to any rim on this tile's sides.
            const rl = L || contL(c, r), rr = R || contR(c, r);
            if (rl) add(flr(c - 1, r + 1) || contL(c, r) ? "wall_edge_bottom_left" : "wall_edge_tshape_bottom_left", c, r);
            if (rr) add(flr(c + 1, r + 1) || contR(c, r) ? "wall_edge_bottom_right" : "wall_edge_tshape_bottom_right", c, r);
            if (!rl && !rr) {
              const endL = flr(c - 1, r + 1), endR = flr(c + 1, r + 1);
              if (endL) add("wall_top_left", c, r);
              if (endR) add("wall_top_right", c, r);
              if (!endL && !endR) add("wall_top_mid", c, r);
            }
          } else {
            if (L) add("wall_outer_mid_right", c, r);
            if (R) add("wall_outer_mid_left", c, r);
            if (contR(c, r)) { add("wall_outer_mid_left", c, r); if (rock(c, r - 1)) add("wall_outer_top_left", c, r - 1); }
            if (contL(c, r)) { add("wall_outer_mid_right", c, r); if (rock(c, r - 1)) add("wall_outer_top_right", c, r - 1); }
          }
          // Bottom edge of a room: a row of wall top on rock that has floor above
          // (not on brick faces: a 1-thick wall already has its lip on the floor above).
          if (flr(c, r - 1) && !face(c, r)) pieces.push({ n: "band", x: c * T, y: r * T, L, R, clip: null });
          // Inner bottom corners: the side rim above runs into that row.
          if (rock(c, r - 1) && rock(c + 1, r) && flr(c + 1, r - 1) && !flr(c, r - 1))
            pieces.push({ n: "band", x: c * T, y: r * T, L: false, R: false, edgeAt: 11, clip: [c * T + 11, r * T, 5, T] });
          if (rock(c, r - 1) && rock(c - 1, r) && flr(c - 1, r - 1) && !flr(c, r - 1))
            pieces.push({ n: "band", x: c * T, y: r * T, L: false, R: false, edgeAt: 4, clip: [c * T, r * T, 5, T] });
        } else if (face(c, r + 1)) {
          add("wall_top_mid", c, r);   // 1-tall wall: lip drawn over the floor above it
        }
      }
    }
  }
  function wallPieces() { return pieces; }

  // One tile of wall top: two courses of stone slabs, then the tileset's lip.
  // L / R: floor on that side (dark edge). edgeAt: x of a dark edge for corner slices.
  const SEAM = "#222222", STONE = "#aa8d7a", HI = "#d3bfa9";
  function drawBand(ctx, p) {
    const { x, y } = p;
    ctx.fillStyle = STONE; ctx.fillRect(x, y + 1, T, 11);
    ctx.fillStyle = HI; ctx.fillRect(x, y + 4, T, 1); ctx.fillRect(x, y + 11, T, 1);
    ctx.fillStyle = SEAM;
    ctx.fillRect(x, y, T, 1); ctx.fillRect(x, y + 5, T, 1);              // floor edge, course seam
    for (const sx of [4, 11]) ctx.fillRect(x + sx, y + 1, 1, 4);         // slab joints, upper course
    for (const sx of [1, 8, 15]) ctx.fillRect(x + sx, y + 6, 1, 6);      // lower course
    Sprites.draw(ctx, "wall_top_mid", x, y, { ax: 0, ay: 0 });           // lip
    if (p.L) ctx.fillRect(x, y, 1, T);
    if (p.R) ctx.fillRect(x + T - 1, y, 1, T);
    if (p.edgeAt !== undefined) ctx.fillRect(x + p.edgeAt, y, 1, T);
  }

  function drawWalls(ctx, time) {
    for (const p of pieces) {
      if (p.clip) { ctx.save(); ctx.beginPath(); ctx.rect(p.clip[0], p.clip[1], p.clip[2], p.clip[3]); ctx.clip(); }
      if (p.n === "band") drawBand(ctx, p);
      else Sprites.draw(ctx, p.n, p.x, p.y, { ax: 0, ay: 0 });
      if (p.clip) ctx.restore();
    }
    for (const t of torches) {
      Sprites.draw(ctx, "torch_f" + ((Math.floor(time * 10) + t.seed) % 8), t.c * T, t.r * T - 9, { ax: 0, ay: 0 });
    }
    drawDoors(ctx);
  }

  return {
    load, solidAt, boxBlocked, drawFloor, drawWalls,
    tileAt: (c, r) => cell(c, r), wallPieces,
    // Everything static the level draws (used for the lighting mask).
    drawStatic: ctx => { drawFloor(ctx); drawWalls(ctx, 0); },
    width: () => (grid[0] || []).length, height: () => grid.length,
    props: () => props.concat(blockerList()), torches: () => torches,
    addBlocker, blockerAt, removeBlocker, blockerList,
    findDoorSpots, addDoor, updateDoors, closedDoors, sightLine, doorBetween, sealedTiles,
    export: exportMap, import: importMap, doorStates, setDoorStates
  };
})();
