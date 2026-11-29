// The OpenVPN way into NordVPN for download machines: the user's own ".ovpn" file and
// service credentials. Pure functions, so they are tested without a machine.

export const OVPN_MAX_BYTES = 64 * 1024;
// These run programs, load code or redirect files on the machine that uses the profile.
const REFUSED = new Set(['up', 'down', 'route-up', 'route-pre-down', 'ipchange', 'tls-verify', 'auth-user-pass-verify', 'client-connect', 'client-disconnect', 'learn-address', 'plugin', 'script-security', 'config', 'management', 'log', 'log-append', 'writepid', 'status', 'daemon', 'chroot', 'cd', 'iproute', 'tls-export-cert']);
// These may name a second file, but only one file is saved, so the content must be inside it.
const FILES = new Set(['ca', 'cert', 'key', 'tls-auth', 'tls-crypt', 'tls-crypt-v2', 'pkcs12', 'crl-verify', 'dh', 'extra-certs', 'secret', 'askpass', 'http-proxy-user-pass']);

/**
 * Checks a profile and returns it without its sign-in line: { ok, config, remotes } or
 * { ok: false, error }. Each machine adds the line that points at its own credentials.
 */
export function checkOvpn(text) {
  const bad = (error) => ({ ok: false, error });
  const raw = String(text ?? '').replace(/^﻿/, '').replace(/\r/g, '');
  if (new TextEncoder().encode(raw).length > OVPN_MAX_BYTES) return bad(`The file is larger than ${OVPN_MAX_BYTES / 1024} KiB.`);
  if (raw.includes('\0')) return bad('That is not an OpenVPN text file.');
  const kept = [];
  const remotes = [];
  const blocks = new Set();
  let block = null; // the inline block being read, for example <ca>
  let protocol = 'udp';
  for (const line of raw.split('\n')) {
    const t = line.trim();
    // These would end the text early inside the setup scripts.
    if (t.startsWith("'@") || t.startsWith('MQB_')) return bad('The file holds a line that cannot be used.');
    if (block) {
      kept.push(line);
      if (t === `</${block}>`) block = null;
      continue;
    }
    const open = /^<([a-z0-9-]+)>$/i.exec(t);
    if (open && open[1] !== 'connection') { block = open[1]; blocks.add(block); kept.push(line); continue; }
    if (!t || t.startsWith('#') || t.startsWith(';') || t.startsWith('<')) { kept.push(line); continue; }
    const [first, ...args] = t.split(/\s+/);
    const name = first.replace(/^--/, '').replace(/["'\\]/g, '').toLowerCase();
    if (REFUSED.has(name)) return bad(`The line "${name}" is not allowed: a saved profile must not run programs or write files.`);
    if (name === 'auth-user-pass') continue;
    if (FILES.has(name) && args.length && args[0] !== '[inline]') return bad(`The line "${name}" points to another file. Use a profile that has everything inside it.`);
    if (name === 'proto') protocol = /^tcp/i.test(args[0] || '') ? 'tcp' : 'udp';
    if (name === 'remote' && args[0]) remotes.push({ host: args[0], port: args[1] || '1194', proto: args[2] ? (/^tcp/i.test(args[2]) ? 'tcp' : 'udp') : null });
    kept.push(line);
  }
  if (block) return bad(`The <${block}> part is not closed.`);
  if (!remotes.length) return bad('The file names no server (there is no "remote" line).');
  if (!blocks.has('ca')) return bad('The file has no <ca> certificate inside it.');
  for (const r of remotes) {
    r.proto ||= protocol;
    if (!/^[A-Za-z0-9.:-]{1,253}$/.test(r.host) || !/^\d{1,5}$/.test(r.port)) return bad('A "remote" line has an address or port that cannot be used.');
  }
  return { ok: true, config: `${kept.join('\n').trim()}\n`, remotes };
}

const q = (v) => `'${String(v).replace(/'/g, `'\\''`)}'`;
const isAddress = (host) => /^[0-9.]+$/.test(host) || host.includes(':');

/** Shell commands that connect an Ubuntu machine with the profile and block every other way out. */
export function linuxOpenvpnScript({ config, user, pass, lockWait = '' }) {
  const { remotes, config: clean, ok, error } = checkOvpn(config);
  if (!ok) throw new Error(error);
  const rule = (r) => `${r.host.includes(':') ? 'ip6tables' : 'iptables'} -A MQB -p ${r.proto} -d ${q(r.host)} --dport ${r.port} -j ACCEPT || true`;
  // With server addresses only, DNS questions can be kept inside the tunnel.
  const dnsInTunnel = remotes.every((r) => isAddress(r.host));
  return `apt-get ${lockWait}install -y -qq openvpn iptables >/dev/null
mkdir -p /etc/openvpn/client /etc/systemd/system/qbittorrent-nox.service.d
cat > /etc/openvpn/client/mqb.conf <<'MQB_OVPN'
${clean}auth-user-pass /etc/openvpn/client/mqb.auth
redirect-gateway def1
script-security 2
up /usr/local/sbin/mqb-vpn-dns
MQB_OVPN
printf '%s\\n%s\\n' ${q(user)} ${q(pass)} > /etc/openvpn/client/mqb.auth
chmod 600 /etc/openvpn/client/mqb.conf /etc/openvpn/client/mqb.auth
cat > /usr/local/sbin/mqb-vpn-dns <<'MQB_DNS'
#!/bin/sh
# Uses the VPN's name servers while the tunnel is up (NordVPN's when none are sent).
servers=$(env | sed -n 's/^foreign_option_[0-9]*=dhcp-option DNS //p')
resolvectl dns "$dev" \${servers:-103.86.96.100 103.86.99.100} || true
resolvectl domain "$dev" '~.' || true
MQB_DNS
cat > /usr/local/sbin/mqb-killswitch <<'MQB_KILL'
#!/bin/sh
# Kill switch: only the VPN server, the tunnel, this computer and the local network may be reached.
for t in iptables ip6tables; do
  $t -N MQB 2>/dev/null || true
  $t -F MQB
  $t -C OUTPUT -j MQB 2>/dev/null || $t -I OUTPUT -j MQB || exit 1
done
${remotes.map(rule).join('\n')}
for t in iptables ip6tables; do
  $t -A MQB -o lo -j ACCEPT
  $t -A MQB -o tun+ -j ACCEPT
  # Answers to connections made to this machine, such as the Web UI.
  $t -A MQB -m conntrack --ctstate ESTABLISHED --ctdir REPLY -j ACCEPT
done
${dnsInTunnel ? 'for p in udp tcp; do iptables -A MQB -p $p --dport 53 -j DROP; done\n' : ''}for n in 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16; do iptables -A MQB -d $n -j ACCEPT; done
iptables -A MQB -j DROP || exit 1
ip6tables -A MQB -d fe80::/10 -j ACCEPT
ip6tables -A MQB -j DROP || exit 1
MQB_KILL
chmod 755 /usr/local/sbin/mqb-vpn-dns /usr/local/sbin/mqb-killswitch
cat > /etc/systemd/system/mqb-killswitch.service <<'MQB_UNIT'
[Unit]
Description=Download machine VPN kill switch
Wants=network-online.target
After=network-online.target
Before=openvpn-client@mqb.service qbittorrent-nox.service
[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/local/sbin/mqb-killswitch
[Install]
WantedBy=multi-user.target
MQB_UNIT
# qBittorrent never runs without the kill switch.
printf '[Unit]\\nRequires=mqb-killswitch.service\\nAfter=mqb-killswitch.service\\n' > /etc/systemd/system/qbittorrent-nox.service.d/killswitch.conf
systemctl daemon-reload
systemctl enable mqb-killswitch openvpn-client@mqb
systemctl start mqb-killswitch
# The VPN service counts as started only once connected, so the setup does not wait for it.
systemctl start --no-block openvpn-client@mqb
systemctl restart qbittorrent-nox
`;
}

/** Succeeds inside an Ubuntu machine only while traffic goes through the tunnel. */
export const LINUX_VPN_CHECK = "systemctl is-active --quiet openvpn-client@mqb && ip route get 1.1.1.1 | grep -q 'dev tun'";
