// Hand-made levels. When the game reaches a level number listed here, it uses this
// map instead of generating one.
//
// Map symbols:
//   #  wall          .  floor        U  start (ladder)    S  exit stairs
//   E  enemy         X  boss         C  column            D  door (pairs across a 2-wide gap)
//   K  crate         B  barrel       T  treasure chest    F  brazier (fire)
//   R  trap door (red floor tile: hero reappears by a teammate or at the start, enemies die)
//   Y  arrow plate (yellow floor tile: fires an arrow along its row or column)
//   P  blue pressure plate: opens the vault door for 15 s (2 plates on a level: two heroes must hold both)
//   V  vault door (pairs across a 2-wide gap, like D; only the plates open it)
//   > < ^ v  conveyor (rolling logs) pushing right / left / up / down
//   A  swinging axe (swings across the corridor; 1 heart)
//   %  tornado tile (grey-blue: sends a twister across the map that throws what it touches; no damage)
//   L  swinging log (across a room or corridor; throws you, 1 s stun, no damage)
//   H  flamethrower (nozzle on the wall beside H; fires a 3-4 tile line, smoke 0.5 s before)
//   G  powder goblin (keeps its distance, lobs bombs over walls)
//   W  wraith (drifts through walls, only visible in light, teleports behind a hero)
//   J  gulper (slow jelly blob: swallows enemies and heroes, grows, pops like a barrel)
//   M  mimic (looks exactly like a treasure chest until a hero is within 28 px)
//   Z  phantom (slow unkillable ghost: floats through walls, its touch kills)
//   N  worm (a dirt mound that bursts out and bites when a hero comes near; never moves)
//   Q  spider (skitters in bursts; its web slows a hero for 2 s)
//   &  spider egg sac (cracks and hatches 3 small spiders when a hero is near, or when hit)
//   O  fireball caster (orc shaman: keeps its distance, shoots fireballs)
//   I  frost caster (blue necromancer: ice bolts freeze a hero for 1 second)
//
// Options:
//   torches: "all" (normal), "rooms" (only in rooms; corridors stay dark), "none"
//   exit:    "any" (stairs or defeat all enemies), "stairs", "boss" (only beating the boss)
//   boss:    which boss "X" is: "big_demon", "ogre", or "big_zombie"
const Levels = {};

Levels[10] = {
  name: "The Demon's Maze",
  torches: "rooms",
  exit: "boss",
  boss: "big_demon",
  bossName: "Baal'zur the Pit Demon",
  map: [
    "############################################################",
    "############################################################",
    "############################################################",
    "#.....#.#.E...F.....F..............E..#.........#.....#...##",
    "#.###.#.#.#.#.........#######E#######.#######.F.....F.###.##",
    "#.#...#...#..K...T...K....#...#.....#.....................##",
    "#.#.#####.#.#.#.#####.#.#.#.#.#.#.#.#########K.......B###.##",
    "#.#.....#.#.#.#.###...#.#...#.#.#.#...#.E......BB.EK....#.##",
    "#.##....#.#.#.#.###.###.#####.#.#E###.###.###.K.......#.#.##",
    "#.......#.#.#.#.....#.......#...#.#...#...#.....#...#...#.##",
    "##.......##.#.#######.#.#####.###.#.###.#.#.###.#####.###.##",
    "#....U......#...#...#.#.E.........#.E.#.#.#...#...........##",
    "#........####E#.#.#.#.#######...#####.#.#.###.#.###E########",
    "#.........#...#...#.#...#####...#####.#.#.#.#.#...#.#.....##",
    "#.#.....#.#.#.###E#.###.####.....####.#.#.#.#.###.#.#.######",
    "#.#.#...#.#.#...#...#...###.......###...#...#...#.#.F...F.##",
    "###.#.###.#####.###.#E####.........##########.###.#.......##",
    "#...#...#.#.....#...#..##...C...C...##..#.....#...#.......##",
    "#.#####.#.#.#####.######.............##.#.###.#.###.......##",
    "#...#...#...#...#...####.............##.#.....#.......BE..##",
    "#.#.#.#.#####.#.###.####..C...X...C..##E###.#####.#.......##",
    "#.#.#.#...#E..#........#.............##.....#...#.#.K...T.##",
    "#.#.#.#####.############.............########.#.#.#.......##",
    "#.#.#...#...........#####...C...C...##.......E#.#.#.#.....##",
    "#.#.#E#.#.#######.#.######.........####.#######.###.#.###.##",
    "#...#.#.....#.....#...E.###.......###...#...........#...#.##",
    "#E###.#####.#.#.#####.######.....####.#################.#.##",
    "#.#...#....E..#.......#...###...###...#...........E...#.#.##",
    "#.#.F.....F.#####.#.###...###...#.###.#.###########.###.#.##",
    "#.#.............#...#.......#E..#.#...#.#.....#...#...#E..##",
    "#.#.KK.....K###.#.###.#K..#.#####.#.###.#.###.#.#.###.###.##",
    "#.#.........#...#.#.E.#...#.#.....#.F....F...E..#...#.....##",
    "#.#....E....#.###.#.###..E#.#.#####.E......######.#.########",
    "#.#......BB...#...#.#.........#.................#.#.....#.##",
    "#.#.T.......###.###.#.#...#####.###..K.....####.#.#####.#.##",
    "#...#...#.#....E..#...#.......#.#.#.....BB....#...#.#...#.##",
    "#.#.#####E#.#####.###.#...###.#E#.#...K.E...#.#####.#.###.##",
    "#..................E..#.T.........#.....#...#.......E.....##",
    "############################################################",
    "############################################################"
  ]
};
