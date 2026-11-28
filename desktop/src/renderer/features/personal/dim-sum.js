// Dim sum surprise: an occasional, dismissible card with a random dish name and a short description.
// Text only, no images, no network.
import { shared, effectiveMode } from './shared.js';
import { DISHES, FREQUENCIES, pickDish, shouldShow } from './dishes.js';

const STYLE = `.dimsum-card{position:fixed;left:18px;bottom:56px;z-index:65;width:min(340px,calc(100vw - 36px));padding:16px 18px;border-radius:var(--r-l,16px);background:var(--surface-top,#222);color:var(--text);border:1px solid var(--outline);box-shadow:0 18px 50px rgba(0,0,0,.35);opacity:0;transition:opacity .4s}
.dimsum-card.in{opacity:1}
.motion .dimsum-card{transform:translateY(12px);transition:opacity .4s,transform .5s var(--spring,ease)}
.motion .dimsum-card.in{transform:none}
.dimsum-card h3{margin:0 0 2px;font-size:13px;color:var(--muted)}
.dimsum-card .dish{font:700 20px var(--display,inherit);margin:4px 0}
.dimsum-card .dish small{display:block;font-size:15px;font-weight:600;color:var(--muted)}
.dimsum-card p{margin:6px 0 12px;font-size:14px}
.dimsum-card .acts{display:flex;gap:8px;justify-content:flex-end}`;

let ctxRef = null, card = null, lastDish = null;

function today() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

export function dismiss() { if (!card) return; const c = card; card = null; c.classList.remove('in'); setTimeout(() => c.remove(), 450); }

export function showSurprise(ctx = ctxRef) {
  if (shared.school || !ctx) return false;
  dismiss();
  const dish = pickDish(Math.random, lastDish);
  lastDish = dish.en;
  const mode = effectiveMode();
  const names = mode === 'yue' ? `${dish.yue}` : mode === 'both' ? `${dish.en}<small>${dish.yue}</small>` : dish.en;
  card = document.createElement('aside');
  card.className = 'dimsum-card';
  card.setAttribute('role', 'status');
  
  card.innerHTML = `<h3>Dim sum surprise</h3><div class="dish" data-no-translate>${names}</div><p data-no-translate>${ctx.esc(dish.desc)}</p><div class="acts"><button class="btn" data-a="more">Another dish</button><button class="btn primary" data-a="close">Dismiss</button></div>`;
  // The dish name above is built from trusted bundled text; escape anyway when it is plain.
  if (mode === 'en') card.querySelector('.dish').textContent = dish.en;
  else if (mode === 'yue') card.querySelector('.dish').textContent = dish.yue;
  card.querySelector('[data-a="close"]').onclick = dismiss;
  card.querySelector('[data-a="more"]').onclick = () => showSurprise(ctx);
  card.addEventListener('keydown', (e) => { if (e.key === 'Escape') dismiss(); });
  document.body.appendChild(card);
  requestAnimationFrame(() => card && card.classList.add('in')); // fades in; slides too only when motion is on
  return true;
}

export default {
  id: 'dim-sum',
  title: 'Dim sum surprise',
  icon: 'M4 12h16a8 8 0 0 1-16 0zM8 8c0-2 2-2 2-4M13 8c0-2 2-2 2-4',
  category: 'personal',
  description: 'Now and then, a dim sum dish pops up with a short description.',
  async init(ctx) {
    ctxRef = ctx;
    const st = document.createElement('style');
    st.id = 'mqb-dimsum-style';
    st.textContent = STYLE;
    document.head.appendChild(st);
    const freq = ctx.store.get('frequency', 'daily');
    setTimeout(() => {
      const busy = ['#onb-scrim', '#add-scrim', '#rm-scrim', '#create-scrim', '#pal-scrim'].some((s) => { const e = document.querySelector(s); return e && !e.hidden; });
      if (shared.school || busy || !shouldShow(freq, ctx.store.get('last', ''), today())) return;
      ctx.store.set('last', today());
      showSurprise(ctx);
    }, 4000);
  },
  async settings(host, ctx) {
    if (shared.school) { host.closest('.card')?.setAttribute('hidden', ''); return; }
    const cur = ctx.store.get('frequency', 'daily');
    const labels = { off: 'Off', daily: 'Daily', launch: 'Every launch' };
    host.innerHTML = `<div class="setting"><span class="lbl">How often</span><p class="help">A card with one dish appears a few seconds after start-up. ${DISHES.length} dishes, text only.</p><div class="ctl"><div class="seg" id="ds-seg" role="group" aria-label="How often">${FREQUENCIES.map((v) => `<button data-v="${v}" aria-pressed="${cur === v}">${labels[v]}</button>`).join('')}</div><button class="btn" id="ds-now">Surprise me</button></div></div>`;
    host.querySelectorAll('#ds-seg button').forEach((b) => (b.onclick = () => {
      ctx.store.set('frequency', b.dataset.v);
      host.querySelectorAll('#ds-seg button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    }));
    host.querySelector('#ds-now').onclick = () => showSurprise(ctx);
  },
  commands(ctx) {
    ctxRef = ctx;
    if (shared.school) return [];
    return [['Surprise me', '', () => showSurprise(ctx)]];
  },
};
