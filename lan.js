// Which address can a friend on the same network type in? Real adapters first, virtual ones never.
const VIRTUAL = /vethernet|wsl|virtualbox|vmware|docker|hyper-v|loopback|tailscale|zerotier|vpn/i;
const rank = (ip) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 9);

export function lanAddresses(interfaces) {
  const found = [];
  for (const [name, list] of Object.entries(interfaces)) {
    if (VIRTUAL.test(name)) continue;
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal && rank(a.address) < 9) found.push(a.address);
  }
  return found.sort((a, b) => rank(a) - rank(b));
}
