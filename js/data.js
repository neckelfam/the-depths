// Game data. Edit values here; engine code reads from GameData.
const GameData = {
  // Hero looks from DungeonTileset II (frame prefix). Note the pack spells "wizzard".
  looks: [
    "knight_m", "knight_f", "elf_m", "elf_f", "wizzard_m",
    "wizzard_f", "lizard_m", "lizard_f", "dwarf_m", "dwarf_f"
  ],

  // The race decides the class (male and female alike).
  raceClass: { knight: "warrior", elf: "ranger", wizzard: "mage", dwarf: "berserker", lizard: "beast" },
  classOf(look) { return this.raceClass[look.split("_")[0]]; },
  classOrder: ["warrior", "ranger", "mage", "berserker", "beast"],
  // resource: what the class's bar tracks.
  //   armor: absorbs hits before health, regenerates after a few seconds without damage
  //   mana:  each attack costs mana, regenerates over time
  //   ammo:  arrows in the quiver, reload when empty (or press skill to reload early)
  //   fury:  fills with each bite that lands, drains after drainDelay s without one; full = next power attack charges at once
  // Melee: swingTime (seconds), arc (half the swing, radians), reach (hit circle radius), offset (its distance ahead).
  classes: {
    warrior: { name: "Warrior", weapon: "weapon_rusty_sword",     hp: 8, speed: 70, attack: "melee", cooldown: 0.35, damage: 3,
               resource: "armor", resMax: 2, armorRegen: 3, arms: "Sword", swingTime: 0.2, arc: 1.2, reach: 16, offset: 10 },
    ranger:  { name: "Ranger",  weapon: "weapon_bow",             hp: 6, speed: 85, attack: "arrow", cooldown: 0.30, damage: 2,
               resource: "ammo",  resMax: 6, reloadTime: 1.4, arms: "Bow" },
    mage:    { name: "Mage",    weapon: "weapon_red_magic_staff", hp: 5, speed: 75, attack: "bolt",  cooldown: 0.50, damage: 4,
               resource: "mana",  resMax: 30, manaCost: 10, manaRegen: 5, arms: "Staff" },
    berserker: { name: "Berserker", weapon: "weapon_axe",         hp: 9, speed: 65, attack: "melee", cooldown: 0.60, damage: 5,
               resource: "armor", resMax: 2, armorRegen: 3, arms: "Axe", flips: true, swingTime: 0.3, arc: 1.75, reach: 20, offset: 10 },
    // lunge: px forward per bite. A fighter gets healEvery bites -> 1 hp (half a heart).
    beast:   { name: "Beast",   weapon: null,                     hp: 8, speed: 88, attack: "bite",  cooldown: 0.25, damage: 2,
               resource: "fury",  resMax: 10, furyGain: 1, furyShop: 0.25, furyDrain: 0.8, drainDelay: 2, healEvery: 4, arms: "Jaws", swingTime: 0.15, reach: 11, offset: 9, lunge: 8 }
  },

  // Charged power attacks (hold attack past holdDelay, fills over chargeTime, release when full).
  //   moveMul: speed while charging; cooldown: seconds before the next charge can start.
  // Per class (js/power.js): ranger Fire Arrow, mage Lightning Storm, warrior Whirlwind, berserker Ground Slam,
  // beast Triple Chomp. Damage is a multiple of the class's normal hit.
  power: {
    holdDelay: 0.25, chargeTime: 1, moveMul: 0.5, cooldown: 2,
    ranger:  { name: "Fire Arrow",       arrows: 1, dmgMul: 2, pierce: 3, speed: 260, burnTime: 3, burnDmg: 1 },
    mage:    { name: "Lightning Storm",  mana: 20, dmgMul: 2, radius: 70, targets: 6, stun: 0.5 },
    warrior: { name: "Whirlwind",        dmgMul: 2, radius: 30, spins: 2, time: 0.5, moveMul: 0.4 },
    berserker: { name: "Ground Slam",    dmgMul: 1.6, radius: 44, stun: 0.5, push: 20 },
    // snaps: bites spread over `time` seconds. reach (px) and half (radians each side of the aim) shape the hit.
    beast:   { name: "Triple Chomp",     dmgMul: 2, snaps: 3, time: 0.6, reach: 26, half: 0.7, moveMul: 0.5 }
  },

  // Weapon upgrades, every `every` levels (js/scenes/upgrade.js). Each one gives a strength: +damage (adds up)
  // or cheaper (mage: manaSave off the cost, compounding; ranger: no arrows; the others: charge chargeFaster
  // quicker); and sets the style. Area styles grow by areaGrow of their radius per level, up to areaMax times.
  upgrade: {
    every: 5, damage: 0.4, manaSave: 0.3, chargeFaster: 0.4, areaGrow: 0.2, areaMax: 2,
    styles: {
      warrior: { area: { name: "Whirlwind", desc: "Wider spins" },              focus: { name: "Crushing Blow", desc: "One huge hit in front" } },
      ranger:  { area: { name: "Arrow Volley", desc: "5 fire arrows, spread" }, focus: { name: "Piercing Shot", desc: "3x, goes through all" } },
      mage:    { area: { name: "Lightning Storm", desc: "Reaches further" },    focus: { name: "Thunderbolt", desc: "1 huge bolt, nearest" } },
      berserker: { area: { name: "Ground Slam", desc: "Wider shockwave" },      focus: { name: "Axe Throw", desc: "Out and back" } },
      beast:   { area: { name: "Frenzy", desc: "Wider arc" },                   focus: { name: "Crushing Jaws", desc: "Narrow, huge bites" } }
    },
    crush:    { dmgMul: 8, r: 18 },                          // times the sword's damage
    volley:   { arrows: 5, spread: 0.9, pierce: 2 },         // spread: radians across; each enemy is hit by one arrow only
    piercing: { dmgMul: 3, speed: 330 },                     // times the Fire Arrow's damage
    thunder:  { dmgMul: 7, range: 130, stun: 1 },            // times the staff's damage
    axethrow: { dmgMul: 2.2, range: 100, speed: 220 },       // times the axe's damage, each way
    frenzy:   { half: 1.4, maxHalf: 2.4 },                   // radians each side; grows like the other area styles
    crushjaws: { dmgMul: 4.5, half: 0.4 }                    // times the bite's damage, each snap
  },
  // The weapon a hero carries at each upgrade level (the last one stays). outline: a colored glow line.
  weaponSteps: {
    warrior: ["weapon_rusty_sword", "weapon_regular_sword", "weapon_knight_sword", "weapon_red_gem_sword", "weapon_lavish_sword", "weapon_golden_sword", "weapon_anime_sword"].map(sprite => ({ sprite })),
    ranger:  [{ sprite: "weapon_bow" }, { sprite: "weapon_bow_2" }, { sprite: "weapon_bow_2", outline: "#ffd23f" }, { sprite: "weapon_bow_2", outline: "#ff7a2e" }, { sprite: "weapon_bow_2", outline: "#7fd4ff" }],
    mage:    [{ sprite: "weapon_red_magic_staff" }, { sprite: "weapon_green_magic_staff" }, { sprite: "weapon_green_magic_staff", outline: "#ffd23f" }, { sprite: "weapon_red_magic_staff", outline: "#ffd23f" }, { sprite: "weapon_red_magic_staff", outline: "#7fd4ff" }],
    berserker: [{ sprite: "weapon_axe" }, { sprite: "weapon_waraxe" }, { sprite: "weapon_double_axe" }, { sprite: "weapon_double_axe", outline: "#ffd23f" }, { sprite: "weapon_double_axe", outline: "#ff7a2e" }, { sprite: "weapon_double_axe", outline: "#7fd4ff" }],
    beast: [{ sprite: null }]                                // jaws: nothing to carry
  },

  // Shop between levels. Price = base + step * times already bought.
  shop: {
    health:   { base: 25, step: 20 },   // +1 heart (2 hp)
    resource: { base: 25, step: 20 },   // armor +1 / mana +10 / quiver +2
    heal:     { base: 10, step: 0 },    // refill health
    cast:     { base: 25, step: 20, cut: 0.15, max: 3 }   // mage: ability and power-attack cooldowns -cut each time
  },

  // Gulper: each swallowed enemy adds `grow` to its scale and slows it by `slowPer` (never below minSpeedMul).
  // Reaching maxScale, or being blocked `tooWide` s by its own width, makes it swell for `warn` s, then pop.
  // A swallowed hero is held `hold` s, then spat out (spitDamage, launched like a barrel blast); `immune` s before it can be swallowed again.
  // pop: blast radius / enemy damage (+level) / hero damage, each growing per 1.0 of extra scale.
  gulper: { grow: 0.16, maxScale: 2.3, slowPer: 0.07, minSpeedMul: 0.4, tooWide: 1, warn: 1, hold: 1, immune: 3,
            spitDamage: 2, spitDist: 44,
            pop: { radius: 26, radiusGrow: 22, damage: 3, damageGrow: 4, heroDamage: 2, heroGrow: 2 } },

  maxLevel: 100,
  // Team score = deepest level x perLevel + kills x perKill + gold picked up x perGold + bosses x perBoss.
  score: { perLevel: 1000, perKill: 10, perGold: 1, perBoss: 500,
           board: 10 },                          // entries on the high score board
  barrel: { count: [3, 5], blast: 34, damage: 6, heroDamage: 2,   // damage grows +1 per level
            launchMin: 16, launchMax: 72, bossDizzy: 0.5 },            // throw distance (px) by closeness
  // Floor traps per random level ([min, max]). Trap doors drop a hero next to the
  // nearest living teammate (solo: back to the start ladder).
  // Arrow plates: heroes take arrowHeroDamage (2 = 1 heart); enemies arrowDamage + level.
  // Screen shake in px: barrel blast, extra per chained barrel (up to max), fireballs; decay px/sec.
  // Closed doors rattle when an enemy waits on the far side: range (px) from the door, seeing distance
  // of the party (px), seconds between thumps [min, max], seconds each shake lasts.
  doorWarn: { range: 48, hear: 160, every: [1.2, 2.4], shake: 0.35 },
  shake: { barrel: 3, chainAdd: 1, max: 6, fireball: 0.8, decay: 9 },
  // Conveyors (rolling logs): strips per random level from level `from` on, px/sec push.
  belts: { from: 3, count: [1, 3], length: [3, 6], speed: 40 },
  // Enemy fireballs (orc_shaman): px/sec, blast radius, damage to heroes (2 = 1 heart).
  enemyFireball: { speed: 70, life: 5, blast: 14, heroDmg: 2 },
  // Frost caster's ice bolt: px/sec, seconds of flight, seconds a hit hero stays frozen.
  iceBolt: { speed: 75, life: 5, freeze: 1 },
  traps: { doors: [2, 4], fallTime: 1, blinkTime: 1.2, enemyFallTime: 0.6,
           plates: [2, 4], plateWarn: 0.3, plateCooldown: 2, arrowSpeed: 240, arrowHeroDamage: 2, arrowDamage: 3 },
  // Timed traps (hazards.js): from level `from`, `count` [min, max] of each kind on random levels.
  // width: tiles swept at most; period: seconds for a full swing; long: half its length across.
  hazards: { from: 4, count: [1, 2],
             axe: { width: 3, period: 1.8, long: 9, heroDamage: 2, damage: 4 },
             log: { width: 5, period: 2.6, long: 13, throw: 40 },
             // Flamethrower: length in tiles, smoke warning then fire at the end of each period; contact
             // damage (heroes: half hearts), then the Fire Arrow's burn (GameData.power.ranger; heroes
             // burn for heroBurn seconds only, so a blast costs 1 heart in all).
             flame: { length: 4, period: 3.5, warn: 0.5, fire: 1, heroDamage: 1, heroBurn: 1, damage: 2 } },
  // Tornado trap (tornado.js): from level `from`, `count` per random level. speed (px/s, a hero's walk),
  // touch radius, throw distance (px), seconds before the tile can spawn another, howl heard within `hear` px.
  tornado: { from: 5, count: [1, 2], speed: 70, radius: 11, dist: 48, cooldown: 6, hear: 240 },
  // Team vault: from level `from`, on `chance` of levels; twinChance: two plates instead of one.
  // open: seconds the door stays open; nudge: seconds the camera leans toward it. Loot: a gold bag of
  // bag + bagPerLevel * level, `coins` coins and 2 health potions.
  vault: { from: 3, chance: 0.34, twinChance: 0.5, open: 15, nudge: 1.6, bag: 70, bagPerLevel: 8, coins: 7 },
  // Phantom: from level `from`; reach: touch distance; hear: the heartbeat starts this far away (px).
  phantom: { from: 7, reach: 11, hear: 240 },
  // Worm: burst range (px), seconds to rise, stay out, rest before bursting again, between bites.
  worm: { range: 34, rise: 0.35, out: 3, rest: 1.5, bite: 1 },
  // Spider: seconds resting / dashing / between webs, web range (px). The web itself: speed, life,
  // slow seconds and the hero's speed while webbed.
  spider: { pause: 0.7, dash: 0.35, web: 3.5, webRange: 130 },
  web: { speed: 130, life: 1.5, slow: 2, slowMul: 0.45 },
  // Egg sacs: from level `from`, on `chance` of levels, `count` of them. They crack for `crack` seconds
  // when a hero is within `wake` px (or at once when hit) and hatch `hatch` small spiders.
  eggs: { from: 4, chance: 0.35, count: [1, 2], hatch: 3, wake: 40, crack: 0.6 },
  // Splitter slime sizes 0 (big) -> 1 (medium) -> 2 (small): draw scale and bite damage.
  // Each split: hpMul of the parent's full HP, speedMul times the parent's speed.
  slime: { scale: [1.5, 1, 0.6], damage: [3, 2, 1], hpMul: 0.5, speedMul: 1.25 },
  // Mimics: from level `from`, each treasure chest is a mimic with this chance. It wakes
  // when a hero is within `wake` px (snap + shake px). Loot: gold bag + `coins` coins.
  mimic: { from: 3, chance: 0.25, wake: 28, shake: 2, coins: 5 },
  // Powder goblin bombs: seconds between lobs, fizz time after landing, flight speed (px/s),
  // arc height (px), blast radius. Damage and launch are the barrel's (GameData.barrel).
  bomb: { cooldown: 3, fuse: 1, speed: 140, arc: 30, blast: 28.9 },   // 15% under a barrel's 34
  // Wraith: seconds between teleports, fade-out time, warning flicker before the strike,
  // draw opacity (60% see-through).
  wraith: { teleport: 5, fade: 0.4, warn: 0.5, alpha: 0.6 },
  healthCrateChance: 1.25 / 11,        // share of crates and barrels that drop a health potion (the rest drop gold)

  // Enemy types. sprite = DT2 frame prefix. speed in px/sec, sight in px.
  enemies: {
    goblin:      { sprite: "goblin",      hp: 4, speed: 45, damage: 1, sight: 160 },
    tiny_zombie: { sprite: "tiny_zombie", hp: 3, speed: 30, damage: 1, sight: 140 },
    imp:         { sprite: "imp",         hp: 3, speed: 60, damage: 1, sight: 170 },
    skelet:      { sprite: "skelet",      hp: 6, speed: 40, damage: 1, sight: 160 },
    wogol:       { sprite: "wogol",       hp: 5, speed: 55, damage: 1, sight: 160 },
    orc_warrior: { sprite: "orc_warrior", hp: 9, speed: 40, damage: 2, sight: 150 },
    masked_orc:  { sprite: "masked_orc",  hp: 8, speed: 50, damage: 2, sight: 160 },
    chort:       { sprite: "chort",       hp: 7, speed: 65, damage: 2, sight: 180 },
    // Ranged: keeps its distance and shoots slow fireballs (class Caster, js/caster.js).
    orc_shaman:  { sprite: "orc_shaman",  hp: 5, speed: 38, damage: 1, sight: 170, ai: "caster", shot: "fireball" },
    // Same caster behavior with ice bolts that freeze. Blue-tinted necromancer (sprites.js TINTED).
    frost_caster: { sprite: "necromancer_frost", hp: 6, speed: 34, damage: 1, sight: 170, ai: "caster", shot: "ice" },
    // Splits into 2 smaller slimes on death (engine: Dungeon.splitSlime). Sizes in GameData.slime.
    splitter_slime: { sprite: "splitter_slime", hp: 10, speed: 34, damage: 3, sight: 160, ai: "slime" },
    // Keeps 90-140 px away and lobs a bomb every 3 s over walls (class Bomber, js/bomber.js; engine: js/bomb.js).
    powder_goblin: { sprite: "powder_goblin", hp: 5, speed: 42, damage: 1, sight: 190, ai: "bomber" },
    // Drifts through walls (floats), drawn only inside light (lightOnly), teleports behind a hero.
    // halfFrom: damage types that only do half (sword = melee, arrows); magic and explosions are full.
    wraith:      { sprite: "wraith",      hp: 9, speed: 40, damage: 2, sight: 200, ai: "wraith", floats: true, lightOnly: true, halfFrom: ["melee", "arrow"] },
    // Unkillable ghost (class Phantom, js/phantom.js): drifts through walls, its touch kills. One per level from
    // GameData.phantom.from. ghost: always visible (drawn over the fog) and not counted as an enemy to beat.
    phantom:     { sprite: "phantom",     hp: 1, speed: 25, damage: 0, sight: 0, ai: "phantom", floats: true, ghost: true },
    // Burrowed under a dirt mound until a hero is close, then bursts out and bites (class Worm, js/worm.js).
    // rooted: never moved (no knockback, launches, belts or trap doors).
    worm:        { sprite: "worm",        hp: 8, speed: 0,  damage: 2, sight: 40, ai: "worm", rooted: true },
    // Skitters in bursts and spits webs (class Spider, js/spider.js). spiderling: the small ones from egg sacs.
    spider:      { sprite: "spider",      hp: 4, speed: 105, damage: 1, sight: 180, ai: "spider", webs: true },
    spiderling:  { sprite: "spider",      hp: 2, speed: 115, damage: 1, sight: 180, ai: "spider", scale: 0.65 },
    egg_sac:     { sprite: "spider_egg",  hp: 1, speed: 0,   damage: 0, sight: 40,  ai: "egg", rooted: true },
    // Slow blob that swallows other enemies (grows, class Gulper js/gulper.js; engine: js/gulper_engine.js).
    gulper:      { sprite: "gulper",      hp: 5, speed: 30, damage: 0, sight: 220, ai: "gulper" },
    // Hides as a treasure chest (engine) until a hero comes close; then hops and bites.
    mimic:       { sprite: "mimic",       hp: 14, speed: 50, damage: 2, sight: 170, ai: "mimic" },
    // Bosses (only placed by hand-made levels with "X"). hp grows +50% per extra player.
    big_demon:   { sprite: "big_demon",   hp: 90, speed: 32, damage: 3, sight: 140, boss: true },
    ogre:        { sprite: "ogre",        hp: 110, speed: 26, damage: 3, sight: 140, boss: true },
    big_zombie:  { sprite: "big_zombie",  hp: 80, speed: 30, damage: 3, sight: 140, boss: true }
  },

  // Which enemies can appear, by floor. A tier is added once floor >= from.
  floorEnemies: [
    { from: 1, types: ["goblin", "tiny_zombie", "imp"] },
    { from: 2, types: ["skelet", "wogol", "orc_shaman", "splitter_slime", "worm"] },
    { from: 3, types: ["orc_warrior", "masked_orc", "chort"] },
    { from: 4, types: ["powder_goblin", "spider"] },
    { from: 5, types: ["frost_caster", "gulper"] },
    { from: 6, types: ["wraith"] }
  ],

  // Enemy spawns for the test room, in tile coordinates.
  testSpawns: [
    { type: "goblin", x: 4, y: 4 }, { type: "goblin", x: 25, y: 4 },
    { type: "tiny_zombie", x: 4, y: 14 }, { type: "tiny_zombie", x: 25, y: 14 },
    { type: "goblin", x: 14, y: 3 }
  ],

  playerColors: ["#ff5a4e", "#4ea8ff", "#5ee07a", "#ffd23f"],

  // 30 x 17 tiles. "#" wall, "." floor, "C" column.
  testRoom: [
    "##############################",
    "##############################",
    "#............................#",
    "#............................#",
    "#............................#",
    "#.....C..............C.......#",
    "#............................#",
    "#............................#",
    "#............................#",
    "#............................#",
    "#............................#",
    "#.....C..............C.......#",
    "#............................#",
    "#............................#",
    "#............................#",
    "#............................#",
    "##############################"
  ]
};
