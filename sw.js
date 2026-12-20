// Service worker: lets the game be installed to the home screen and load fast.
//
// Caching:
//  - The core files (PRECACHE: the page, every script, the font, icons, manifest) are stored when the
//    worker installs, so the game starts even with a slow connection.
//  - Code and pages (html, js, json, manifest) are NETWORK FIRST: when online you always get the files
//    you just pushed; the cache is only the fallback (offline, or no answer within 4 s).
//  - Everything else (sprites, sounds, fonts) is stale-while-revalidate: instant from the cache, and
//    refreshed in the background for next time. Range requests (music) go straight to the network.
//
// Updating: CACHE is named after VERSION. VERSION and PRECACHE are written by `node tools/stamp-sw.js`
// (a hash of the core files). `node tools/test.js` fails if they are stale, so run the stamp after
// changing a game file. A new VERSION installs a new worker, which deletes the old caches.
/*STAMP-START*/
const VERSION = "b13d9f8a9c";
const PRECACHE = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
  "fonts/LilitaOne-Regular.ttf",
  "js/data.js",
  "js/save.js",
  "js/runsave.js",
  "js/scores.js",
  "js/perf.js",
  "js/sprites.js",
  "js/touch.js",
  "js/input.js",
  "js/music.js",
  "js/sound.js",
  "js/room.js",
  "js/sight.js",
  "js/lighting.js",
  "js/void.js",
  "js/logo.js",
  "js/effects.js",
  "js/combatfx.js",
  "js/bomb.js",
  "js/pickups.js",
  "js/traps.js",
  "js/hazards.js",
  "js/tornado.js",
  "js/hero.js",
  "js/power.js",
  "js/enemies.js",
  "js/caster.js",
  "js/slime.js",
  "js/mimic.js",
  "js/bomber.js",
  "js/wraith.js",
  "js/gulper.js",
  "js/gulper_engine.js",
  "js/phantom.js",
  "js/worm.js",
  "js/spider.js",
  "js/eggsac.js",
  "js/levelgen.js",
  "js/abilities.js",
  "js/levels.js",
  "js/game.js",
  "js/scenes/splash.js",
  "js/scenes/lobby.js",
  "js/scenes/shop.js",
  "js/scenes/upgrade.js",
  "js/scenes/gameover.js",
  "js/scenes/highscores.js",
  "js/scenes/controls.js",
  "js/scenes/pause.js",
  "js/scenes/dungeon.js",
  "js/qrcode.js",
  "js/appbridge.js",
  "js/net.js",
  "js/netstate.js",
  "js/nethost.js",
  "js/netclient.js",
  "js/scenes/netmenu.js",
  "js/main.js"
];
/*STAMP-END*/
const CACHE = "depths-" + VERSION;

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(PRECACHE.map(u => c.add(new Request(u, { cache: "reload" })).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("depths-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const isCode = url => /\.(html|js|json|webmanifest)$/.test(url.pathname) || url.pathname.endsWith("/");

self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || req.headers.has("range")) return;
  e.respondWith(isCode(url) || req.mode === "navigate" ? networkFirst(req) : staleWhileRevalidate(req));
});

function store(req, res) {
  if (res && res.ok && res.status === 200) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {}); }
  return res;
}

function networkFirst(req) {
  return new Promise(resolve => {
    let done = false;
    const fromCache = () => caches.match(req, { ignoreSearch: true }).then(hit => { if (hit && !done) { done = true; resolve(hit); } return hit; });
    const timer = setTimeout(fromCache, 4000);
    fetch(req).then(res => { clearTimeout(timer); done = true; resolve(store(req, res)); })
      .catch(() => { clearTimeout(timer); fromCache().then(hit => { if (!hit && !done) { done = true; resolve(new Response("Offline", { status: 503 })); } }); });
  });
}

function staleWhileRevalidate(req) {
  return caches.match(req).then(hit => {
    const net = fetch(req).then(res => store(req, res)).catch(() => hit);
    return hit || net;
  });
}
