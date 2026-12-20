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
  ["windows app: save file is written safely, keeps a backup, survives damage; old saves are found and merged", async () => {
    const { createSaveFile, oldPorts, mergeData } = require(win("savefile.js")), os = require("os");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "depths-save-")), s = createSaveFile(dir);
    check(s.load().fresh, "new install should be fresh");
    s.write({ a: "1" }); s.write({ a: "2" });
    check(s.load().data.a === "2" && !s.load().fresh, "not saved"); check(JSON.parse(fs.readFileSync(s.file + ".bak")).data.a === "1", "no backup");
    check(!fs.existsSync(s.file + ".tmp"), "temp file left");
    fs.writeFileSync(s.file, "{half");
    check(s.load().data.a === "1", "backup not used"); check(fs.readFileSync(s.file + ".bad", "utf8") === "{half", "damaged file not kept");
    s.write({ a: "3" }); check(JSON.parse(fs.readFileSync(s.file + ".bak")).data.a === "1", "a damaged file replaced the good backup");
    fs.writeFileSync(path.join(dir, "000003.log"), "\u0000_http://127.0.0.1:51234\u0000\u0001depths.scores.v1 META:http://127.0.0.1:40000");
    check(oldPorts(dir).sort().join() === "40000,51234" && oldPorts(dir + "/none").length === 0, "old ports " + oldPorts(dir));
    const e = (score) => ({ names: ["AAA"], score, level: 1, date: "x" }), into = {};
    mergeData(into, { "depths.scores.v1": JSON.stringify([e(5)]), "depths.net.recent": '["a"]', "depths.detail.v1": "low" });
    mergeData(into, { "depths.scores.v1": JSON.stringify([e(9), e(5)]), "depths.net.recent": '["b"]', "depths.detail.v1": "high" });
    check(JSON.parse(into["depths.scores.v1"]).map(x => x.score).join() === "9,5" && into["depths.net.recent"] === '["a","b"]' && into["depths.detail.v1"] === "low", "merge " + JSON.stringify(into));
    fs.rmSync(dir, { recursive: true, force: true });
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
    for (const f of ["main.js", "preload.js", "static.js", "lan.js", "relayhost.js", "savefile.js", "recover.js", "electron-builder.config.js"]) execFileSync(process.execPath, ["--check", win(f)]);
    const main = fs.readFileSync(win("main.js"), "utf8"), pre = fs.readFileSync(win("preload.js"), "utf8");
    check(/fullscreen: true/.test(main) && /"F11"/.test(main) && /setFullScreen/.test(main), "full screen / F11");
    check(/contextIsolation: true/.test(main) && /nodeIntegration: false/.test(main) && /sandbox: true/.test(main), "web preferences");
    check(/exposeInMainWorld\("DepthsApp"/.test(pre) && /startRelay/.test(pre) && /stopRelay/.test(pre), "preload bridge");
    check(JSON.parse(fs.readFileSync(win("package.json"), "utf8")).main === "main.js", "package main");
    check(fs.statSync(win("build/icon.png")).size > 1000, "icon");
  }],
  ["android app: landscape, full screen, cleartext, QR scanner; the game's scan bridge works and stays out of browsers", async () => {
    const A = f => path.join(ROOT, "apps", "android", f), read = f => fs.readFileSync(f, "utf8");
    const cfg = JSON.parse(read(A("capacitor.config.json")));
    check(cfg.appId === "com.neckelfam.thedepths" && cfg.appName === "The Depths" && cfg.webDir === "www", "capacitor ids");
    check(cfg.server.androidScheme === "http" && cfg.server.cleartext === true, "http scheme: a page on http://localhost may open ws:// connections");
    const man = read(A("android/app/src/main/AndroidManifest.xml"));
    check(/screenOrientation="sensorLandscape"/.test(man), "landscape");
    check(/usesCleartextTraffic="true"/.test(man) && !/networkSecurityConfig/.test(man), "cleartext for the app, no per-network list");
    check(/permission\.CAMERA/.test(man) && /barcode_ui/.test(man) && /permission\.INTERNET/.test(man), "scanner permissions");
    check(!fs.existsSync(A("android/app/src/main/res/xml/network_security_config.xml")), "a network security config would hard-code networks");
    const act = read(A("android/app/src/main/java/com/neckelfam/thedepths/MainActivity.java"));
    check(/systemBars/.test(act) && /FLAG_KEEP_SCREEN_ON/.test(act), "full screen / keep screen on");
    check(/windowFullscreen/.test(read(A("android/app/src/main/res/values/styles.xml"))), "full screen theme");
    check(/applicationId "com\.neckelfam\.thedepths"/.test(read(A("android/app/build.gradle"))), "application id");
    // The bridge: scanQr uses the Capacitor plugin only inside the native app.
    const vm = require("vm"), code = read(path.join(ROOT, "js", "appbridge.js"));
    const load = win => { const env = vm.createContext({ window: win }); vm.runInContext(code, env); return win.DepthsApp; };
    check(load({}) === undefined && load({ Capacitor: { isNativePlatform: () => false } }) === undefined, "bridge defined outside the app");
    const mine = {}; check(load({ DepthsApp: mine, Capacitor: { isNativePlatform: () => true } }) === mine, "bridge replaced another app's");
    const calls = [];
    const plugin = { available: false, isGoogleBarcodeScannerModuleAvailable: async () => ({ available: plugin.available }), installGoogleBarcodeScannerModule: async () => { calls.push("install"); },
      scan: async o => { calls.push("scan " + o.formats); return plugin.result; } };
    const app = load({ Capacitor: { isNativePlatform: () => true, Plugins: { BarcodeScanner: plugin } } });
    check(app.app === "android" && typeof app.scanQr === "function" && !app.startRelay, "android bridge shape");
    plugin.result = { barcodes: [{ rawValue: "depths://192.168.0.10:8097/ABCD" }] };
    check((await app.scanQr()) === "depths://192.168.0.10:8097/ABCD" && calls.join() === "install,scan QR_CODE", "scan: " + calls);
    plugin.result = { barcodes: [] }; let err = ""; try { await app.scanQr(); } catch (e) { err = e.message; } check(/No code/.test(err), "empty scan");
    const bare = load({ Capacitor: { isNativePlatform: () => true, Plugins: {} } }); err = ""; try { await bare.scanQr(); } catch (e) { err = e.message; } check(/not available/.test(err), "no plugin");
  }],
  ["secrets: key, certificate and password files are ignored; no home network address or secret is in any committed file", async () => {
    const ignore = fs.readFileSync(path.join(ROOT, ".gitignore"), "utf8");
    for (const p of ["*.jks", "*.keystore", "*.p12", "*.pfx", "*.pem", "*.key", "*.cer", "keystore.properties", "local.properties", ".env", "node_modules/", "js/netconfig.js", "audio/"]) check(ignore.split("\n").includes(p), p + " is not in .gitignore");
    const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: ROOT }).toString().split("\0").filter(Boolean);
    check(!tracked.some(f => /\.(jks|keystore|p12|pfx|pem|key|cer|crt)$|keystore\.properties$|local\.properties$|(^|\/)\.env/.test(f)), "a key or certificate is committed");
    check(!tracked.includes("js/netconfig.js") && !tracked.some(f => f.startsWith("audio/") || f.includes("node_modules/")), "netconfig, audio or node_modules committed");
    const text = /\.(js|json|html|md|java|xml|gradle|properties|py|yml|webmanifest|txt)$/;
    const ip = /\b(192\.168|10\.\d{1,3}|172\.(1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b/;
    const allowed = new Set(["tools/test-net.js", "tools/test-apps.js", "tools/test.js", "js/qrcode.js"]);       // tests use example addresses
    const EXAMPLE = /192\.168\.0\.10/g;                  // the one placeholder address the code and docs may show
    const secret = /(password|passwd|storePassword|keyPassword|secret)\s*[=:]\s*["']?[^\s"']{4,}/i;
    for (const f of tracked) {
      if (!text.test(f) || f.startsWith("dt2/") || f.startsWith("dtx/") || f.endsWith("package-lock.json")) continue;
      const t = fs.readFileSync(path.join(ROOT, f), "utf8");
      if (!allowed.has(f)) { const m = t.replace(EXAMPLE, "").match(ip); check(!m, f + " contains a network address: " + (m && m[0])); }
      if (!f.startsWith("tools/test")) { const m = t.match(secret); check(!m, f + " looks like it contains a password: " + (m && m[0].slice(0, 30))); }
    }
    for (const f of ["README.md", "CLAUDE.md", "js/netconfig.example.js"]) { const t = fs.readFileSync(path.join(ROOT, f), "utf8"); check(!ip.test(t.replace(EXAMPLE, "")), f + " contains a real-looking address"); }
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
