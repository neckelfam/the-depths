// Input devices: two keyboard layouts and up to four gamepads (Xbox layout).
// Gamepad: left stick / D-pad move, right stick aims, A or RT attack,
//          B or RB ability, X reload, Menu (Start) pause.
// Keyboard: Escape or P pause (any keyboard player).
// Input.get(device) -> { x, y, ax, ay, attack, skill, start, pause, attackPressed, skillPressed,
//                        startPressed, pausePressed, leftPressed, rightPressed, upPressed, downPressed }
const Input = (() => {
  const keys = new Set();
  addEventListener("keydown", e => {
    keys.add(e.code);
    if (e.code.startsWith("Arrow") || e.code === "Space" || e.code === "Escape") e.preventDefault();
  });
  addEventListener("keyup", e => keys.delete(e.code));
  addEventListener("blur", () => keys.clear());

  const KB = {
    kb1: { up: "KeyW", down: "KeyS", left: "KeyA", right: "KeyD", attack: "Space", skill: "KeyQ", start: "KeyE" },
    kb2: { up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight", attack: "Enter", skill: "ShiftRight", start: "Backslash" }
  };
  const DEVICES = ["kb1", "kb2", "pad0", "pad1", "pad2", "pad3"];
  const state = {};

  function raw(d) {
    if (KB[d]) {
      const m = KB[d], k = c => keys.has(c) ? 1 : 0;
      return { x: k(m.right) - k(m.left), y: k(m.down) - k(m.up), ax: 0, ay: 0,
               attack: !!k(m.attack), skill: !!k(m.skill), start: !!k(m.start),
               pause: !!(k("Escape") || k("KeyP")) };
    }
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const p = pads[+d.slice(3)];
    if (!p || !p.connected) return null;
    const b = i => !!(p.buttons[i] && p.buttons[i].pressed);
    const dz = v => Math.abs(v) < 0.3 ? 0 : v;
    let x = dz(p.axes[0] || 0), y = dz(p.axes[1] || 0);
    if (b(14)) x = -1; if (b(15)) x = 1; if (b(12)) y = -1; if (b(13)) y = 1;
    const trig = i => !!(p.buttons[i] && p.buttons[i].value > 0.5);
    return { x, y, ax: dz(p.axes[2] || 0), ay: dz(p.axes[3] || 0),
             attack: b(0) || trig(7), skill: b(1) || b(5), start: b(2), pause: b(9) };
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
      r.leftPressed = r.x < -0.5 && !(p.x < -0.5);
      r.rightPressed = r.x > 0.5 && !(p.x > 0.5);
      r.upPressed = r.y < -0.5 && !(p.y < -0.5);
      r.downPressed = r.y > 0.5 && !(p.y > 0.5);
      state[d] = r;
    }
  }

  // Controller rumble (Chrome/Edge). strength 0..1, ms duration.
  function rumble(d, strength = 0.5, ms = 150) {
    if (!d || !d.startsWith("pad") || !navigator.getGamepads) return;
    const p = navigator.getGamepads()[+d.slice(3)];
    const act = p && p.vibrationActuator;
    if (act && act.playEffect) act.playEffect("dual-rumble", { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 }).catch(() => {});
  }

  // Friendly device names for the lobby.
  function label(d) {
    if (d === "kb1") return "Keyboard (WASD)";
    if (d === "kb2") return "Keyboard (Arrows)";
    return "Controller " + (+d.slice(3) + 1);
  }

  return { update, get: d => state[d] || null, devices: () => DEVICES, rumble, label };
})();
