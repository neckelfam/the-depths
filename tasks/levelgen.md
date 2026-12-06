output: js/levelgen.js
---
Write the file js/levelgen.js. It must define one global object named LevelGen
with one method, generate(width, height, floor).

generate(width, height, floor) returns { rows, start, stairs, spawns }:
- rows: an array of `height` strings, each exactly `width` characters long.
  "#" is wall, "." is floor, "S" is stairs.
- start and stairs: { x, y } in tile coordinates (x = column, y = row).
- spawns: an array of { x, y } tile coordinates for enemies.

Write a helper function randInt(a, b) that returns a random integer from a to
b inclusive.

Algorithm:
1. Make a 2D array grid with `height` rows and `width` columns, all "#".
2. Place rooms. Repeat up to 80 tries, stopping when 8 rooms are placed:
   w = randInt(5, 10), h = randInt(4, 7),
   x = randInt(1, width - w - 2), y = randInt(2, height - h - 2).
   Skip the try if the rectangle grown by 2 tiles on every side overlaps any
   room already placed. Otherwise set every cell inside it to "." and save
   { x, y, w, h, cx, cy } where cx = x + Math.floor(w / 2) and
   cy = y + Math.floor(h / 2).
3. Corridors 2 tiles wide. For each room i from 1 to the last, with a = room
   i-1 and b = room i:
   - Horizontal: for every column from min(a.cx, b.cx) to max(a.cx, b.cx)
     set rows a.cy and a.cy + 1 to ".".
   - Vertical: for every row from min(a.cy, b.cy) to max(a.cy, b.cy)
     set columns b.cx and b.cx + 1 to ".".
   Use a helper carve(x, y) that only sets "." when 1 <= x <= width - 2 and
   2 <= y <= height - 2.
4. start = { x: room0.cx, y: room0.cy }.
   stairs = center of the last room. Set that grid cell to "S".
5. spawns: for every room except room 0, add Math.min(6, 1 + floor) spawns.
   Each is a random cell inside that room whose grid value is "."
   (try up to 20 times per spawn, skip it if none found).
6. rows = each grid row joined with join(""). Return the object.

Keep it under 80 lines. Only use the globals listed in the contract (this file
needs none of them).
