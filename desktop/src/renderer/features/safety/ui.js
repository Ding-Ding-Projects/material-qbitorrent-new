// Shared helpers for the safety features: one injected stylesheet and a few DOM utilities.
const CSS = `
.scrim.mqb-top{z-index:95}
.mqb-safety .mqb-phrase{font:600 15px var(--mono,monospace);padding:8px 12px;border-radius:12px;background:var(--surface-top);display:inline-block;user-select:all}
.mqb-safety input[type=text],.mqb-safety input[type=password],.mqb-safety input[type=number],.mqb-safety textarea,.mqb-pane input[type=text],.mqb-pane textarea,.mqb-pane select{width:100%;box-sizing:border-box;border-radius:14px;border:1px solid var(--outline);background:var(--surface-high);padding:10px 14px;font:inherit;color:var(--text)}
.mqb-pane textarea{min-height:110px;resize:vertical}
.mqb-safety footer{display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;margin-top:18px;align-items:center}
.mqb-hold{position:relative;overflow:hidden;min-width:190px;justify-content:center}
.mqb-hold>i{position:absolute;inset:0 auto 0 0;width:0;background:color-mix(in oklab,var(--err) 55%,transparent);pointer-events:none}
.mqb-hold>span{position:relative}
.mqb-hold[disabled]{opacity:.45}
.mqb-keys{display:flex;gap:8px;margin:12px 0 0;color:var(--muted);font-size:13px}
.mqb-keys b{color:var(--text)}
.mqb-keys .on{color:var(--ok)}
.mqb-lockbtn{display:inline-grid;place-items:center;width:18px;height:18px;margin:0 2px;padding:0;border-radius:50%;border:1px solid var(--outline);background:var(--surface-top);color:var(--muted);cursor:pointer;vertical-align:middle;opacity:.8}
.mqb-lockbtn svg{width:11px;height:11px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.mqb-lockbtn[aria-pressed="true"]{background:var(--accent);color:var(--accent-on);border-color:transparent}
.mqb-locked{position:relative;opacity:.6;cursor:not-allowed!important}
.mqb-locked::before{content:'';position:absolute;top:-4px;right:-4px;width:14px;height:14px;border-radius:50%;background:var(--accent) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3'%3E%3Crect x='5' y='11' width='14' height='9' rx='2'/%3E%3Cpath d='M8 11V8a4 4 0 0 1 8 0v3'/%3E%3C/svg%3E") center/9px no-repeat;pointer-events:none;z-index:2}
.mqb-ring{width:44px;height:44px;flex:none}
.mqb-ring circle{fill:none;stroke-width:4}
.mqb-ring .bg{stroke:var(--surface-top)}
.mqb-ring .fg{stroke:var(--accent);stroke-linecap:round;transform:rotate(-90deg);transform-origin:50% 50%;transition:stroke-dashoffset .3s linear}
.mqb-ring text{font:600 12px var(--mono,monospace);fill:var(--text);text-anchor:middle}
.mqb-acct{display:flex;align-items:center;gap:14px;padding:12px 14px;border:1px solid var(--outline);border-radius:var(--r-m,16px);margin-bottom:10px;flex-wrap:wrap}
.mqb-acct .code{font:700 28px var(--mono,monospace);letter-spacing:.08em}
.mqb-acct .meta{flex:1;min-width:140px}
.mqb-acct small{color:var(--muted)}
.mqb-qr{background:#fff;padding:6px;border-radius:12px;display:inline-block;line-height:0}
.mqb-diff{font:12px/1.5 var(--mono,monospace);color:var(--muted);word-break:break-all}
.mqb-diff b{color:var(--text)}
.mqb-list{display:flex;flex-direction:column;gap:10px;margin-top:12px}
.mqb-item{border:1px solid var(--outline);border-radius:var(--r-m,16px);padding:12px 14px}
.mqb-item header{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-bottom:6px}
.mqb-note{color:var(--muted);font-size:13px;margin:8px 0}
.mqb-row{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:10px 0}
`;

export function injectStyles() {
  if (typeof document === 'undefined' || document.getElementById('mqb-safety-css')) return;
  const s = document.createElement('style');
  s.id = 'mqb-safety-css';
  s.textContent = CSS;
  document.head.appendChild(s);
}

export const LOCK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
export const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC_MAP[c]);

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

export function reducedMotion() {
  try { return !document.documentElement.classList.contains('motion') || matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return true; }
}

// Opens a modal built on the app's own dialog styles. Returns { root, dialog, close }.
export function openModal(html, { label = 'Dialog', onEscape } = {}) {
  injectStyles();
  const prev = document.activeElement;
  const root = document.createElement('div');
  root.className = 'scrim mqb-top mqb-safety';
  root.innerHTML = `<div class="dialog" role="alertdialog" aria-modal="true" aria-label="${esc(label)}" style="width:min(560px,100%)">${html}</div>`;
  document.body.appendChild(root);
  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); (onEscape || close)(); } };
  document.addEventListener('keydown', onKey, true);
  function close() {
    document.removeEventListener('keydown', onKey, true);
    root.remove();
    try { prev?.focus?.(); } catch { /* element gone */ }
  }
  return { root, dialog: root.firstElementChild, close };
}
