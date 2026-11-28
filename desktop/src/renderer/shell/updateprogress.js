// Update download progress: percent, bytes, speed and time left from the events the updater sends.
export function createProgress(now = () => Date.now()) {
  let samples = [];
  return {
    reset() { samples = []; },
    push({ got, total }) {
      const t = now();
      samples.push({ t, got: Number(got) || 0 });
      samples = samples.filter((s) => t - s.t <= 8000).slice(-40);
      const first = samples[0]; const last = samples[samples.length - 1];
      const dt = (last.t - first.t) / 1000;
      const speed = dt > 0.4 ? Math.max(0, (last.got - first.got) / dt) : null;
      const tot = Number(total) || 0;
      const percent = tot > 0 ? Math.min(100, (last.got / tot) * 100) : null;
      const eta = speed && tot > 0 ? Math.max(0, Math.round((tot - last.got) / speed)) : null;
      return { got: last.got, total: tot || null, percent, speed, eta };
    },
  };
}
const U = ['B', 'KB', 'MB', 'GB'];
export const fmtBytes = (n) => { n = Number(n) || 0; let i = 0; while (n >= 1024 && i < U.length - 1) { n /= 1024; i++; } return `${n.toFixed(n < 10 && i ? 1 : 0)} ${U[i]}`; };
export const fmtEta = (s) => (s == null ? 'time left unknown' : s < 60 ? `${s}s left` : s < 3600 ? `${Math.floor(s / 60)}m ${s % 60}s left` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m left`);
export function describe(p) {
  const pct = p.percent == null ? 'Downloading' : `${p.percent.toFixed(p.percent < 10 ? 1 : 0)}%`;
  return `${pct} · ${fmtBytes(p.got)}${p.total ? ` of ${fmtBytes(p.total)}` : ''} · ${p.speed == null ? 'measuring speed' : `${fmtBytes(p.speed)}/s`} · ${fmtEta(p.eta)}`;
}
