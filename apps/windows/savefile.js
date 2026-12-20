// The Windows app's save file: save.json in the app's userData folder. Written to a temp file first and
// then renamed over the old one, so a crash can't leave half a file; the previous one is kept as
// save.json.bak. An unreadable file is set aside (save.json.bad), never overwritten. Plain Node: tested.
const fs = require("fs"), path = require("path");

const parse = raw => { try { const d = JSON.parse(raw); return d && typeof d.data === "object" && d.data ? d.data : null; } catch (e) { return null; } };
const readText = f => { try { return fs.readFileSync(f, "utf8"); } catch (e) { return null; } };

function createSaveFile(dir) {
  const file = path.join(dir, "save.json"), bak = file + ".bak", tmp = file + ".tmp";
  return {
    file,
    // { data, fresh } (fresh: nothing has ever been saved here).
    load() {
      let found = false;
      for (const f of [file, bak]) {
        const raw = readText(f);
        if (raw === null) continue;
        found = true;
        const data = parse(raw);
        if (data) return { data, fresh: false };
        try { fs.copyFileSync(f, f + ".bad"); } catch (e) { /* best effort */ }
      }
      return { data: {}, fresh: !found };
    },
    write(data) {
      fs.mkdirSync(dir, { recursive: true });
      const fd = fs.openSync(tmp, "w");
      try { fs.writeFileSync(fd, JSON.stringify({ v: 1, data })); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      const old = readText(file);
      if (old !== null && parse(old)) fs.copyFileSync(file, bak);
      for (let i = 0; ; i++) {                       // Windows: a virus scanner may hold the file for a moment
        try { fs.renameSync(tmp, file); return; } catch (e) { if (i >= 5) throw e; }
      }
    }
  };
}

// ---- Scores left behind by older versions ----
// Those served the game on a new port at every start, so each run saved into its own browser storage.
// The ports that were used are found in the storage files.
function oldPorts(storageDir) {
  const ports = new Set();
  let names = [];
  try { names = fs.readdirSync(storageDir); } catch (e) { return []; }
  for (const n of names) {
    let text = "";
    try { text = fs.readFileSync(path.join(storageDir, n), "latin1"); } catch (e) { continue; }
    for (const m of text.matchAll(/127\.0\.0\.1:(\d{2,5})/g)) if (+m[1] > 0 && +m[1] < 65536) ports.add(+m[1]);
  }
  return [...ports];
}

const list = raw => { try { const l = JSON.parse(raw); return Array.isArray(l) ? l : []; } catch (e) { return []; } };
// Add one old storage's values to `into`: the best 10 of all the scores, all recent hosts, and for
// the rest the first value found.
function mergeData(into, from) {
  for (const [k, v] of Object.entries(from || {})) {
    if (typeof v !== "string") continue;
    if (k === "depths.scores.v1") {
      const seen = new Set();
      const all = list(into[k]).concat(list(v)).filter(e => e && !seen.has(JSON.stringify(e)) && seen.add(JSON.stringify(e)));
      into[k] = JSON.stringify(all.sort((a, b) => b.score - a.score).slice(0, 10));
    } else if (k === "depths.net.recent") into[k] = JSON.stringify([...new Set(list(into[k]).concat(list(v)))].slice(0, 5));
    else if (!(k in into)) into[k] = v;
  }
  return into;
}

module.exports = { createSaveFile, oldPorts, mergeData };
