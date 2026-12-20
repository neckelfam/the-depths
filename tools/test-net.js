// Network tests: the real relay on a spare local port. Run by tools/test.js, or alone:
//   node tools/test-net.js
const fs = require("fs"), path = require("path"), vm = require("vm"), { spawnSync } = require("child_process");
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


// ---- A whole game in a fake browser (like tools/test.js), with a real WebSocket ----
const ROOT = path.join(__dirname, "..");
function browser(port, userAgent = "Mozilla/5.0 (X11; Linux x86_64)", extra = {}) {
  const ctx2d = new Proxy({ measureText: s => ({ width: String(s).length * 4 }) }, {
    get: (t, k) => k in t ? t[k] : (/^create(Radial|Linear)Gradient$/.test(k) ? () => ({ addColorStop() {} }) : () => {}),
    set: (t, k, v) => (t[k] = v, true)
  });
  const canvas = () => ({ width: 0, height: 0, style: {}, getContext: () => ctx2d });
  const store = {};
  const env = vm.createContext({
    console, WebSocket, setTimeout, clearTimeout, URL,
    performance: { now: () => performance.now() }, innerWidth: 1000, innerHeight: 600,
    addEventListener() {}, requestAnimationFrame() {},
    navigator: { getGamepads: () => [], userAgent },
    document: { getElementById: canvas, createElement: canvas },
    localStorage: { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = String(v); } },
    Image: function () { this.complete = true; this.naturalWidth = 16; this.naturalHeight = 16; },
    NET_CONFIG: { relay: "ws://127.0.0.1:" + port }, location: { protocol: "http:", hostname: "127.0.0.1" }, ...extra
  });
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  for (const [, src] of html.matchAll(/<script src="([^"]+)"/g)) {
    if (src !== "js/main.js") vm.runInContext(fs.readFileSync(path.join(ROOT, src), "utf8"), env, { filename: src });
  }
  const run = code => vm.runInContext(code, env, { timeout: 5000 });
  run(`Net.available = true; setScene(Lobby);
       var heard = []; { const play = Sound.play; Sound.play = (n, p, v) => { heard.push(n); play(n, p, v); }; }`);
  return run;
}
// One frame of the game loop in each browser, about 60 times a second.
async function pump(games, n = 1) {
  for (let i = 0; i < n; i++) {
    for (const g of games) g(`Input.update(); Game.scene.update(1 / 60); NetHost.frame(); Game.scene.draw();`);
    await sleep(16);
  }
}
async function pumpUntil(games, fn, what, ms = 6000) {
  for (const end = Date.now() + ms; Date.now() < end;) { if (fn()) return; await pump(games); }
  throw new Error("timed out waiting for " + what);
}
async function press(games, g, key) {
  g(`Input.keyDown("${key}")`); await pump(games, 4);
  g(`Input.keyUp("${key}")`); await pump(games, 8);
}

async function twoPlayers(port) {
  const host = browser(port), guest = browser(port), both = [host, guest];
  host(`NetMenu.open(); NetMenu.choose("Host network game");`);
  await pumpUntil(both, () => host(`NetHost.active`), "the room to open");
  const code = host(`NetHost.code`);
  check(host(`NetMenu.screen === "hostinfo"`), "the host screen did not open: " + host(`NetMenu.screen`));
  host(`NetMenu.close()`);
  guest(`NetClient.join("${code}", e => { if (e) throw new Error(e); })`);
  await pumpUntil(both, () => guest(`Game.scene === NetClient`) && host(`NetHost.peers.size`) === 1, "the guest to join");
  return { host, guest, both, code };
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
  }],
  ["network game: join with the code, both pick a hero, same level on both screens", async port => {
    const g = await twoPlayers(port), { host, guest, both } = g;
    await press(both, host, "Space");
    await press(both, guest, "Enter");
    await pumpUntil(both, () => host(`Game.players.length`) === 2 && guest(`Game.players.length`) === 2, "two players in the lobby");
    check(host(`Game.players[1].device`) === "net:1:kb2", "host sees " + host(`Game.players[1].device`));
    check(guest(`Game.players[1].device`) === "kb2" && guest(`Input.isRemote(Game.players[0].device)`), "guest can't tell its own player from the host's");
    check(guest(`Input.label(Game.players[0].device)`) === "Network: keyboard", "remote label");
    await press(both, guest, "ArrowRight");
    await pumpUntil(both, () => guest(`Game.players[1].look`) === host(`Game.players[1].look`) && host(`Game.players[1].look !== Game.players[0].look`), "the guest's hero choice");
    await press(both, host, "Space");
    await press(both, guest, "Enter");
    await pumpUntil(both, () => guest(`NetClient.view`) === "Dungeon", "the level on the guest", 8000);
    await pump(both, 20);
    check(guest(`JSON.stringify(Room.export().rows)`) === host(`JSON.stringify(Room.export().rows)`), "different maps");
    check(guest(`Room.blockerList().length`) === host(`Room.blockerList().length`), "different crates");
    check(guest(`Dungeon.heroes.length`) === 2 && guest(`Dungeon.enemies.length`) === host(`Dungeon.enemies.length`), "different heroes or enemies");
    check(guest(`NetClient.joined()`), "guest thinks it is only watching");

    // The guest's keys move the guest's hero, on both screens.
    host(`Dungeon.enemies = []; Dungeon.startEnemies = 0; for (const h of Dungeon.heroes) h.inv = 999;`);
    const at = () => host(`[Dungeon.heroes[1].x, Dungeon.heroes[1].y]`);
    let moved = 0;
    for (const key of ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"]) {
      const [x, y] = at();
      guest(`Input.keyDown("${key}")`); await pump(both, 20); guest(`Input.keyUp("${key}")`); await pump(both, 20);
      moved = Math.max(moved, Math.hypot(at()[0] - x, at()[1] - y));
    }
    check(moved > 5, "the guest's hero did not move (" + moved + " px)");
    check(Math.hypot(guest(`Dungeon.heroes[1].x`) - at()[0], guest(`Dungeon.heroes[1].y`) - at()[1]) < 3, "guest draws the hero in the wrong place");

    // Sounds made on the host are heard on the guest; a broken crate disappears there too.
    guest(`heard.length = 0`);
    host(`Sound.play("coin", Dungeon.heroes[0]); Dungeon.hitBlocker(Room.blockerList("crate")[0]);`);
    await pumpUntil(both, () => guest(`heard.includes("coin") && heard.includes("crate")`), "sounds on the guest");
    await pumpUntil(both, () => guest(`Room.blockerList("crate").length`) === host(`Room.blockerList("crate").length`), "the crate to disappear");

    // Every kind of enemy, shot and effect can be drawn by the guest.
    host(`{ const h = Dungeon.heroes[0]; for (const h of Dungeon.heroes) { h.hp = h.maxHp = 999; }
      for (const t in GameData.enemies) { const e = Dungeon.makeEnemy(t, h.x + 40, h.y); e.hp = 999; e.update = () => {}; Dungeon.enemies.push(e); }
      Dungeon.enemies.find(e => e.type === "gulper").holding = null;
      Dungeon.enemyShot("ice", h.x, h.y - 30, h.x + 90, h.y - 30); Dungeon.enemyShot("fireball", h.x, h.y - 40, h.x + 90, h.y - 40);
      Dungeon.throwBomb(h.x, h.y, h.x + 60, h.y);
      Dungeon.pickups.push(new Pickup("gold", h.x + 90, h.y, 1), new Pickup("bag", h.x + 90, h.y + 9, 1));
      Fx.ring(Dungeon, h.x, h.y, 20, "#fff"); Fx.dust(Dungeon, h.x, h.y, 1);
      Dungeon.explosions.push(new Explosion(h.x + 120, h.y, 0, { color: [224, 120, 240] })); }`);
    await pump(both, 12);
    check(guest(`Dungeon.enemies.length`) === host(`Dungeon.enemies.length`), "guest is missing enemies");
    check(guest(`Dungeon.enemies.every(e => Number.isFinite(e.x) && Number.isFinite(e.y))`), "broken enemy positions");
    await pump(both, 60);
    host(`Dungeon.enemies = []; Dungeon.hostile = []; Dungeon.bombs = [];`);
    // A new level loads on the guest.
    host(`Dungeon.nextLevel(); Dungeon.enemies = []; Dungeon.startEnemies = 0; for (const h of Dungeon.heroes) h.inv = 999;`);
    await pumpUntil(both, () => guest(`Dungeon.level`) === host(`Dungeon.level`) && guest(`JSON.stringify(Room.export().rows)`) === host(`JSON.stringify(Room.export().rows)`), "the next level");

    // Shop: the guest buys on its own panel and gets ready.
    host(`Shop.open(Dungeon); Dungeon.heroes[1].gold = 500;`);
    await pumpUntil(both, () => guest(`!!Dungeon.shop`), "the shop on the guest");
    const hearts = host(`Dungeon.heroes[1].maxHp`);
    await press(both, guest, "Enter");
    check(host(`Dungeon.heroes[1].maxHp`) === hearts + 2, "the guest could not buy");
    for (let i = 0; i < 3; i++) await press(both, guest, "ArrowDown");
    await press(both, guest, "Enter");
    check(host(`Dungeon.shop && Dungeon.shop.ready[1] && !Dungeon.shop.ready[0]`), "the guest could not get ready");
    host(`Dungeon.shop.ready[0] = true`);
    await pumpUntil(both, () => guest(`NetClient.view === "Dungeon" && !Dungeon.shop`), "the shop to close");
    host(`Dungeon.enemies = []; Dungeon.startEnemies = 0; for (const h of Dungeon.heroes) h.inv = 999;`);

    // Weapon upgrade: the guest picks on its own panel, both see it, then the shop opens.
    host(`Upgrade.open(Dungeon)`);
    await pumpUntil(both, () => guest(`!!Dungeon.upgrade`), "the upgrade screen on the guest");
    await pump(both, 45);
    const choose = async downs => { for (let i = 0; i < downs; i++) await press(both, guest, "ArrowDown"); await press(both, guest, "Enter"); };
    await choose(0); await choose(3); await choose(1);
    await pumpUntil(both, () => guest(`!!(Dungeon.upgrade && Dungeon.upgrade.ready[1])`), "the guest's choice on both screens");
    check(host(`Dungeon.upgrade.pick[1].strength === "dmg" && Dungeon.upgrade.pick[1].style === "focus"`), "the guest's picks did not reach the host");
    host(`Dungeon.upgrade.pick[0] = { strength: "cheap", style: "area" }; Dungeon.upgrade.ready[0] = true;`);
    await pumpUntil(both, () => guest(`!Dungeon.upgrade && !!Dungeon.shop`), "the shop after the upgrade");
    check(guest(`Dungeon.heroes[1].up.style === "focus" && Dungeon.heroes[1].up.dmg === 1 && Dungeon.heroes[0].up.cheap === 1`), "upgrades not on the guest");
    host(`Dungeon.shop = null; Dungeon.enemies = []; Dungeon.startEnemies = 0; for (const h of Dungeon.heroes) h.inv = 999;`);
    await pumpUntil(both, () => guest(`!Dungeon.shop`), "the shop to close again");

    // Pause from the guest pauses everyone; the guest can resume but not change the host's settings.
    await press(both, guest, "KeyP");
    check(host(`Pause.active`) && guest(`Pause.active`), "pause did not reach both");
    await press(both, guest, "ArrowDown");
    await press(both, guest, "Enter");
    check(!host(`Controls.active`) && host(`Pause.active`), "the guest opened the host's controls page");
    await press(both, guest, "ArrowUp");
    await press(both, guest, "Enter");
    check(!host(`Pause.active`) && !guest(`Pause.active`), "the guest could not resume");

    // Game over: both enter initials, and both devices save the score.
    host(`for (const h of Dungeon.heroes) { h.inv = 0; h.dead = true; h.hp = 0; }`);
    await pumpUntil(both, () => host(`Game.scene === Dungeon && Dungeon.over > 0`), "game over");
    host(`Dungeon.over = 0.01`);
    await pumpUntil(both, () => guest(`NetClient.view`) === "GameOver", "game over on the guest");
    host(`GameOver.t = 10; GameOver.shown = GameOver.score;`);
    await pumpUntil(both, () => guest(`GameOver.phase`) === "stats", "stats on the guest");
    check(guest(`GameOver.stats.length`) === host(`Dungeon.heroes.length`) && guest(`typeof GameOver.stats[0].damage`) === "number", "stats not sent");
    host(`GameOver.t = 2`);
    await press(both, guest, "Enter");                  // any player in the party can move on
    await pumpUntil(both, () => guest(`GameOver.phase`) === "entry", "initials on the guest");
    await pump(both, 45);
    await press(both, guest, "ArrowUp");
    await press(both, guest, "Enter");
    await press(both, host, "Space");
    await pumpUntil(both, () => guest(`Scores.load().length`) === 1 && host(`Scores.load().length`) === 1, "the score on both devices", 8000);
    check(guest(`Scores.load()[0].names.join("-")`) === "AAA-BAA", "names " + guest(`Scores.load()[0].names.join("-")`));
    await pumpUntil(both, () => guest(`NetClient.view === "Lobby" && HighScores.active`), "the board on the guest");
    host(`NetHost.stop()`);
    await pumpUntil(both, () => guest(`Game.scene === Lobby`), "the guest to return to the lobby");
  }],
  ["network game: a guest's charge and power attacks reach the host, and the same bar, arrow, fire, bolts and flash show on both screens", async port => {
    const { host, guest, both } = await twoPlayers(port);
    await press(both, host, "Space");
    await press(both, guest, "Enter");
    await pumpUntil(both, () => host(`Game.players.length`) === 2 && guest(`Game.players.length`) === 2, "two players in the lobby");
    host(`Game.players[0].cls = "ranger"; Game.players[1].cls = "mage"; for (const p of Game.players) p.ready = true; Lobby.countdown = 0.01;`);
    await pumpUntil(both, () => guest(`NetClient.inDungeon() && Dungeon.heroes.length === 2`), "the level on the guest", 8000);
    // An open arena with enemies that stand still.
    const rows = ["####################################"]; for (let r = 1; r < 11; r++) rows.push("#" + (r === 8 ? "..U" : "...") + ".".repeat(31) + "#"); rows.push("####################################");
    host(`Levels[998] = { torches: "none", map: ${JSON.stringify(rows)} }; Dungeon.level = 997; Dungeon.nextLevel(); delete Levels[998]; Dungeon.enemies = []; Dungeon.startEnemies = 0;
          for (const h of Dungeon.heroes) { h.inv = 999; h.cd = 99; h.res = h.resMax; }
          Dungeon.heroes[0].x = 100; Dungeon.heroes[0].y = 140; Dungeon.heroes[1].x = 300; Dungeon.heroes[1].y = 140;
          var still = (t, x, y) => { const e = Dungeon.makeEnemy(t, x, y); e.hp = e.maxHp = 100; e.update = () => {}; Dungeon.enemies.push(e); return e; };
          for (let i = 0; i < 3; i++) still("goblin", 140 + i * 25, 140);
          for (let i = 0; i < 3; i++) still("skelet", 300 + 30 * Math.cos(i * 2), 140 + 30 * Math.sin(i * 2));`);
    await pumpUntil(both, () => guest(`Dungeon.enemies.length`) === 6 && guest(`Math.round(Dungeon.heroes[1].x)`) === 300, "the arena on the guest");
    guest(`var bars = 0, flames = 0, spins = 0, heard2 = []; { const d = Power.drawCharge; Power.drawCharge = (c, h, t) => { if (h.charge > 0) bars++; return d.call(Power, c, h, t); };
           const f = Power.drawFlames; Power.drawFlames = (c, e, t) => { flames++; return f.call(Power, c, e, t); };
           const sp = Power.drawSpin; Power.drawSpin = (c, h) => { if (h.spin > 0) spins++; return sp.call(Power, c, h); }; }
           heard.length = 0;`);
    // The guest holds attack: the host charges the guest's mage, and the guest draws the bar over it.
    guest(`Input.keyDown("Enter")`);
    await pumpUntil(both, () => host(`Dungeon.heroes[1].charge`) > 0.4 && guest(`Dungeon.heroes[1].charge`) > 0.2, "the guest's hero to charge on both screens");
    check(guest(`bars`) > 0, "the guest did not draw the charge bar");
    await pumpUntil(both, () => host(`Dungeon.heroes[1].charge`) >= 1 && guest(`Dungeon.heroes[1].charge`) >= 1, "a full bar");
    check(guest(`heard.includes("chargeReady") && heard.some(n => /^hum/.test(n))`), "charge sounds did not reach the guest: " + guest(`heard`));
    guest(`Input.keyUp("Enter")`);
    await pumpUntil(both, () => guest(`Dungeon.effects.some(f => f instanceof Bolt)`) && guest(`Dungeon.flash`) > 0.2, "bolts and the flash on the guest");
    check(host(`Dungeon.enemies.filter(e => e.hp < 100).length`) === 3 && host(`Dungeon.enemies.filter(e => e.hp === 92).length`) === 3, "lightning on the host: " + host(`Dungeon.enemies.map(e => e.hp)`));
    check(host(`Dungeon.heroes[1].powerCd`) > 1, "no cooldown after the power attack");
    check(guest(`heard.includes("thunder") && heard.includes("crackle")`), "no thunder on the guest");
    await pumpUntil(both, () => guest(`Dungeon.enemies.filter(e => e.hp === 92).length`) === 3, "the damage on the guest");
    // The host's own ranger: Fire Arrow flies, burns, and the guest sees the arrow and the flames.
    host(`Input.keyDown("Space"); Dungeon.heroes[0].cd = 99;`);
    await pumpUntil(both, () => guest(`Dungeon.heroes[0].charge`) > 0.3 && guest(`bars`) > 3, "the host's hero to charge on the guest");
    await pumpUntil(both, () => host(`Dungeon.heroes[0].charge`) >= 1, "a full bar on the host");
    host(`Input.keyUp("Space")`);
    await pumpUntil(both, () => guest(`Dungeon.projectiles.some(p => p.kind === "fire")`), "the fire arrow on the guest");
    await pumpUntil(both, () => guest(`Dungeon.enemies.some(e => e.burn > 0)`) && guest(`flames`) > 0, "burning enemies and flames on the guest");
    await pumpUntil(both, () => host(`Dungeon.enemies.filter(e => e.burn > 0).length`) === 3, "three burning enemies");
    check(host(`Dungeon.enemies.filter(e => e.burn > 0).length`) === 3, "three enemies should burn: " + host(`Dungeon.enemies.map(e => e.burn)`));
    // Whirlwind: the spin and its slash show on the guest too.
    host(`Dungeon.heroes[0].spin = 0.4; Dungeon.heroes[0].spinHits = 2;`);
    await pumpUntil(both, () => guest(`Dungeon.heroes[0].spin > 0 && spins > 0`), "the spin on the guest");
    host(`NetHost.stop()`);
    await pumpUntil(both, () => guest(`Game.scene === Lobby`), "the guest to return to the lobby");
  }],
  ["network game: a guest who drops loses their hero; if the host leaves, guests go to the lobby", async port => {
    const { host, guest, both, code } = await twoPlayers(port);
    // A phone joins by tapping an empty panel.
    guest(`Touch.available = true; Touch.taps.push({ x: Lobby.panelX(0) + 50, y: Lobby.PY + 90 })`);
    await pumpUntil(both, () => host(`Game.players.some(p => p.device === "net:1:touch")`), "a tap to join");
    await press(both, host, "Space");
    host(`for (const p of Game.players) p.ready = true; Lobby.countdown = 0.01;`);
    await pumpUntil(both, () => guest(`NetClient.inDungeon()`), "the level");
    check(guest(`Touch.heroInfo && Dungeon.heroes.some(h => h.p.device === "touch")`), "the phone can't find its own hero");
    host(`Shop.open(Dungeon)`);
    guest(`NetClient.leave()`);
    await pumpUntil(both, () => host(`Dungeon.heroes.length`) === 1, "the hero to leave");
    check(host(`Game.players.length === 1 && Dungeon.shop.ready.length === 1 && Game.scene === Dungeon`), "host state after a drop");
    await pump(both, 10);
    // Joining in the middle of a run means watching.
    guest(`NetClient.join("${code}", () => {})`);
    await pumpUntil(both, () => guest(`NetClient.inDungeon() && Dungeon.heroes.length === 1 && !NetClient.joined()`), "to watch");
    host(`NetHost.stop()`);
    await pumpUntil(both, () => guest(`Game.scene === Lobby`), "the guest to return to the lobby");
    check(/host left/i.test(guest(`NetMenu.message`)), "no message: " + guest(`NetMenu.message`));
  }],
  ["network game: wrong code, phones can't host, nothing shows on https pages", async port => {
    const g = browser(port);
    g(`var why = ""; NetClient.join("ZZZZ", e => { why = e; })`);
    await pumpUntil([g], () => g(`why`) !== "", "an answer");
    check(g(`why === "no such room" && Game.scene === Lobby`), "wrong code: " + g(`why`));
    const phone = browser(port, "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile");
    phone(`NetMenu.open(); NetMenu.choose("Host network game");`);
    check(phone(`!Net.canHost() && !NetHost.active && /laptop or desktop/.test(NetMenu.error)`), "a phone could host");
    check(g(`Net.canHost()`), "a desktop can't host");
    // GitHub Pages (https) cannot reach the home network: no network options there.
    const pages = browser(port, undefined, { location: { protocol: "https:", hostname: "someone.github.io" } });
    pages(`Net.init(); Net.probe(); setScene(Lobby)`);
    check(pages(`!Net.available && !Net.canUse()`), "network options on an https page");
    pages(`var drawn = []; ctx.fillText = s => drawn.push(s); Lobby.draw();`);
    check(!pages(`drawn.some(s => /network/i.test(s))`), "network button shown on an https page");
    g(`var drawn = []; ctx.fillText = s => drawn.push(s); Lobby.draw();`);
    check(g(`drawn.includes("Hosting needs a laptop or desktop") && drawn.includes("Network game (N)")`), "no network button or note on http: " + g(`drawn`));
  }],
  ["addresses: only home network addresses, ports, links, recent hosts (5, newest first, survive broken storage)", async port => {
    const g = browser(port);
    const ok = a => g(`Net.parseAddress(${JSON.stringify(a)})`);
    for (const a of ["192.168.0.10", "192.168.0.10:8097", "10.0.0.2:9000", "172.16.5.5", "172.31.255.255:1", "127.0.0.1:" + port, "localhost:8097", "my-pc.local", "Game.LOCAL:8097", "ws://192.168.0.9:8097", "ws://192.168.0.9:8097/"]) check(!ok(a).error, a + " refused: " + ok(a).error);
    check(ok("192.168.0.10").text === "192.168.0.10:" + g(`Net.DEFAULT_PORT`), "default port not added: " + ok("192.168.0.10").text);
    check(ok("Game.LOCAL:8097").text === "game.local:8097", "names are not lower-cased");
    for (const a of ["8.8.8.8", "172.32.0.1", "172.15.0.1", "192.169.1.1", "11.0.0.1", "192.168.1.256", "192.168.0.10.evil.com", "example.com", "evil.local.com", "192.168.1", "169.254.1.1", "", "   ", ":8097", "192.168.0.10:0", "192.168.0.10:70000", "192.168.0.10:abc", "-x.local", "a b.local"]) check(ok(a).error, a + " accepted");
    check(/home network/.test(ok("8.8.8.8").error) && /port/.test(ok("192.168.0.10:0").error), "unclear messages: " + ok("8.8.8.8").error);
    check(g(`Net.DEFAULT_PORT`) === relay.DEFAULT_PORT, "the game and the relay disagree about the default port");
    // The QR link.
    const link = g(`Net.makeLink("192.168.0.10:8097", "ABCD")`), l = g(`Net.parseLink(${JSON.stringify(link)})`);
    check(link === "depths://192.168.0.10:8097/ABCD" && l.text === "192.168.0.10:8097" && l.code === "ABCD", "link " + link);
    for (const bad of ["depths://8.8.8.8:8097/ABCD", "depths://192.168.0.10/ABC", "depths://192.168.0.10/ABIO", "http://192.168.0.10/ABCD", "hello"]) check(g(`!!Net.parseLink(${JSON.stringify(bad)}).error`), bad + " accepted");
    // Recent hosts.
    check(g(`Net.recent().length`) === 0, "recent hosts not empty");
    for (let i = 1; i <= 7; i++) g(`Net.remember("192.168.1.${i}:8097")`);
    g(`Net.remember("192.168.1.5")`);                       // already there with the default port: moves to the front
    g(`Net.remember("8.8.8.8")`);                           // refused: never saved
    check(g(`Net.recent().join(",")`) === "192.168.1.5:8097,192.168.1.7:8097,192.168.1.6:8097,192.168.1.4:8097,192.168.1.3:8097", "recent: " + g(`Net.recent().join(",")`));
    check(g(`Net.defaultJoin()`) === "192.168.1.5:8097", "default join address " + g(`Net.defaultJoin()`));
    const broken = browser(port, undefined, { localStorage: { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } } });
    broken(`Net.remember("192.168.1.9"); Net.setRelay("192.168.1.9:8097")`);
    check(broken(`Net.recent().length`) === 0, "broken storage");
    // Garbage in storage is ignored.
    const junk = browser(port); junk(`localStorage.setItem(Net.KEY.recent, "{not json"); localStorage.setItem(Net.KEY.last, "7")`);
    check(junk(`Net.recent().length`) === 0, "junk storage");
    // The saved relay replaces js/netconfig.js.
    check(g(`Net.relayText()`) === "127.0.0.1:" + port, "relay from netconfig: " + g(`Net.relayText()`));
    check(g(`!!Net.setRelay("8.8.8.8:1").error`) && g(`Net.relayText()`) === "127.0.0.1:" + port, "a public relay was saved");
    g(`Net.setRelay("192.168.1.30:9100")`);
    check(g(`Net.relayText()`) === "192.168.1.30:9100" && g(`Net.url()`) === "ws://192.168.1.30:9100", "saved relay not used: " + g(`Net.url()`));
  }],
  ["address menu: type or tap the address, number pad on controller and touch, test connection, recent hosts, join", async port => {
    const free = await new Promise(r => { const s = require("net").createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
    // Something that talks WebSocket but is not a Depths host.
    const crypto = require("crypto"), impostor = require("http").createServer();
    impostor.on("upgrade", (req, socket) => {
      const accept = crypto.createHash("sha1").update(req.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
      socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n\r\n");
      socket.write(Buffer.from([0x81, 2, 0x68, 0x69])); socket.on("error", () => {});
    });
    await new Promise(r => impostor.listen(0, "127.0.0.1", r));
    const fake = impostor.address().port;
    try {
      const host = browser(port), guest = browser(port, undefined, { NET_CONFIG: null }), both = [host, guest];
      host(`NetMenu.open(); NetMenu.choose("Host network game");`);
      await pumpUntil(both, () => host(`NetHost.active`), "the room to open");
      const code = host(`NetHost.code`);
      check(host(`NetHost.address`) === "127.0.0.1:" + port, "host address " + host(`NetHost.address`));
      guest(`NetMenu.open(); NetMenu.choose("Join game");`);
      check(guest(`NetMenu.screen`) === "join" && guest(`NetMenu.addr`) === "", "join screen: " + guest(`NetMenu.screen`));
      const labels = () => guest(`NetMenu.layout().map(o => o.label)`);
      check(!labels().includes("Scan QR code"), "scan offered outside the Android app");
      // Keyboard: typing works directly. A public address is refused with a message.
      const type = str => { for (const k of str) guest(`NetMenu.typed({ key: ${JSON.stringify(k)}, preventDefault() {} })`); };
      guest(`NetMenu.edit("join")`);
      check(guest(`NetMenu.screen`) === "address", "address screen");
      type("8.8.8.8:80"); guest(`NetMenu.typed({ key: "Enter" })`);
      check(guest(`NetMenu.screen === "address" && /home network/.test(NetMenu.error)`), "public address accepted: " + guest(`NetMenu.error`));
      for (let i = 0; i < 20; i++) guest(`NetMenu.typed({ key: "Backspace" })`);
      check(guest(`NetMenu.text`) === "", "backspace");
      type("127.0.0.1:" + free); guest(`NetMenu.typed({ key: "Enter" })`);
      check(guest(`NetMenu.screen === "join" && NetMenu.addr`) === "127.0.0.1:" + free, "typed address: " + guest(`NetMenu.addr`));
      // Test connection: nothing there / not a game host / a real host.
      const test = async addr => { guest(`NetMenu.addr = ${JSON.stringify(addr)}; NetMenu.status = null; NetMenu.test()`); await pumpUntil(both, () => guest(`NetMenu.status && !/^Testing/.test(NetMenu.status.text)`), "the test result"); return guest(`NetMenu.status`); };
      let r = await test("127.0.0.1:" + free);
      check(!r.ok && /Nothing answered/.test(r.text), "closed port: " + r.text);
      r = await test("127.0.0.1:" + fake);
      check(!r.ok && /not a Depths game host/.test(r.text), "impostor: " + r.text);
      r = await test("127.0.0.1:99999");
      check(!r.ok && /port/.test(r.text), "bad port: " + r.text);
      r = await test("8.8.8.8:" + port);
      check(!r.ok && /home network/.test(r.text), "public address tested: " + r.text);
      check(guest(`Net.recent().length`) === 0, "a failed test was remembered");
      r = await test("127.0.0.1:" + port);
      check(r.ok && /Connected/.test(r.text) && guest(`Net.recent()[0]`) === "127.0.0.1:" + port, "real host: " + r.text);
      // Number pad on a controller: d-pad moves over the keys, attack presses.
      guest(`NetMenu.addr = ""; NetMenu.edit("join")`);
      check(guest(`NetMenu.cur().label`) === "OK", "pad starts on OK");
      const pad = k => { guest(`NetMenu.press(${JSON.stringify(k)})`); };
      guest(`NetMenu.move(0, -1)`); check(guest(`NetMenu.cur().label`) === "Cancel", "left of OK");
      guest(`NetMenu.move(-1, 0)`); check(guest(`NetMenu.cur().label`) === "3", "up from Cancel: " + guest(`NetMenu.cur().label`));
      guest(`NetMenu.focus = 0; NetMenu.move(0, -1)`); check(guest(`NetMenu.cur().label`) === "⌫", "wraps to the right: " + guest(`NetMenu.cur().label`));
      guest(`NetMenu.move(-1, 0)`); check(guest(`NetMenu.cur().label`) === "OK", "wraps to the bottom: " + guest(`NetMenu.cur().label`));
      // Touch: tap every key of the address.
      const tapKey = k => { const o = guest(`NetMenu.layout().find(o => o.label === ${JSON.stringify(k)})`); guest(`NetMenu.tap({ x: ${o.x + o.w / 2}, y: ${o.y + o.h / 2} })`); };
      guest(`NetMenu.text = ""`);
      for (const k of "127.0.0.1:" + port) tapKey(k);
      tapKey("⌫"); tapKey(String(port).slice(-1));
      check(guest(`NetMenu.text`) === "127.0.0.1:" + port, "tapped address: " + guest(`NetMenu.text`));
      tapKey("Clear"); check(guest(`NetMenu.text`) === "", "clear");
      for (const k of "10.1.1.1:9") tapKey(k);
      tapKey("Cancel"); check(guest(`NetMenu.screen === "join" && NetMenu.addr`) === "", "cancel kept an address: " + guest(`NetMenu.addr`));
      guest(`NetMenu.edit("join")`); for (const k of "127.0.0.1:" + port) tapKey(k); tapKey("OK");
      check(guest(`NetMenu.screen === "join" && NetMenu.addr`) === "127.0.0.1:" + port, "OK keeps the address");
      // Room code: type the letters, then join; the recent host is one tap away next time.
      guest(`NetMenu.go("code", 0)`); type(code);
      check(guest(`NetMenu.code4()`) === code, "typed code " + guest(`NetMenu.code4()`));
      guest(`NetMenu.typed({ key: "Enter" })`);
      guest(`NetMenu.layout().find(o => o.label === "Join").act()`);
      await pumpUntil(both, () => guest(`Game.scene === NetClient`) && host(`NetHost.peers.size`) === 1, "to join with the typed address");
      check(guest(`!NetMenu.active && Net.load("last", "")`) === "127.0.0.1:" + port, "the joined address was not remembered");
      guest(`NetClient.leave()`); await pumpUntil(both, () => host(`NetHost.peers.size`) === 0, "the guest to leave");
      guest(`NetMenu.addr = ""; NetMenu.open(); NetMenu.go("join", 0)`);
      check(guest(`NetMenu.addr`) === "127.0.0.1:" + port, "last address not suggested: " + guest(`NetMenu.addr`));
      const recent = guest(`NetMenu.layout().find(o => o.kind === "small")`);
      guest(`NetMenu.addr = ""; NetMenu.tap({ x: ${recent.x + 5}, y: ${recent.y + 3} })`);
      check(guest(`NetMenu.addr`) === "127.0.0.1:" + port && guest(`NetMenu.cur().label`) === "Room code", "one tap on a recent host: " + guest(`NetMenu.addr`));
      // A wrong room code on a host that answers says so.
      guest(`NetMenu.setCode("ZZZZ"); NetMenu.join()`);
      await pumpUntil(both, () => guest(`NetMenu.screen === "join" && NetMenu.status`), "the wrong code message");
      check(/No game with that code/.test(guest(`NetMenu.status.text`)), "wrong code message: " + guest(`NetMenu.status.text`));
      // A controller: the d-pad moves over the join screen and attack presses.
      guest(`NetMenu.go("join", 0)`);
      guest(`NetMenu.move(1, 0)`); check(guest(`NetMenu.cur().label`) === "Room code", "pad down from Address");
      guest(`NetMenu.move(1, 0)`); guest(`NetMenu.move(0, 1)`); check(guest(`NetMenu.cur().label`) === "Test connection", "pad right to Test connection: " + guest(`NetMenu.cur().label`));
      // Every screen draws.
      for (const scr of ["menu", "join", "address", "code", "hostinfo", "wait"]) guest(`NetMenu.screen = "${scr}"; NetMenu.draw()`);
      host(`NetHost.stop()`);
    } finally { impostor.close(); }
  }],
  ["host screen: room code, address and QR code; the Windows app's relay starts and stops; the Android app scans the code", async port => {
    let started = 0, stopped = 0;
    const winApp = { startRelay: () => { started++; return Promise.resolve({ address: "127.0.0.1:" + port }); }, stopRelay: () => { stopped++; } };
    const host = browser(port, undefined, { NET_CONFIG: null, window: { DepthsApp: winApp } });
    check(host(`Net.canUse() && !Net.relayText() && !NetMenu.items().includes("Relay server")`), "windows app menu");
    host(`NetMenu.open(); NetMenu.choose("Host network game");`);
    await pumpUntil([host], () => host(`NetHost.active`), "the room to open");
    check(started === 1 && host(`NetMenu.screen`) === "hostinfo" && host(`NetHost.address`) === "127.0.0.1:" + port, "host screen " + host(`NetMenu.screen`));
    host(`var drawn = [], rects = []; ctx.fillText = s => drawn.push(s); ctx.fillRect = (x, y, w, h) => rects.push([ctx.fillStyle, x, y, w, h]); NetMenu.draw();`);
    check(host(`drawn.includes(NetHost.code) && drawn.includes(NetHost.address)`), "code and address not shown: " + host(`drawn`));
    const dark = host(`rects.filter(r => r[0] === "#000000").length`), white = host(`rects.filter(r => r[0] === "#ffffff").length`);
    check(white === 1 && dark > 150 && dark < 900, "QR code not drawn: " + dark + " dark, " + white + " white");
    const modules = host(`(() => { const q = qrcode(0, "M"); q.addData(Net.makeLink(NetHost.address, NetHost.code)); q.make(); return q.getModuleCount(); })()`);
    check(modules >= 25 && modules <= 41, "QR size " + modules);
    host(`NetMenu.screen = "menu"; NetMenu.focus = 1;;`);
    check(host(`NetMenu.items().join()`) === "Join info,Stop hosting,Back", "menu while hosting");
    // A guest on the Android app: "Scan QR code" reads the host's code and joins.
    const link = host(`Net.makeLink(NetHost.address, NetHost.code)`);
    let scans = 0;
    const android = browser(port, "Mozilla/5.0 (Linux; Android 14) Mobile", { NET_CONFIG: null, window: { DepthsApp: { scanQr: () => { scans++; return Promise.resolve(link); } } } });
    android(`NetMenu.open(); NetMenu.choose("Join game");`);
    check(android(`NetMenu.layout().some(o => o.label === "Scan QR code") && !Net.canHost()`), "no scan button in the Android app");
    android(`NetMenu.layout().find(o => o.label === "Scan QR code").act()`);
    await pumpUntil([host, android], () => android(`Game.scene === NetClient`) && host(`NetHost.peers.size`) === 1, "the scanned code to join");
    check(scans === 1 && android(`Net.recent()[0]`) === "127.0.0.1:" + port, "scan and remember");
    // A scan of something else is refused with a message.
    const other = browser(port, "Mozilla/5.0 (Linux; Android 14) Mobile", { NET_CONFIG: null, window: { DepthsApp: { scanQr: () => Promise.resolve("https://example.com") } } });
    other(`NetMenu.open(); NetMenu.choose("Join game"); NetMenu.scan()`);
    await pumpUntil([host, other], () => other(`NetMenu.status && /not a game code/.test(NetMenu.status.text)`), "a message for a wrong QR code");
    host(`NetHost.stop()`);
    check(stopped >= 1 && !host(`NetHost.active`), "the app's relay was not stopped");
    // Hosting needs the relay to answer: a failed start stops it again and says why.
    const before = stopped, bad = browser(port, undefined, { NET_CONFIG: null, window: { DepthsApp: { startRelay: () => Promise.reject(new Error("port in use")), stopRelay: () => { stopped++; } } } });
    bad(`NetMenu.open(); NetMenu.choose("Host network game");`);
    await pumpUntil([bad], () => bad(`NetMenu.screen === "menu" && NetMenu.error`), "an error");
    check(/port in use/.test(bad(`NetMenu.error`)) && stopped === before + 1, "failed start: " + bad(`NetMenu.error`));
    // A plain browser needs a relay address first (Relay server in the menu).
    const plain = browser(port, undefined, { NET_CONFIG: null });
    plain(`NetMenu.open(); NetMenu.choose("Host network game");`);
    check(plain(`/relay server/i.test(NetMenu.error) && NetMenu.items().includes("Relay server")`), "no hint about the relay: " + plain(`NetMenu.error`));
    plain(`NetMenu.screen = "menu"; NetMenu.choose("Relay server")`);
    for (const k of "127.0.0.1:" + port) plain(`NetMenu.press(${JSON.stringify(k)})`);
    plain(`NetMenu.press("OK")`);
    check(plain(`NetMenu.screen === "menu" && Net.relayText()`) === "127.0.0.1:" + port, "relay not saved: " + plain(`Net.relayText()`));
    plain(`NetMenu.choose("Host network game")`);
    await pumpUntil([plain], () => plain(`NetHost.active`), "hosting through the saved relay");
    plain(`NetHost.stop()`);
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
