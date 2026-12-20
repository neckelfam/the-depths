#!/usr/bin/env node
// Copies only the files the game needs to run into one folder: the bundle every app wraps
// (Windows, Android). No tools/, tasks/, server/, docs, git files, audio/ (not redistributable),
// sw.js (apps don't use the service worker) or js/netconfig*.js (never shipped).
// Usage:  node tools/bundle.js [out-folder]     default: ../builds/bundle
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const DEFAULT_OUT = require("path").join(__dirname, "..", "..", "builds", "bundle");

const FILES = ["index.html", "manifest.webmanifest", "LICENSE"];
const FOLDERS = ["js", "sounds", "dt2", "dtx", "chars", "fonts", "icons"];
const SKIP = new Set(["js/netconfig.js", "js/netconfig.example.js"]);

function copy(from, to, rel, count) {
  if (SKIP.has(rel) || /\.bak$|(^|\/)\.DS_Store$/.test(rel)) return;     // local leftovers
  const st = fs.statSync(from);
  if (st.isDirectory()) {
    fs.mkdirSync(to, { recursive: true });
    for (const n of fs.readdirSync(from)) copy(path.join(from, n), path.join(to, n), rel + "/" + n, count);
  } else { fs.copyFileSync(from, to); count.files++; count.bytes += st.size; }
}

function build(out = DEFAULT_OUT) {
  out = path.resolve(out);
  if (out === ROOT || ROOT.startsWith(out + path.sep)) throw new Error("the bundle folder must not contain the game folder: " + out);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const count = { files: 0, bytes: 0 };
  for (const f of FILES) if (fs.existsSync(path.join(ROOT, f))) copy(path.join(ROOT, f), path.join(out, f), f, count);
  for (const d of FOLDERS) copy(path.join(ROOT, d), path.join(out, d), d, count);
  // Every script index.html loads must be in the bundle.
  const html = fs.readFileSync(path.join(out, "index.html"), "utf8");
  for (const [, src] of html.matchAll(/<script src="([^"]+)"/g)) {
    if (!fs.existsSync(path.join(out, src))) throw new Error("bundle is missing " + src);
  }
  return { out, ...count };
}

module.exports = { build, DEFAULT_OUT };

if (require.main === module) {
  const r = build(process.argv[2]);
  console.log("Bundle: " + r.files + " files, " + (r.bytes / 1048576).toFixed(1) + " MB -> " + r.out);
}
