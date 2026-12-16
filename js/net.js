// Network play on the home network: the connection to a relay (server/relay.js) that passes
// messages inside a room. The relay is on the host's computer (Windows app), or at an address the
// player types in the Network menu, or at the home server set in js/netconfig.js (not committed).
// Saved addresses live in each device's localStorage, never in the repo. https pages (GitHub Pages)
// cannot open ws:// connections to the home network, so the network options stay hidden there.
// js/nethost.js runs a game other devices join; js/netclient.js joins one.
const Net = {
  available: false,          // show the network options in the lobby (see canUse)
  relayUp: false,            // the configured relay answered (plain browsers hosting through a home-server relay)
  ws: null,
  DEFAULT_PORT: 8097,        // the one place the default port lives in the game (server/relay.js has the same, a test checks)
  KEY: { relay: "depths.net.relay", recent: "depths.net.recent", last: "depths.net.last" },   // localStorage, per device, never committed
  RECENT_MAX: 5,
  address: null,             // where the next open() connects, as "host:port"; null = the saved or configured relay

  // ---- Addresses: "192.168.0.10:8097", "host.local", with or without ws:// ----
  // Only home network addresses are accepted: 10.x, 172.16-31.x, 192.168.x, 127.x, localhost and .local names.
  isPrivateHost(h) {
    h = String(h || "").toLowerCase();
    const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (m) {
      const n = m.slice(1).map(Number);
      if (n.some(v => v > 255)) return false;
      return n[0] === 10 || n[0] === 127 || (n[0] === 172 && n[1] >= 16 && n[1] <= 31) || (n[0] === 192 && n[1] === 168);
    }
    return h === "localhost" || /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.local$/.test(h);
  },
  // Returns { host, port, text } or { error } with a message for the player.
  parseAddress(input) {
    let t = String(input || "").trim().replace(/^wss?:\/\//i, "").replace(/\/.*$/, "");
    if (!t) return { error: "Type the host's address, like 192.168.0.10:" + this.DEFAULT_PORT };
    let host = t, port = this.DEFAULT_PORT;
    const i = t.lastIndexOf(":");
    if (i >= 0) {
      host = t.slice(0, i);
      if (!/^\d{1,5}$/.test(t.slice(i + 1)) || +t.slice(i + 1) < 1 || +t.slice(i + 1) > 65535) return { error: "The port must be a number from 1 to 65535" };
      port = +t.slice(i + 1);
    }
    if (!host) return { error: "Type the host's address, like 192.168.0.10:" + this.DEFAULT_PORT };
    if (!this.isPrivateHost(host)) return { error: "Only home network addresses work (192.168.x.x, 10.x.x.x, 172.16-31.x.x or name.local)" };
    return { host: host.toLowerCase(), port, text: host.toLowerCase() + ":" + port };
  },
  wsUrl(addr) { const a = typeof addr === "string" ? this.parseAddress(addr) : addr; return a && a.host ? "ws://" + a.host + ":" + a.port : ""; },

  // The link in the host's QR code: depths://192.168.0.10:8097/ABCD
  makeLink(addr, code) { return "depths://" + addr + "/" + code; },
  parseLink(text) {
    const m = String(text || "").trim().match(/^depths:\/\/([^/\s]+)\/([A-HJ-NP-Za-hj-np-z]{4})$/i);
    if (!m) return { error: "That is not a game code from The Depths" };
    const a = this.parseAddress(m[1]);
    return a.error ? a : { ...a, code: m[2].toUpperCase() };
  },

  // ---- Saved on this device only ----
  load(key, fallback) { try { const v = localStorage.getItem(this.KEY[key]); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; } },
  save(key, v) { try { localStorage.setItem(this.KEY[key], JSON.stringify(v)); } catch (e) {} },
  recent() { const l = this.load("recent", []); return Array.isArray(l) ? l.filter(a => typeof a === "string" && !this.parseAddress(a).error).slice(0, this.RECENT_MAX) : []; },
  remember(addr) {      // call when a connection worked: newest first, no repeats, at most 5
    const a = this.parseAddress(addr);
    if (a.error) return;
    this.save("recent", [a.text, ...this.recent().filter(x => x !== a.text)].slice(0, this.RECENT_MAX));
    this.save("last", a.text);
  },
  // The relay a plain browser hosts through (saved on this device, else js/netconfig.js).
  relayText() {
    const saved = this.load("relay", "");
    if (saved && !this.parseAddress(saved).error) return saved;
    const u = typeof NET_CONFIG !== "undefined" && NET_CONFIG && NET_CONFIG.relay || "";
    const a = this.parseAddress(u);
    return a.error ? "" : a.text;
  },
  setRelay(text) { const a = this.parseAddress(text); if (a.error) return a; this.save("relay", a.text); this.address = null; this.relayUp = false; this.probe(); return a; },
  // Where to join first: the last address that worked, else the relay.
  defaultJoin() { return this.load("last", "") || this.relayText(); },

  // ---- Where the game runs ----
  app() { return typeof window !== "undefined" && window.DepthsApp || null; },       // Windows or Android app bridge
  // Plain http pages (and the apps) can open ws:// connections to the home network. https pages
  // (GitHub Pages) can't, so the network options stay hidden there.
  canUse() {
    if (this.app()) return true;
    return typeof location !== "undefined" && /^(http|file):/.test(location.protocol || "");
  },
  // Hosting: the Windows app brings its own relay; a browser needs a relay that answers.
  canRelay() { const a = this.app(); return !!(a && a.startRelay) || (!!this.relayText() && this.relayUp); },
  url() { return this.address ? this.wsUrl(this.address) : this.wsUrl(this.relayText()); },

  init() {
    this.available = this.canUse();
    if (typeof document === "undefined" || !document.head || !document.head.appendChild) return;
    const s = document.createElement("script");
    s.src = "js/netconfig.js";
    s.onload = s.onerror = () => this.probe();   // a missing config file is fine
    document.head.appendChild(s);
  },

  // Does the saved or configured relay answer? (Only used when this device hosts through it.)
  probe() {
    this.available = this.canUse();
    const url = this.wsUrl(this.relayText());
    if (!url || typeof WebSocket === "undefined" || !this.available) { this.relayUp = false; return; }
    this.test(this.relayText(), r => { this.relayUp = r.ok; });
  },

  // Is a Depths host listening there? Asks for a room that cannot exist: a Depths relay answers
  // "no such room". done({ ok, message }) is called once.
  test(input, done) {
    const a = this.parseAddress(input);
    if (a.error) { done({ ok: false, message: a.error }); return; }
    if (typeof WebSocket === "undefined") { done({ ok: false, message: "This device cannot make network connections" }); return; }
    let finished = false, ws, opened = false;
    const t0 = Date.now();
    const end = (ok, message) => { if (finished) return; finished = true; clearTimeout(timer); try { ws.close(); } catch (e) {} done({ ok, message }); };
    const timer = setTimeout(() => end(false, opened ? "Connected, but it is not a Depths game host" : "No answer. Check the address and that both devices are on the same network"), 4000);
    try { ws = new WebSocket(this.wsUrl(a)); } catch (e) { end(false, "Could not start the connection"); return; }
    ws.onopen = () => { opened = true; try { ws.send(JSON.stringify({ t: "join", code: "0000" })); } catch (e) {} };
    ws.onmessage = e => {
      let m; try { m = JSON.parse(e.data); } catch (err) { m = null; }
      if (m && m.t === "error") end(true, "Connected to " + a.text);
      else end(false, "Connected, but it is not a Depths game host");
    };
    ws.onerror = () => end(false, Date.now() - t0 < 2500 ? "Nothing answered at " + a.text + ". Check the port, and that the host has started a network game" : "No answer. Check the address and that both devices are on the same network");
    ws.onclose = () => end(false, opened ? "The host closed the connection (is it a Depths host?)" : "Nothing answered at " + a.text + ". Check the port, and that the host has started a network game");
  },

  // Hosting needs a laptop or desktop: a phone or tablet stops the game for everyone when its
  // screen locks or the player switches apps.
  canHost() {
    if (typeof navigator === "undefined") return true;
    const ua = navigator.userAgent || "";
    const iPad = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;     // iPads say they are Macs
    return !iPad && !/Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  },
  HOST_NOTE: "Hosting needs a laptop or desktop",

  // Open a connection, send `first`, then hand every message to onMessage.
  // onClose is called once if the connection ends without close() being called.
  open(first, onMessage, onClose) {
    this.close();
    let ws;
    const url = this.url();
    if (!url) { onClose(); return; }
    try { ws = new WebSocket(url); } catch (e) { onClose(); return; }
    this.ws = ws;
    const timer = setTimeout(() => ws.close(), 5000);
    ws.onopen = () => { clearTimeout(timer); if (this.ws === ws) this.send(first); };
    ws.onmessage = e => {
      if (this.ws !== ws) return;
      let m;
      try { m = JSON.parse(e.data); } catch (err) { return; }
      onMessage(m);
    };
    ws.onclose = () => { clearTimeout(timer); if (this.ws !== ws) return; this.ws = null; onClose(); };
    ws.onerror = () => {};
  },
  send(o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); },
  // Game data for the other side (the host can name one guest).
  msg(d, to) { this.send(to === undefined ? { t: "msg", d } : { t: "msg", d, to }); },
  // Unsent bytes: a slow link skips a snapshot instead of falling further behind.
  backlog() { return this.ws ? this.ws.bufferedAmount || 0 : 0; },
  close() { const ws = this.ws; this.ws = null; if (ws) ws.close(); }
};
