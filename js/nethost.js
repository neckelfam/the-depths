// Hosting a network game. This browser runs the game as usual; each joined device's keyboards,
// controllers and touch screen show up as extra input devices named "net:<guest>:<device>", so
// the lobby, heroes, shop and menus treat them like local players. About 20 times a second the
// host sends everyone a snapshot (js/netstate.js).
const NetHost = {
  active: false, code: "", address: "",    // address: where guests connect ("192.168.0.10:8097")
  peers: new Map(),          // guest id -> { devices: Set, seen: ms, seq: level it has }
  events: [],                // sounds played since the last snapshot
  sentAt: 0, blockers: "", hooked: false,
  RATE: 50,                  // ms between snapshots
  STALE: 600,                // ms without input before a guest's buttons are let go
  DEVICES: ["kb1", "kb2", "pad0", "pad1", "pad2", "pad3", "touch"],

  // done(error) is called once: with nothing when the room is open.
  start(done) {
    this.reset();
    this.hook();
    let answered = false;
    const answer = err => { if (!answered) { answered = true; done(err); } };
    Net.open({ t: "host" }, m => {
      if (m.t === "hosted") { this.active = true; this.code = m.code; answer(); }
      else if (m.t === "peer") this.peers.set(m.id, { devices: new Set(), seen: performance.now(), seq: 0, fresh: true });
      else if (m.t === "left") this.remove(m.id);
      else if (m.t === "msg") this.receive(m.from, m.d);
      else if (m.t === "error") answer(m.why);
    }, () => {
      if (!this.active) return answer("can't reach the relay");
      this.stop();
      NetMenu.notice("Lost the network connection");
    });
  },

  // Stop hosting, and the Windows app's own relay with it.
  stop() {
    this.reset(); this.address = "";
    const app = Net.app();
    if (app && app.stopRelay) app.stopRelay();
  },
  reset() {
    for (const id of [...this.peers.keys()]) this.remove(id);
    const was = this.active;
    this.active = false; this.code = ""; this.events = []; this.blockers = "";
    if (was) Net.close();
  },

  // Sounds and rumble also go to the joined devices.
  hook() {
    if (this.hooked) return;
    this.hooked = true;
    const play = Sound.play, rumble = Input.rumble;
    Sound.play = (name, pos, vol) => {
      if (this.peers.size && this.events.length < 48) this.events.push(pos ? [name, Math.round(pos.x), Math.round(pos.y), vol] : [name]);
      play(name, pos, vol);
    };
    Input.rumble = (device, strength, ms) => {
      if (Input.isRemote(device)) {
        const [, id, local] = device.split(":");
        if (this.peers.has(+id)) Net.msg({ k: "rumble", device: local, strength, ms }, +id);
      } else rumble(device, strength, ms);
    };
  },

  receive(id, d) {
    const peer = this.peers.get(id);
    if (!peer || !d) return;
    if (d.k === "leave") return this.remove(id);
    if (d.k !== "in") return;
    peer.seen = performance.now();
    const now = new Set();
    for (const local of this.DEVICES) {
      const s = d.devices && d.devices[local];
      if (!s) continue;
      const name = "net:" + id + ":" + local;
      Input.setRemote(name, s);
      now.add(name);
    }
    for (const name of peer.devices) if (!now.has(name)) Input.removeRemote(name);
    peer.devices = now;
    const touch = "net:" + id + ":touch";
    if (now.has(touch)) for (const t of (Array.isArray(d.taps) ? d.taps.slice(0, 4) : [])) {
      if (t && Number.isFinite(t.x) && Number.isFinite(t.y) && Touch.taps.length < 16) Touch.taps.push({ x: t.x, y: t.y, device: touch });
    }
  },

  // A guest dropped out (or quit): their heroes leave the game.
  remove(id) {
    const peer = this.peers.get(id);
    if (!peer) return;
    this.peers.delete(id);
    const prefix = "net:" + id + ":";
    for (const p of Game.players.filter(p => p.device.startsWith(prefix))) {
      if (Game.scene === Dungeon || Game.scene === GameOver) Dungeon.removePlayer(p.device);
      else Game.players.splice(Game.players.indexOf(p), 1);
    }
    for (const name of peer.devices) Input.removeRemote(name);
  },
  // A guest chose "Quit" in the pause menu.
  dismiss(device) {
    const id = +device.split(":")[1];
    Net.msg({ k: "bye" }, id);
    this.remove(id);
  },

  // A new high score: every device keeps it on its own board.
  score(entry) { if (this.active && this.peers.size) Net.msg({ k: "score", entry }); },

  // Called every frame by main.js.
  frame() {
    if (!this.active || !this.peers.size) { this.events.length = 0; return; }
    const now = performance.now();
    for (const peer of this.peers.values()) {
      if (now - peer.seen > this.STALE) for (const name of peer.devices) Input.releaseRemote(name);
    }
    if (now - this.sentAt < this.RATE - 4 || Net.backlog() > 256 * 1024) return;
    this.sentAt = now;
    const inLevel = Game.scene === Dungeon;
    let fresh = false;
    for (const [id, peer] of this.peers) {
      if (peer.fresh) { peer.fresh = false; fresh = true; }
      if (inLevel && peer.seq !== Dungeon.levelSeq) { peer.seq = Dungeon.levelSeq; Net.msg(NetState.level(), id); fresh = true; }
    }
    const s = NetState.snapshot();
    s.at = Math.round(now);
    s.sounds = this.events.splice(0);
    if (inLevel) {
      // Crates, barrels and chests are only sent when one changes.
      const list = NetState.blockers(), key = JSON.stringify(list);
      if (fresh || key !== this.blockers) { this.blockers = key; s.blockers = list; }
    }
    Net.msg(s);
  }
};
