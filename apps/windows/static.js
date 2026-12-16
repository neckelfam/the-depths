// A tiny static file server for the game files, on this computer only (127.0.0.1, random port).
// The game runs from http://127.0.0.1:<port>/ so it counts as a secure page (audio, gamepads, fullscreen)
// and the relay sees a home network origin.
const http = require("http"), fs = require("fs"), path = require("path");
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".json": "application/json",
  ".webmanifest": "application/manifest+json", ".png": "image/png", ".jpg": "image/jpeg", ".gif": "image/gif", ".svg": "image/svg+xml",
  ".ttf": "font/ttf", ".woff2": "font/woff2", ".ogg": "audio/ogg", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".txt": "text/plain", ".md": "text/plain"
};

// Resolves to { port, close() }.
function serve(root) {
  root = path.resolve(root);
  const server = http.createServer((req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405).end(); return; }
    let rel;
    try { rel = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch (e) { res.writeHead(400).end(); return; }
    if (rel.includes("\0")) { res.writeHead(400).end(); return; }
    if (rel.endsWith("/")) rel += "index.html";
    const file = path.join(root, path.normalize(rel));
    if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
    try { fs.statSync(file); } catch (e) { res.writeHead(404).end(); return; }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404).end(); return; }
      const head = { "Content-Type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream", "Accept-Ranges": "bytes", "Cache-Control": "no-store" };
      const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
      let start = 0, end = st.size - 1, code = 200;
      if (range && (range[1] || range[2])) {
        start = range[1] ? +range[1] : Math.max(0, st.size - +range[2]);
        end = range[1] && range[2] ? Math.min(+range[2], st.size - 1) : st.size - 1;
        if (start > end || start >= st.size) { res.writeHead(416, { "Content-Range": "bytes */" + st.size }).end(); return; }
        code = 206; head["Content-Range"] = "bytes " + start + "-" + end + "/" + st.size;
      }
      head["Content-Length"] = end - start + 1;
      res.writeHead(code, head);
      if (req.method === "HEAD") { res.end(); return; }
      fs.createReadStream(file, { start, end }).on("error", () => res.destroy()).pipe(res);
    });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve({ port: server.address().port, close: () => server.close() }));
  });
}

module.exports = { serve };
