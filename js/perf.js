// Perf: frame-time measurement and the low-detail mode for slow phones.
// Perf.sample(ms) is called by main.js with each real frame time while the dungeon is playing.
// If the average frame stays slow (above SLOW ms) for HOLD seconds, "auto" switches to low detail.
// Low detail (Perf.low) means: fewer particles (effects.js), simpler lighting and fog (lighting.js),
// a plainer void background (void.js). The pause menu cycles Detail: Auto / Low / High.
// The choice is saved in localStorage (try/catch: no storage is fine).
const Perf = (() => {
  const SLOW = 26, HOLD = 3, KEY = "depths.detail.v1", MODES = ["auto", "low", "high"];
  const P = { mode: "auto", autoLow: false, avg: 16.7, slowT: 0, SLOW, HOLD, MODES };
  // Is low detail on right now? ("auto" means: on once the game proved too slow.)
  Object.defineProperty(P, "low", { get: () => P.mode === "low" || (P.mode === "auto" && P.autoLow) });

  P.sample = (ms, dt = ms / 1000) => {
    if (!(ms > 0) || ms > 250) return;            // a stalled frame (tab switch, loading) says nothing about speed
    P.avg = P.avg * 0.94 + ms * 0.06;
    if (P.mode !== "auto" || P.autoLow) return;
    P.slowT = P.avg > SLOW ? P.slowT + dt : Math.max(0, P.slowT - dt);
    if (P.slowT >= HOLD) { P.autoLow = true; P.slowT = 0; }
  };
  P.cycle = () => { P.mode = MODES[(MODES.indexOf(P.mode) + 1) % MODES.length]; P.slowT = 0; P.avg = 16.7; P.save(); return P.mode; };
  P.label = () => "Detail: " + { auto: P.autoLow ? "Auto (low)" : "Auto", low: "Low", high: "High" }[P.mode];
  P.save = () => { try { localStorage.setItem(KEY, P.mode); } catch (e) { /* no storage */ } };
  P.load = () => { try { const m = localStorage.getItem(KEY); if (MODES.includes(m)) P.mode = m; } catch (e) { /* no storage */ } };
  P.load();
  return P;
})();
