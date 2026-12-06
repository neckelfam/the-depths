output: js/abilities.js
---
Write js/abilities.js. Define one global object named Abilities. Each key is a
hero race and each value is an object { name, cooldown, color, use(hero, world) }.
cooldown is in seconds. color is a CSS color string. The engine handles the
button, the cooldown timer, and the HUD; use() only applies the effect.

In use(): skip heroes whose dead is true, and skip enemies whose dying > 0 or
removed is true. Distance means Math.hypot between (x, y) positions.

The five abilities (the key names must be exactly these):
- knight: name "Rally", cooldown 20, color "#ffd23f".
  Every living hero gets hero.buff("rally", 6).
  Fx.ring(world, hero.x, hero.y, 60, color).
- elf: name "Haste", cooldown 12, color "#5ee07a".
  The elf gets hero.buff("haste", 4). Fx.ring(world, hero.x, hero.y, 24, color).
- wizzard: name "Healing Circle", cooldown 18, color "#7dffb0".
  Every living hero within 70 pixels of the wizard (including the wizard)
  gets h.heal(3). Fx.ring(world, hero.x, hero.y, 70, color).
- lizard: name "Chill Roar", cooldown 15, color "#7fd4ff".
  Every enemy within 80 pixels gets e.slow(4). Fx.ring(world, hero.x, hero.y, 80, color).
- dwarf: name "Stone Skin", cooldown 20, color "#c9b8a0".
  The dwarf gets hero.buff("shield", 3). Fx.ring(world, hero.x, hero.y, 24, color).

Inside each use(), refer to the color with the literal string, not `this`.
Keep it under 70 lines.
