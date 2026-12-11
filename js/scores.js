// Scores: the team score and the local top 10 board (saved in this browser only).
// An entry is { names: ["ABC", "DEF"], score, level, date: "YYYY-MM-DD" }.
// If storage is missing or blocked the board still works until the page is closed.
const Scores = (() => {
  const KEY = "depths.scores.v1";
  let memory = [], unsaved = false;

  // run = { kills, gold, bosses } (counted by the dungeon). Spending gold does not lower the score.
  function compute(level, run) {
    const S = GameData.score;
    return level * S.perLevel + run.kills * S.perKill + run.gold * S.perGold + run.bosses * S.perBoss;
  }

  const valid = e => !!e && Array.isArray(e.names) && e.names.length >= 1 && e.names.length <= 4 &&
    e.names.every(n => typeof n === "string" && /^[A-Z0-9]{3}$/.test(n)) &&
    Number.isFinite(e.score) && Number.isFinite(e.level) && typeof e.date === "string";

  // The board, best first.
  function load() {
    if (!unsaved) {
      try {
        const raw = localStorage.getItem(KEY), data = raw ? JSON.parse(raw) : [];
        memory = (Array.isArray(data) ? data : []).filter(valid).sort((a, b) => b.score - a.score).slice(0, GameData.score.board);
      } catch (e) { /* no storage: keep what we have */ }
    }
    return memory.slice();
  }

  // Where a score would land (0 = first), or -1 if it doesn't make the board. Ties go below older entries.
  function rankOf(score, list = load()) {
    const i = list.findIndex(e => score > e.score), at = i < 0 ? list.length : i;
    return at < GameData.score.board ? at : -1;
  }

  // Adds the entry if it makes the board. Returns its rank, or -1.
  function submit(entry) {
    const list = load(), at = rankOf(entry.score, list);
    if (at < 0) return -1;
    list.splice(at, 0, entry);
    memory = list.slice(0, GameData.score.board);
    try { localStorage.setItem(KEY, JSON.stringify(memory)); unsaved = false; } catch (e) { unsaved = true; }
    return at;
  }

  // False for blocked words, including digit look-alikes (A55).
  function allowed(initials) {
    const plain = initials.replace(/[013458]/g, c => ({ 0: "O", 1: "I", 3: "E", 4: "A", 5: "S", 8: "B" })[c]);
    return !GameData.score.blocked.includes(initials) && !GameData.score.blocked.includes(plain);
  }

  const today = (d = new Date()) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");

  return { compute, load, submit, rankOf, allowed, today };
})();
