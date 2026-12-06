// Splash: the NeckelFam Games card, then the title emblem and credits.
// The logos are pixel art baked at game resolution (js/logo.js), like everything else.
const Splash = {
  enter() { this.t = 0; Sound.music("explore"); },
  update(dt) {
    this.t += dt;
    const tapped = Touch.takeTaps().length > 0;             // a tap also unlocks the audio on phones (js/sound.js)
    const pressed = tapped || Input.devices().some(d => { const i = Input.get(d); return i && (i.attackPressed || i.startPressed); });
    if (this.t > 9 || (this.t > 0.6 && pressed)) setScene(Lobby);
  },
  draw() {
    const t = this.t, ramp = (a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
    // Gentle scale-in with a tiny overshoot.
    const pop = u => 1 + 2.2 * Math.pow(u - 1, 3) + 1.2 * Math.pow(u - 1, 2);
    ctx.fillStyle = "#08050a"; ctx.fillRect(0, 0, W, H);
    // A torch either side of the card.
    ctx.globalAlpha = ramp(0.2, 1.2);
    Sprites.draw(ctx, "torch_f" + (Math.floor(t * 10) % 8), W / 2 - 196, 92, { ax: 0, ay: 0, scale: 2 });
    Sprites.draw(ctx, "torch_f" + ((Math.floor(t * 10) + 3) % 8), W / 2 + 164, 92, { ax: 0, ay: 0, scale: 2 });
    ctx.globalAlpha = 1;

    // 1) Studio card (0.2 s - 3.5 s): fades in, scaling up, then fades out.
    const card = ramp(0.2, 1.3) * (1 - ramp(2.9, 3.5));
    if (card > 0) {
      Logo.studio(W / 2, 62, 0.85, { t, alpha: card, scale: 0.88 + 0.12 * pop(ramp(0.2, 1.3)) });
      ctx.globalAlpha = ramp(1.4, 2.1) * (1 - ramp(2.9, 3.4));
      text("presents", W / 2, 178, "#8c7d94", 8);
      ctx.globalAlpha = 1;
    }

    // 2) The title emblem (3.5 s on) and the credits.
    const logo = ramp(3.5, 4.7);
    if (logo > 0) Logo.title(W / 2, 50, 1, { t, alpha: logo, scale: 0.86 + 0.14 * pop(logo) });
    ctx.globalAlpha = ramp(4.2, 5.2);
    text("Art: 0x72 (16x16 DungeonTileset II) and Niji (Dungeon Tileset II Extended)", W / 2, 226, "#6b5d73", 6);
    text(Sound.credit(), W / 2, 236, "#6b5d73", 6);
    text("Title font: Lilita One by Juan Montoreano (SIL Open Font License)", W / 2, 246, "#6b5d73", 6);
    ctx.globalAlpha = t > 1 ? 0.4 + 0.4 * Math.sin(t * 3) : 0;
    text("Press attack", W / 2, 262, "#e8dcc8", 7);
    ctx.globalAlpha = 1;
  }
};
