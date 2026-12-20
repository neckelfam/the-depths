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
function browser(port, userAgent = "Mozilla/5.0 (X11; Linux x86_64)") {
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
    NET_CONFIG: { relay: "ws://127.0.0.1:" + port }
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
  host(`NetMenu.open(); NetMenu.choose();`);
  await pumpUntil(both, () => host(`NetHost.active`), "the room to open");
  const code = host(`NetHost.code`);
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
  ["network game: wrong code, phones can't host, nothing shows without a relay", async port => {
    const g = browser(port);
    g(`var why = ""; NetClient.join("ZZZZ", e => { why = e; })`);
    await pumpUntil([g], () => g(`why`) !== "", "an answer");
    check(g(`why === "no such room" && Game.scene === Lobby`), "wrong code: " + g(`why`));
    const phone = browser(port, "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile");
    phone(`NetMenu.open(); NetMenu.sel = 0; NetMenu.choose();`);
    check(phone(`!Net.canHost() && !NetHost.active && /laptop or desktop/.test(NetMenu.error)`), "a phone could host");
    check(g(`Net.canHost()`), "a desktop can't host");
    const off = browser(1);
    off(`Net.available = false; Net.probe()`);
    await pump([off], 20);
    check(off(`!Net.available`), "relay reported as reachable");
    off(`var drawn = []; ctx.fillText = s => drawn.push(s); Lobby.draw();`);
    check(!off(`drawn.some(s => /network/i.test(s))`), "network options shown without a relay");
    g(`var drawn = []; ctx.fillText = s => drawn.push(s); Lobby.draw();`);
    check(g(`drawn.includes("Hosting needs a laptop or desktop")`), "no note about hosting");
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
