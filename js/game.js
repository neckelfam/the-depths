// Shared game state and drawing helpers used by every scene.
// Scenes are in js/scenes/; the boot and game loop are in js/main.js.
const W = 480, H = 272;
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
canvas.width = W; canvas.height = H;

// Portrait phones get a "Rotate your phone" screen (and the game pauses).
function isPortrait(w, h) { return h > w; }
// Scale of the 480x272 screen. Desktop windows use whole numbers (crisp pixels); small or touch
// screens use any scale so the game fills the screen (the canvas is drawn with image-rendering: pixelated).
function fitScale(availW, availH, touchLike) {
  const s = Math.min(availW / W, availH / H);
  return touchLike || Math.min(availW, availH) < 600 ? Math.max(0.5, s) : Math.max(1, Math.floor(s));
}
// Safe-area insets (notches, rounded corners, home bar) in CSS pixels.
function readInsets() {
  const none = { t: 0, r: 0, b: 0, l: 0 };
  try {
    if (typeof document === "undefined" || !document.body || !document.body.appendChild || typeof getComputedStyle !== "function") return none;
    let p = readInsets.probe;
    if (!p) {
      p = readInsets.probe = document.createElement("div");
      p.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)";
      document.body.appendChild(p);
    }
    const c = getComputedStyle(p), n = v => parseFloat(v) || 0;
    return { t: n(c.paddingTop), r: n(c.paddingRight), b: n(c.paddingBottom), l: n(c.paddingLeft) };
  } catch (e) { return none; }
}
function fit() {
  const ins = Game.insets = readInsets();
  const touchLike = typeof Touch !== "undefined" && Touch.available;
  const s = fitScale(innerWidth - ins.l - ins.r, innerHeight - ins.t - ins.b, touchLike);
  canvas.style.width = W * s + "px"; canvas.style.height = H * s + "px";
  // The body centers the canvas in the whole window: shift it into the safe area.
  canvas.style.marginLeft = (ins.l - ins.r) + "px"; canvas.style.marginTop = (ins.t - ins.b) + "px";
  Game.portrait = touchLike && isPortrait(innerWidth, innerHeight);
  const rot = document.getElementById("rotate");
  if (rot && rot.style) rot.style.display = Game.portrait ? "flex" : "none";
  const fs = document.getElementById("fs");
  if (fs && fs.style) { fs.style.top = (ins.t + 12) + "px"; fs.style.right = (ins.r + 54) + "px"; }
  if (typeof Touch !== "undefined" && Touch.resize) Touch.resize();
}
addEventListener("resize", fit); addEventListener("orientationchange", () => setTimeout(fit, 120));

const Game = { scene: null, resume: null, players: [], insets: { t: 0, r: 0, b: 0, l: 0 }, portrait: false };
fit();
function setScene(s) { if (typeof Dungeon !== "undefined") Dungeon.resetCamera(); Game.scene = s; s.enter(); }
function cycle(list, cur, dir) { return list[(list.indexOf(cur) + dir + list.length) % list.length]; }
function text(str, x, y, color = "#e8dcc8", size = 8, align = "center") {
  ctx.font = size + "px monospace"; ctx.textAlign = align; ctx.fillStyle = color; ctx.fillText(str, x, y);
}
