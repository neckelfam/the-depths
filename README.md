# The Depths

A game me and the family made for fun. Plenty still to fix and add. 

A 4-player local co-op dungeon crawler that runs in the browser. Fight down
through 100 levels of randomly generated dungeons, with hand-made boss levels
along the way. Pick a look and a class (Warrior, Ranger or Mage). Each character
race has its own ability. Spend your gold in the shop between levels.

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

| Action | Keyboard 1 | Keyboard 2 | Xbox controller |
|---|---|---|---|
| Move | W A S D | Arrow keys | Left stick / D-pad |
| Aim | (movement direction) | (movement direction) | Right stick |
| Attack / join / confirm | Space | Enter | A or RT |
| Ability / back | Q | Right Shift | B or RB |
| Reload (Ranger arrows) | E | \ (backslash) | X |
| Pause | Esc or P | Esc or P | Menu (Start) |
| Mute | M | M | — |

**Lobby:** press attack to join. Left/right changes your look, up/down changes your
class, and attack readies you. Ability un-readies you, or leaves if you're not ready.
**Pause:** any player can pause. The menu has Resume, Controls, Sound on/off and Quit to
lobby (asks to confirm). Up/down and attack navigate; the ability/back button resumes. The
game also pauses when the browser tab loses focus or a controller in use disconnects
(reconnect it and press A).
**Shop:** up/down to choose, attack to buy.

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
