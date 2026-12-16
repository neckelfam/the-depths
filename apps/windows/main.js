// The Depths for Windows: the game in an Electron window, full screen by default (F11 toggles).
const { app, BrowserWindow, Menu, ipcMain, shell } = require("electron");
const path = require("path"), fs = require("fs");
const { serve } = require("./static.js");
const { createRelayHost } = require("./relayhost.js");

// Packaged: the game and the relay are in resources/ (see electron-builder.config.js). From source: the repo's bundle and server folders.
const packaged = app.isPackaged;
const gameDir = process.env.DEPTHS_BUNDLE || (packaged ? path.join(process.resourcesPath, "game") : path.join(__dirname, "..", "..", "..", "builds", "bundle"));
const relayFile = packaged ? path.join(process.resourcesPath, "relay", "relay.js") : path.join(__dirname, "..", "..", "server", "relay.js");

app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");   // music starts without a click
if (!app.requestSingleInstanceLock()) app.quit();

let win = null, origin = "", staticServer = null;
const relayHost = createRelayHost(require(relayFile));

async function createWindow() {
  staticServer = await serve(gameDir);
  origin = "http://127.0.0.1:" + staticServer.port;
  win = new BrowserWindow({
    width: 1280, height: 720, backgroundColor: "#1d1622", title: "The Depths", icon: path.join(__dirname, "build", "icon.png"),
    fullscreen: true, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false }
  });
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

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  if (!fs.existsSync(path.join(gameDir, "index.html"))) { console.error("Game files not found in " + gameDir); app.exit(1); return; }
  createWindow().catch(e => { console.error(e); app.exit(1); });
});
app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on("window-all-closed", () => app.quit());
app.on("will-quit", () => { relayHost.stop(); if (staticServer) staticServer.close(); });
