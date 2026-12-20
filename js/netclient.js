// A joined device: it sends what its players press and draws what the host sends back.
// It runs 0.1 s behind the host so movement stays smooth between snapshots.
const NetClient = {
  id: 0, code: "", view: "", buffer: [], applied: null,
  DELAY: 100,                // ms behind the host
  SEND: 30, HEARTBEAT: 100,  // ms between input messages (when something changed / always)
  LEAVE: { x: 4, y: 4, w: 104, h: 11 },

  // done(error) is called once: with nothing when the room was joined.
  join(code, done) {
    let answered = false;
    const answer = err => { if (!answered) { answered = true; done(err); } };
    Net.open({ t: "join", code }, m => {
      if (m.t === "joined") { this.id = m.id; this.code = code; answer(); setScene(this); }
      else if (m.t === "error") { Net.close(); answer(m.why); }
      else if (m.t === "closed") this.leave("The host left the game");
      else if (m.t === "msg") this.receive(m.d);
    }, () => {
      if (Game.scene === this) this.leave("Lost the connection to the host");
      else answer("can't reach the relay");
    });
  },

  enter() {
    this.view = ""; this.buffer = []; this.applied = null; this.offset = null; this.heard = performance.now();
    this.active = {};                // local devices a player has used
    this.counts = {};                // presses so far, so a quick tap is never lost
    this.taps = []; this.sent = ""; this.sentAt = 0; this.paused = false;
    Game.players = [];
    NetState.clear(); Pause.reset(); HighScores.close(); Touch.takeTaps();
  },

  leave(message) {
    Net.msg({ k: "leave" });
    Net.close();
    this.view = "";
    Pause.reset();
    Dungeon.shop = null; Dungeon.upgrade = null;
    setScene(Lobby);
    if (message) NetMenu.notice(message);
  },

  // This device's name for one of the host's devices: its own become "kb1", "pad0"...,
  // everyone else's stay marked as network players.
  localName(device) {
    const mine = "net:" + this.id + ":";
    if (device.startsWith(mine)) return device.slice(mine.length);
    return Input.isRemote(device) ? device : "net:0:" + device;
  },
  joined() { return Game.players.some(p => !Input.isRemote(p.device)); },
  inDungeon() { return Game.scene === this && this.view === "Dungeon"; },

  receive(d) {
    if (!d) return;
    if (d.k === "s" || d.k === "level") {
      this.heard = performance.now();
      if (d.k === "s") {
        // How far the host's clock is from ours; the quickest message gives the best estimate.
        const off = this.heard - d.at;
        this.offset = this.offset === null || off < this.offset ? off : this.offset + (off - this.offset) * 0.01;
      }
      this.buffer.push(d);
    } else if (d.k === "rumble") Input.rumble(d.device, d.strength, d.ms);
    else if (d.k === "score") HighScores.open(Scores.submit(d.entry));
    else if (d.k === "bye") this.leave("You left the game");
  },

  apply(s) {
    if (s.k === "level") { NetState.applyLevel(s); return; }
    this.applied = s;
    if (s.view !== this.view) {
      this.view = s.view;
      Touch.releaseAll();
      if (s.view !== "Dungeon") { Pause.reset(); this.paused = false; Dungeon.shop = null; Dungeon.upgrade = null; Sound.music("explore"); }
      if (s.view === "Lobby") Sound.level({});
    }
    Game.players = s.players.map(p => Object.assign({}, p, { device: this.localName(p.device) }));
    if (s.view === "Lobby") { Lobby.countdown = s.countdown; }
    if (s.view === "GameOver") {
      Object.assign(GameOver, s.over);
      GameOver.players = s.entry.map(p => Object.assign({}, p, { device: this.localName(p.device) }));
    }
    if (s.view === "Dungeon") {
      NetState.applyWorld(s, dev => this.localName(dev));
      if (s.pause.active !== this.paused) { this.paused = s.pause.active; Sound.pause(this.paused); }
      Sound.listen(Dungeon.camX + W / 2, Dungeon.camY + H / 2);
      Sound.music(Dungeon.battleTimer > 0 ? "battle" : "explore");
    }
    for (const [name, x, y, vol] of s.sounds || []) Sound.play(name, x === undefined ? undefined : { x, y }, vol);
  },

  // Apply everything that is due, then blend toward the next snapshot.
  advance(dt) {
    if (this.view === "Dungeon" && !this.paused) {
      for (const f of Dungeon.explosions) f.update(dt, { attacks: [] });
      for (const f of Dungeon.effects) f.update(dt);
      for (const p of Dungeon.hostile) p.update(dt);
      Traps.tick(dt);
    }
    if (this.offset === null) return;
    const when = performance.now() - this.offset - this.DELAY;
    // Catch up at once if far behind (the tab was hidden).
    const behind = this.buffer.length > 40;
    while (this.buffer.length && (behind || this.buffer[0].k === "level" || this.buffer[0].at <= when)) {
      const s = this.buffer.shift();
      if (behind) s.sounds = [];
      this.apply(s);
    }
    const next = this.buffer.find(s => s.k === "s"), a = this.applied;
    if (a && next && this.buffer[0] === next) NetState.blend(a, next, Math.max(0, Math.min(1, (when - a.at) / (next.at - a.at || 1))));
    if (this.view === "Lobby") Lobby.t += dt;
  },

  // What this device's players are pressing.
  sendInput() {
    const devices = {}, quiet = HighScores.active;
    for (const d of Input.devices()) {
      if (Input.isRemote(d)) continue;
      const i = Input.get(d);
      if (!i) continue;
      if (i.attack || i.skill || i.start || i.pause || Math.abs(i.x) > 0.5 || Math.abs(i.y) > 0.5) this.active[d] = true;
      if (d === "touch" && this.taps.length) this.active[d] = true;
      if (!this.active[d]) continue;
      const n = this.counts[d] || (this.counts[d] = {});
      if (!quiet) for (const k of Input.REMOTE_PRESSES) if (i[k + "Pressed"]) n[k] = (n[k] || 0) + 1;
      devices[d] = quiet ? { n } : { x: i.x, y: i.y, ax: i.ax, ay: i.ay, attack: i.attack, skill: i.skill, start: i.start, pause: i.pause, n };
    }
    const now = performance.now(), body = JSON.stringify(devices);
    if (now - this.sentAt < (body !== this.sent || this.taps.length ? this.SEND : this.HEARTBEAT)) return;
    this.sent = body; this.sentAt = now;
    Net.msg({ k: "in", devices, taps: this.taps.splice(0) });
  },

  update(dt) {
    // Leaving: Esc / P / Menu or the Leave button (in a level, use the pause menu's Quit).
    const inLevel = this.view === "Dungeon";
    const taps = Touch.takeTaps(), B = this.LEAVE;
    if (HighScores.active) HighScores.t += dt;
    if (!inLevel && !HighScores.active) {
      if (Input.devices().some(d => !Input.isRemote(d) && Input.get(d) && Input.get(d).pausePressed)) return this.leave();
      if (taps.some(t => t.x >= B.x && t.x <= B.x + B.w && t.y >= B.y && t.y <= B.y + B.h + 6)) return this.leave();
    }
    if (HighScores.active) {
      const pressed = Input.devices().some(d => { const i = Input.get(d); return !Input.isRemote(d) && i && (i.attackPressed || i.skillPressed || i.pausePressed); });
      this.sendInput();
      if (HighScores.t > 0.8 && (taps.length || pressed)) HighScores.close();
    } else {
      this.taps.push(...taps.slice(0, 4));
      this.sendInput();
    }
    this.advance(dt);
  },

  draw() {
    const waiting = performance.now() - this.heard > 1500;
    if (this.view === "Lobby") Lobby.draw();
    else if (this.view === "Dungeon" && Dungeon.heroes && Dungeon.heroes.length) {
      Dungeon.draw();
      if (!this.joined()) text("Watching: you can join when the party is back in the lobby", W / 2, H - 46, "#ffd23f", 7);
    } else if (this.view === "GameOver") GameOver.draw();
    else {
      ctx.fillStyle = "#120c16"; ctx.fillRect(0, 0, W, H);
      text("Joined room " + this.code, W / 2, H / 2, "#ffd23f", 12);
    }
    if (waiting) {
      ctx.fillStyle = "rgba(6,3,10,0.8)"; ctx.fillRect(0, H / 2 - 14, W, 28);
      text("Waiting for the host...", W / 2, H / 2 + 4, "#ffd23f", 10);
    }
  }
};
