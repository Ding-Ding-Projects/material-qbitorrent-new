// Small DOM helpers shared by the docs-group pages.
export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) { if (v === false || v == null) continue; if (k === 'class') e.className = v; else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); }
  for (const k of kids.flat()) if (k != null && k !== false) e.appendChild(typeof k === 'string' ? document.createTextNode(k) : k);
  return e;
}

let cssDone = false;
export function ensureCss() {
  if (cssDone || typeof document === 'undefined' || document.getElementById('docs-css')) return;
  cssDone = true;
  document.head.appendChild(el('style', { id: 'docs-css' }, `
.docs-wrap{display:grid;grid-template-columns:240px minmax(0,1fr) 200px;gap:16px;align-items:start}
@media (max-width:1000px){.docs-wrap{grid-template-columns:200px minmax(0,1fr)}.docs-toc{display:none}}
@media (max-width:640px){.docs-wrap{grid-template-columns:1fr}}
.docs-side,.docs-toc{position:sticky;top:8px;max-height:calc(100vh - 160px);overflow:auto}
.docs-side button,.docs-toc a{display:block;width:100%;text-align:left;padding:8px 10px;border:0;border-radius:var(--r-s,10px);background:none;color:inherit;font:inherit;cursor:pointer;text-decoration:none;min-height:36px}
.docs-side button[aria-current="page"]{background:var(--accent-soft,#fde7d8);font-weight:700}
.docs-side button:hover,.docs-toc a:hover{background:var(--surface-high,#eee)}
.docs-side small{display:block;color:var(--muted);font-weight:400}
.docs-toc a{padding:4px 10px;min-height:28px;font-size:13px;color:var(--muted)}
.md{line-height:1.6;max-width:78ch}.md h1,.md h2,.md h3{font-family:var(--display,inherit);margin:1.2em 0 .4em}.md h1{margin-top:0}
.md pre{overflow:auto;padding:12px;border-radius:var(--r-s,10px);background:var(--surface-high,#f3f3f3)}.md code{font-family:var(--mono,monospace);font-size:.92em}
.md :not(pre)>code{padding:1px 5px;border-radius:6px;background:var(--surface-high,#f3f3f3)}
.md blockquote{margin:1em 0;padding:.2em 1em;border-left:4px solid var(--accent,#e8590c);color:var(--muted)}
.md .md-table{overflow:auto}.md table{border-collapse:collapse}.md th,.md td{border:1px solid var(--outline,#ccc);padding:6px 10px}
.md li.md-task{list-style:none;margin-left:-1.2em}.md img{max-width:100%}.md mark,.docs-mark{background:#ffe066;color:#000;border-radius:3px}
.md-empty{color:var(--muted)}
.dx-row{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:8px 0}
.dx-table{width:100%;border-collapse:collapse}.dx-table th,.dx-table td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--outline,#ddd);vertical-align:top}
.dx-note{padding:10px 12px;border-radius:var(--r-m,12px);background:var(--surface-high,#f3f3f3);margin:8px 0}
.dx-add{color:var(--ok,#1a7f37)}.dx-del{color:var(--err,#b3261e)}
`));
}

/** Saves text through the app bridge when it has one, else with a download link. */
export async function saveText(ctx, name, text, mime = 'text/plain') {
  if (ctx.api && typeof ctx.api.saveFile === 'function') return ctx.api.saveFile({ name, text, mime });
  const blob = new Blob([text], { type: mime });
  const a = el('a', { href: URL.createObjectURL(blob), download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return { ok: true, path: name };
}

export async function copyText(ctx, text, label = 'Text') {
  try { await navigator.clipboard.writeText(text); ctx.notify('success', 'Copied', `${label} copied to the clipboard.`); } catch { ctx.notify('error', 'Copy failed', 'The clipboard is not available.'); }
}

/** Opens one Tools page from anywhere (for example the command palette). */
export function openTool(ctx, id, detail = {}) {
  try { sessionStorage.setItem('mqb.openTool', JSON.stringify({ id, ...detail })); } catch { /* storage off */ }
  ctx.switchView('tools');
  window.dispatchEvent(new CustomEvent('mqb:open-tool', { detail: { id, ...detail } }));
  let n = 0;
  const timer = setInterval(() => { const b = document.querySelector(`#tools [data-tool="${id}"]`); if (b) { clearInterval(timer); b.click(); } else if (++n > 30) clearInterval(timer); }, 50);
}
export function takePending(id) {
  try { const v = JSON.parse(sessionStorage.getItem('mqb.openTool') || 'null'); if (v && v.id === id) { sessionStorage.removeItem('mqb.openTool'); return v; } } catch { /* ignore */ }
  return null;
}

export const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'off';
