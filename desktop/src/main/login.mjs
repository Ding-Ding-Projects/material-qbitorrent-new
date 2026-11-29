// How a person signs in to a download machine: the account "mqb", with the password they
// saved for that system or one made for that machine. Ubuntu machines also take it over SSH.
// Pure functions, so they are tested without a machine.
import crypto from 'node:crypto';

export const LOGIN_USER = 'mqb';

/** Returns why a password cannot be used, or '' when it can. */
export function passwordProblem(value) {
  const p = String(value ?? '');
  if (p.length < 8) return 'Use at least 8 characters.';
  if (p.length > 64) return 'Use at most 64 characters.';
  if (!/^[\x20-\x7e]+$/.test(p)) return 'Use letters, numbers, spaces and keyboard symbols only.';
  if (p !== p.trim()) return 'The password cannot start or end with a space.';
  return '';
}

/** The sign-in of a new machine: the saved password for its system, or a new random one. */
export function newLogin(os, saved = {}) {
  const chosen = saved?.[os];
  return { user: LOGIN_USER, password: chosen || crypto.randomBytes(12).toString('base64url'), custom: !!chosen };
}

const q = (v) => `'${String(v).replace(/'/g, `'\\''`)}'`;

/**
 * Shell commands (run as root) that set up the account and SSH in an Ubuntu machine.
 * "lockUser" is a built-in account whose well-known password is switched off; its keys still work.
 */
export function linuxLoginScript({ user = LOGIN_USER, password, lockUser = '', lockWait = '' }) {
  return `# A sign-in for you, also over SSH.
id ${user} >/dev/null 2>&1 || useradd -m -s /bin/bash ${user}
printf '%s\\n' ${q(`${user}:${password}`)} | chpasswd
usermod -aG sudo ${user}
apt-get ${lockWait}install -y -qq openssh-server >/dev/null
mkdir -p /etc/ssh/sshd_config.d
# Read before the other files there, and the first answer counts.
printf 'PasswordAuthentication yes\\nPermitRootLogin prohibit-password\\n' > /etc/ssh/sshd_config.d/10-mqb.conf
systemctl enable ssh >/dev/null 2>&1
systemctl restart ssh
${lockUser ? `passwd -l ${lockUser} >/dev/null\n` : ''}`;
}

/** PowerShell (run as administrator) that makes the same account in a Windows machine. */
export function windowsLoginScript({ user = LOGIN_USER, password }) {
  const p = String(password).replace(/'/g, "''");
  return `# A sign-in for you.
$loginPassword = ConvertTo-SecureString '${p}' -AsPlainText -Force
if (Get-LocalUser -Name '${user}' -ErrorAction SilentlyContinue) { Set-LocalUser -Name '${user}' -Password $loginPassword }
else {
  New-LocalUser -Name '${user}' -Password $loginPassword -PasswordNeverExpires | Out-Null
  Add-LocalGroupMember -SID 'S-1-5-32-544' -Member '${user}'
}
`;
}

/**
 * What to show for a machine: { user, password, ssh, note }. Machines made before this
 * existed show the sign-in their image came with.
 */
export function signInDetails(m) {
  const vagrant = ['virtualbox', 'vmware', 'hyperv'].includes(m.provider) && !m.iso;
  if (m.provider === 'sandbox') return { user: 'WDAGUtilityAccount', password: '', ssh: '', note: 'Windows Sandbox opens already signed in and has no password.' };
  const host = m.provider === 'multipass' ? String(m.url || '').replace(/^https?:\/\/|:\d+.*$/g, '') : '127.0.0.1';
  if (m.login) {
    const port = m.provider === 'multipass' ? '' : m.sshPort ? ` -p ${m.sshPort}` : null;
    const ssh = m.os === 'ubuntu' && host && port !== null ? `ssh ${m.login.user}@${host}${port}` : '';
    return { user: m.login.user, password: m.login.password, ssh, note: m.login.custom ? 'The password you saved for this system.' : 'A password made for this machine only.' };
  }
  const older = 'This machine was made before the app set its own sign-in.';
  if (vagrant) return { user: 'vagrant', password: 'vagrant', ssh: '', note: `${older} This is the built-in account of its image.` };
  if (m.iso) return { user: 'mqb', password: m.guestPassword || '', ssh: '', note: older };
  return { user: 'ubuntu', password: '', ssh: `multipass shell ${m.id}`, note: `${older} It has no password; open it with Multipass.` };
}
