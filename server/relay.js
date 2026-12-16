#!/usr/bin/env node
// The Depths relay: lets browsers on the home network play together.
// It creates rooms with 4-letter codes and passes messages between the people in a room.
// It stores nothing, limits message size and rate, and closes empty rooms.
// No npm packages: the small part of WebSocket it needs is written here.
// HOME NETWORK ONLY: connections from public addresses and from public websites are refused.
//
// Messages are JSON text.
//   to the relay:   { t: "host" }   { t: "join", code }   { t: "msg", d, to? }
//   from the relay: { t: "hosted", code }   { t: "joined", id }   { t: "error", why }
//                   to the host: { t: "peer", id }  { t: "left", id }  { t: "msg", from, d }
//                   to a guest:  { t: "msg", d }    { t: "closed" } (the host left)
const http = require("http"), crypto = require("crypto");

const DEFAULT_PORT = 8097;                         // the game (js/net.js) uses the same; a test checks they match
const LIMITS = {
  rooms: 20, guests: 3, connections: 100,
  hostBytes: 256 * 1024, guestBytes: 4 * 1024,        // largest single message
  hostRate: 200, guestRate: 150,                      // messages per second
  hostBandwidth: 3 * 1024 * 1024, guestBandwidth: 200 * 1024,   // bytes per second
  backlog: 2 * 1024 * 1024,                           // unsent bytes before a slow connection is dropped
  pingEvery: 5000, deadAfter: 15000,
  lonely: 30000                                       // a connection that never hosts or joins
};
const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";     // no I or O: they look like 1 and 0

// Home network addresses: loopback, RFC 1918, link-local and IPv6 unique-local.
function isPrivateAddress(a) {
  a = String(a || "").toLowerCase().replace(/^::ffff:/, "");
  if (a === "::1" || /^f[cd][0-9a-f]{2}:/.test(a) || /^fe80:/.test(a)) return true;
  const m = a.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return false;
  const p = +m[1], q = +m[2];
  return p === 127 || p === 10 || (p === 192 && q === 168) || (p === 172 && q >= 16 && q <= 31) || (p === 169 && q === 254);
}
// The page that opened the connection must itself come from the home network
// (this stops a website on the internet from using the relay through your browser).
function isHomeOrigin(origin) {
  if (!origin) return true;                          // not a browser (tests)
  let host;
  try { host = new URL(origin).hostname.replace(/^\[|\]$/g, ""); } catch (e) { return false; }
  return isPrivateAddress(host) || host === "localhost" || /\.(local|lan|home|home\.arpa)$/.test(host) || !/[.:]/.test(host);
}

// ---- WebSocket framing ----
function frame(opcode, payload) {
  const n = payload.length;
  const head = n < 126 ? Buffer.from([0x80 | opcode, n])
    : n < 65536 ? Buffer.from([0x80 | opcode, 126, n >> 8, n & 255])
    : Buffer.from([0x80 | opcode, 127, 0, 0, 0, 0, (n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
  return Buffer.concat([head, payload]);
}

function start({ port = DEFAULT_PORT, host = "0.0.0.0", log = () => {} } = {}) {
  const rooms = new Map(), conns = new Set();

  function send(c, obj) {
    if (c.gone) return;
    c.socket.write(frame(1, Buffer.from(JSON.stringify(obj))));
    if (c.socket.writableLength > LIMITS.backlog) drop(c);
  }

  function drop(c, why) {
    if (c.gone) return;
    if (why) { send(c, { t: "error", why }); log("dropped a connection: " + why); }
    c.gone = true;
    conns.delete(c);
    c.socket.end(frame(8, Buffer.alloc(0)));
    setTimeout(() => c.socket.destroy(), 500).unref();
    const room = c.room;
    if (!room) return;
    if (room.host === c) {                           // the host left: the room closes
      rooms.delete(room.code);
      for (const g of room.guests.values()) { g.room = null; send(g, { t: "closed" }); }
      log("room closed");
    } else {
      room.guests.delete(c.id);
      send(room.host, { t: "left", id: c.id });
    }
  }

  function newCode() {
    for (;;) {
      let s = "";
      for (let i = 0; i < 4; i++) s += CODE_LETTERS[crypto.randomInt(CODE_LETTERS.length)];
      if (!rooms.has(s)) return s;
    }
  }

  function message(c, text) {
    let m;
    try { m = JSON.parse(text); } catch (e) { return drop(c, "bad message"); }
    if (!m || typeof m !== "object") return drop(c, "bad message");
    if (m.t === "host" && !c.room) {
      if (rooms.size >= LIMITS.rooms) return drop(c, "too many rooms");
      const room = { code: newCode(), host: c, guests: new Map(), nextId: 1 };
      rooms.set(room.code, room);
      c.room = room;
      send(c, { t: "hosted", code: room.code });
      log("room opened");
    } else if (m.t === "join" && !c.room) {
      const room = rooms.get(String(m.code || "").toUpperCase());
      if (!room) return send(c, { t: "error", why: "no such room" });
      if (room.guests.size >= LIMITS.guests) return send(c, { t: "error", why: "room is full" });
      c.room = room; c.id = room.nextId++;
      room.guests.set(c.id, c);
      send(c, { t: "joined", id: c.id });
      send(room.host, { t: "peer", id: c.id });
    } else if (m.t === "msg" && c.room) {
      if (c.room.host !== c) send(c.room.host, { t: "msg", from: c.id, d: m.d });
      else if (m.to !== undefined) { const g = c.room.guests.get(m.to); if (g) send(g, { t: "msg", d: m.d }); }
      else for (const g of c.room.guests.values()) send(g, { t: "msg", d: m.d });
    }
  }

  // Reads whole frames out of the connection's buffer.
  function read(c, chunk) {
    c.seen = Date.now();
    c.buf = Buffer.concat([c.buf, chunk]);
    while (!c.gone && c.buf.length >= 2) {
      const b0 = c.buf[0], b1 = c.buf[1], opcode = b0 & 15, fin = !!(b0 & 0x80);
      if (!(b1 & 0x80)) return drop(c, "unmasked frame");
      let len = b1 & 127, at = 2;
      if (len === 126) { if (c.buf.length < 4) return; len = c.buf.readUInt16BE(2); at = 4; }
      else if (len === 127) { if (c.buf.length < 10) return; len = Number(c.buf.readBigUInt64BE(2)); at = 10; }
      const isHost = !!c.room && c.room.host === c;
      // A guest that has not joined yet is held to the guest limit; the host's first message is tiny.
      const max = isHost ? LIMITS.hostBytes : LIMITS.guestBytes;
      if (len + c.partLen > max) return drop(c, "message too big");
      if (c.buf.length < at + 4 + len) return;
      const mask = c.buf.subarray(at, at + 4), data = Buffer.from(c.buf.subarray(at + 4, at + 4 + len));
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
      c.buf = c.buf.subarray(at + 4 + len);

      const now = Date.now();
      if (now - c.windowStart >= 1000) { c.windowStart = now; c.count = 0; c.bytes = 0; }
      c.count++; c.bytes += len;
      if (c.count > (isHost ? LIMITS.hostRate : LIMITS.guestRate) || c.bytes > (isHost ? LIMITS.hostBandwidth : LIMITS.guestBandwidth)) return drop(c, "too fast");

      if (opcode === 8) return drop(c);
      if (opcode === 9) { c.socket.write(frame(10, data)); continue; }
      if (opcode === 10) continue;
      if (opcode !== 1 && opcode !== 0) return drop(c, "text only");
      c.parts.push(data); c.partLen += data.length;
      if (!fin) continue;
      const whole = Buffer.concat(c.parts).toString("utf8");
      c.parts = []; c.partLen = 0;
      message(c, whole);
    }
  }

  const server = http.createServer((req, res) => { res.writeHead(200, { "Content-Type": "text/plain" }); res.end("The Depths relay is running.\n"); });
  server.on("upgrade", (req, socket) => {
    socket.on("error", () => {});
    const key = req.headers["sec-websocket-key"];
    if (!key || !isPrivateAddress(socket.remoteAddress) || !isHomeOrigin(req.headers.origin) || conns.size >= LIMITS.connections) {
      log("refused a connection");
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    const accept = crypto.createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
    socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n");
    socket.setNoDelay(true);
    const now = Date.now();
    const c = { socket, buf: Buffer.alloc(0), parts: [], partLen: 0, room: null, id: 0, gone: false, born: now, seen: now, windowStart: now, count: 0, bytes: 0 };
    conns.add(c);
    socket.on("data", chunk => read(c, chunk));
    socket.on("close", () => drop(c));
    socket.on("end", () => drop(c));
  });

  const timer = setInterval(() => {
    const now = Date.now();
    for (const c of [...conns]) {
      if (now - c.seen > LIMITS.deadAfter || (!c.room && now - c.born > LIMITS.lonely)) drop(c);
      else c.socket.write(frame(9, Buffer.alloc(0)));
    }
  }, LIMITS.pingEvery);

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => resolve({
      port: server.address().port,
      rooms: () => rooms.size,
      close() { clearInterval(timer); for (const c of [...conns]) drop(c); server.close(); server.closeAllConnections(); }
    }));
  });
}

module.exports = { start, isPrivateAddress, isHomeOrigin, LIMITS, DEFAULT_PORT };

if (require.main === module) {
  const port = +process.env.PORT || DEFAULT_PORT;
  start({ port, log: s => console.log(new Date().toISOString() + " " + s) }).then(() => console.log("The Depths relay is listening on port " + port));
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => process.exit(0));
}
