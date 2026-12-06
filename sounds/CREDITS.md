# Sound credits

Every file in this folder is CC0 (public domain dedication,
https://creativecommons.org/publicdomain/zero/1.0/). Licenses were checked on
2026-12-06: the Kenney packs' `License.txt` (copied into `rpg/` and `impact/`) and the
"License(s): CC0" field on each OpenGameArt page. Credit is not required but given here.

The sound effects here are used only when the Leohpaz pack (`audio/`, local only) is not present. The
music below is always used; if `audio/` exists its two tracks are added to the explore and battle pools.

## Music

The music is a playlist (`js/music.js`): the pools below are sorted by mood. Each new level plays a
different explore track (shuffled, never the same twice in a row), a fight starts a battle track, boss
levels play the heaviest battle track ("Heavy Dungeon"), and after 3-5 minutes of exploring the music
fades out for 60-90 seconds of ambience only. Moods were assigned from title and tempo (BPM).

| File | Title / author | Source | License | Pool |
|---|---|---|---|---|
| music/dungeon_ambience.ogg | "Dungeon Ambience" by yd (orig. `dungeon002_0.ogg`) | https://opengameart.org/content/dungeon-ambience | CC0 | explore |
| music/trance_dungeon.ogg | "Trance Dungeon" by DocHHH, via MintoDog (orig. `trance_dungeon_bpm130_0.ogg`) | https://opengameart.org/content/trance-dungeon | CC0 | explore |
| music/heavy_dungeon.ogg | "Heavy Dungeon" by MintoDog (orig. `heavy_dungeon_bpm160_0.ogg`) | https://opengameart.org/node/181405 | CC0 | battle (boss track) |
| music/hard_dungeon.ogg | "Hard Dungeon" by MintoDog (orig. `hard_dungeon_bpm140_0.ogg`) | https://opengameart.org/node/185539 | CC0 | battle |
| music/dark_cavern_ambient.ogg | "Dark Cavern Ambient" by Paul Wortmann (orig. `dark_cavern_ambient_002.ogg`, the continuous loop) | https://opengameart.org/node/131394 | CC0 | ambience |
| music/loopable_dungeon_ambience.ogg | "Loopable Dungeon Ambience" by IgnasD (orig. `dungeon_ambient_1_0.ogg`) | https://opengameart.org/content/loopable-dungeon-ambience | CC0 | ambience |

Licenses checked on 2026-12-06 from the "License(s)" field of each OpenGameArt page.
**Not used:** "Spooky Dungeon" (https://opengameart.org/content/spooky-dungeon): its page says
CC-BY 4.0 / OGA-BY 3.0, not CC0, so it is not in this folder.

Loudness: the tracks are not re-encoded. The game measures each track for a few seconds while it plays
and matches the volume (`js/sound.js`), and remembers the result in the browser.

## Sound effects

| File(s) | Pack | Source | License | Used for |
|---|---|---|---|---|
| rpg/drawKnife1-3.ogg | Kenney RPG Audio | https://kenney.nl/assets/rpg-audio | CC0 | swing |
| rpg/knifeSlice.ogg, knifeSlice2.ogg | Kenney RPG Audio | https://kenney.nl/assets/rpg-audio | CC0 | hit (melee) |
| impact/impactPunch_medium_000-004.ogg | Kenney Impact Sounds | https://kenney.nl/assets/impact-sounds | CC0 | enemyHurt |
| impact/impactPunch_heavy_000-004.ogg | Kenney Impact Sounds | https://kenney.nl/assets/impact-sounds | CC0 | enemyDie |
| impact/impactSoft_heavy_000-004.ogg | Kenney Impact Sounds | https://kenney.nl/assets/impact-sounds | CC0 | heroHurt |
| impact/impactPlate_heavy_000-004.ogg | Kenney Impact Sounds | https://kenney.nl/assets/impact-sounds | CC0 | heroDie |
| impact/footstep_concrete_000-004.ogg | Kenney Impact Sounds | https://kenney.nl/assets/impact-sounds | CC0 | step |
| rpg/creak1-3.ogg | Kenney RPG Audio | https://kenney.nl/assets/rpg-audio | CC0 | chest |
| impact/impactWood_heavy_000-004.ogg | Kenney Impact Sounds | https://kenney.nl/assets/impact-sounds | CC0 | crate |
| rpg/handleCoins.ogg, handleCoins2.ogg | Kenney RPG Audio | https://kenney.nl/assets/rpg-audio | CC0 | bag (gold bag) |
| rpg/doorOpen_1.ogg, doorOpen_2.ogg | Kenney RPG Audio | https://kenney.nl/assets/rpg-audio | CC0 | door |
| rpg/bookFlip1-3.ogg | Kenney RPG Audio | https://kenney.nl/assets/rpg-audio | CC0 | cast |
| impact/impactBell_heavy_000-004.ogg | Kenney Impact Sounds | https://kenney.nl/assets/impact-sounds | CC0 | ab_knight (Rally) |
| rpg/cloth1-4.ogg | Kenney RPG Audio | https://kenney.nl/assets/rpg-audio | CC0 | ab_elf (Haste) |
| impact/impactGlass_heavy_000-004.ogg | Kenney Impact Sounds | https://kenney.nl/assets/impact-sounds | CC0 | ab_lizard (Chill Roar, boss summon) |
| impact/impactMining_000-004.ogg | Kenney Impact Sounds | https://kenney.nl/assets/impact-sounds | CC0 | ab_dwarf (Stone Skin) |

Kenney packs by Kenney Vleugels (www.kenney.nl). Bow, fireball, explosions, coins, potion,
UI sounds and the wizzard ability are synthesized in code (`js/sound.js`).
