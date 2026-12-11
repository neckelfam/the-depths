// Network play settings. Copy this file to js/netconfig.js (which is not committed) to turn on
// "Network game" in the lobby. See "Network play" in README.md for starting the relay.
//
// This default fits a relay running on the same machine that serves the game, on port 8097.
// If the relay runs somewhere else, put that machine's home network address here instead.
const NET_CONFIG = { relay: "ws://" + location.hostname + ":8097" };
