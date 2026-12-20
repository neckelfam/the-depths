// Input devices: two keyboard layouts and up to four gamepads (Xbox layout).
// What each action is bound to lives in a binding table (Input.bindings), not in the code below.
// Defaults:
//   Touch (phones): the device "touch" (js/touch.js) is not rebindable: a floating joystick and buttons.
//   Gamepad: left stick / D-pad move, right stick aims, A or RT attack,
//            B or RB ability, X reload, Menu (Start) pause.
//   Keyboard: Escape or P pause (any keyboard player).
// Binding kinds: "kb1", "kb2", and "pad" (one layout shared by all controllers).
// Actions: up down left right attack skill start pause. Menu Confirm = attack, Back = skill.
// A binding is a LIST: key codes ("KeyW") for keyboards, button numbers (0..15) for the pad.
// The sticks are fixed (left = move, right = aim); only buttons, triggers and the D-pad can change.
// Custom bindings are saved in localStorage (try/catch: the game works without storage).
// Input.get(device) -> { x, y, ax, ay, attack, skill, start, pause, attackPressed, skillPressed,
//                        startPressed, pausePressed, controlsPressed (C / Select: fixed), scoresPressed (H / Y: fixed),
//                        networkPressed (N / LB: fixed), continuePressed (V / LT: fixed), leftPressed, rightPressed, upPressed, downPressed }
// Network play: players on other devices are extra devices named "net:<guest>:<their device>"
// (fed by js/nethost.js through setRemote).
const Input = (() => {
  const ACTIONS = ["up", "down", "left", "right", "attack", "skill", "start", "pause"];
  const DEFAULTS = {
    kb1: { up: ["KeyW"], down: ["KeyS"], left: ["KeyA"], right: ["KeyD"], attack: ["Space"], skill: ["KeyQ"], start: ["KeyE"], pause: ["Escape", "KeyP"] },
    kb2: { up: ["ArrowUp"], down: ["ArrowDown"], left: ["ArrowLeft"], right: ["ArrowRight"], attack: ["Enter"], skill: ["ShiftRight"], start: ["Backslash"], pause: ["Escape", "KeyP"] },
    pad: { up: [12], down: [13], left: [14], right: [15], attack: [0, 7], skill: [1, 5], start: [2], pause: [9] }
  };
  const KINDS = Object.keys(DEFAULTS);
  const STORE_KEY = "depths.controls.v1";
  const clone = o => JSON.parse(JSON.stringify(o));
  const bindings = clone(DEFAULTS);

  const keys = new Set();
  let capture = null;            // { kind, result, prev } while the Controls page waits for a new input
  function keyDown(code, repeat) {
    if (capture && capture.kind !== "pad" && !repeat) capture.result = code;
    keys.add(code);
  }
  if (typeof addEventListener !== "undefined") {
    addEventListener("keydown", e => {
      if (typeof Touch !== "undefined" && Touch.available && !e.metaKey) Touch.useOther();   // a keyboard is in use: hide the touch controls
      keyDown(e.code, e.repeat);
      if (e.code.startsWith("Arrow") || e.code === "Space" || e.code === "Escape" || capture) e.preventDefault();
    });
    addEventListener("keyup", e => keys.delete(e.code));
    addEventListener("blur", () => keys.clear());
  }

  const isRemote = d => String(d).startsWith("net:");
  const kindOf = d => {
    if (isRemote(d)) d = d.split(":")[2];
    return d === "kb1" || d === "kb2" || d === "touch" ? d : "pad";
  };
  const DEVICES = ["kb1", "kb2", "pad0", "pad1", "pad2", "pad3", "touch"];
  const state = {};
  // Network players: what each remote device last sent, and how many presses we have seen from it.
  const REMOTE_PRESSES = ["attack", "skill", "start", "pause", "left", "right", "up", "down"];
  const remote = {};
  const axis = v => Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0;
  function setRemote(d, s) {
    const r = remote[d] || (remote[d] = { seen: {} });
    r.x = axis(s.x); r.y = axis(s.y); r.ax = axis(s.ax); r.ay = axis(s.ay);
    for (const k of ["attack", "skill", "start", "pause"]) r[k] = !!s[k];
    r.n = s.n || {};
  }
  function releaseRemote(d) { const r = remote[d]; if (r) { r.x = r.y = r.ax = r.ay = 0; r.attack = r.skill = r.start = r.pause = false; } }
  function removeRemote(d) { delete remote[d]; delete state[d]; }
  // Presses come as counters, so a tap shorter than a frame (or two messages) is not lost.
  function updateRemote(d) {
    const r = remote[d], s = { x: r.x, y: r.y, ax: r.ax, ay: r.ay, controls: false, scores: false, network: false, cont: false };
    for (const k of REMOTE_PRESSES) {
      const n = +(r.n && r.n[k]) || 0;
      s[k + "Pressed"] = n > (r.seen[k] || 0);
      r.seen[k] = n;
    }
    for (const k of ["attack", "skill", "start", "pause"]) s[k] = r[k] || s[k + "Pressed"];
    state[d] = s;
  }
  const pads = () => (typeof navigator !== "undefined" && navigator.getGamepads ? navigator.getGamepads() : []) || [];

  // Is a gamepad button down? Triggers (6, 7) count by how far they are pulled.
  function padButton(p, i) {
    const b = p.buttons[i];
    return !!b && (i === 6 || i === 7 ? b.value > 0.5 : !!b.pressed);
  }

  function raw(d) {
    if (d === "touch") {                       // on-screen controls (js/touch.js); only on devices with a touch screen
      if (typeof Touch === "undefined" || !Touch.available) return null;
      const t = Touch.state;
      return { x: t.x, y: t.y, ax: 0, ay: 0, attack: t.attack, skill: t.skill, start: t.start, pause: t.pause, controls: false, scores: false, network: false, cont: false };
    }
    const B = bindings[kindOf(d)];
    if (kindOf(d) !== "pad") {
      const down = a => B[a].some(c => keys.has(c)) ? 1 : 0;
      return { x: down("right") - down("left"), y: down("down") - down("up"), ax: 0, ay: 0,
               attack: !!down("attack"), skill: !!down("skill"), start: !!down("start"), pause: !!down("pause"),
               controls: keys.has("KeyC"),     // C opens the Controls page from the lobby (fixed key)
               scores: keys.has("KeyH"),       // H opens High Scores from the lobby (fixed key)
               network: keys.has("KeyN"),     // N opens Network game from the lobby (fixed key)
               cont: keys.has("KeyV") };      // V continues the saved run (fixed key)
    }
    const p = pads()[+d.slice(3)];
    if (!p || !p.connected) return null;
    const down = a => B[a].some(i => padButton(p, i));
    const dz = v => Math.abs(v) < 0.3 ? 0 : v;
    let x = dz(p.axes[0] || 0), y = dz(p.axes[1] || 0);
    if (down("left")) x = -1; if (down("right")) x = 1; if (down("up")) y = -1; if (down("down")) y = 1;
    return { x, y, ax: dz(p.axes[2] || 0), ay: dz(p.axes[3] || 0),
             attack: down("attack"), skill: down("skill"), start: down("start"), pause: down("pause"),
             controls: padButton(p, 8),     // Select opens the Controls page from the lobby (fixed button)
             scores: padButton(p, 3),       // Y opens High Scores from the lobby (fixed button)
             network: padButton(p, 4),      // LB opens Network game from the lobby (fixed button)
             cont: padButton(p, 6) };       // LT continues the saved run (fixed button)
  }

  function update() {
    for (const d of DEVICES) {
      const r = raw(d);
      if (!r) { delete state[d]; continue; }
      const p = state[d] || { x: 0, y: 0 };
      r.attackPressed = r.attack && !p.attack;
      r.skillPressed = r.skill && !p.skill;
      r.startPressed = r.start && !p.start;
      r.pausePressed = r.pause && !p.pause;
      r.controlsPressed = r.controls && !p.controls;
      r.scoresPressed = r.scores && !p.scores;
      r.networkPressed = r.network && !p.network;
      r.continuePressed = r.cont && !p.cont;
      r.leftPressed = r.x < -0.5 && !(p.x < -0.5);
      r.rightPressed = r.x > 0.5 && !(p.x > 0.5);
      r.upPressed = r.y < -0.5 && !(p.y < -0.5);
      r.downPressed = r.y > 0.5 && !(p.y > 0.5);
      state[d] = r;
      // A controller button or stick moved: hide the touch controls.
      if (d.startsWith("pad") && typeof Touch !== "undefined" && Touch.available && (r.attack || r.skill || r.start || r.pause || Math.abs(r.x) > 0.5 || Math.abs(r.y) > 0.5)) Touch.useOther();
    }
    for (const d in remote) updateRemote(d);
    // Waiting for a new controller button: the first one newly pressed (not one already held).
    if (capture && capture.kind === "pad") {
      pads().forEach((p, n) => {
        if (!p || !p.connected || capture.result !== null) return;
        const held = capture.prev[n] || (capture.prev[n] = new Set());
        for (let i = 0; i < 16; i++) {
          const on = padButton(p, i);
          if (on && !held.has(i)) { capture.result = i; return; }
          if (!on) held.delete(i);
        }
      });
    }
  }

  // ---- Rebinding ----
  const NAMES = { Space: "Space", Enter: "Enter", ShiftRight: "R-Shift", ShiftLeft: "L-Shift", ControlLeft: "L-Ctrl", ControlRight: "R-Ctrl",
    AltLeft: "L-Alt", AltRight: "R-Alt", Backslash: "\\", Escape: "Esc", ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right",
    Backspace: "Backspace", Tab: "Tab", Slash: "/", Period: ".", Comma: ",", Semicolon: ";", Quote: "'", BracketLeft: "[", BracketRight: "]",
    Minus: "-", Equal: "=", Backquote: "`" };
  const PAD_NAMES = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "Select", "Menu", "L3", "R3", "D-Up", "D-Down", "D-Left", "D-Right"];
  function name(kind, v) {
    if (kind === "pad") return PAD_NAMES[v] || "Btn " + v;
    if (NAMES[v]) return NAMES[v];
    return String(v).replace(/^Key/, "").replace(/^Digit/, "").replace(/^Numpad/, "Num ");
  }
  const LABELS = { up: "Move Up", down: "Move Down", left: "Move Left", right: "Move Right", attack: "Attack", skill: "Ability", start: "Reload", pause: "Pause" };

  // "Space", "A / RT": what an action is bound to right now. `kind` may also be a device name.
  const describe = (kind, action) => kindOf(kind) === "touch" ? ({ attack: "Tap", skill: "Tap", start: "Tap", pause: "Tap" }[action] || "Stick") : bindings[kindOf(kind)][action].map(v => name(kindOf(kind), v)).join(" / ") || "-";

  // Bind `value` (key code / button number) to `action` on one device kind. If another action on
  // the same kind already uses it, the two actions swap. Returns { swapped: action | null }.
  function setBinding(kind, action, value) {
    const B = bindings[kind];
    const other = ACTIONS.find(a => a !== action && B[a].includes(value));
    const old = B[action];
    B[action] = [value];
    if (other) B[other] = old.slice();
    save();
    return { swapped: other || null };
  }
  function reset(kind) { bindings[kind] = clone(DEFAULTS[kind]); save(); }

  // ---- Saving (localStorage can be missing or blocked: never let it break the game) ----
  function save() {
    try { Save.save(STORE_KEY, JSON.stringify(bindings)); } catch (e) { /* no storage */ }
  }
  const validValue = (kind, v) => kind === "pad" ? Number.isInteger(v) && v >= 0 && v <= 15 : typeof v === "string" && v.length > 0 && v.length < 24;
  function load() {
    try {
      const raw = Save.load(STORE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw);
      for (const kind of KINDS) for (const a of ACTIONS) {
        const list = data && data[kind] && data[kind][a];
        if (Array.isArray(list) && list.length && list.length <= 4 && list.every(v => validValue(kind, v))) bindings[kind][a] = list.slice();
      }
      return true;
    } catch (e) { return false; }
  }
  Save.onReady(load);

  // Ask for the next key (kind "kb1" / "kb2") or controller button (kind "pad"). Poll captured().
  function captureStart(kind) {
    const prev = [];
    if (kind === "pad") pads().forEach((p, n) => { if (!p) return; prev[n] = new Set(); for (let i = 0; i < 16; i++) if (padButton(p, i)) prev[n].add(i); });
    capture = { kind, result: null, prev };
  }
  const captured = () => capture ? capture.result : null;
  const captureStop = () => { capture = null; };

  // Controller rumble (Chrome/Edge). strength 0..1, ms duration.
  function rumble(d, strength = 0.5, ms = 150) {
    if (!d || !d.startsWith("pad") || !navigator.getGamepads) return;
    const p = navigator.getGamepads()[+d.slice(3)];
    const act = p && p.vibrationActuator;
    if (act && act.playEffect) act.playEffect("dual-rumble", { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 }).catch(() => {});
  }

  // Friendly device names for the lobby.
  function label(d) {
    if (isRemote(d)) return "Network: " + ({ kb1: "keyboard", kb2: "keyboard", touch: "touch", pad: "controller" })[kindOf(d)];
    const stock = k => ["up", "down", "left", "right"].every(a => bindings[k][a].join() === DEFAULTS[k][a].join());
    if (d === "kb1") return "Keyboard 1 (" + (stock("kb1") ? "WASD" : "custom") + ")";
    if (d === "kb2") return "Keyboard 2 (" + (stock("kb2") ? "Arrows" : "custom") + ")";
    if (d === "touch") return "Touch";
    return "Controller " + (+d.slice(3) + 1);
  }

  return { update, get: d => state[d] || null, devices: () => DEVICES.concat(Object.keys(remote)), rumble, label,
           isRemote, setRemote, releaseRemote, removeRemote, REMOTE_PRESSES,
           ACTIONS, LABELS, KINDS, bindings, defaults: DEFAULTS, kindOf, describe, name, setBinding, reset, save, load,
           captureStart, captured, captureStop, keyDown, keyUp: c => keys.delete(c), keyHeld: c => keys.has(c) };
})();
