# The Depths

A game me and the family made for fun. Plenty still to fix and add. 

A 4-player local co-op dungeon crawler that runs in the browser. Fight down
through 100 levels of randomly generated dungeons, with hand-made boss levels
along the way. Pick a hero: the race decides the class, the weapon and the ability
(male and female alike). Spend your gold in the shop between levels.

| Hero | Class | Weapon and normal attack | Resource | Ability |
|---|---|---|---|---|
| Knight | Warrior | Sword | Armor | Rally |
| Elf | Ranger | Bow | Arrows | Haste |
| Wizard | Mage | Staff, fireballs | Mana | Healing Circle |
| Dwarf | Berserker | Axe: slower and heavier than the sword, wide chop | Armor | Stone Skin |
| Lizard | Beast | No weapon: fast, short bites with a little lunge; 4 bites that land heal half a heart, and enemy bites can't hurt it mid-bite | Fury | Chill Roar |

**Fury** fills with each bite that lands and drains slowly once you stop. At full Fury the next power attack charges
instantly (and uses it up). In the shop the Beast buys faster Fury gain, the Berserker buys armor, and the Mage can also
buy **Faster casting** (ability and power-attack cooldowns 15% shorter each time, up to 45%).

A hero frozen by an ice bolt can't move or attack, but nothing can hurt them until the ice breaks.

Sword and axe swings leave a slash trail, hits spark and flash, and arrows stay stuck in enemies (they drop when the
enemy dies) and in walls.

It's plain JavaScript with no build step, framework or dependencies.

## Running it

Serve this folder with any static file server, then open `index.html`. Opening the
file directly (`file://`) won't work because the game loads its sprites and sounds
over HTTP.

```
python3 -m http.server 8000
# then open http://localhost:8000/
```

Other options: `npx serve`, nginx, Caddy, or any static-file container.

- Press a key or click once so the browser allows audio. Press **M** to mute.
- After you update the files, hard-refresh (Ctrl+Shift+R), since browsers cache
  scripts aggressively.
- **Controllers:** Chrome and Edge only allow the Gamepad API on `localhost` or HTTPS. If
  you serve the game over plain `http://` on a LAN address, either use HTTPS or add the
  address to `chrome://flags/#unsafely-treat-insecure-origin-as-secure`.

## Controls

Up to 4 players: two keyboard players plus Xbox-layout controllers (max 4 players total).
These are the **default** bindings. Every one of them can be changed on the **Controls page**
(see below), so what the game shows on screen (lobby hints, pause menu) is always your current setup.

| Action | Keyboard 1 | Keyboard 2 | Controller |
|---|---|---|---|
| Move | W A S D | Arrow keys | Left stick / D-pad |
| Aim | (movement direction) | (movement direction) | Right stick |
| Attack / join / confirm | Space | Enter | A or RT |
| Ability / back | Q | Right Shift | B or RB |
| Reload (Elf arrows) | E | \ (backslash) | X |
| Pause | Esc or P | Esc or P | Menu (Start) |
| Mute | M | M | — |
| Open Controls (lobby) | C | C | Select |

**Attack:** press it for a normal attack. **Hold** it (past a quarter of a second) to charge a
**power attack**: a bar in your player color fills above your hero in 1 second, then glows and pulses.
Let go when it is full to fire; let go early and nothing happens. There is no hold-to-repeat any more: tap to keep attacking.
While charging you move at half speed, and being frozen, stunned, swallowed or dropped through a trap door cancels the charge (ordinary hits don't)

## New monsters
Watch the floor: a little dirt mound is a worm. Spiders dash and spit webs that slow you, and their egg sacs hatch
if you get close. From level 7 a phantom stalks every level. It drifts through walls, nothing can kill it and its
touch is death, so listen for the heartbeat and keep moving.

## Weapon upgrades
After every 5th level each player upgrades their power attack: pick more damage or a cheaper attack, and an area
or a focused style (Whirlwind or Crushing Blow, Arrow Volley or Piercing Shot, Lightning Storm or Thunderbolt,
Ground Slam or Axe Throw, Frenzy or Crushing Jaws). Your weapon gets better looking each time (the Beast has none).

## Traps and secrets
Trapped floor is tinted a little, so look before you step. Swinging axes cost a heart, swinging logs send you
flying, and flamethrowers puff smoke before they set you alight. From level 5, step on a grey-blue swirl and a
tornado sets off across the whole map, throwing everyone it touches (no damage; bosses and the phantom shrug it off). Light and sight stop at walls and closed doors,
and a door that shakes has something behind it. Some levels hide a locked vault: stand on the blue plate to open
it (two plates need two heroes), then get to the chest before the ticking stops.
(let go of the button to start again). After a power attack you can't charge again for 2 seconds.

| Class | Power attack | Cost | What it does |
|---|---|---|---|
| Ranger (Elf) | **Fire Arrow** | 1 arrow | A burning arrow that goes through up to 3 enemies for double damage and sets each on fire (1 damage a second for 3 seconds). Lights up the dark, sets off barrels and powder goblin bombs, breaks crates. |
| Mage (Wizard) | **Lightning Storm** | 20 mana | Bolts strike up to 6 enemies within 70 px (they need to be in sight): double fireball damage and a half-second stun, with a screen flash and thunder. |
| Warrior (Knight) | **Whirlwind** | free | Spins twice in half a second, hitting everything within 30 px each time for double sword damage with knockback. You can still move slowly while spinning. |
| Berserker (Dwarf) | **Ground Slam** | free | A shockwave hits everything within 44 px, knocks it back and stuns for half a second. With upgrades: **Axe Throw**, out and back, hitting both ways. |
| Beast (Lizard) | **Triple Chomp** | free | A big set of jaws snaps three times in front. With upgrades: **Frenzy**, a wider arc, or **Crushing Jaws**, narrow with much more damage. |

Wraiths take full damage from lightning and half from arrows and blows. The panel under your hero shows the
class's power icon next to the ability name; it is grey when you can't use it (no mana or arrows, or cooling down).
Power attacks work the same in network games.

### Controls page and rebinding

Open it from the lobby (**C**, **Select**, or the Controls button) or from the pause menu.
There are three tabs: Keyboard 1, Keyboard 2 and Controller (with a gamepad diagram). Left/right
switches tab, up/down picks an action, and attack starts rebinding: press the new key or button.
**Esc** (keyboard) or **B** (controller) cancels. If the key is already used by another action on
that device, the two actions swap and a message says so. Each keyboard move key can be rebound on its
own. On the controller only buttons, triggers and the D-pad can be rebound (the sticks are fixed), and
one layout applies to all controllers. Menu Confirm is the Attack button and Back is the Ability
button. **Reset to defaults** is per device. Custom bindings are saved in the browser
(localStorage) and loaded on startup; if the browser blocks storage, the game still works and just
forgets them.

**Lobby:** press attack to join. Left/right changes your hero (and with it your class), and attack readies you. Ability un-readies you, or leaves if you're not ready.
**Pause:** any player can pause. The menu has Resume, Controls, Sound on/off and Quit to
lobby (asks to confirm). Up/down and attack navigate; the ability/back button resumes. The
game also pauses when the browser tab loses focus or a controller in use disconnects
(reconnect it and press A).
**Shop:** up/down to choose, attack to buy.
**After a game** (party wiped out, or all 100 levels cleared) a stats screen shows each player's gold collected,
damage dealt, healing received and given, and kills, with party totals. Then the high scores.
**High scores:** initials are any 3 characters, A–Z or 0–9. The board starts with example scores (dim) that real
runs push off. Scores are saved in the browser, per address: opening the game at a different address shows a
different board. Runs started with `?level=` or `?upgrades=1` are not saved.

## Phones (one player per phone)

Open the game's address on a phone (landscape). On a touch screen the on-screen controls appear
in game: a floating joystick on the left half (it appears where your thumb lands), and on the right a
big **Attack** button (tap to attack, hold to charge a power attack), **Ability** (a ring fills as the cooldown ends), **Reload**
(Elf only) and a small **Pause** button in the top-right corner. Touch is its own player device
("Touch"): in the lobby tap an empty panel to join, tap the arrows to change hero, tap the bar
at the bottom to get ready. The shop and the pause menu work with taps too. The controls hide when a
keyboard or controller is used and come back when you touch the screen. The Controls page has a
**Touch** tab showing the layout. In portrait you get a "Rotate your phone" screen.

- **Install as an app:** add the page to the home screen (Chrome: menu > Install app; Safari: Share >
  Add to Home Screen). It opens full screen in landscape. The service worker (`sw.js`) caches the game
  files; code is fetched from the network first, so pushed updates arrive on the next launch. Install and the
  service worker need **https** (or localhost); over plain `http://<lan-ip>` the game still runs in the browser.
- **Fullscreen button:** shown where the browser supports it (not on iPhone Safari; use Add to Home Screen there).
- **Low detail:** if the frame rate stays low the game switches itself to low detail (fewer particles,
  flatter lighting). Pause menu > **Detail** cycles Auto / Low / High.
- **After changing game files** run `node tools/stamp-sw.js` (it changes the cache version in `sw.js`); the test
  checks it. `python3 tools/icon.py` redraws the icons.

## Network play (home network only)
Up to 4 players across several devices. **Hosting needs a laptop or desktop**; phones and tablets can join.
A host is a *relay* (a small program that passes messages inside a room) plus the game running on the host's device.
Where the relay runs depends on how you play:

| You play with | The relay is | Host's address |
|---|---|---|
| The Windows app | inside the app, started by **Host network game** | shown on the host screen (the PC's home network address and port) |
| A browser, with a home server | `server/relay.js` in Docker on the server (below) | the server's address, set in **Network game > Relay server** |

**Host:** Network game (N, or LB on a controller) > **Host network game**. The host screen shows the **room code**, the
**address** (for example `192.168.0.10:8097`) and a **QR code**.

**Join** (any device, any version): Network game > **Join game**.
- **Address**: type the host's address (keyboard: just type; controller and touch: an on-screen number pad with digits,
  `.`, `:` and backspace). Only home network addresses are accepted (`192.168.x.x`, `10.x.x.x`, `172.16-31.x.x`,
  `localhost`, `name.local`); the default port is added if you leave it out.
- **Room code**: the host's 4 letters (type them, or use the arrows).
- **Test connection** says *Connected*, or why not: nothing answered at that address (wrong address or port, or the host has
  not started a game), or it is not a Depths host.
- **Recent hosts**: the last 5 addresses that worked are listed; one tap fills the address in.
- **Scan QR code** (Android app): scan the host screen and join straight away.
- Everyone then presses attack (or taps a panel) to pick a hero, as usual.

Saved addresses (recent hosts, the relay server) live only on each device (browser storage), never in the repo.
The GitHub Pages version (https) can't reach home network addresses, so its network options are hidden.

### Home-server relay (browser play)
One-time setup on the machine that serves the game:

```
docker build -t depths-relay server
docker run -d --name depths-relay --restart unless-stopped -p <this machine's home network IP>:8097:8097 depths-relay
```

Then, on each device that hosts: **Network game > Relay server**, type `<server address>:8097`. (`js/netconfig.js`, copied
from `js/netconfig.example.js`, still works as the default; the address saved in the menu replaces it.)
The default port (8097) is `Net.DEFAULT_PORT` in `js/net.js` and `DEFAULT_PORT` in `server/relay.js` (a test checks they match).

The relay is meant for your home network only. It refuses public addresses and public websites. Don't forward its port on your router.

## Apps (Windows and Android)
Both apps wrap the same game files. `tools/bundle.js` copies only what the game needs (no `tools/`, `tasks/`, `server/`,
dev files, `audio/`, service worker or `netconfig.js`; the CC0 `sounds/` set is used). The apps are named **The Depths**,
id `com.neckelfam.thedepths`. Builds go **outside the repo**, to `../builds/`.

```
node tools/build-apps.js windows     # TheDepths-Setup.exe and TheDepths-Portable.exe  -> builds/windows/
node tools/build-apps.js android     # TheDepths-debug.apk                              -> builds/android/
node tools/build-apps.js all
```

**Windows** (Electron, `apps/windows/`): full screen by default, F11 toggles it, gamepads work. The game is served to the
window from a file server on `127.0.0.1` only. **Host network game** starts the relay from `server/relay.js` inside the app,
listening only on the PC's home network address. Needs `cd apps/windows && npm install` once, and **Wine** on the Linux
build machine (`sudo apt install wine`; it edits the .exe's icon and builds the installer).
The Windows build is not signed: SmartScreen shows "Windows protected your PC" (More info > Run anyway).

**Android** (Capacitor 7, `apps/android/`): landscape, full screen, debug APK. Cleartext (`ws://`) connections are allowed in
the app; the game itself only connects to home network addresses (see above), so no network is hard-coded.
**Scan QR code** uses Google's code scanner (Google Play services). Hosting is not offered on phones. Needs
`cd apps/android && npm install` once, JDK 21 and the Android SDK (platform 35, build-tools 34) in
`../toolchain/` (override with `DEPTHS_TOOLCHAIN`). `python3 apps/android/make-icons.py` redraws the launcher icons.

Never commit signing keys, keystores, certificates or passwords: `*.jks`, `*.keystore`, `*.p12`, `*.pfx`, `*.pem`, `*.key`, `*.cer`,
`keystore.properties`, `local.properties` and `.env*` are in `.gitignore`, and a test checks nothing like them (or a home network address) is committed.

## Saved data, Continue, moving to another device
High scores, settings, control bindings, recent hosts and the run to continue go through one module (`js/save.js`):
- **Browser:** `localStorage` (separate for every address the game is opened at).
- **Windows app:** `%APPDATA%/The Depths/save.json`, written safely with a backup copy (`save.json.bak`).
- **Android app:** Capacitor Preferences, with a backup copy. Uninstalling the app removes it: export first.

The first start of an app imports what older versions left in browser storage.

**Continue:** the run is saved at the start of every level. The lobby then offers **Continue: level N** (V, LT on a
controller, or tap): each player takes one of the saved heroes (left / right picks which). Quitting to the lobby keeps
the run; a wipe or finishing level 100 removes it; starting a new game replaces it. Network games aren't saved.

**Export / import:** Controls page > **Save data**. Export writes one file; Import on the other device adds its high
scores and recent hosts to what is there and replaces the settings and saved run.

## Testing

```
node tools/test.js
```

This is a headless smoke test. It loads every script into a fake browser, then
generates levels, uses every ability, plays the level-10 boss fight and runs
10 levels.

## Credits and licenses

**Code:** MIT. See [LICENSE](LICENSE).

**Art (CC0):**
- `dt2/`: [16x16 DungeonTileset II](https://0x72.itch.io/dungeontileset-ii) v1.7 by 0x72
- `dtx/`: [Dungeon Tileset II Extended](https://nijikokun.itch.io/dungeontileset-ii-extended) v1.1 by Niji

**Title font (SIL Open Font License 1.1):** `fonts/`: [Lilita One](https://fonts.google.com/specimen/Lilita+One) by Juan Montoreano, bundled with its license ([fonts/OFL.txt](fonts/OFL.txt)). `chars/`: enemy frames remixed from the CC0 art above by `tools/remix.py`.

**Sound and music (CC0):** see [sounds/CREDITS.md](sounds/CREDITS.md).
- [RPG Audio](https://kenney.nl/assets/rpg-audio) and [Impact Sounds](https://kenney.nl/assets/impact-sounds) by Kenney
- ["Dungeon Ambience"](https://opengameart.org/content/dungeon-ambience) by yd (exploration music)
- ["Heavy Dungeon"](https://opengameart.org/node/181405) by MintoDog (battle music)
- Bow, fireball, explosion, coin and UI sounds are synthesized in code.

**Optional:** if an `audio/` folder with the
[Minifantasy Dungeon Audio Pack](https://leohpaz.itch.io/minifantasy-dungeon-sfx-pack) by
Leohpaz is present, the game uses it instead of `sounds/`. That pack may not be
redistributed, so it is not included and is git-ignored.
