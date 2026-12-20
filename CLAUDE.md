# THE DEPTHS — a NeckelFam Games production

4-player local co-op, Diablo-style dungeon crawler that runs in the browser.
100 levels. Plain JavaScript, no build step, no framework, no npm dependencies.

## Running it
- Any static file server works. The owner serves it with a static file server
  container (halverneus/static-file-server) from the parent folder of this repo,
  so the game is at `http://<server>:<port>/crawler/index.html`.
- Network play (home network only) also needs the relay: see "Network play" below.
- Test shortcut: `index.html?level=N` starts the party on level N (after the lobby), e.g. `?level=6` for wraiths.
- There is no build. Edit a file, then hard-refresh the browser.
- Phones: open the same address on the phone. The game, touch controls and audio work over plain http, but the
  service worker / install-as-app / fullscreen need a secure context (https or localhost).
- Browser cache is a constant problem: after changes, the player must hard-refresh
  (or keep DevTools > Network > Disable cache on). Consider cache-busting if asked.

## Testing (run after every change)
After changing a script, index.html, the manifest or an icon, run `node tools/stamp-sw.js` first (it bumps the
cache version in sw.js so phones that installed the app fetch the new files), then the test:
```
node tools/test.js
```
Headless test: loads every script listed in index.html into a fake browser, then
generates a level, creates every enemy type, starts a game, plays, hits an enemy,
uses every ability, plays the hand-made level 10 boss fight, barrel launches,
trap doors, arrow plates, conveyors, both casters, wall edge pieces, the void,
stop dust, screen shake, and plays 10 levels.
Each step has a 5-second limit to catch endless loops. Keep it passing; extend it
when adding features.

It also runs `tools/test-apps.js` (bundle contents, Windows app modules, Android config and scan bridge, no secrets
committed) and ends with `tools/test-net.js` (also runs alone): the relay's rooms and limits, the address menu, then a
headless host and a headless joined browser playing through the real relay.

The game also shows an on-screen crash screen (file + line) if anything throws.

## Files
Script load order is set in `index.html` (globals, no modules):

| File | Owner | Purpose |
|---|---|---|
| js/save.js | engine | `Save.load/save` for everything persisted (**never call localStorage directly**), `onReady`, export / import; app backends |
| js/runsave.js | engine | `RunSave`: the run to continue (written each level, local games only) |
| apps/windows/savefile.js, recover.js | engine | Windows save.json (temp + rename + .bak); first-start import from old browser storage |
| js/data.js | engine | All tunable numbers: classes, enemies, bosses, shop, barrels, level cap, score |
| js/scores.js | engine | `Scores`: team score, local top 10 (`load()`, `submit(entry)`, localStorage in try/catch); initials are any 3 of A–Z / 0–9, not filtered. Built-in examples are mixed in by `board()`. **Never reset saved scores: keep the storage key, and add new shapes to `migrate()`** |
| js/sprites.js | engine | Loads frame PNGs and sprite-sheet regions; `Sprites.draw` (tint/outline), `Sprites.frameName`, tinted creatures (TINTED) |
| js/touch.js | engine | Phones: the `touch` input device (floating stick, Attack/Ability/Reload/Pause buttons drawn on the `#touch` overlay canvas), tap queue (`Touch.takeTaps()`), fullscreen button |
| js/perf.js | engine | Frame-time measurement and low-detail mode (`Perf.low`: fewer particles, flat lighting/fog, plainer void); pause menu toggles Auto/Low/High |
| js/input.js | engine | 2 keyboard layouts + 4 gamepads (Xbox layout), rumble; reads actions from a rebindable binding table (`Input.bindings`, saved in localStorage) |
| js/music.js | engine | `Music.Director`: playlists (explore / battle / ambience pools), per-level explore track, boss track, ambience breaks, volume-matching math. Pure logic, tested |
| js/sound.js | engine | Sample SFX (audio/ if present, else CC0 sounds/) + code-synthesized SFX, positional pan, music crossfade |
| js/room.js | engine | Tile grid, collision, wall edge pieces, torches, doors, blockers (crates/barrels/chests/braziers) |
| js/sight.js | engine | `Sight`: line-of-sight shapes for light and fog (cached by position until a door opens; fewer rays in low detail) |
| js/lighting.js | engine | Darkness, fog of war, light sources (clipped to the level mask) |
| js/logo.js | engine | Title art (THE DEPTHS emblem, ribbon, studio card) baked at game resolution and posterized into pixel art (hard edges, palette-snapped colors) |
| js/void.js | engine | Starry void background behind the level (pre-rendered parallax layers) |
| js/effects.js | engine | Explosion, Ring effect, `Bolt` (lightning), `Fx.ring`, `Launch` (barrel throws, dizzy stars) |
| js/bomb.js | engine | `Bomb`: arc over walls, landing shadow, 1 s blinking fizz, barrel-style explosion (updated by `Dungeon.updateBombs`) |
| js/combatfx.js | engine | `drawSlash` (swing trail), `Spark` (hit sparks), `Chomp` (the Beast's jaws), `StuckArrow` (in enemies and walls; `Dungeon.stick/stickWall`); enemy `hitT` = white hit flash (not in low detail) |
| js/pickups.js | engine | Gold, gold bags, health potions |
| js/traps.js | engine | Floor features: trap doors (R), arrow plates (Y), conveyors (> < ^ v) |
| js/hazards.js | engine | Timed traps kept in the Traps list: swinging axe (A), swinging log (L), flamethrower (H; heroes burn via `Hero.ignite`). State is just the clock `t`; tinted floor |
| js/tornado.js | engine | `Tornado` trap (%): twisters that fly over walls and launch what they touch; numbers in `GameData.tornado` |
| js/hero.js | engine | Hero (movement, attacks, class resources, buffs, abilities input, `updateCharge`: press = attack, hold = charge), Projectile (arrow, bolt, `fire`), HostileShot (trap arrows, enemy fireballs) |
| js/power.js | engine | `Power`: charged power attacks (ranger Fire Arrow, mage Lightning Storm, warrior Whirlwind, berserker Ground Slam / Axe Throw, beast Triple Chomp: Frenzy / Crushing Jaws): costs, firing, burning, charge bar / slash / flames / HUD icon drawing. Numbers in `GameData.power` |
| js/enemies.js | qwen | `class Enemy` — movement and reactions only |
| js/caster.js | qwen | `class Caster extends Enemy` — ranged caster AI; `shot` in GameData picks fireball (orc_shaman) or ice (frost_caster) |
| js/slime.js | qwen | `class Slime extends Enemy` — splitter slime chase/bite; the engine splits it (`Dungeon.splitSlime`) |
| js/mimic.js | qwen | `class Mimic extends Enemy` — hops and bites; the engine disguises it as a chest (`makeBlocker("mimic")`, `wakeMimic`) and drops its loot |
| js/bomber.js | qwen | `class Bomber extends Enemy` — powder goblin: keeps 90–140 px away, calls `world.throwBomb` every 3 s |
| js/wraith.js | qwen | `class Wraith extends Enemy` — ignores walls, fades and reappears behind a hero every 5 s; the engine clips its drawing to light (`Dungeon.drawInLight`) and halves sword/arrow damage (`halfFrom`) |
| js/phantom.js | qwen | `class Phantom extends Enemy` — unkillable ghost drifting through walls; `hero.reap()` on touch. The engine draws it over the fog (`ghost`), plays the heartbeat and places one per level from 7 |
| js/worm.js | qwen | `class Worm extends Enemy` — hides as a mound (`untouchable`), bursts out, bites, burrows; `rooted` |
| js/spider.js | qwen | `class Spider extends Enemy` — dashes in bursts, bites, spits webs (`world.enemyShot("web")`, `Hero.web`); also the small `spiderling` |
| js/eggsac.js | engine | `EggSac`: cracks near heroes, hatches via `Dungeon.hatchEggs` |
| js/gulper.js | qwen | `class Gulper extends Enemy` — walks toward the nearest enemy (to swallow) or hero; sets `wantX/wantY`/`moving` |
| js/gulper_engine.js | engine | `GulperEngine`: absorbing, merging, growing, swallowing/spitting heroes, swelling, popping, drawing (`Gulper.prototype.draw`) |
| js/levelgen.js | qwen | `LevelGen.generate(w, h, floor)` random rooms + corridors |
| js/abilities.js | qwen | `Abilities[race]` = { name, cooldown, color, use(hero, world) } |
| js/levels.js | data | Hand-made levels (level 10 = boss maze). Symbol legend in the file |
| js/game.js | engine | Canvas, `Game` state, `setScene`, `text`/`cycle` helpers |
| js/scenes/splash.js | engine | Studio card and credits |
| js/scenes/lobby.js | engine | Join, pick look + class |
| js/scenes/shop.js | engine | Shop between levels (overlay on the dungeon) |
| js/scenes/upgrade.js | engine | Weapon upgrade overlay every 5 levels, before the shop (`?upgrades=1`: every level). Sets `hero.up`; attacks in power.js, numbers in `GameData.upgrade` |
| js/scenes/gameover.js | engine | Game over: score count-up, simultaneous initials entry (keys / controller / touch) |
| js/scenes/highscores.js | engine | Top 10 board overlay on the lobby: after game over, or H / Y / tap in the lobby |
| js/scenes/controls.js | engine | Controls page overlay (lobby: C / Select; pause menu): tabs Keyboard 1 / Keyboard 2 / Controller, gamepad diagram, rebinding with swap on conflict |
| js/scenes/pause.js | engine | Pause menu overlay (Esc/P/Menu), auto-pause on blur or controller disconnect; `Pause.update` freezes `Dungeon.update` |
| js/scenes/dungeon.js | engine | Level setup, game update, hit resolution, bosses, blockers, HUD |
| manifest.webmanifest, sw.js, icons/ | engine | Install as an app: manifest, service worker (core files precached, code network-first), icons from `python3 tools/icon.py` |
| tools/stamp-sw.js | engine | Writes `VERSION` + `PRECACHE` into sw.js (hash of the core files). **Run `node tools/stamp-sw.js` after changing any game file**; the test fails if sw.js is stale |
| tools/remix.py | engine | Makes the new enemy frames in chars/ from CC0 dt2/dtx frames (stdlib only, uses tools/pngio.py) |
| js/main.js | engine | Sprite preload, game loop, crash screen |
| js/net.js | engine | `Net`: address parsing + private-address check (`parseAddress`, `isPrivateHost`), `depths://host:port/CODE` links, recent hosts / saved relay (localStorage in try/catch), `Net.test` (connection test), `Net.canUse()` (hidden on https), the connection, `Net.canHost()` (no phones or tablets), `Net.app()` (the Windows / Android bridge). `Net.DEFAULT_PORT` is the one default port |
| js/qrcode.js | vendored | qrcode-generator by Kazuhiko Arase (MIT, header kept): the host screen's QR code. Don't edit |
| js/appbridge.js | engine | Android app only: defines `window.DepthsApp.scanQr()` over the Capacitor ML Kit scanner plugin; does nothing elsewhere |
| js/netstate.js | engine | `NetState`: the level message and ~20/s snapshots, and rebuilding them on a joined device (with smoothing) |
| js/nethost.js | engine | `NetHost`: guests' inputs become devices `net:<id>:<device>`, sends snapshots, sounds and rumble, removes guests who drop |
| js/netclient.js | engine | `NetClient` scene on a joined device: sends inputs, draws the host's state with the normal Lobby / Dungeon / GameOver drawing |
| js/scenes/netmenu.js | engine | `NetMenu`: lobby "Network game" (N / LB / tap). Screens menu / join (address, room code, join, test, recent hosts, scan) / address (keyboard typing or number pad) / code / hostinfo (room code, address, QR) / relay. Built from widgets (`layout()`), so keyboard, controller and touch share one path |
| js/netconfig.example.js | engine | Copy to `js/netconfig.js` (**never committed**): the relay address |
| server/ | engine | `relay.js` (WebSocket relay, Node built-ins only; `DEFAULT_PORT`) and its Dockerfile |
| apps/windows/ | engine | Electron app: `main.js` (full screen, F11, local file server `static.js`, `relayhost.js` runs server/relay.js on the LAN address from `lan.js`), `preload.js` (`DepthsApp.startRelay/stopRelay`), `electron-builder.config.js` (NSIS installer + portable) |
| apps/android/ | engine | Capacitor 7 app: `capacitor.config.json`, the generated `android/` project (landscape, fullscreen, cleartext, camera for the scanner), `make-icons.py` |
| tools/bundle.js | engine | Copies only the game files into the bundle both apps wrap (no tools/tasks/server/audio/sw.js/netconfig) |
| tools/build-apps.js | engine | `node tools/build-apps.js windows\|android\|all` -> ../builds/ |
| tools/test-apps.js | engine | Tests: LAN address, local file server, relay host, build configs, Android bridge, "no secrets or home addresses committed" |

`CONTRACT.md` documents the API the qwen-owned files must use. Keep it accurate
when engine APIs change.

## Network play (home network only)
The host's browser (or app) runs the game; a relay only passes messages inside a room (4-letter code). Guests connect to the
relay's **address** (`host:port`, default port `Net.DEFAULT_PORT` 8097) and give the room code.
- Windows app: the relay runs inside the app (`apps/windows/relayhost.js`), bound to the PC's home network address only.
- Browser + home server: `docker build -t depths-relay server`, `docker run -d --name depths-relay --restart unless-stopped -p <home network IP>:8097:8097 depths-relay`.
  Players set its address in Network game > Relay server (saved on that device); `js/netconfig.js` (copied from the example, **never committed**) is only the default.
- After changing `server/relay.js`: rebuild, `docker rm -f depths-relay`, run again.
- Never expose the relay to the internet. It refuses non-private addresses and public web origins; the game only accepts
  private addresses in the address box (10.x, 172.16-31.x, 192.168.x, 127.x, localhost, *.local).
- Never commit `js/netconfig.js`, the server's IP address, the relay address, or any real home network address (docs and code use
  the placeholder `192.168.0.10`; a test fails on any other private address in committed files). Saved addresses live in localStorage only.
- https pages (GitHub Pages) can't open `ws://` to the home network: `Net.canUse()` is false and the network options are hidden.
- **If an entity's `draw()` starts using a new field, add it to the lists at the top of js/netstate.js**, or
  joined devices won't see it. A new entity list or effect class needs handling there too.
- Menus must treat a device by `Input.kindOf(device)`, not by name (`net:1:touch` is a touch player).
  Taps from guests carry `t.device`.
- Hosting is laptop / desktop only (a phone stops the game when its screen locks), and the lobby says so.

## Apps (Windows and Android)
Build with `node tools/build-apps.js windows|android|all`; output goes to `../builds/` (outside the repo).
App name "The Depths", id `com.neckelfam.thedepths`. Both wrap `tools/bundle.js`'s output (CC0 `sounds/`, never `audio/`).
- Windows needs `cd apps/windows && npm install` and Wine on the build machine (icon editing + NSIS). Unsigned.
- Android needs `cd apps/android && npm install`, JDK 21 and the Android SDK (platform 35) in `../toolchain/`
  (no root there). Capacitor 7 is used because 8+ needs Node 22/24; the server has Node 20.
- Never commit signing keys, keystores, certificates or passwords (patterns are in .gitignore; `tools/test-apps.js` checks).
- Apps skip the service worker (`window.DepthsApp`), and `index.html` must load `js/qrcode.js` and `js/appbridge.js` before `js/net.js`.

## Charged power attacks
- Attack: a press fires the normal attack at once; there is no hold-to-repeat (keyboard, controller, touch). Holding past
  `GameData.power.holdDelay` starts a charge bar (fills in `chargeTime`); release when full fires `Power.fire`, an early
  release does nothing. Charging moves at half speed; freeze, stun (dizzy, launch), swallow and trap doors cancel it (ordinary hits don't); a power
  attack locks charging for `cooldown` s. All numbers are in `GameData.power`.
- Hero state for drawing / the HUD icon: `charge` (0..1), `powerCd`, `spin`; enemy: `burn`; world: `flash`. They are in the lists in
  js/netstate.js, so joined devices draw the same bar, flames, bolts and flash. Lightning bolts are `Bolt` effects (`netKind`).
- Damage types: Fire Arrow and burning count as "arrow"; Whirlwind, slam, axe, chomps and bites as "melee" (wraiths take half), lightning is "magic" (full).
  Every hit follows the wall line-of-sight rule (`Dungeon.reaches`).

## Key design rules
- A closed door shakes and thumps when an enemy waits on its far side (`Dungeon.updateDoorWarnings`, `GameData.doorWarn`).
- Team vault: `Dungeon.placeVault` digs a room into solid rock (door `V`, plates `P`); `Traps.updateVault` opens it and
  never shuts anyone in. `?vault=1|2` forces one on every random level. Vault doors ignore proximity.
- Fog and light follow line of sight: they stop at walls and closed doors (`Sight`, `Room.blocksSight`; columns and
  crates don't block). Every `Lighting.add` / `reveal` takes an origin on the floor (ox, oy) for sources drawn high up.
- Coordinates: pixels, 16x16 tiles, 480x272 screen scaled up. Entity (x, y) is the
  bottom-center of the feet; body center is (x, y - 8). Walk box is 10x6.
- The ENGINE decides hits (`Dungeon.resolveHits`) and calls `enemy.hurt(dmg, fromX, fromY)`.
  Enemies must not read `world.attacks` / `world.projectiles` themselves.
- Bosses: created from "X" in hand-made levels; `e.boss = true`; immune to stun and
  knockback (`Dungeon.hurtEnemy`); summon minions; HP bar in HUD.
- Level end: party on the stairs, OR all enemies dead. Hand-made levels can set
  `exit: "boss"` (only the boss kill ends the level).
- Stairs are placed at least half the map away from the start.
- Abilities are per race (knight, elf, wizzard, lizard, dwarf — the pack spells
  "wizzard"). The race decides the class (`GameData.raceClass`): knight warrior, elf ranger, wizzard mage,
  dwarf berserker, lizard beast (no weapon; `weapon` / `weaponSteps.sprite` are null).
- Class resources: warrior / berserker = armor, mage = mana, ranger = arrows/reload, beast = fury (bites that land).
- Gold is per player; shop opens between levels.

## The local model (qwen3:8b via Ollama)
The owner wants the local model to keep doing the work it can handle.
`build.py` sends a task file to Ollama (localhost:11434, thinking off, 8k context)
and saves the code it returns:
```
python3 build.py <task>                     # runs tasks/<task>.md
python3 build.py fix <file> '<problem>'     # single quotes in bash (the ! character)
```
- qwen works well with very explicit, numbered, step-by-step instructions.
- Its common mistakes: reversed direction vectors, forgetting `* dt`, moving both
  axes at once instead of separately. Check for these when reviewing its output.
- Prompts must fit in 8k tokens with the contract included (build.py warns).
- Good qwen jobs: enemy behaviors, ability effects, level generators, data tables.
  Engine-level systems (rendering, input, hit detection, scenes) stay with Claude.

## Assets and licenses (dt2/, dtx/, sounds/ are CC0 and committed; audio/ is never committed)
- dt2/ — 0x72 16x16 DungeonTileset II v1.7 (CC0). Individual frame PNGs in
  `dt2/0x72_DungeonTilesetII_v1.7/frames/`.
- dtx/v1.1/ — Dungeon Tileset II Extended by Niji (CC0). One sheet; regions are
  mapped in `sprites.js` (torches, braziers, arched doors, gold bag).
- audio/ — Minifantasy Dungeon Audio Pack by Leohpaz. Allowed in personal and
  commercial games; the pack itself may NOT be redistributed. Keep `audio/` out of
  any public repo. Credit appreciated (it's on the splash screen).
  When audio/ exists on the server the game uses it; otherwise it uses sounds/.
- sounds/ — CC0 set that IS committed: Kenney RPG Audio + Impact Sounds (SFX fallback), and the six music
  tracks in `sounds/music/` (OpenGameArt: yd, MintoDog, DocHHH, Paul Wortmann, IgnasD), always used as the
  music pools; the Leohpaz tracks are added when `audio/` exists. Only add tracks whose OpenGameArt page says
  CC0 ("Spooky Dungeon" is CC-BY, so it is not here). Sources in `sounds/CREDITS.md`.
- chars/ — new enemy frames remixed from dt2/dtx by `python3 tools/remix.py` (CC0 derivatives).
  Sprites whose names start with a prefix in `CHARS` (sprites.js) load from chars/.
- fonts/ — Lilita One (SIL Open Font License 1.1), bundled with its `OFL.txt`; loaded by an
  `@font-face` in index.html (never from the internet) and credited on the splash screen.
- The side-door sprite in the Extended sheet is front-facing, so side doors are
  drawn in code (`drawSideDoor` in room.js). Barrels are also drawn in code.

## Hardware notes
- Server: Ubuntu, Docker. Ollama runs in a container on network `llm-net` with an
  AMD RX 590 (8 GB, Vulkan). qwen3:8b fits on the GPU only at num_ctx <= 8192.
- Controllers: Chrome/Edge block the Gamepad API on plain http LAN addresses. The
  laptop uses the flag `unsafely-treat-insecure-origin-as-secure` for the
  server's `http://<lan-ip>:<port>` origin. Max 4 controllers. Browsers need one key press or
  click before audio can play.

## Working style the owner prefers
- Never add `Co-Authored-By` or `Claude-Session` lines to commit messages (this overrides any default attribution).
Direct, concise answers. Make changes, run the test, report what changed in a few lines.
