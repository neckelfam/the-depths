// Boot: preload sprites, then run the game loop.
function spriteList() {
  const names = ["weapon_arrow", "column", "skull", "floor_stairs", "floor_ladder", "crate", "flask_big_red",
    "arch_door_closed", "arch_door_open", "side_door_closed", "side_door_open", "gold_bag",
    "powder_bomb_f0", "powder_bomb_f1", "chest_full_open_anim_f0", "chest_full_open_anim_f1", "chest_full_open_anim_f2", "torch_f0", "brazier_f0", "coin_anim_f0", "coin_anim_f1", "coin_anim_f2", "coin_anim_f3", "wall_mid", "wall_top_mid", "wall_top_left", "wall_top_right", "wall_edge_left", "wall_edge_right",
    "wall_edge_bottom_left", "wall_edge_bottom_right", "wall_edge_tshape_bottom_left", "wall_edge_tshape_bottom_right",
    "wall_outer_mid_left", "wall_outer_mid_right", "wall_outer_top_left", "wall_outer_top_right", "ui_heart_full", "ui_heart_half", "ui_heart_empty"];
  for (let i = 1; i <= 8; i++) names.push("floor_" + i);
  for (const c of Object.values(GameData.classes)) if (c.weapon) names.push(c.weapon);
  for (const steps of Object.values(GameData.weaponSteps)) names.push(...steps.map(s => s.sprite).filter(Boolean));
  for (const e of Object.values(GameData.enemies || {})) {
    for (let f = 0; f < 4; f++) names.push(Sprites.frameName(e.sprite, "idle", f), Sprites.frameName(e.sprite, "run", f));
  }
  for (let f = 0; f < 4; f++) names.push("worm_mound_anim_f" + f);
  names.push("spider_web_f0");
  for (const look of GameData.looks) {
    for (let f = 0; f < 4; f++) names.push(`${look}_idle_anim_f${f}`, `${look}_run_anim_f${f}`);
    names.push(`${look}_hit_anim_f0`);
  }
  return names;
}

let last = performance.now();
function frame(now) {
  const real = now - last, dt = Math.min(0.05, real / 1000); last = now;
  try {
    // Touch controls are live only while the dungeon is really being played (menus use taps).
    const D = Game.scene === Dungeon || NetClient.inDungeon();   // a joined device plays through NetClient
    Touch.playing = D && !Pause.active && !Dungeon.shop && !Dungeon.upgrade && !(Dungeon.over > 0) && !Game.portrait;
    if (Touch.playing) Touch.reload = !!Touch.heroInfo().reload;
    if (D && Game.portrait) Pause.auto = true;                 // portrait: "Rotate your phone" screen, game paused
    if (Touch.playing) Perf.sample(real);                      // frame time -> automatic low-detail mode
    Input.update();
    Game.scene.update(dt);
    NetHost.frame();                       // send joined devices what just happened
    Sound.update(Pause.active ? 0 : dt);   // music crossfade freezes while paused
    ctx.imageSmoothingEnabled = false;
    Game.scene.draw();
    Touch.draw();
  } catch (e) {
    console.error(e);
    showCrash(e);
    return;                       // stop the loop; refresh the page to restart
  }
  requestAnimationFrame(frame);
}

// Install as an app / load fast: sw.js caches the game files (see the notes at the top of sw.js).
// Skipped on file:// and in tests. The page keeps working if registration fails.
function registerServiceWorker() {
  try {
    if (typeof navigator === "undefined" || !navigator.serviceWorker || typeof location === "undefined" || !/^https?:/.test(location.protocol) || window.DepthsApp) return;   // apps ship their own files
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(e => console.warn("Service worker not registered:", e));
  } catch (e) { console.warn("Service worker not registered:", e); }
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
Touch.init(); fit();
Net.init();                    // shows "Network game" if a relay is set up and answering
registerServiceWorker();
// Ask the browser not to clear the saved scores and settings when it is short of space.
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) { /* not supported */ }
Promise.all([Sprites.preload(spriteList()), fontReady, Save.ready]).then(() => {
  setScene(Splash);
  requestAnimationFrame(frame);
});
