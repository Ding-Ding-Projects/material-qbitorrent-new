// Front-screen provenance: version, code name, build commit and a full local "Updated" stamp.
// Everything comes from the build's own record (build-info). Missing values are said to be unavailable.
export function formatUpdated(iso, { locale, timeZone } = {}) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const opts = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZoneName: 'long' };
  if (timeZone) opts.timeZone = timeZone;
  try { return new Intl.DateTimeFormat(locale, opts).format(d); } catch { return d.toString(); }
}
export const shortCommit = (c) => (typeof c === 'string' && /^[0-9a-f]{7,40}$/i.test(c) ? c.slice(0, 7) : null);

// info: the object from the app:info call.
export function provenanceOf(info = {}, fmtOpts = {}) {
  const code = info.codeName || info.dimSumName || info.buildInfo?.codeName || null;
  const codeZh = info.codeNameZh || info.buildInfo?.codeNameZh || null;
  const updated = formatUpdated(info.builtAt, fmtOpts);
  return {
    version: info.version ? `v${info.version}` : null,
    codeName: code ? (codeZh ? `${code} (${codeZh})` : code) : null,
    commit: shortCommit(info.sourceCommit),
    commitFull: info.sourceCommit || null,
    updated,
    updatedIso: info.builtAt || null,
    available: !!(info.builtAt || info.sourceCommit),
  };
}
// One short line for the status bar.
export function statusLine(p) {
  const bits = [p.version, p.codeName, p.commit ? `build ${p.commit}` : null, p.updated ? `Updated ${p.updated}` : 'Updated: unavailable (development build, no build record)'];
  return bits.filter(Boolean).join(' · ');
}
