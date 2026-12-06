// Shared game state and drawing helpers used by every scene.
// Scenes are in js/scenes/; the boot and game loop are in js/main.js.
const W = 480, H = 272;
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
canvas.width = W; canvas.height = H;

function fit() {
  const s = Math.max(1, Math.floor(Math.min(innerWidth / W, innerHeight / H)));
  canvas.style.width = W * s + "px"; canvas.style.height = H * s + "px";
}
addEventListener("resize", fit); fit();

const Game = { scene: null, players: [] };
function setScene(s) { Game.scene = s; s.enter(); }
function cycle(list, cur, dir) { return list[(list.indexOf(cur) + dir + list.length) % list.length]; }
function text(str, x, y, color = "#e8dcc8", size = 8, align = "center") {
  ctx.font = size + "px monospace"; ctx.textAlign = align; ctx.fillStyle = color; ctx.fillText(str, x, y);
}
