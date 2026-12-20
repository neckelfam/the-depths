const Abilities = {
  knight: {
    name: "Rally",
    cooldown: 20,
    color: "#ffd23f",
    use(hero, world) {
      if (hero.dead) return;
      for (const h of world.heroes) {
        if (!h.dead) h.buff("rally", 6);
      }
      Fx.ring(world, hero.x, hero.y, 60, "#ffd23f");
    }
  },
  elf: {
    name: "Haste",
    cooldown: 12,
    color: "#5ee07a",
    use(hero, world) {
      if (hero.dead) return;
      hero.buff("haste", 4);
      Fx.ring(world, hero.x, hero.y, 24, "#5ee07a");
    }
  },
  wizzard: {
    name: "Healing Circle",
    cooldown: 18,
    color: "#7dffb0",
    use(hero, world) {
      if (hero.dead) return;
      for (const h of world.heroes) {
        if (!h.dead && Math.hypot(h.x - hero.x, h.y - hero.y) <= 70) {
          h.heal(3, hero);
        }
      }
      Fx.ring(world, hero.x, hero.y, 70, "#7dffb0");
    }
  },
  lizard: {
    name: "Chill Roar",
    cooldown: 15,
    color: "#7fd4ff",
    use(hero, world) {
      if (hero.dead) return;
      for (const e of world.enemies) {
        if (!e.removed && !e.dying && Math.hypot(e.x - hero.x, e.y - hero.y) <= 80) {
          e.slow(4);
        }
      }
      Fx.ring(world, hero.x, hero.y, 80, "#7fd4ff");
    }
  },
  dwarf: {
    name: "Stone Skin",
    cooldown: 20,
    color: "#c9b8a0",
    use(hero, world) {
      if (hero.dead) return;
      hero.buff("shield", 3);
      Fx.ring(world, hero.x, hero.y, 24, "#c9b8a0");
    }
  }
};
