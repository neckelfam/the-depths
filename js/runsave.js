// The run to continue: written at the start of every level of a local game, removed when the run
// ends (party wiped out or all levels cleared). Network games and test shortcuts (?level=) don't save.
const RunSave = (() => {
  const KEY = "depths.run.v1";
  const HERO = ["hp", "maxHp", "resMax", "gold", "up", "bought", "stats", "bites"];

  function write(d) {
    const data = { v: 1, level: d.level, run: d.run, heroes: d.heroes.map(h => Object.assign({ look: h.p.look }, ...HERO.map(k => ({ [k]: h[k] })))) };
    try { Save.save(KEY, JSON.stringify(data)); } catch (e) { /* no storage */ }
  }
  // The saved run, or null. Anything that doesn't look right is ignored, never deleted.
  function read() {
    try {
      const d = JSON.parse(Save.load(KEY)), num = Number.isFinite;
      const ok = d && d.v === 1 && num(d.level) && d.level >= 1 && d.level <= GameData.maxLevel && d.run && ["kills", "gold", "bosses"].every(k => num(d.run[k])) &&
        Array.isArray(d.heroes) && d.heroes.length >= 1 && d.heroes.length <= 4 &&
        d.heroes.every(h => h && GameData.looks.includes(h.look) && [h.hp, h.maxHp, h.resMax, h.gold].every(num) && h.up && h.bought && h.stats);
      return ok ? d : null;
    } catch (e) { return null; }
  }
  function clear() { try { Save.save(KEY, null); } catch (e) { /* no storage */ } }
  // Put a saved hero's progress back on a new hero.
  function restore(hero, saved) {
    for (const k of HERO) {
      const v = saved[k];
      if (v === undefined) continue;
      hero[k] = v && typeof v === "object" ? Object.assign({}, hero[k], v) : v;
    }
  }
  return { write, read, clear, restore, KEY };
})();
