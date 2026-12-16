// Runs the game's relay (server/relay.js) inside the app, for "Host network game".
// It listens only on this computer's home network address (never on all interfaces), and the relay
// itself refuses connections from public addresses and public websites.
const os = require("os");
const { pickLan } = require("./lan.js");

// relayModule: server/relay.js. Returns { start(), stop() }.
function createRelayHost(relayModule, interfaces = () => os.networkInterfaces()) {
  let running = null;
  return {
    // Resolves to { address: "192.168.0.10:8097", lan: true }. Falls back to this computer only (lan: false) without a home network.
    async start() {
      if (running) return running.info;
      const ip = pickLan(interfaces()), host = ip || "127.0.0.1", first = relayModule.DEFAULT_PORT;
      let lastError;
      for (let port = first; port < first + 10; port++) {      // the default port, or the next free one
        try {
          const server = await relayModule.start({ port, host });
          running = { server, info: { address: host + ":" + server.port, lan: !!ip } };
          return running.info;
        } catch (e) { lastError = e; if (e.code !== "EADDRINUSE") break; }
      }
      throw new Error(lastError && lastError.code === "EADDRINUSE" ? "ports " + first + "-" + (first + 9) + " are all in use" : String(lastError && lastError.message || lastError));
    },
    stop() { if (running) { running.server.close(); running = null; } },
    get running() { return !!running; }
  };
}

module.exports = { createRelayHost };
