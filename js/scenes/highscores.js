// High Scores: the arcade-style top 10, drawn over the lobby.
// Opened after a game over (the new entry flashes) and from the lobby (H / Y / tap).
const HighScores = {
  active: false, t: 0, flash: -1, list: [],

  open(flash = -1) { this.active = true; this.t = 0; this.flash = flash; this.list = Scores.board(); Touch.takeTaps(); },
  close() { this.active = false; },

  // Any button or tap goes back (after a moment, so a held-over press doesn't skip the board).
  update(dt) {
    this.t += dt;
    const tapped = Touch.takeTaps().length > 0;
    if (this.t < 0.8) return;
    const pressed = Input.devices().some(d => { const i = Input.get(d); return !Input.isRemote(d) && i && (i.attackPressed || i.skillPressed || i.pausePressed || i.scoresPressed); });
    if (tapped || pressed) { this.close(); Sound.play("tick"); }
  },

  draw() {
    ctx.fillStyle = "rgba(6,3,10,0.97)"; ctx.fillRect(0, 0, W, H);
    const RANKS = ["1ST", "2ND", "3RD", "4TH", "5TH", "6TH", "7TH", "8TH", "9TH", "10TH"];
    const COLORS = ["#ffd23f", "#ff9f45", "#ff5a4e", "#e86bd0", "#a07bff", "#4ea8ff", "#4fd6d6", "#5ee07a", "#b5e655", "#e8dcc8"];
    text("HIGH SCORES", W / 2, 28, "#ffd23f", 20);
    const head = "#8c7d94";
    text("RANK", 56, 50, head, 8, "right");
    text("HEROES", 76, 50, head, 8, "left");
    text("SCORE", 276, 50, head, 8, "right");
    text("LEVEL", 332, 50, head, 8, "right");
    text("DATE", 456, 50, head, 8, "right");
    for (let i = 0; i < GameData.score.board; i++) {
      const e = this.list[i], y = 68 + i * 17, mine = i === this.flash;
      if (mine) { ctx.fillStyle = "rgba(255,210,63,0.16)"; ctx.fillRect(16, y - 11, W - 32, 15); }
      const col = mine ? (Math.floor(this.t * 6) % 2 ? "#ffffff" : "#ffd23f") : !e ? "#4a3f52" : e.ex ? "#6b5d73" : COLORS[i % COLORS.length];     // examples are dim
      text(RANKS[i] || String(i + 1), 56, y, col, 10, "right");
      text(e ? e.names.join("-") : "---", 76, y, col, 10, "left");
      text(e ? String(e.score) : "---", 276, y, col, 10, "right");
      text(e ? String(e.level) : "--", 332, y, col, 10, "right");
      text(e ? e.date : "---", 456, y, col, 10, "right");
    }
    if (this.list.some(e => e.ex)) text("Dim rows are examples: beat them", W / 2, H - 23, "#4a3f52", 6);
    text(Touch.available ? "Tap to go back" : "Press attack to go back", W / 2, H - 12, "#6b5d73", 7);
  }
};
