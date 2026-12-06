// Splash: studio card and credits.
const Splash = {
  enter() { this.t = 0; Sound.music("explore"); },
  update(dt) {
    this.t += dt;
    const pressed = Input.devices().some(d => { const i = Input.get(d); return i && (i.attackPressed || i.startPressed); });
    if (this.t > 7 || (this.t > 0.6 && pressed)) setScene(Lobby);
  },
  draw() {
    const t = this.t, fade = (a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
    ctx.fillStyle = "#08050a"; ctx.fillRect(0, 0, W, H);
    // A torch either side of the studio name.
    const a1 = fade(0.2, 1.2);
    ctx.globalAlpha = a1;
    Sprites.draw(ctx, "torch_f" + (Math.floor(t * 10) % 8), W / 2 - 112, 68, { ax: 0, ay: 0, scale: 2 });
    Sprites.draw(ctx, "torch_f" + ((Math.floor(t * 10) + 3) % 8), W / 2 + 80, 68, { ax: 0, ay: 0, scale: 2 });
    const glow = ctx.createRadialGradient(W / 2, 95, 5, W / 2, 95, 140);
    glow.addColorStop(0, "rgba(255,140,50,0.18)"); glow.addColorStop(1, "rgba(255,140,50,0)");
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
    text("NECKELFAM", W / 2, 92, "#ffb347", 18);
    text("GAMES", W / 2, 110, "#e8dcc8", 10);
    ctx.globalAlpha = fade(1.4, 2.2);
    text("presents", W / 2, 140, "#8c7d94", 8);
    ctx.globalAlpha = fade(2.4, 3.4);
    text("THE DEPTHS", W / 2 + 1, 171, "#3a1d12", 16);
    text("THE DEPTHS", W / 2, 170, "#ffb347", 16);
    ctx.globalAlpha = fade(3.0, 4.0);
    text("Art: 0x72 (16x16 DungeonTileset II) and Niji (Dungeon Tileset II Extended)", W / 2, 230, "#6b5d73", 6);
    text(Sound.credit(), W / 2, 240, "#6b5d73", 6);
    ctx.globalAlpha = t > 1 ? 0.4 + 0.4 * Math.sin(t * 3) : 0;
    text("Press attack", W / 2, 260, "#e8dcc8", 7);
    ctx.globalAlpha = 1;
  }
};
