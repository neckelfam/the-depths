// Touch: on-screen controls for phones and tablets (one player per phone).
// "touch" is its own input device (Input.get("touch")): a floating joystick on the left half of the
// screen (it appears where the thumb lands), and buttons on the right: Attack (big: tap to attack, hold to charge a power attack; a ring fills while charging),
// Ability (a ring fills as the cooldown ends), Reload (rangers only) and a small Pause in a corner.
// The controls are drawn on their own full-window canvas (#touch) so they sit on the black bars
// around the game too. Menus (lobby, shop, pause, controls) use taps: Touch.takeTaps() returns the
// taps since the last call as game coordinates { x, y } (0..480, 0..272).
// The controls hide when a keyboard or controller is used, and come back on the next touch.
const Touch = (() => {
  const T = {
    available: false,          // a touch screen was detected (or touched)
    hidden: false,             // a keyboard / controller was used after the last touch
    playing: false,            // set every frame by main.js: gameplay is running (controls are live)
    reload: false,             // the touch player's hero is a ranger: show Reload
    state: { x: 0, y: 0, attack: false, skill: false, start: false, pause: false },
    taps: [], stick: null, held: {}, buttons: null, fsButton: null
  };
  const PALETTE = { gold: "#ffd23f", ink: "#120c16", panel: "rgba(18,12,22,", text: "#e8dcc8", blue: "#9fd6ff" };

  T.detect = () => {
    try {
      const mm = typeof matchMedia === "function" ? q => matchMedia(q).matches : () => false;
      return mm("(pointer: coarse)") || (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0 && !mm("(pointer: fine)"));
    } catch (e) { return false; }
  };
  T.visible = () => T.available && !T.hidden;

  // Button layout in CSS pixels for a window of w x h with safe-area insets ins {t, r, b, l}.
  // Pure, so tests can check it fits on a phone-sized screen.
  T.layout = (w, h, ins = { t: 0, r: 0, b: 0, l: 0 }) => {
    const u = Math.max(40, Math.min(h * 0.17, 80));
    const ar = u * 1.0, sr = u * 0.62, rr = u * 0.5, pr = Math.max(14, u * 0.3), pad = Math.max(14, u * 0.3);
    const ax = w - ins.r - pad - ar, ay = h - ins.b - pad - ar;
    const at = (ang, dist) => [ax + Math.cos(ang) * dist, ay + Math.sin(ang) * dist];
    const [sx, sy] = at(Math.PI + 0.5, ar + sr + 6);          // Ability: left of Attack, a little up
    const [rx, ry] = at(Math.PI * 1.5 - 0.35, ar + rr + 8);   // Reload: above Attack
    return {
      u, stickR: u * 0.95, stickMaxX: w / 2,
      attack: { x: ax, y: ay, r: ar }, skill: { x: sx, y: sy, r: sr }, start: { x: rx, y: ry, r: rr },
      pause: { x: w - ins.r - pad - pr, y: ins.t + pad + pr, r: pr }
    };
  };

  const win = () => ({ w: typeof innerWidth === "number" ? innerWidth : 800, h: typeof innerHeight === "number" ? innerHeight : 400 });
  const insets = () => (typeof Game !== "undefined" && Game.insets) || { t: 0, r: 0, b: 0, l: 0 };
  T.relayout = () => { const s = win(); T.buttons = T.layout(s.w, s.h, insets()); return T.buttons; };

  // Screen pixels -> game pixels (the canvas can be scaled and centered).
  T.toGame = (cx, cy) => {
    const r = typeof canvas !== "undefined" && canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
    if (!r || !r.width) return { x: cx, y: cy };
    return { x: (cx - r.left) / r.width * W, y: (cy - r.top) / r.height * H };
  };
  T.takeTaps = () => { const t = T.taps; T.taps = []; return t; };

  const inCircle = (b, x, y, slack = 10) => Math.hypot(x - b.x, y - b.y) <= b.r + slack;

  // ---- Touch handling (also called directly by the tests) ----
  T.touchStart = (id, x, y) => {
    T.available = true; T.hidden = false;
    if (!T.buttons) T.relayout();
    const B = T.buttons;
    if (!T.playing) { if (T.taps.length < 16) T.taps.push(T.toGame(x, y)); return; }
    if (inCircle(B.pause, x, y, 14)) { T.held[id] = "pause"; T.state.pause = true; return; }
    if (inCircle(B.attack, x, y)) { T.held[id] = "attack"; T.state.attack = true; return; }
    if (inCircle(B.skill, x, y)) { T.held[id] = "skill"; T.state.skill = true; return; }
    if (T.reload && inCircle(B.start, x, y)) { T.held[id] = "start"; T.state.start = true; return; }
    if (x < B.stickMaxX && !T.stick) {
      T.stick = { id, bx: x, by: y, kx: x, ky: y }; T.held[id] = "stick";
      return;
    }
  };
  T.touchMove = (id, x, y) => {
    const s = T.stick;
    if (!s || s.id !== id) return;
    const R = T.buttons.stickR;
    let dx = x - s.bx, dy = y - s.by; const l = Math.hypot(dx, dy);
    if (l > R) { dx = dx / l * R; dy = dy / l * R; }
    s.kx = s.bx + dx; s.ky = s.by + dy;
    // A small dead zone, then full speed at the edge of the base.
    const m = Math.min(1, l / R), k = m < 0.15 ? 0 : (m - 0.15) / 0.85;
    T.state.x = l ? dx / Math.min(l, R) * k : 0; T.state.y = l ? dy / Math.min(l, R) * k : 0;
  };
  T.touchEnd = id => {
    const role = T.held[id]; delete T.held[id];
    if (role === "stick") { T.stick = null; T.state.x = 0; T.state.y = 0; }
    else if (role) T.state[role] = false;
  };
  T.releaseAll = () => { for (const id of Object.keys(T.held)) T.touchEnd(id); T.stick = null; T.state.x = T.state.y = 0; };

  // Keyboard or controller used: hide the controls (a touch brings them back).
  T.useOther = () => { if (!T.hidden) { T.hidden = true; T.releaseAll(); } };

  // ---- Drawing (own full-window canvas) ----
  let overlay = null, octx = null, dpr = 1;
  function setup() {
    if (typeof document === "undefined" || !document.getElementById) return;
    overlay = document.getElementById("touch");
    octx = overlay && overlay.getContext ? overlay.getContext("2d") : null;
  }
  T.resize = () => {
    T.relayout();
    if (!overlay) return;
    const s = win(); dpr = Math.min(2, (typeof devicePixelRatio === "number" && devicePixelRatio) || 1);
    overlay.width = Math.round(s.w * dpr); overlay.height = Math.round(s.h * dpr);
    if (overlay.style) { overlay.style.width = s.w + "px"; overlay.style.height = s.h + "px"; }
  };

  const disc = (c, x, y, r, fill, stroke, lw = 2) => {
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.lineWidth = lw; c.strokeStyle = stroke; c.stroke(); }
  };
  const glyph = (c, kind, x, y, r) => {
    c.save(); c.translate(x, y); c.strokeStyle = PALETTE.text; c.fillStyle = PALETTE.text; c.lineWidth = Math.max(2, r * 0.12); c.lineCap = "round";
    if (kind === "attack") {                                   // sword
      c.rotate(-Math.PI / 4);
      c.beginPath(); c.moveTo(0, -r * 0.55); c.lineTo(0, r * 0.3); c.stroke();
      c.beginPath(); c.moveTo(-r * 0.22, r * 0.2); c.lineTo(r * 0.22, r * 0.2); c.stroke();
      c.beginPath(); c.moveTo(0, r * 0.2); c.lineTo(0, r * 0.5); c.stroke();
    } else if (kind === "skill") {                             // four-point star
      c.beginPath();
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? r * 0.16 : r * 0.5; c.lineTo(Math.cos(a - Math.PI / 2) * rr, Math.sin(a - Math.PI / 2) * rr); }
      c.closePath(); c.fill();
    } else if (kind === "start") {                             // circular arrow
      c.beginPath(); c.arc(0, 0, r * 0.4, -Math.PI * 0.2, Math.PI * 1.45); c.stroke();
      c.beginPath(); c.moveTo(r * 0.38, -r * 0.5); c.lineTo(r * 0.42, -r * 0.2); c.lineTo(r * 0.12, -r * 0.3); c.closePath(); c.fill();
    } else if (kind === "pause") {
      c.fillRect(-r * 0.3, -r * 0.4, r * 0.2, r * 0.8); c.fillRect(r * 0.1, -r * 0.4, r * 0.2, r * 0.8);
    }
    c.restore();
  };
  // Ring that fills from the top as `frac` goes 0 -> 1.
  const ring = (c, b, frac, color) => {
    c.beginPath(); c.arc(b.x, b.y, b.r + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, Math.min(1, frac)));
    c.lineWidth = 4; c.strokeStyle = color; c.stroke();
  };

  // What the touch player's hero is doing: cooldown fractions for the rings.
  T.heroInfo = () => {
    const d = typeof Dungeon !== "undefined" ? Dungeon : null;
    const h = d && d.heroes ? d.heroes.find(x => x.p && x.p.device === "touch") : null;
    if (!h) return { ready: 1, reloading: 0, charge: 0 };
    const ab = h.ability && h.ability();
    return { ready: ab && ab.cooldown ? 1 - Math.max(0, Math.min(1, h.abilityCd / ab.cooldown)) : 1, reloading: h.reloading > 0 ? 1 - h.reloading / h.cls.reloadTime : 0, reload: h.cls.resource === "ammo", charge: h.charge || 0 };
  };

  T.draw = () => {
    if (!octx) return;
    const s = win();
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    octx.clearRect(0, 0, s.w, s.h);
    if (!T.visible() || !T.playing) return;
    if (!T.buttons) T.relayout();
    const B = T.buttons, info = T.heroInfo(), A = 0.4;
    octx.globalAlpha = 1;
    // Joystick (only while a thumb is down).
    if (T.stick) {
      disc(octx, T.stick.bx, T.stick.by, B.stickR, PALETTE.panel + "0.22)", "rgba(255,210,63,0.45)");
      disc(octx, T.stick.kx, T.stick.ky, B.stickR * 0.42, PALETTE.panel + "0.6)", PALETTE.gold);
    }
    const press = name => !!T.state[name];
    const button = (b, name, kind, ringFrac, ringColor) => {
      disc(octx, b.x, b.y, b.r, PALETTE.panel + (press(name) ? "0.8)" : "0.45)"), press(name) ? PALETTE.gold : "rgba(255,210,63,0.6)");
      glyph(octx, kind, b.x, b.y, b.r);
      if (ringFrac !== null) ring(octx, b, ringFrac, ringColor);
    };
    button(B.attack, "attack", "attack", info.charge > 0 ? info.charge : null, info.charge >= 1 ? "#ffffff" : PALETTE.gold);
    button(B.skill, "skill", "skill", info.ready, info.ready >= 1 ? PALETTE.gold : PALETTE.blue);
    if (T.reload) button(B.start, "start", "start", info.reloading > 0 ? info.reloading : null, PALETTE.blue);
    disc(octx, B.pause.x, B.pause.y, B.pause.r, PALETTE.panel + (press("pause") ? "0.8)" : "0.4)"), "rgba(255,210,63,0.5)", 1.5);
    glyph(octx, "pause", B.pause.x, B.pause.y, B.pause.r);
  };

  // ---- Wiring (browser only) ----
  T.init = () => {
    T.available = T.detect();
    setup(); T.resize();
    if (typeof addEventListener === "undefined") return;
    const each = (e, fn) => { for (const t of e.changedTouches) fn(t.identifier, t.clientX, t.clientY); };
    const opt = { passive: false }, onButton = e => e.target && e.target.id === "fs";   // the fullscreen button is a normal DOM button
    addEventListener("touchstart", e => { if (onButton(e)) return; e.preventDefault(); each(e, T.touchStart); }, opt);
    addEventListener("touchmove", e => { if (onButton(e)) return; e.preventDefault(); each(e, T.touchMove); }, opt);
    addEventListener("touchend", e => { if (onButton(e)) return; e.preventDefault(); each(e, id => T.touchEnd(id)); }, opt);
    addEventListener("touchcancel", e => { each(e, id => T.touchEnd(id)); }, opt);
    addEventListener("resize", T.resize);
    addEventListener("orientationchange", () => setTimeout(T.resize, 100));
    addEventListener("blur", T.releaseAll);
    for (const ev of ["gesturestart", "gesturechange", "contextmenu", "selectstart", "dblclick"]) addEventListener(ev, e => e.preventDefault(), opt);
    fullscreenButton();
  };

  // A small fullscreen button, only where the browser supports it (not iPhone Safari) and only when
  // the game is not already fullscreen or installed as an app.
  function fullscreenButton() {
    if (typeof document === "undefined" || !document.getElementById) return;
    const b = document.getElementById("fs");
    if (!b || !b.addEventListener) return;
    const root = document.documentElement || {};
    const can = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled) && !!(root.requestFullscreen || root.webkitRequestFullscreen);
    const isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
    const standalone = () => (typeof matchMedia === "function" && (matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: fullscreen)").matches)) || (typeof navigator !== "undefined" && navigator.standalone === true);
    const show = () => { b.style.display = can && T.available && !isFull() && !standalone() ? "block" : "none"; };
    b.addEventListener("click", e => {
      e.preventDefault();
      const go = (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
      const lock = () => { try { screen.orientation.lock("landscape").catch(() => {}); } catch (err) { /* not supported */ } };
      if (go && go.then) go.then(lock).catch(() => {}); else lock();
    });
    document.addEventListener("fullscreenchange", show); document.addEventListener("webkitfullscreenchange", show);
    T.showFullscreenButton = show; show();
    setInterval(show, 1500);                               // pick up the first touch on hybrid devices
  }

  return T;
})();
