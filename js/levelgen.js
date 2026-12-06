const LevelGen = {
  randInt(a, b) {
    return Math.floor(Math.random() * (b - a + 1)) + a;
  },
  generate(width, height, floor) {
    const grid = Array.from({ length: height }, () => Array(width).fill('#'));
    const rooms = [];
    for (let i = 0; i < 80 && rooms.length < 8; i++) {
      const w = this.randInt(5, 10), h = this.randInt(4, 7);
      const x = this.randInt(1, width - w - 2), y = this.randInt(2, height - h - 2);
      if (!rooms.some(r => this.overlaps(r, x, y, w, h))) {
        for (let j = 0; j < w; j++) {
          for (let k = 0; k < h; k++) {
            grid[y + k][x + j] = '.';
          }
        }
        rooms.push({ x, y, w, h, cx: x + Math.floor(w / 2), cy: y + Math.floor(h / 2) });
      }
    }
    for (let i = 1; i < rooms.length; i++) {
      const a = rooms[i - 1], b = rooms[i];
      for (let x = Math.min(a.cx, b.cx); x <= Math.max(a.cx, b.cx); x++) {
        grid[a.cy][x] = grid[a.cy + 1][x] = '.';
      }
      for (let y = Math.min(a.cy, b.cy); y <= Math.max(a.cy, b.cy); y++) {
        grid[y][b.cx] = grid[y][b.cx + 1] = '.';
      }
    }
    const rows = grid.map(r => r.join(''));
    const start = { x: rooms[0].cx, y: rooms[0].cy };
    const stairs = { x: rooms[rooms.length - 1].cx, y: rooms[rooms.length - 1].cy };
    const spawns = [];
    for (let i = 1; i < rooms.length; i++) {
      const room = rooms[i];
      const count = Math.min(6, 1 + floor);
      for (let j = 0; j < count; j++) {
        let found = false;
        for (let t = 0; t < 20 && !found; t++) {
          const x = this.randInt(room.x, room.x + room.w - 1);
          const y = this.randInt(room.y, room.y + room.h - 1);
          if (grid[y][x] === '.' && !spawns.some(s => s.x === x && s.y === y)) {
            spawns.push({ x, y });
            found = true;
          }
        }
      }
    }
    return { rows, start, stairs, spawns };
  },
  overlaps(r1, x, y, w, h) {
    const x1 = r1.x, y1 = r1.y, w1 = r1.w, h1 = r1.h;
    return x < x1 + w1 && x + w > x1 && y < y1 + h1 && y + h > y1;
  }
};
