// Progress and recovery for multi-step operations.
// runSteps(steps, { onUpdate }) runs steps in order, reports each step's state, stops at the first failure
// and lets the caller retry from that step without redoing the steps that already finished.
//
// step: { id, label, optional?, run(context) -> any }   context = { results, index, signal }
// state: { id, label, status: 'pending'|'running'|'done'|'failed'|'skipped', error?, ms? }

export function initialState(steps) { return steps.map((s) => ({ id: s.id, label: s.label, optional: !!s.optional, status: 'pending' })); }

export async function runSteps(steps, { onUpdate = () => {}, from = 0, state, results = {}, skip = [], signal } = {}) {
  const st = state ? state.map((s) => ({ ...s })) : initialState(steps);
  const skipSet = new Set(skip);
  const emit = () => { try { onUpdate(st.map((s) => ({ ...s }))); } catch { /* a broken listener must not stop the work */ } };
  for (let i = 0; i < steps.length; i++) {
    if (i < from && st[i].status === 'done') continue;
    const step = steps[i];
    if (step.optional && skipSet.has(step.id)) { st[i] = { ...st[i], status: 'skipped', error: undefined }; emit(); continue; }
    if (signal?.aborted) { st[i] = { ...st[i], status: 'failed', error: 'Cancelled.' }; emit(); return { ok: false, failedIndex: i, error: 'Cancelled.', steps: st, results }; }
    st[i] = { ...st[i], status: 'running', error: undefined }; emit();
    const t0 = Date.now();
    try {
      results[step.id] = await step.run({ results, index: i, signal });
      st[i] = { ...st[i], status: 'done', ms: Date.now() - t0 }; emit();
    } catch (e) {
      const message = e && e.message ? e.message : String(e);
      st[i] = { ...st[i], status: 'failed', error: message, ms: Date.now() - t0 }; emit();
      return { ok: false, failedIndex: i, error: message, steps: st, results };
    }
  }
  return { ok: true, steps: st, results };
}

/** Plain text a person can paste into a bug report. Contains step names and messages only. */
export function failureDetails(title, steps, error, now = new Date()) {
  return [`${title} failed at ${now.toISOString()}`, ...steps.map((s) => `[${s.status}] ${s.label}${s.error ? `: ${s.error}` : ''}`), error ? `Error: ${error}` : ''].filter(Boolean).join('\n');
}

const MARK = { pending: '○', running: '◔', done: '✓', failed: '✕', skipped: '–' };
const WORD = { pending: 'waiting', running: 'running', done: 'done', failed: 'failed', skipped: 'skipped' };

/**
 * Shows the steps in `host` and runs them. A failure shows the failing step with Retry from here and Copy details.
 * Returns { done: Promise<result>, retry() }. Pressing Retry twice runs once (re-entry guard).
 */
export function mountProgress(host, steps, { title = 'Working', skip = [], notify, onDone } = {}) {
  const doc = host.ownerDocument || document;
  let state = initialState(steps); let results = {}; let busy = false; let last = null;
  const el = (tag, attrs = {}, text) => { const e = doc.createElement(tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text != null) e.textContent = text; return e; };
  const draw = () => {
    host.textContent = '';
    const box = el('div', { class: 'card', role: 'group', 'aria-label': title });
    const list = el('ol', { 'aria-live': 'polite', style: 'list-style:none;margin:0;padding:0;display:grid;gap:6px' });
    state.forEach((s) => {
      const li = el('li', { 'data-status': s.status, style: `display:flex;gap:10px;align-items:baseline;${s.status === 'failed' ? 'color:var(--err,#b3261e);font-weight:600' : s.status === 'pending' ? 'color:var(--muted)' : ''}` });
      li.appendChild(el('span', { 'aria-hidden': 'true', style: 'width:1.2em' }, MARK[s.status]));
      li.appendChild(el('span', {}, `${s.label}${s.optional ? ' (optional)' : ''}: ${WORD[s.status]}`));
      list.appendChild(li);
      if (s.status === 'failed') list.appendChild(el('li', { class: 'err-msg', role: 'alert' }, s.error || 'Something went wrong.'));
    });
    box.appendChild(list);
    const failed = state.find((s) => s.status === 'failed');
    if (failed && !busy) {
      const row = el('div', { class: 'row2', style: 'margin-top:12px;display:flex;gap:8px;flex-wrap:wrap' });
      const retry = el('button', { class: 'btn primary', type: 'button' }, 'Retry from here');
      retry.addEventListener('click', () => api.retry());
      const copy = el('button', { class: 'btn', type: 'button' }, 'Copy details');
      copy.addEventListener('click', async () => {
        try { await globalThis.navigator.clipboard.writeText(failureDetails(title, state, failed.error)); notify?.('success', 'Copied', 'The details are on the clipboard.'); } catch { notify?.('error', 'Copy failed', 'The clipboard is not available.'); }
      });
      row.append(retry, copy); box.appendChild(row);
    }
    host.appendChild(box);
  };
  const go = async (from) => {
    if (busy) return last;
    busy = true;
    last = runSteps(steps, { from, state, results, skip, onUpdate: (s) => { state = s; draw(); } }).then((r) => { busy = false; state = r.steps; results = r.results; draw(); onDone?.(r); return r; });
    return last;
  };
  const api = {
    retry: () => { const i = state.findIndex((s) => s.status === 'failed'); return i < 0 ? last : go(i); },
    done: null,
  };
  draw();
  api.done = go(0);
  return api;
}
