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
    props = []; torches = []; blockers = new Map(); doors = [];
    grid.forEach((row, r) => row.forEach((ch, c) => {
      if (ch === "C") {
        const x = c * T + T / 2, y = (r + 1) * T;
        props.push({ y, draw: ctx => Sprites.draw(ctx, "column", x, y) });
      }
      // Torches on wall faces (wall with floor below), spaced apart.
      const roomy = isOpen(cell(c - 1, r + 1)) && isOpen(cell(c + 1, r + 1)) && isOpen(cell(c, r + 2));
      if (rule !== "none" && (rule === "all" || roomy) &&
          ch === "#" && isOpen(cell(c, r + 1)) && Math.random() < (rule === "rooms" ? 0.35 : 0.18) &&
          !torches.some(t => t.r === r && Math.abs(t.c - c) < 4)) {
        torches.push({ c, r, x: c * T + 8, y: r * T + 3, seed: Math.floor(Math.random() * 8) });
      }
    }));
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
      else Sprites.draw(ctx, d.open ? "arch_door_open" : "arch_door_closed", d.c * T + 16, (d.r + 1) * T);
    }
  }

  // Side doors seen from above: a wooden door edge-on in the wall gap.
  // Closed: a plank across the 2-tile gap. Open: swung against the wall.
  function drawSideDoor(ctx, d) {
    const x = d.c * T, y = d.r * T;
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

  function drawWalls(ctx, time) {
    grid.forEach((row, r) => row.forEach((ch, c) => {
      if (ch !== "#") return;
      Sprites.draw(ctx, open(c, r + 1) ? "wall_mid" : "wall_top_mid", c * T, r * T, { ax: 0, ay: 0 });
    }));
    for (const t of torches) {
      Sprites.draw(ctx, "torch_f" + ((Math.floor(time * 10) + t.seed) % 8), t.c * T, t.r * T - 9, { ax: 0, ay: 0 });
    }
    drawDoors(ctx);
  }

  return {
    load, solidAt, boxBlocked, drawFloor, drawWalls,
    tileAt: (c, r) => cell(c, r),
    width: () => (grid[0] || []).length, height: () => grid.length,
    props: () => props.concat(blockerList()), torches: () => torches,
    addBlocker, blockerAt, removeBlocker, blockerList,
    findDoorSpots, addDoor, updateDoors
  };
})();
