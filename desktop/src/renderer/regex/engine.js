// Runs a regular expression safely. Every run goes to a Web Worker built from a Blob URL.
// If the page's Content-Security-Policy blocks blob: workers, the same code runs in this thread
// behind a step cap and a runaway-pattern check. Either way a run is limited to 250 ms.

export const TIME_LIMIT_MS = 250;
export const TOOK_TOO_LONG = 'Took too long';
export const MAX_MATCHES = 5000;

// Self-contained on purpose: its source text is copied into the worker.
// job: { pattern, flags, text, replacement, bench, maxMatches, deadline }
export function execute(job) {
  const out = { ok: true, matches: [], replaced: null, error: null, ms: 0, truncated: false, bench: null };
  const t0 = Date.now();
  let re;
  try {
    const flags = [...new Set(String(job.flags || ''))].join('');
    re = new RegExp(job.pattern, flags);
    const cap = job.maxMatches || 5000;
    const iter = new RegExp(job.pattern, flags);
    const all = flags.includes('g');
    let m; let guard = 0;
    while ((m = iter.exec(job.text)) !== null) {
      const named = m.groups ? { ...m.groups } : null;
      out.matches.push({ index: m.index, end: m.index + m[0].length, text: m[0], groups: m.slice(1).map((x) => (x === undefined ? null : x)), named });
      if (!all) break;
      if (m[0] === '') iter.lastIndex++;
      if (out.matches.length >= cap) { out.truncated = true; break; }
      if ((++guard & 255) === 0 && job.deadline && Date.now() > job.deadline) { out.ok = false; out.timedOut = true; out.error = 'Took too long'; return out; }
    }
    if (typeof job.replacement === 'string' && job.replacement !== '') out.replaced = job.text.replace(re, job.replacement);
    if (job.bench) {
      const n = Math.max(1, Math.min(100000, job.bench | 0));
      const probe = new RegExp(job.pattern, flags.replace(/[gy]/g, ''));
      const times = [];
      const b0 = Date.now();
      for (let i = 0; i < n; i++) {
        const s = Date.now(); probe.test(job.text); times.push(Date.now() - s);
        if (job.deadline && (i & 15) === 0 && Date.now() > job.deadline) { out.ok = false; out.timedOut = true; out.error = 'Took too long'; return out; }
      }
      const total = Date.now() - b0;
      out.bench = { runs: n, totalMs: total, avgMs: total / n, maxMs: Math.max(...times) };
    }
  } catch (e) {
    out.ok = false; out.error = e && e.message ? e.message : String(e);
  }
  out.ms = Date.now() - t0;
  return out;
}

// Patterns that nest an unbounded quantifier inside a quantified group can run for ages, and an
// in-thread run cannot be interrupted. The fallback refuses them instead of freezing the window.
export function looksRunaway(pattern) {
  const p = String(pattern).replace(/\\./g, 'x').replace(/\[[^\]]*\]/g, 'x');
  return /\((?:[^()]*[*+]|[^()]*\{\d+,\d*\})[^()]*\)\s*(?:[*+]|\{\d+,\d*\})/.test(p)
    || /\([^()]*\|[^()]*\)\s*(?:[*+]|\{\d+,\d*\})/.test(p) && /\(([^()|]+)\|\1[^()]*\)/.test(p);
}

export function runInThread(job, { timeLimit = TIME_LIMIT_MS, maxText = 200000 } = {}) {
  if (looksRunaway(job.pattern)) return { ok: false, timedOut: true, error: TOOK_TOO_LONG, matches: [], replaced: null, bench: null, ms: 0 };
  const text = job.text.length > maxText ? job.text.slice(0, maxText) : job.text;
  const r = execute({ ...job, text, deadline: Date.now() + timeLimit });
  if (r.ms > timeLimit * 2) { r.ok = false; r.timedOut = true; r.error = TOOK_TOO_LONG; }
  return r;
}

export function workerSource() {
  return `const execute = ${execute.toString()};\nself.onmessage = (e) => { const j = e.data; j.deadline = Date.now() + (j.limit || ${TIME_LIMIT_MS}); self.postMessage(execute(j)); };`;
}

let workersBlocked = false;
export function workersAvailable() { return !workersBlocked && typeof Worker !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined' && !!URL.createObjectURL; }
export function resetWorkerState() { workersBlocked = false; }

function startWorker() {
  const url = URL.createObjectURL(new Blob([workerSource()], { type: 'text/javascript' }));
  let w;
  try { w = new Worker(url); } finally { setTimeout(() => URL.revokeObjectURL(url), 0); }
  return w;
}

// Resolves with the result object. Never rejects.
export function runMatch(job, { timeLimit = TIME_LIMIT_MS, useWorker = true } = {}) {
  if (!useWorker || !workersAvailable()) return Promise.resolve(runInThread(job, { timeLimit }));
  return new Promise((resolve) => {
    let w; let done = false;
    const finish = (r) => { if (done) return; done = true; clearTimeout(timer); try { w?.terminate(); } catch { /* gone */ } resolve(r); };
    const timer = setTimeout(() => finish({ ok: false, timedOut: true, error: TOOK_TOO_LONG, matches: [], replaced: null, bench: null, ms: timeLimit }), timeLimit + 50);
    try {
      w = startWorker();
    } catch { workersBlocked = true; clearTimeout(timer); done = true; resolve(runInThread(job, { timeLimit })); return; }
    w.onmessage = (e) => finish(e.data);
    w.onerror = (ev) => {
      // A CSP block surfaces as an error event before any result: switch to the in-thread path for good.
      ev?.preventDefault?.();
      if (done) return;
      workersBlocked = true; clearTimeout(timer); done = true; try { w.terminate(); } catch { /* gone */ }
      resolve(runInThread(job, { timeLimit }));
    };
    w.postMessage({ ...job, limit: timeLimit });
  });
}

// Trace: how far each top-level piece of the pattern gets at one match position.
export function traceSteps(atoms, flags, text, index) {
  const f = [...new Set(String(flags).replace(/[gy]/g, ''))].join('');
  const steps = []; let acc = '';
  for (const a of atoms) {
    acc += a;
    try {
      const re = new RegExp(acc, `${f}y`);
      re.lastIndex = index;
      const m = re.exec(text);
      steps.push({ atom: a, upTo: acc, ok: !!m, consumed: m ? m[0].length : 0, text: m ? m[0] : '' });
      if (!m) break;
    } catch (e) { steps.push({ atom: a, upTo: acc, ok: false, consumed: 0, text: '', error: e.message }); break; }
  }
  return steps;
}
