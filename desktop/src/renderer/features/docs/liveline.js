// Live line chart in the Liveline style, drawn on a canvas:
// a smoothly scrolling time axis, a glowing head dot with its value, a hover and keyboard crosshair with tooltip,
// min and max markers, a gradient fill and honest empty, paused and stale states.
// Under reduced motion the chart redraws only when a real sample arrives: no easing, no pulse, no scrolling.

// ---------- pure helpers (tested without a DOM) ----------
export function summarize(points) {
  if (!points.length) return { count: 0, latest: null, min: null, max: null, avg: null, trend: 'flat' };
  let min = points[0]; let max = points[0]; let sum = 0;
  for (const p of points) { if (p.v < min.v) min = p; if (p.v > max.v) max = p; sum += p.v; }
  const n = points.length; const last = points[n - 1].v;
  const prev = points[Math.max(0, n - 6)].v;
  const trend = last > prev * 1.02 + 1e-9 ? 'up' : last < prev * 0.98 - 1e-9 ? 'down' : 'flat';
  return { count: n, latest: last, min: min.v, minAt: min.t, max: max.v, maxAt: max.t, avg: sum / n, trend };
}

/** A y range with a little headroom that never collapses to zero height. */
export function niceRange(min, max) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  const lo = Math.min(0, min);
  let hi = max;
  if (hi - lo < 1e-9) hi = lo + 1;
  const pad = (hi - lo) * 0.12;
  return [lo, hi + pad];
}

/** Moves `cur` toward `target` by `k` of the gap (Liveline eases about 8% per frame). Snaps when very close. */
export function approach(cur, target, k = 0.08) { const d = target - cur; return Math.abs(d) < Math.abs(target) * 0.001 + 1e-6 ? target : cur + d * k; }

export function trimWindow(points, now, windowMs) { const cut = now - windowMs * 1.2; let i = 0; while (i < points.length && points[i].t < cut) i++; return i ? points.slice(i) : points; }

/** The screen-reader line is announced at most once per `gapMs`. */
export function shouldAnnounce(lastAt, now, gapMs = 10000) { return lastAt == null || now - lastAt >= gapMs; }

export function formatBytesPerSecond(v) {
  const u = ['B/s', 'KB/s', 'MB/s', 'GB/s']; let x = Math.max(0, +v || 0); let i = 0;
  while (x >= 1024 && i < u.length - 1) { x /= 1024; i++; }
  return `${x >= 100 || i === 0 ? Math.round(x) : x.toFixed(1)} ${u[i]}`;
}

// ---------- the component ----------
const SR_ONLY = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap';

/**
 * mountLiveChart(el, { label, color, format, windowMs, height, staleMs, reducedMotion })
 * returns { push(value, t), setPaused(bool), summary(), destroy(), canvas }
 */
export function mountLiveChart(el, opts = {}) {
  const doc = el.ownerDocument || document;
  const win = doc.defaultView || globalThis;
  const label = opts.label || 'Live value';
  const format = opts.format || ((v) => String(Math.round(v * 100) / 100));
  const windowMs = opts.windowMs || 60000;
  const height = opts.height || 170;
  const staleMs = opts.staleMs || 5000;
  const mq = win.matchMedia ? win.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  const reduced = () => (typeof opts.reducedMotion === 'function' ? !!opts.reducedMotion() : opts.reducedMotion != null ? !!opts.reducedMotion : mq.matches || doc.documentElement?.dataset?.motion === 'off');

  const root = doc.createElement('div');
  root.className = 'liveline';
  root.style.cssText = 'position:relative';
  const canvas = doc.createElement('canvas');
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `${label} chart. Waiting for data. Use the left and right arrow keys to read values.`);
  canvas.style.cssText = `width:100%;height:${height}px;display:block;touch-action:none;border-radius:var(--r-s,12px)`;
  const table = doc.createElement('table');
  table.style.cssText = SR_ONLY;
  const live = doc.createElement('div');
  live.setAttribute('aria-live', 'polite');
  live.setAttribute('role', 'status');
  live.style.cssText = SR_ONLY;
  root.append(canvas, table, live);
  el.appendChild(root);

  const css = (name, fb) => (win.getComputedStyle ? win.getComputedStyle(root).getPropertyValue(name).trim() || fb : fb);
  const color = () => opts.color || css('--accent', '#e8590c');
  const ink = () => css('--text', '#222');
  const muted = () => css('--muted', '#777');
  const surface = () => css('--surface-high', '#fff');

  let points = []; let paused = false; let raf = 0; let destroyed = false;
  let head = null; let lo = 0; let hi = 1; let lastAnnounce = null; let hover = null; // hover: index into points, or null
  let pointerX = null; let w = 0; let h = height; let drawnAt = 0;
  const ctx2d = canvas.getContext ? canvas.getContext('2d') : null;

  const resize = () => {
    const r = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : { width: 300 };
    const dpr = win.devicePixelRatio || 1;
    w = Math.max(160, r.width || 300); h = height;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx2d?.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(true);
  };

  function updateTable(s) {
    table.textContent = '';
    const cap = doc.createElement('caption'); cap.textContent = `${label}: summary of the last ${Math.round(windowMs / 1000)} seconds`; table.appendChild(cap);
    const rows = [['Latest', s.latest == null ? 'no data yet' : format(s.latest)], ['Trend', s.trend], ['Minimum', s.min == null ? 'none' : format(s.min)], ['Maximum', s.max == null ? 'none' : format(s.max)], ['Average', s.avg == null ? 'none' : format(s.avg)], ['Samples', String(s.count)]];
    for (const [k, v] of rows) { const tr = doc.createElement('tr'); const th = doc.createElement('th'); th.scope = 'row'; th.textContent = k; const td = doc.createElement('td'); td.textContent = v; tr.append(th, td); table.appendChild(tr); }
  }

  function announce(now, force) {
    const s = summarize(points);
    updateTable(s);
    const stale = points.length && now - points[points.length - 1].t > staleMs;
    const text = !points.length ? `${label}: waiting for data.` : `${label}: ${format(s.latest)}, trend ${s.trend}, lowest ${format(s.min)}, highest ${format(s.max)}.${stale ? ' No new data recently.' : ''}${paused ? ' Paused.' : ''}`;
    canvas.setAttribute('aria-label', `${text} Use the left and right arrow keys to read values.`);
    if (force || shouldAnnounce(lastAnnounce, now)) { live.textContent = text; lastAnnounce = now; }
  }

  function draw(force) {
    if (destroyed || !ctx2d) return;
    const rm = reduced();
    const real = Date.now();
    const now = rm || paused ? (points.length ? points[points.length - 1].t : real) : real;
    points = trimWindow(points, real, windowMs);
    const visible = points.filter((p) => p.t >= now - windowMs);
    const s = summarize(visible);
    const [tlo, thi] = niceRange(s.min ?? 0, s.max ?? 1);
    if (rm || lo === hi || force && head == null) { lo = tlo; hi = thi; head = s.latest; } else { lo = approach(lo, tlo); hi = approach(hi, thi); head = head == null ? s.latest : approach(head, s.latest ?? head); }
    const padL = 8; const padR = 78; const padT = 14; const padB = 22;
    const pw = w - padL - padR; const ph = h - padT - padB;
    const X = (t) => padL + ((t - (now - windowMs)) / windowMs) * pw;
    const Y = (v) => padT + ph - ((v - lo) / (hi - lo || 1)) * ph;
    const c = ctx2d; const col = color();
    c.clearRect(0, 0, w, h);
    c.font = '12px system-ui, sans-serif'; c.textBaseline = 'middle';
    // quiet grid and y labels
    c.lineWidth = 1; c.strokeStyle = muted(); c.fillStyle = muted();
    for (let i = 0; i <= 3; i++) {
      const v = lo + ((hi - lo) * i) / 3; const y = Math.round(Y(v)) + 0.5;
      c.globalAlpha = 0.18; c.beginPath(); c.moveTo(padL, y); c.lineTo(padL + pw, y); c.stroke();
      c.globalAlpha = 0.9; c.textAlign = 'left'; c.fillText(format(v), padL + pw + 8, y);
    }
    c.globalAlpha = 0.9; c.textAlign = 'center';
    for (const sec of [0, 15, 30, 45, 60]) { const t = now - sec * 1000; if (sec * 1000 > windowMs) continue; c.fillText(sec === 0 ? 'now' : `-${sec}s`, Math.min(Math.max(X(t), padL + 14), padL + pw - 10), h - 8); }
    c.globalAlpha = 1;
    if (!visible.length) { c.textAlign = 'center'; c.fillStyle = muted(); c.fillText(points.length ? 'No recent data' : 'Waiting for data…', padL + pw / 2, padT + ph / 2); announce(real, false); return; }
    // line (smoothed through midpoints) and fill
    const pts = visible.map((p) => [X(p.t), Y(p.v)]);
    if (!rm && head != null && pts.length) pts[pts.length - 1][1] = Y(head);
    const path = () => { c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length - 1; i++) { const mx = (pts[i][0] + pts[i + 1][0]) / 2; const my = (pts[i][1] + pts[i + 1][1]) / 2; c.quadraticCurveTo(pts[i][0], pts[i][1], mx, my); } const l = pts[pts.length - 1]; c.lineTo(l[0], l[1]); };
    c.save(); c.beginPath(); c.rect(padL, 0, pw + 1, h); c.clip();
    path(); c.lineTo(pts[pts.length - 1][0], padT + ph); c.lineTo(pts[0][0], padT + ph); c.closePath();
    const g = c.createLinearGradient(0, padT, 0, padT + ph); g.addColorStop(0, col); g.addColorStop(1, 'transparent');
    c.globalAlpha = 0.28; c.fillStyle = g; c.fill(); c.globalAlpha = 1;
    path(); c.strokeStyle = col; c.lineWidth = 2.25; c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke();
    c.restore();
    // min and max markers
    const mark = (v, t, name, above) => { const x = X(t); const y = Y(v); if (x < padL || x > padL + pw) return; c.beginPath(); c.arc(x, y, 3.5, 0, Math.PI * 2); c.fillStyle = surface(); c.fill(); c.lineWidth = 1.5; c.strokeStyle = ink(); c.stroke(); c.fillStyle = ink(); c.textAlign = 'center'; c.fillText(`${name} ${format(v)}`, Math.min(Math.max(x, padL + 40), padL + pw - 40), y + (above ? -12 : 12)); };
    if (s.count > 2 && s.max !== s.min) { mark(s.max, s.maxAt, 'max', true); mark(s.min, s.minAt, 'min', false); }
    // head dot with glow and value
    const last = pts[pts.length - 1]; const stale = real - visible[visible.length - 1].t > staleMs;
    const pulse = rm || stale || paused ? 0 : (Math.sin(real / 380) + 1) / 2;
    if (!stale) { c.save(); c.shadowColor = col; c.shadowBlur = 10 + pulse * 12; c.beginPath(); c.arc(last[0], last[1], 5.5 + pulse * 1.5, 0, Math.PI * 2); c.fillStyle = col; c.fill(); c.restore(); }
    else { c.beginPath(); c.arc(last[0], last[1], 5, 0, Math.PI * 2); c.lineWidth = 2; c.strokeStyle = col; c.stroke(); }
    const arrow = s.trend === 'up' ? '▲' : s.trend === 'down' ? '▼' : '■';
    c.textAlign = 'left'; c.fillStyle = col; c.font = '600 13px system-ui, sans-serif'; c.fillText(`${arrow} ${format(s.latest)}`, Math.min(last[0] + 10, padL + pw + 4), Math.max(padT + 8, Math.min(last[1], padT + ph - 8)));
    c.font = '12px system-ui, sans-serif';
    if (stale) { c.fillStyle = muted(); c.textAlign = 'left'; c.fillText(`No new data for ${Math.round((real - visible[visible.length - 1].t) / 1000)}s`, padL + 6, padT + 6); }
    else if (paused) { c.fillStyle = muted(); c.textAlign = 'left'; c.fillText('Paused', padL + 6, padT + 6); }
    // crosshair
    let idx = hover;
    if (idx == null && pointerX != null) { let best = 1e9; visible.forEach((p, i) => { const d = Math.abs(X(p.t) - pointerX); if (d < best) { best = d; idx = i; } }); if (best > 40) idx = null; } else if (idx != null) idx = Math.min(idx, visible.length - 1);
    if (idx != null && visible[idx]) {
      const p = visible[idx]; const x = X(p.t); const y = Y(p.v);
      c.strokeStyle = ink(); c.globalAlpha = 0.5; c.lineWidth = 1; c.beginPath(); c.moveTo(x + 0.5, padT); c.lineTo(x + 0.5, padT + ph); c.stroke(); c.globalAlpha = 1;
      c.beginPath(); c.arc(x, y, 4, 0, Math.PI * 2); c.fillStyle = col; c.fill();
      const text = `${format(p.v)}  ${new Date(p.t).toLocaleTimeString()}`; const tw = c.measureText(text).width + 16;
      const bx = Math.min(Math.max(x - tw / 2, padL), padL + pw - tw); const by = Math.max(2, y - 34);
      c.fillStyle = surface(); c.strokeStyle = muted(); c.beginPath(); c.roundRect ? c.roundRect(bx, by, tw, 24, 8) : c.rect(bx, by, tw, 24); c.fill(); c.stroke();
      c.fillStyle = ink(); c.textAlign = 'left'; c.fillText(text, bx + 8, by + 12);
      canvas.setAttribute('aria-label', `${label}: ${text}. Use the arrow keys to move, Escape to stop.`);
    }
    announce(real, false);
    drawnAt = real;
  }

  function frame() { raf = 0; if (destroyed) return; if (!root.isConnected) { destroy(); return; } draw(false); schedule(); }
  function schedule() { if (destroyed || raf || reduced() || paused || doc.hidden) return; raf = win.requestAnimationFrame(frame); }

  canvas.addEventListener('pointermove', (e) => { const r = canvas.getBoundingClientRect(); pointerX = e.clientX - r.left; hover = null; if (reduced() || paused) draw(false); });
  canvas.addEventListener('pointerleave', () => { pointerX = null; hover = null; if (reduced() || paused) draw(false); });
  canvas.addEventListener('blur', () => { hover = null; draw(false); });
  canvas.addEventListener('keydown', (e) => {
    const n = points.filter((p) => p.t >= (points.length ? points[points.length - 1].t : 0) - windowMs).length;
    if (!n) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
      e.preventDefault(); pointerX = null;
      const cur = hover == null ? n - 1 : hover;
      hover = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : Math.max(0, Math.min(n - 1, cur + (e.key === 'ArrowLeft' ? -1 : 1)));
      draw(false);
    } else if (e.key === 'Escape') { hover = null; pointerX = null; draw(false); }
  });
  const ro = win.ResizeObserver ? new win.ResizeObserver(() => resize()) : null; ro?.observe(canvas);
  const onVis = () => { if (!doc.hidden) { schedule(); } };
  doc.addEventListener('visibilitychange', onVis);
  mq.addEventListener?.('change', () => { draw(true); schedule(); });

  function destroy() { destroyed = true; if (raf) win.cancelAnimationFrame(raf); ro?.disconnect(); doc.removeEventListener('visibilitychange', onVis); root.remove(); }
  resize(); announce(Date.now(), true); schedule();
  return {
    canvas, el: root,
    push(value, t = Date.now()) { const v = +value; if (!Number.isFinite(v)) return; points.push({ t, v }); if (reduced() || paused) draw(false); else schedule(); },
    setPaused(p) { paused = !!p; draw(true); schedule(); },
    summary() { return summarize(points); },
    destroy,
  };
}

if (typeof window !== 'undefined') window.__mqbLiveChart = mountLiveChart;
