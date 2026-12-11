// Network play on the home network: the connection to the relay (server/relay.js).
// The relay address comes from js/netconfig.js, which is not committed (copy js/netconfig.example.js).
// Without that file, or when the relay doesn't answer, the network options stay hidden and
// the game works exactly as it does offline.
// js/nethost.js runs a game other devices join; js/netclient.js joins one.
const Net = {
  available: false,          // the relay answered: show the network options
  ws: null,

  url() { return typeof NET_CONFIG !== "undefined" && NET_CONFIG && NET_CONFIG.relay || ""; },

  // Load the config file (a missing file is fine), then see if the relay answers.
  init() {
    if (typeof document === "undefined" || !document.head || !document.head.appendChild) return;
    const s = document.createElement("script");
    s.src = "js/netconfig.js";
    s.onload = () => this.probe();
    s.onerror = () => {};
    document.head.appendChild(s);
  },

  probe() {
    if (!this.url() || this.ws || typeof WebSocket === "undefined") return;
    try {
      const ws = new WebSocket(this.url());            // throws for ws:// from an https page
      const timer = setTimeout(() => ws.close(), 3000);
      ws.onopen = () => { clearTimeout(timer); this.available = true; ws.close(); };
      ws.onerror = () => { clearTimeout(timer); this.available = false; };
    } catch (e) { this.available = false; }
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
    try { ws = new WebSocket(this.url()); } catch (e) { onClose(); return; }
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
