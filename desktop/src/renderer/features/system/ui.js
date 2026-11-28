// Small helpers shared by the system pages.
export function bytes(n) {
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; let v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v >= 10 || i === 0 ? 0 : 1)} ${u[i]}`;
}

const STYLE = `
.sys-row{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:10px 0}
.sys-row .field{min-width:160px;flex:1 1 180px}
.sys-stack{display:grid;gap:14px}
.sys-card{background:var(--surface);border:1px solid var(--outline);border-radius:var(--r-l);padding:16px}
.sys-card h3{margin:0 0 6px;font:700 17px var(--display)}
.sys-muted{color:var(--muted)}
.sys-bar{height:10px;border-radius:var(--pill);background:var(--surface-top);overflow:hidden}
.sys-bar>i{display:block;height:100%;background:var(--accent);width:0;transition:width .3s}
.sys-log{font:12px var(--mono);background:var(--bg);border:1px solid var(--outline);border-radius:var(--r-s);padding:10px;height:180px;overflow:auto;white-space:pre-wrap}
.sys-banner{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:50;display:flex;gap:10px;align-items:center;padding:10px 16px;border-radius:var(--pill);background:var(--surface-top);border:1px solid var(--accent);box-shadow:0 8px 28px rgba(0,0,0,.4)}
.sys-dialog{position:fixed;inset:0;z-index:60;display:grid;place-items:center;background:rgba(0,0,0,.5)}
.sys-dialog>div{background:var(--surface);border:1px solid var(--outline);border-radius:var(--r-xl);padding:22px;max-width:480px;width:calc(100% - 32px)}
.sys-warn{border-left:4px solid var(--up);padding:8px 12px;background:var(--surface-high);border-radius:var(--r-s)}
`;
export function injectStyle() {
  if (document.getElementById('sys-style')) return;
  const s = document.createElement('style'); s.id = 'sys-style'; s.textContent = STYLE; document.head.appendChild(s);
}
