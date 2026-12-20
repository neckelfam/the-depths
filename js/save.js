// Save: the one place for everything kept between sessions: scores, settings, control bindings,
// recent hosts and the run to continue. Values are strings.
//   Browser:      localStorage, as before.
//   Windows app:  one JSON file in the app's userData folder (apps/windows/savefile.js writes it safely).
//   Android app:  Capacitor Preferences, with a backup copy.
// The first time an app starts, whatever is already in browser storage is copied in.
// Save.load(key) -> string | null, Save.save(key, string | null) (null removes; both may throw, like localStorage).
// Save.onReady(fn): run now if saved data is readable, else when it is. fn runs again after an import.
const Save = (() => {
  // What Export writes and Import accepts.
  const KEYS = ["depths.scores.v1", "depths.controls.v1", "depths.detail.v1", "depths.net.relay", "depths.net.recent", "depths.net.last", "depths.run.v1"];
  const PREFS = "save", MAX = 1 << 20;
  const listeners = [];
  const win = typeof window !== "undefined" ? window : {};
  let store = null, write = null, isReady = true, ready = Promise.resolve();

  function fromBrowser() {
    const out = {};
    for (const k of KEYS.concat("depths.music.gain.v1")) {
      try { const v = localStorage.getItem(k); if (typeof v === "string") out[k] = v; } catch (e) { /* no storage */ }
    }
    return out;
  }
  const parse = raw => { try { const d = JSON.parse(raw); return d && typeof d.data === "object" && d.data ? d.data : null; } catch (e) { return null; } };
  const wrap = data => JSON.stringify({ v: 1, data });

  // The app's own storage, if this is an app.
  function init() {
    const app = win.DepthsApp, C = win.Capacitor;
    if (app && app.save) {                                   // Windows: read at once
      const got = app.save.load();
      store = got.data || {};
      write = () => app.save.write(store);
      if (got.fresh) { Object.assign(store, fromBrowser()); write(); }
    } else if (C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.Preferences) {
      const P = C.Plugins.Preferences;
      let last = null, chain = Promise.resolve();
      store = {}; isReady = false;
      write = () => {
        const next = wrap(store);
        chain = chain.then(async () => {                     // one at a time: the old copy first, then the new
          if (last) await P.set({ key: PREFS + ".bak", value: last });
          await P.set({ key: PREFS, value: next });
          last = next;
        }).catch(e => console.warn("Not saved:", e));
      };
      ready = (async () => {
        let found = false;
        for (const key of [PREFS, PREFS + ".bak"]) {
          const raw = (await P.get({ key })).value, data = raw && parse(raw);
          if (raw) found = true;
          if (data) { Object.assign(store, data); last = raw; break; }
          if (raw) await P.set({ key: key + ".bad", value: raw });      // unreadable: keep it aside
        }
        if (!found) { Object.assign(store, fromBrowser()); write(); }
      })().catch(e => { console.warn("Saved data unavailable:", e); store = null; write = null; }).then(() => { isReady = true; reload(); });
    }
  }

  function load(key) {
    if (!store) return localStorage.getItem(key);
    return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : null;
  }
  function save(key, value) {
    if (!store) { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); return; }
    if (value === null) delete store[key]; else store[key] = String(value);
    write();
  }

  function onReady(fn) { listeners.push(fn); if (isReady) fn(); }
  function reload() { for (const fn of listeners) { try { fn(); } catch (e) { console.warn(e); } } }

  // ---- Moving to another device ----
  function exportText() {
    const data = {};
    for (const k of KEYS) { try { const v = load(k); if (typeof v === "string") data[k] = v; } catch (e) { /* no storage */ } }
    return JSON.stringify({ game: "the-depths", version: 1, data }, null, 1);
  }
  // Scores and recent hosts are added to what is here; the rest is replaced. Throws with a message for the player.
  function importText(text) {
    let file = null;
    if (typeof text === "string" && text.length <= MAX) { try { file = JSON.parse(text); } catch (e) { /* not JSON */ } }
    if (!file || file.game !== "the-depths" || !file.data || typeof file.data !== "object") throw new Error("That is not a save file from The Depths");
    let n = 0;
    for (const k of KEYS) {
      const v = file.data[k];
      if (typeof v !== "string") continue;
      if (k === "depths.scores.v1") Scores.merge(v);
      else if (k === "depths.net.recent") {
        const list = raw => { try { const l = JSON.parse(raw); return Array.isArray(l) ? l : []; } catch (e) { return []; } };
        save(k, JSON.stringify([...new Set(list(v).concat(list(load(k))))].slice(0, 5)));
      } else save(k, v);
      n++;
    }
    reload();
    return n;
  }

  // Export / import through the app's dialogs, or a download and a file picker. Resolve to a message.
  async function exportFile() {
    const text = exportText(), app = win.DepthsApp;
    if (app && app.exportSave) return (await app.exportSave(text)) ? "Save exported" : "Cancelled";
    const a = document.createElement("a"), url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    a.href = url; a.download = "depths-save.json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return "Downloaded depths-save.json";
  }
  // A browser only opens the file picker right after a key press, click or tap (not a controller button).
  const pick = () => new Promise((resolve, reject) => {
    if (typeof navigator !== "undefined" && navigator.userActivation && !navigator.userActivation.isActive) return reject(new Error("Use a keyboard, mouse or touch to choose a file"));
    const el = document.createElement("input");
    el.type = "file"; el.accept = ".json,application/json";
    el.onchange = () => { const f = el.files && el.files[0]; if (!f || f.size > MAX) resolve(f ? "" : null); else f.text().then(resolve, reject); };
    el.oncancel = () => resolve(null);
    el.click();
  });
  async function importFile() {
    const app = win.DepthsApp, text = app && app.importSave ? await app.importSave() : await pick();
    if (text === null) return "Cancelled";
    importText(text);
    return "Save imported";
  }

  try { init(); } catch (e) { console.warn("Saved data unavailable:", e); store = null; write = null; isReady = true; }
  return { load, save, onReady, exportText, importText, exportFile, importFile, KEYS, get ready() { return ready; } };
})();
