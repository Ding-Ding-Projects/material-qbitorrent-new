// Small DOM helpers shared by the tool pages.
export function download(name, data, type = 'application/octet-stream') {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
export async function copyText(text, ctx, label = 'Text') {
  try { await navigator.clipboard.writeText(text); ctx.notify('success', 'Copied', `${label} copied to the clipboard.`); }
  catch { ctx.notify('error', 'Copy failed', 'The clipboard is not available.'); }
}
export function readFileBytes(file) { return file.arrayBuffer().then((b) => new Uint8Array(b)); }
export function wireDrop(zone, onFile) {
  const stop = (e) => { e.preventDefault(); e.stopPropagation(); };
  ['dragenter', 'dragover'].forEach((n) => zone.addEventListener(n, (e) => { stop(e); zone.style.borderColor = 'var(--accent)'; }));
  ['dragleave', 'drop'].forEach((n) => zone.addEventListener(n, (e) => { stop(e); zone.style.borderColor = ''; }));
  zone.addEventListener('drop', (e) => { const f = e.dataTransfer?.files?.[0]; if (f) onFile(f); });
}
export const DROP_STYLE = 'border:2px dashed var(--outline);border-radius:var(--r-s);padding:22px;text-align:center;color:var(--muted)';
export const TEXTAREA_STYLE = 'width:100%;min-height:150px;padding:12px 14px;border-radius:var(--r-s);border:1px solid var(--outline);background:var(--surface-high);color:inherit;resize:vertical;box-sizing:border-box';
