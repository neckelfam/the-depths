// First start of a version with the save file: read what older versions left in browser storage.
// Each old port is served an empty page in a hidden window, which hands over its localStorage.
const http = require("http"), path = require("path");
const { BrowserWindow } = require("electron");
const { oldPorts, mergeData } = require("./savefile.js");

const DUMP = `JSON.stringify(Object.fromEntries(Object.keys(localStorage).filter(k => k.startsWith("depths.")).map(k => [k, localStorage.getItem(k)])))`;

const blank = port => new Promise((resolve, reject) => {
  const s = http.createServer((q, r) => { r.writeHead(200, { "Content-Type": "text/html" }); r.end("<!DOCTYPE html><title>.</title>"); });
  s.once("error", reject);
  s.listen(port, "127.0.0.1", () => resolve(s));
});

// Returns { data, window }: close the window only after the game's window exists (or the app would quit).
async function recover(userData) {
  const ports = oldPorts(path.join(userData, "Local Storage", "leveldb")).slice(0, 200), data = {};
  if (!ports.length) return { data, window: null };
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
  for (const port of ports) {
    let server = null;
    try {
      server = await blank(port);
      await win.loadURL("http://127.0.0.1:" + port + "/");
      mergeData(data, JSON.parse(await win.webContents.executeJavaScript(DUMP)));
    } catch (e) { console.warn("Could not read old saves on port " + port + ":", e.message); }
    if (server) server.close();
  }
  return { data, window: win };
}

module.exports = { recover };
