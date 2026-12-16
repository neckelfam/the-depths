// Tests for the app wrappers that can run without a window: apps/windows (LAN address, static server, relay host,
// build config) and apps/android (config, network security). Run by tools/test.js, or alone:  node tools/test-apps.js
const fs = require("fs"), path = require("path"), http = require("http"), { execFileSync } = require("child_process");
const ROOT = path.join(__dirname, "..");
const relay = require(path.join(ROOT, "server", "relay.js"));
const win = f => path.join(ROOT, "apps", "windows", f);
const { pickLan } = require(win("lan.js")), { serve } = require(win("static.js")), { createRelayHost } = require(win("relayhost.js"));
const check = (ok, what) => { if (!ok) throw new Error(what); };
const get = (port, p, opts = {}) => new Promise((resolve, reject) => {
  const req = http.request({ host: "127.0.0.1", port, path: p, method: opts.method || "GET", headers: opts.headers || {} }, res => {
    const chunks = []; res.on("data", c => chunks.push(c)); res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
  });
  req.on("error", reject); req.end();
});
const nic = (name, address, extra = {}) => ({ [name]: [{ family: "IPv4", address, internal: false, ...extra }] });

const tests = [
  ["windows app: picks the home network address (real adapters before virtual ones, never public or loopback)", async () => {
    check(pickLan({ Ethernet: [{ family: "IPv4", address: "192.168.0.10", internal: false }] }) === "192.168.0.10", "plain");
    check(pickLan({ ...nic("vEthernet (WSL)", "172.28.0.1"), ...nic("Wi-Fi", "10.0.0.7") }) === "10.0.0.7", "virtual adapter chosen");
    check(pickLan({ ...nic("docker0", "172.17.0.1"), ...nic("eth0", "172.20.1.5") }) === "172.20.1.5", "docker chosen");
    check(pickLan({ ...nic("Ethernet", "10.0.0.7"), ...nic("Wi-Fi", "192.168.0.9") }) === "192.168.0.9", "192.168 should win");
    check(pickLan({ ...nic("Ethernet", "169.254.3.3"), ...nic("lo", "127.0.0.1", { internal: true }), ...nic("Wi-Fi", "8.8.4.4") }) === "", "chose a non-home address");
    check(pickLan({ Ethernet: [{ family: "IPv6", address: "fe80::1", internal: false }] }) === "" && pickLan({}) === "" && pickLan(null) === "", "no network");
    check(pickLan(nic("Ethernet", "172.16.0.2")) === "172.16.0.2" && pickLan(nic("Ethernet", "172.32.0.2")) === "", "172 range");
    check(pickLan({ Ethernet: [{ family: 4, address: "192.168.7.7", internal: false }] }) === "192.168.7.7", "numeric family");
  }],
  ["windows app: the local file server serves the game, only to this computer, and not outside its folder", async () => {
    const bundle = require("./bundle.js"), os = require("os");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "depths-app-")); bundle.build(dir);
    fs.writeFileSync(path.join(dir, "..", "depths-secret.txt"), "secret");
    const s = await serve(dir);
    try {
      let r = await get(s.port, "/index.html");
      check(r.status === 200 && /text\/html/.test(r.headers["content-type"]) && /The Depths/i.test(r.body.toString()), "index.html " + r.status);
      check((await get(s.port, "/")).status === 200, "/ is not the game");
      r = await get(s.port, "/js/main.js"); check(r.status === 200 && /javascript/.test(r.headers["content-type"]), "js type " + r.headers["content-type"]);
      r = await get(s.port, "/fonts/LilitaOne-Regular.ttf"); check(r.status === 200 && r.body.length > 1000, "font");
      const music = fs.readdirSync(path.join(dir, "sounds", "music"))[0];
      r = await get(s.port, "/sounds/music/" + music, { headers: { Range: "bytes=0-99" } });
      check(r.status === 206 && r.body.length === 100 && /^bytes 0-99\//.test(r.headers["content-range"]), "range " + r.status);
      check((await get(s.port, "/sounds/music/" + music, { headers: { Range: "bytes=999999999-" } })).status === 416, "bad range");
      check((await get(s.port, "/nothing.png")).status === 404 && (await get(s.port, "/js/netconfig.js")).status === 404, "missing files");
      for (const p of ["/../depths-secret.txt", "/%2e%2e/depths-secret.txt", "/js/../../depths-secret.txt", "/..%2fdepths-secret.txt", "/%00"]) {
        r = await get(s.port, p); check(r.status !== 200 && !/secret/.test(r.body.toString()), p + " escaped the folder: " + r.status);
      }
      check((await get(s.port, "/index.html", { method: "POST" })).status === 405, "POST allowed");
    } finally { s.close(); fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(path.join(dir, "..", "depths-secret.txt"), { force: true }); }
  }],
  ["windows app: hosting starts the relay on the home network address only, finds a free port, and stops it", async () => {
    const seen = [], wrap = port => ({ DEFAULT_PORT: port, start: o => { seen.push(o); return relay.start({ port: o.port, host: "127.0.0.1" }); } });
    const free = await new Promise(r => { const s = require("net").createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
    const h = createRelayHost(wrap(free), () => nic("Wi-Fi", "192.168.0.10"));
    let info = await h.start();
    check(seen.length === 1 && seen[0].host === "192.168.0.10" && seen[0].port === free, "asked the relay to listen on " + JSON.stringify(seen[0]));
    check(info.lan && info.address === "192.168.0.10:" + free, "address " + info.address);
    check((await h.start()) === info && seen.length === 1, "a second start made a second relay");
    check(h.running, "not running"); h.stop(); check(!h.running, "still running"); h.stop();
    // No home network: this computer only, and the screen says so.
    const off = createRelayHost(wrap(free), () => ({}));
    info = await off.start(); check(!info.lan && /^127\.0\.0\.1:/.test(info.address) && seen[1].host === "127.0.0.1", "no-network address " + info.address); off.stop();
    // The default port is taken: the next one is used.
    const busy = await new Promise(r => { const s = http.createServer().listen(0, "127.0.0.1", () => r(s)); });
    const real = { DEFAULT_PORT: busy.address().port, start: o => relay.start({ port: o.port, host: "127.0.0.1" }) };
    const next = createRelayHost(real, () => ({}));
    info = await next.start(); check(info.address === "127.0.0.1:" + (busy.address().port + 1), "did not move to the next port: " + info.address); next.stop(); busy.close();
    // The real relay module: listens by its own default port.
    check(relay.DEFAULT_PORT === 8097, "default port changed");
  }],
  ["windows app: build config (ids, installer + portable, full-screen window, F11, preload bridge, no secrets)", async () => {
    process.env.DEPTHS_BUNDLE = "/b"; process.env.DEPTHS_OUT = "/o";
    const c = require(win("electron-builder.config.js"));
    check(c.appId === "com.neckelfam.thedepths" && c.productName === "The Depths", "ids");
    check(c.win.target.map(t => t.target).sort().join() === "nsis,portable", "targets");
    check(c.nsis.artifactName === "TheDepths-Setup.${ext}" && c.portable.artifactName === "TheDepths-Portable.${ext}", "file names");
    check(c.directories.output === "/o" && c.extraResources[0].from === "/b" && c.extraResources[0].to === "game", "bundle and output folders");
    check(c.extraResources[1].from === path.join(ROOT, "server", "relay.js"), "relay not packaged");
    check(c.forceCodeSigning === false && !JSON.stringify(c).match(/pfx|p12|certificate|password|keystore/i), "signing settings");
    for (const f of c.files) check(fs.existsSync(win(f)), "listed file missing: " + f);
    for (const f of ["main.js", "preload.js", "static.js", "lan.js", "relayhost.js", "electron-builder.config.js"]) execFileSync(process.execPath, ["--check", win(f)]);
    const main = fs.readFileSync(win("main.js"), "utf8"), pre = fs.readFileSync(win("preload.js"), "utf8");
    check(/fullscreen: true/.test(main) && /"F11"/.test(main) && /setFullScreen/.test(main), "full screen / F11");
    check(/contextIsolation: true/.test(main) && /nodeIntegration: false/.test(main) && /sandbox: true/.test(main), "web preferences");
    check(/exposeInMainWorld\("DepthsApp"/.test(pre) && /startRelay/.test(pre) && /stopRelay/.test(pre), "preload bridge");
    check(JSON.parse(fs.readFileSync(win("package.json"), "utf8")).main === "main.js", "package main");
    check(fs.statSync(win("build/icon.png")).size > 1000, "icon");
  }]
];

(async () => {
  let failed = false;
  for (const [label, fn] of tests) {
    try { await fn(); console.log("OK    " + label); }
    catch (e) { console.log("FAIL  " + label); console.log("      " + (e.stack || e.message)); failed = true; break; }
  }
  process.exit(failed ? 1 : 0);
})();
