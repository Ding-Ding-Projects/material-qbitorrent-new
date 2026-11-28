// Semantic version parsing and comparison, plus picking release assets for a platform.
const RE = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

export function parseSemver(text) {
  const m = RE.exec(String(text ?? '').trim());
  if (!m) return null;
  return { major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] ? m[4].split('.') : [] };
}

function comparePre(a, b) {
  if (!a.length && !b.length) return 0;
  if (!a.length) return 1; // a release outranks any pre-release
  if (!b.length) return -1;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] === undefined) return -1;
    if (b[i] === undefined) return 1;
    const an = /^\d+$/.test(a[i]); const bn = /^\d+$/.test(b[i]);
    if (an && bn) { const d = +a[i] - +b[i]; if (d) return d < 0 ? -1 : 1; }
    else if (an) return -1;
    else if (bn) return 1;
    else if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

/** Returns -1, 0 or 1, or null when either side is not a version. */
export function compareSemver(a, b) {
  const x = parseSemver(a); const y = parseSemver(b);
  if (!x || !y) return null;
  for (const k of ['major', 'minor', 'patch']) if (x[k] !== y[k]) return x[k] < y[k] ? -1 : 1;
  return comparePre(x.pre, y.pre);
}

const EXT = {
  win32: ['.exe', '.msi'],
  darwin: ['.dmg', '.pkg'],
  linux: ['.appimage', '.deb', '.rpm', '.snap'],
};
const OTHER_OS = { win32: /(linux|mac|darwin|osx)/i, darwin: /(win|linux)/i, linux: /(win|mac|darwin|osx)/i };

/** Keeps the installer assets that fit a platform; skips checksums, block maps and feed files. */
export function pickAssets(assets, platform) {
  const exts = EXT[platform] || [];
  return (assets || [])
    .filter((a) => a && typeof a.name === 'string' && exts.some((e) => a.name.toLowerCase().endsWith(e)) && !/blockmap/i.test(a.name))
    .filter((a) => !OTHER_OS[platform]?.test(a.name))
    .map((a) => ({ name: a.name, size: a.size || 0, url: a.browser_download_url || a.url || '', digest: a.digest || '' }));
}
