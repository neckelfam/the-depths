// Boot: preload sprites, then run the game loop.
function spriteList() {
  const names = ["weapon_arrow", "column", "skull", "floor_stairs", "floor_ladder", "crate", "flask_big_red",
    "arch_door_closed", "arch_door_open", "side_door_closed", "side_door_open", "gold_bag",
    "powder_bomb_f0", "powder_bomb_f1", "chest_full_open_anim_f0", "chest_full_open_anim_f1", "chest_full_open_anim_f2", "torch_f0", "brazier_f0", "coin_anim_f0", "coin_anim_f1", "coin_anim_f2", "coin_anim_f3", "wall_mid", "wall_top_mid", "wall_top_left", "wall_top_right", "wall_edge_left", "wall_edge_right",
    "wall_edge_bottom_left", "wall_edge_bottom_right", "wall_edge_tshape_bottom_left", "wall_edge_tshape_bottom_right",
    "wall_outer_mid_left", "wall_outer_mid_right", "wall_outer_top_left", "wall_outer_top_right", "ui_heart_full", "ui_heart_half", "ui_heart_empty"];
  for (let i = 1; i <= 8; i++) names.push("floor_" + i);
  for (const c of Object.values(GameData.classes)) names.push(c.weapon);
  for (const e of Object.values(GameData.enemies || {})) {
    for (let f = 0; f < 4; f++) names.push(Sprites.frameName(e.sprite, "idle", f), Sprites.frameName(e.sprite, "run", f));
  }
  for (const look of GameData.looks) {
    for (let f = 0; f < 4; f++) names.push(`${look}_idle_anim_f${f}`, `${look}_run_anim_f${f}`);
    names.push(`${look}_hit_anim_f0`);
  }
  return names;
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  try {
    Input.update();
    Game.scene.update(dt);
    Sound.update(Pause.active ? 0 : dt);   // music crossfade freezes while paused
    ctx.imageSmoothingEnabled = false;
    Game.scene.draw();
  } catch (e) {
    console.error(e);
    showCrash(e);
    return;                       // stop the loop; refresh the page to restart
  }
  requestAnimationFrame(frame);
}

// Show the error on screen with the file and line it came from.
function showCrash(e) {
  const m = String(e && e.stack || "").match(/js\/([\w./]+\.js):(\d+)/);
  ctx.fillStyle = "rgba(10,4,8,0.92)"; ctx.fillRect(0, 0, W, H);
  text("The game crashed", W / 2, 90, "#ff5a4e", 14);
  text(String(e && e.message || e).slice(0, 80), W / 2, 120, "#e8dcc8", 8);
  text(m ? "in js/" + m[1] + " line " + m[2] : "see the F12 console for details", W / 2, 138, "#ffd23f", 8);
  text("Refresh the page to restart", W / 2, 170, "#8c7d94", 7);
}

ctx.fillStyle = "#1d1622"; ctx.fillRect(0, 0, W, H);
text("Loading...", W / 2, H / 2);
// The title font must be loaded before the first logo is drawn (it is baked into pixel art once).
const fontReady = typeof document !== "undefined" && document.fonts && document.fonts.load
  ? Promise.all([document.fonts.load('66px "Lilita One"'), document.fonts.load('20px "Lilita One"')]).catch(() => {})
  : Promise.resolve();
Promise.all([Sprites.preload(spriteList()), fontReady]).then(() => {
  setScene(Splash);
  requestAnimationFrame(frame);
});
