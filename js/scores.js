// Scores: the team score and the local top 10 board.
const Scores = (() => {
  // run = { kills, gold, bosses } (counted by the dungeon). Spending gold does not lower the score.
  function compute(level, run) {
    const S = GameData.score;
    return level * S.perLevel + run.kills * S.perKill + run.gold * S.perGold + run.bosses * S.perBoss;
  }
  return { compute };
})();
