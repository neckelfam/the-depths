#!/usr/bin/env node
// Writes VERSION and PRECACHE into sw.js (between the STAMP markers).
// PRECACHE = the page, manifest, icons, font and every script in index.html.
// VERSION  = a hash of those files' contents, so any change to a game file makes a new cache.
// Usage (from the crawler folder):  node tools/stamp-sw.js        (node tools/stamp-sw.js --check only checks)
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const ROOT = path.join(__dirname, "..");

function files() {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
  return ["./", "index.html", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png",
    "fonts/LilitaOne-Regular.ttf"].concat(scripts);
}
function version(list) {
  const h = crypto.createHash("sha1");
  for (const f of list) { h.update(f + "\0"); if (f !== "./") h.update(fs.readFileSync(path.join(ROOT, f))); }
  return h.digest("hex").slice(0, 10);
}
function block() {
  const list = files();
  return `/*STAMP-START*/\nconst VERSION = "${version(list)}";\nconst PRECACHE = ${JSON.stringify(list, null, 2).replace(/\n/g, "\n")};\n/*STAMP-END*/`;
}
function current() {
  const src = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8"), m = src.match(/\/\*STAMP-START\*\/[\s\S]*?\/\*STAMP-END\*\//);
  return { src, block: m && m[0] };
}
module.exports = { files, version, block, current };

if (require.main === module) {
  const { src, block: old } = current(), fresh = block();
  if (process.argv.includes("--check")) { console.log(old === fresh ? "sw.js is up to date" : "sw.js is stale: run node tools/stamp-sw.js"); process.exit(old === fresh ? 0 : 1); }
  fs.writeFileSync(path.join(ROOT, "sw.js"), src.replace(old, () => fresh));
  console.log("sw.js stamped " + fresh.match(/VERSION = "(\w+)"/)[1]);
}
