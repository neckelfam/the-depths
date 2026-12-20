// Scores: the team score and the local top 10 board (kept on this device: js/save.js).
// An entry is { names: ["ABC", "DEF"], score, level, date: "YYYY-MM-DD" }.
// Saved scores are never thrown away: older shapes are converted (migrate), anything unreadable is set
// aside under KEY.bad, and the previous board is kept under KEY.bak. Keep KEY as it is in updates.
// The board shows the saved scores mixed with built-in examples (ex: true, never saved).
// If storage is missing or blocked the board still works until the page is closed.
const Scores = (() => {
  const KEY = "depths.scores.v1", BACKUP = KEY + ".bak", BAD = KEY + ".bad";
  let memory = [], unsaved = false;
  const EXAMPLES = [
    ["AXE ELF", 38500, 31], ["ZAP", 27100, 22], ["MOM DAD", 21400, 17], ["BOB", 15800, 13], ["KIT LIZ GUS", 12300, 10],
    ["R4T", 9100, 8], ["PIP SAM", 6700, 6], ["0GR", 4300, 4], ["JIM", 2400, 2], ["NEW", 900, 1]
  ].map(([names, score, level]) => ({ names: names.split(" "), score, level, date: "2026-01-01", ex: true }));

  // run = { kills, gold, bosses } (counted by the dungeon). Spending gold does not lower the score.
  function compute(level, run) {
    const S = GameData.score;
    return level * S.perLevel + run.kills * S.perKill + run.gold * S.perGold + run.bosses * S.perBoss;
  }

  const valid = e => !!e && Array.isArray(e.names) && e.names.length >= 1 && e.names.length <= 4 &&
    e.names.every(n => typeof n === "string" && /^[A-Z0-9]{3}$/.test(n)) &&
    Number.isFinite(e.score) && Number.isFinite(e.level) && typeof e.date === "string";

  // Any earlier shape of an entry -> today's, or null. Add a case here when the format changes.
  function migrate(e) {
    if (!e || typeof e !== "object") return null;
    const list = Array.isArray(e.names) ? e.names : typeof e.name === "string" ? [e.name] : typeof e.initials === "string" ? [e.initials] : [];
    const out = { names: list.slice(0, 4).map(n => String(n).toUpperCase()), score: Number(e.score), level: Number(e.level || 1), date: typeof e.date === "string" ? e.date : "" };
    return e.score !== null && e.score !== "" && valid(out) ? out : null;
  }
  // The entries in a stored string, or null if it can't be read.
  function parse(raw) {
    try {
      const data = JSON.parse(raw), list = Array.isArray(data) ? data : data && (data.scores || data.entries);
      return Array.isArray(list) ? list : null;
    } catch (e) { return null; }
  }
  const sorted = list => list.sort((a, b) => b.score - a.score);

  // The saved scores, best first.
  function load() {
    if (!unsaved) {
      try {
        const raw = Save.load(KEY);
        let list = raw ? parse(raw) : null;
        if (raw && !list) Save.save(BAD, raw);
        if (!list) list = parse(Save.load(BACKUP)) || [];
        const good = list.map(migrate).filter(Boolean);
        if (raw && good.length < list.length) Save.save(BAD, raw);
        memory = sorted(good).slice(0, GameData.score.board);
      } catch (e) { /* no storage: keep what we have */ }
    }
    return memory.slice();
  }
  // What the High Scores screen shows: saved scores and examples together, the best 10.
  const board = () => sorted(load().concat(EXAMPLES)).slice(0, GameData.score.board);

  // Where a score would land on the board (0 = first), or -1 if it doesn't make it. Ties go below older entries.
  function rankOf(score, list = board()) {
    const i = list.findIndex(e => score > e.score), at = i < 0 ? list.length : i;
    return at < GameData.score.board ? at : -1;
  }

  // Saves the entry if it makes the board. Returns its rank there, or -1.
  function submit(entry) {
    const at = rankOf(entry.score);
    if (at < 0) return -1;
    const list = load(), i = rankOf(entry.score, list);
    list.splice(i, 0, entry);
    memory = list.slice(0, GameData.score.board);
    try {
      const old = Save.load(KEY);
      if (old && parse(old)) Save.save(BACKUP, old);
      Save.save(KEY, JSON.stringify(memory)); unsaved = false;
    } catch (e) { unsaved = true; }
    return at;
  }

  // Add scores from a save file (an import) to the saved ones; repeats are dropped.
  function merge(raw) {
    const same = e => JSON.stringify([e.names, e.score, e.level, e.date]), seen = new Set();
    const list = load().concat((parse(raw) || []).map(migrate).filter(Boolean)).filter(e => !seen.has(same(e)) && seen.add(same(e)));
    memory = sorted(list).slice(0, GameData.score.board);
    try { Save.save(KEY, JSON.stringify(memory)); unsaved = false; } catch (e) { unsaved = true; }
  }

  const today = (d = new Date()) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");

  return { compute, load, merge, board, submit, rankOf, today, EXAMPLES, migrate };
})();
