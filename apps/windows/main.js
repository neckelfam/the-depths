// The Depths for Windows: the game in an Electron window, full screen by default (F11 toggles).
const { app, BrowserWindow, Menu, ipcMain, dialog } = require("electron");
const path = require("path"), fs = require("fs");
const { serve } = require("./static.js");
const { createRelayHost } = require("./relayhost.js");
const { createSaveFile } = require("./savefile.js");
const { recover } = require("./recover.js");

// Packaged: the game and the relay are in resources/ (see electron-builder.config.js). From source: the repo's bundle and server folders.
const packaged = app.isPackaged;
const gameDir = process.env.DEPTHS_BUNDLE || (packaged ? path.join(process.resourcesPath, "game") : path.join(__dirname, "..", "..", "..", "builds", "bundle"));
const relayFile = packaged ? path.join(process.resourcesPath, "relay", "relay.js") : path.join(__dirname, "..", "..", "server", "relay.js");

app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");   // music starts without a click
if (!app.requestSingleInstanceLock()) app.quit();

let win = null, origin = "", staticServer = null;
const relayHost = createRelayHost(require(relayFile));

let saves = null;
async function createWindow() {
  saves = createSaveFile(app.getPath("userData"));
  let old = { data: {}, window: null };
  if (saves.load().fresh) {
    try { old = await recover(app.getPath("userData")); if (Object.keys(old.data).length) saves.write(old.data); }
    catch (e) { console.warn("Old saves not imported:", e); }
  }
  staticServer = await serve(gameDir);
  origin = "http://127.0.0.1:" + staticServer.port;
  win = new BrowserWindow({
    width: 1280, height: 720, backgroundColor: "#1d1622", title: "The Depths", icon: path.join(__dirname, "build", "icon.png"),
    fullscreen: true, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false }
  });
  if (old.window) old.window.destroy();
  win.setMenuBarVisibility(false);
  // F11 toggles full screen. Everything else (Esc, Alt+F4) is left to the game and Windows.
  win.webContents.on("before-input-event", (event, input) => {
    if (input.type === "keyDown" && input.key === "F11") { win.setFullScreen(!win.isFullScreen()); event.preventDefault(); }
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith(origin + "/")) e.preventDefault(); });
  win.on("closed", () => { win = null; });
  await win.loadURL(origin + "/index.html");
  console.log("The Depths is running at " + origin);
}

// Only the game page itself may start the relay.
const fromGame = e => !!(e.senderFrame && e.senderFrame.url.startsWith(origin + "/"));
ipcMain.handle("relay:start", async e => { if (!fromGame(e)) throw new Error("not allowed"); return relayHost.start(); });
ipcMain.handle("relay:stop", e => { if (fromGame(e)) relayHost.stop(); });

// Saved data (synchronous, so it is on disk when the game moves on).
ipcMain.on("save:load", e => { e.returnValue = fromGame(e) ? saves.load() : { data: {}, fresh: false }; });
ipcMain.on("save:write", (e, data) => {
  try { if (fromGame(e) && data && typeof data === "object") saves.write(data); e.returnValue = true; }
  catch (err) { console.error("Not saved:", err); e.returnValue = false; }
});
// Export / import a copy, with the system's file dialogs.
const FILTERS = [{ name: "Save file", extensions: ["json"] }];
ipcMain.handle("save:export", async (e, text) => {
  if (!fromGame(e) || typeof text !== "string") return false;
  const r = await dialog.showSaveDialog(win, { defaultPath: "depths-save.json", filters: FILTERS });
  if (r.canceled || !r.filePath) return false;
  fs.writeFileSync(r.filePath, text);
  return true;
});
ipcMain.handle("save:import", async e => {
  if (!fromGame(e)) return null;
  const r = await dialog.showOpenDialog(win, { properties: ["openFile"], filters: FILTERS });
  if (r.canceled || !r.filePaths[0] || fs.statSync(r.filePaths[0]).size > 1 << 20) return null;
  return fs.readFileSync(r.filePaths[0], "utf8");
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  if (!fs.existsSync(path.join(gameDir, "index.html"))) { console.error("Game files not found in " + gameDir); app.exit(1); return; }
  createWindow().catch(e => { console.error(e); app.exit(1); });
});
app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on("window-all-closed", () => app.quit());
app.on("will-quit", () => { relayHost.stop(); if (staticServer) staticServer.close(); });
