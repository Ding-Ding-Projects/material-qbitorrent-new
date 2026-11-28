// Pure validation rules for every form. Each check returns { ok, message, value }.
// The message is shown inline next to the field and as the reason a primary button is disabled.

const fmt = (n) => Number(n).toLocaleString('en-US');
const bad = (message) => ({ ok: false, message });
const good = (value) => ({ ok: true, message: '', value });

export function checkNumber(raw, { min = -Infinity, max = Infinity, integer = false, required = false, emptyOk = true, label = 'This value', unit = '' } = {}) {
  const s = String(raw ?? '').trim();
  if (s === '') return required || !emptyOk ? bad(`${label} is required.`) : good(null);
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) return bad(`${label} must be a number.`);
  const n = Number(s);
  if (!Number.isFinite(n)) return bad(`${label} must be a number.`);
  if (integer && !Number.isInteger(n)) return bad(`${label} must be a whole number.`);
  const u = unit ? ` ${unit}` : '';
  if (n < min || n > max) {
    const range = min > -Infinity && max < Infinity ? `from ${fmt(min)} to ${fmt(max)}${u}` : min > -Infinity ? `${fmt(min)}${u} or more` : `${fmt(max)}${u} or less`;
    return bad(`${label} must be ${range}.`);
  }
  return good(n);
}

const WIN_DRIVE = /^[A-Za-z]:[\\/]/;
const UNC = /^\\\\[^\\/]+[\\/][^\\/]+/;
export function checkPath(raw, { required = false, absolute = true, label = 'The folder' } = {}) {
  const s = String(raw ?? '').trim();
  if (!s) return required ? bad(`${label} is required.`) : good('');
  if (/[\u0000-\u001f]/.test(s)) return bad(`${label} contains a control character.`);
  if (s.length > 4096) return bad(`${label} is too long (4096 characters at most).`);
  const winLike = WIN_DRIVE.test(s) || UNC.test(s);
  if (absolute && !(s.startsWith('/') || s.startsWith('~') || winLike)) return bad(`${label} must be a full path, such as /home/you/Downloads or C:\\Downloads.`);
  const body = winLike ? s.slice(WIN_DRIVE.test(s) ? 2 : 0) : s;
  if (/[<>"|?*]/.test(body)) return bad(`${label} contains a character that paths cannot hold (< > " | ? *).`);
  if (/(^|[\\/])\.\.([\\/]|$)/.test(s)) return bad(`${label} must not use ".." to step out of a folder.`);
  return good(s);
}

export function checkUrl(raw, { required = false, protocols = ['http:', 'https:'], label = 'The address' } = {}) {
  const s = String(raw ?? '').trim();
  if (!s) return required ? bad(`${label} is required.`) : good('');
  if (/\s/.test(s)) return bad(`${label} must not contain spaces.`);
  let u;
  try { u = new URL(s); } catch { return bad(`${label} is not a web address yet. Start with ${protocols.map((p) => `${p}//`).join(' or ')}.`); }
  if (!protocols.includes(u.protocol)) return bad(`${label} must start with ${protocols.map((p) => `${p}//`).join(' or ')}.`);
  if (!u.hostname) return bad(`${label} needs a host name.`);
  return good(s);
}

export function checkRegex(raw, { required = false, label = 'The pattern' } = {}) {
  const s = String(raw ?? '');
  if (!s) return required ? bad(`${label} is required.`) : good('');
  try { new RegExp(s, 'i'); } catch (e) { return bad(`${label} is not a valid regular expression: ${String(e.message).replace(/^Invalid regular expression: /, '')}`); }
  return good(s);
}

export function checkTime(raw, { required = true, label = 'The time' } = {}) {
  const s = String(raw ?? '').trim();
  if (!s) return required ? bad(`${label} is required.`) : good('');
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? good(s) : bad(`${label} must be a time like 08:30.`);
}

export function checkName(raw, { required = true, max = 60, label = 'The name' } = {}) {
  const s = String(raw ?? '').trim();
  if (!s) return required ? bad(`${label} is required.`) : good('');
  if (/[\u0000-\u001f]/.test(s)) return bad(`${label} contains a control character.`);
  if (Array.from(s).length > max) return bad(`${label} must be ${max} characters or fewer.`);
  return good(s);
}

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const IPV6 = /^[0-9a-f:]+$/i;
const isIp = (s) => IPV4.test(s) || (IPV6.test(s) && s.includes(':') && s.split(':').length <= 8);
export function checkDnsList(raw, { label = 'DNS addresses' } = {}) {
  const s = String(raw ?? '').trim();
  if (!s) return good([]);
  const parts = s.split(/[\s,]+/).filter(Boolean);
  if (parts.length > 3) return bad(`${label}: at most three addresses.`);
  const wrong = parts.find((p) => !isIp(p));
  return wrong ? bad(`${label}: "${wrong}" is not an IP address.`) : good(parts);
}

export function checkCidr(raw, { required = false, label = 'The subnet' } = {}) {
  const s = String(raw ?? '').trim();
  if (!s) return required ? bad(`${label} is required.`) : good('');
  const [ip, bits, extra] = s.split('/');
  if (extra !== undefined || !isIp(ip || '')) return bad(`${label} must look like 192.168.1.0/24.`);
  const max = ip.includes(':') ? 128 : 32;
  if (bits !== undefined && !(/^\d{1,3}$/.test(bits) && +bits <= max)) return bad(`${label}: the part after / must be 0 to ${max}.`);
  return good(s);
}

export function checkHost(raw, { required = false, label = 'The address' } = {}) {
  const s = String(raw ?? '').trim();
  if (!s) return required ? bad(`${label} is required.`) : good('');
  if (isIp(s)) return good(s);
  if (s.length > 253 || !/^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/.test(s)) return bad(`${label} must be a host name or IP address, such as 192.168.1.20 or nas.local.`);
  return good(s);
}
export function checkSecret(raw, { required = false, min = 8, label = 'The value' } = {}) {
  const s = String(raw ?? '');
  if (!s) return required ? bad(`${label} is required.`) : good('');
  if (/\s/.test(s)) return bad(`${label} must not contain spaces.`);
  return s.length < min ? bad(`${label} looks too short (at least ${min} characters).`) : good(s);
}
export function checkPort(raw, opts = {}) { return checkNumber(raw, { min: 1, max: 65535, integer: true, label: 'The port', ...opts }); }
export function checkTrackers(raw, { required = false } = {}) {
  const parts = String(raw ?? '').split(/\s+/).filter(Boolean);
  if (!parts.length) return required ? bad('Enter at least one tracker address.') : good([]);
  for (const p of parts) { const r = checkUrl(p, { protocols: ['udp:', 'http:', 'https:', 'wss:'], label: `Tracker "${p.slice(0, 40)}"` }); if (!r.ok) return r; }
  return good(parts);
}

export const CHECKS = { number: checkNumber, path: checkPath, url: checkUrl, regex: checkRegex, time: checkTime, name: checkName, dns: checkDnsList, cidr: checkCidr, port: checkPort, host: checkHost, secret: checkSecret, trackers: checkTrackers };
export function validate(kind, raw, opts) { const f = CHECKS[kind]; return f ? f(raw, opts) : good(raw); }

// A form is valid when every field is. Returns the first reason, used as the disabled button's reason.
export function firstProblem(results) { const bad1 = results.find((r) => r && !r.ok); return bad1 ? bad1.message : ''; }

// Ranges for the settings controls, in one place so the sliders, the number boxes and the checks agree.
export const RANGES = {
  limitKb: { min: 0, max: 1_000_000, integer: true, unit: 'KB/s' },
  altKb: { min: 1, max: 1_000_000, integer: true, unit: 'KB/s' },
  ratio: { min: 0, max: 1000, unit: '' },
  minutes: { min: 0, max: 525_600, integer: true, unit: 'minutes' },
  queue: { min: 0, max: 100, integer: true, unit: '' },
  rssMinutes: { min: 5, max: 10_080, integer: true, unit: 'minutes' },
  goalPercent: { min: 1, max: 99, unit: '%' },
  goalGb: { min: 0.5, max: 100_000, unit: 'GB' },
  volume: { min: 0, max: 100, integer: true, unit: '%' },
  textSize: { min: 85, max: 200, integer: true, unit: '%' },
};
