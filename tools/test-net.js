// Network tests: the real relay on a spare local port. Run by tools/test.js, or alone:
//   node tools/test-net.js
const path = require("path"), { spawnSync } = require("child_process");
// Node 20 has WebSocket behind a flag; Node 22+ has it built in.
if (typeof WebSocket === "undefined") {
  const r = spawnSync(process.execPath, ["--experimental-websocket", "--no-warnings", __filename], { stdio: "inherit" });
  process.exit(r.status === null ? 1 : r.status);
}
const relay = require(path.join(__dirname, "..", "server", "relay.js"));

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, what, ms = 3000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(5)) { const v = fn(); if (v) return v; }
  throw new Error("timed out waiting for " + what);
}
const check = (ok, what) => { if (!ok) throw new Error(what); };

// A raw connection to the relay that remembers everything it receives.
async function connect(port) {
  const ws = new WebSocket("ws://127.0.0.1:" + port), got = [];
  let closed = false;
  ws.onmessage = e => got.push(JSON.parse(e.data));
  ws.onclose = () => { closed = true; };
  await until(() => ws.readyState === 1, "connection");
  return {
    ws, got, send: o => ws.send(typeof o === "string" ? o : JSON.stringify(o)),
    next: (t, what) => until(() => { const i = got.findIndex(m => m.t === t); return i >= 0 && got.splice(i, 1)[0]; }, what || t),
    closed: () => until(() => closed, "close")
  };
}

const tests = [
  ["relay: only home network addresses and pages", async () => {
    for (const a of ["127.0.0.1", "::1", "10.1.2.3", "192.168.1.20", "172.16.0.5", "::ffff:192.168.0.9", "fd12::1"]) check(relay.isPrivateAddress(a), a + " refused");
    for (const a of ["8.8.8.8", "172.32.0.1", "192.169.1.1", "2001:db8::1", "::ffff:1.2.3.4", ""]) check(!relay.isPrivateAddress(a), a + " allowed");
    for (const o of [undefined, "http://192.168.1.20:8093", "http://localhost:8000", "http://gamebox:8093", "http://gamebox.local"]) check(relay.isHomeOrigin(o), o + " refused");
    for (const o of ["https://example.com", "https://someone.github.io", "null"]) check(!relay.isHomeOrigin(o), o + " allowed");
  }],
  ["relay: rooms with 4-letter codes pass messages between host and guests", async port => {
    const host = await connect(port);
    host.send({ t: "host" });
    const { code } = await host.next("hosted");
    check(/^[A-HJ-NP-Z]{4}$/.test(code), "code " + code);
    const a = await connect(port), b = await connect(port);
    a.send({ t: "join", code: code.toLowerCase() });
    const ida = (await a.next("joined")).id;
    b.send({ t: "join", code });
    const idb = (await b.next("joined")).id;
    check((await host.next("peer")).id === ida && (await host.next("peer")).id === idb, "host was not told about its guests");
    a.send({ t: "msg", d: { hi: 1 } });
    const m = await host.next("msg");
    check(m.from === ida && m.d.hi === 1, "guest -> host");
    host.send({ t: "msg", d: "all" });
    check((await a.next("msg")).d === "all" && (await b.next("msg")).d === "all", "host -> everyone");
    host.send({ t: "msg", to: idb, d: "b only" });
    check((await b.next("msg")).d === "b only", "host -> one guest");
    await sleep(30);
    check(!a.got.some(x => x.t === "msg"), "a private message reached the wrong guest");
    // Full room, unknown code.
    const c = await connect(port), d = await connect(port);
    c.send({ t: "join", code }); await c.next("joined");
    d.send({ t: "join", code }); check((await d.next("error")).why === "room is full", "5th player let in");
    d.send({ t: "join", code: "ZZZZ" }); await d.next("error");
    // A guest leaves; then the host leaves and the room closes.
    a.ws.close();
    check((await host.next("left")).id === ida, "host was not told a guest left");
    host.ws.close();
    await b.next("closed");
    d.send({ t: "join", code }); check((await d.next("error")).why === "no such room", "the room outlived its host");
    for (const x of [b, c, d]) x.ws.close();
  }],
  ["relay: oversized, too fast and broken messages are cut off", async port => {
    const big = await connect(port); big.send({ t: "join", code: "x".repeat(relay.LIMITS.guestBytes) }); await big.closed();
    const bad = await connect(port); bad.send("not json"); await bad.closed();
    const fast = await connect(port);
    for (let i = 0; i < relay.LIMITS.guestRate + 20; i++) fast.send({ t: "nothing" });
    await fast.closed();
  }]
];

(async () => {
  const server = await relay.start({ port: 0, host: "127.0.0.1" });
  let failed = false;
  for (const [label, fn] of tests) {
    try { await fn(server.port, server); console.log("OK    " + label); }
    catch (e) { console.log("FAIL  " + label); console.log("      " + (e.stack || e.message)); failed = true; break; }
  }
  server.close();
  process.exit(failed ? 1 : 0);
})();
