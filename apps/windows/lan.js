// Picks the home network address of this computer: the one other devices at home can reach.
// Private IPv4 only (192.168.x.x, 10.x.x.x, 172.16-31.x.x). Virtual adapters (Docker, WSL, VPN, VirtualBox...) lose to real ones.
const VIRTUAL = /vethernet|docker|vbox|virtualbox|vmware|vmnet|virtual|hyper-v|wsl|tailscale|zerotier|hamachi|vpn|tun|tap|loopback|bridge|br-|veth/i;

function isPrivateV4(a) {
  const m = String(a).match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (!m) return false;
  const p = +m[1], q = +m[2];
  return p === 10 || (p === 192 && q === 168) || (p === 172 && q >= 16 && q <= 31);
}

// interfaces: the result of os.networkInterfaces(). Returns the address, or "" when there is no home network.
function pickLan(interfaces) {
  const found = [];
  for (const [name, list] of Object.entries(interfaces || {})) {
    for (const i of list || []) {
      if (i.family !== "IPv4" && i.family !== 4) continue;
      if (i.internal || !isPrivateV4(i.address)) continue;
      // Real networks first, then 192.168 (most home routers), then 10.x, then 172.x.
      const rank = (VIRTUAL.test(name) ? 100 : 0) + (i.address.startsWith("192.168.") ? 0 : i.address.startsWith("10.") ? 1 : 2);
      found.push({ address: i.address, rank });
    }
  }
  found.sort((a, b) => a.rank - b.rank);
  return found.length ? found[0].address : "";
}

module.exports = { pickLan, isPrivateV4 };
