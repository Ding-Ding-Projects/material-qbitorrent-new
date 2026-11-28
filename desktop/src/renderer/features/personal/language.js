// Language modes: English, playful Hong Kong-style Cantonese, and bilingual.
// Translates the interface live with a MutationObserver, so no restart is needed.
import { shared, effectiveMode } from './shared.js';
import { translate, normaliseMode } from './translate.js';

const SKIP = 'input, textarea, script, style, .mono, #vocab-cele, [data-no-translate]';
const BLOCK = 'h1, h2, h3, h4, p, .lbl, .help, .lead, legend, .toast b';
const ATTRS = ['title', 'aria-label', 'placeholder'];
const textRec = new WeakMap(); // text node -> { orig, out }
const attrRec = new WeakMap(); // element -> { attr: { orig, out } }
let observer = null;

const skipped = (el) => !el || !!el.closest?.(SKIP);

// The whole pipeline for one string: hooks from other modules, then translation, then post hooks.
export function pipeline(text, node = null) {
  let t = text;
  for (const fn of shared.pre) { try { const r = fn(t, node); if (typeof r === 'string') t = r; } catch { /* hook */ } }
  const block = !!node && !!(node.parentElement || node)?.matches?.(BLOCK);
  t = translate(t, effectiveMode(), { extra: shared.extra, block });
  for (const fn of shared.post) { try { const r = fn(t, node, text); if (typeof r === 'string') t = r; } catch { /* hook */ } }
  return t;
}

function doText(node) {
  if (skipped(node.parentElement)) return;
  const cur = node.nodeValue;
  if (!cur || !cur.trim()) return;
  const rec = textRec.get(node);
  const orig = rec && cur === rec.out ? rec.orig : cur;
  const out = pipeline(orig, node);
  if (out !== cur) node.nodeValue = out;
  if (out !== orig) textRec.set(node, { orig, out }); else textRec.delete(node);
}

function doAttr(el, attr) {
  if (skipped(el)) return;
  const cur = el.getAttribute(attr);
  if (!cur) return;
  const recs = attrRec.get(el) || {};
  const rec = recs[attr];
  const orig = rec && cur === rec.out ? rec.orig : cur;
  const out = pipeline(orig, null);
  if (out !== cur) el.setAttribute(attr, out);
  if (out !== orig) { recs[attr] = { orig, out }; attrRec.set(el, recs); } else if (rec) delete recs[attr];
}

function scan(root) {
  if (!root) return;
  if (root.nodeType === 3) return doText(root);
  if (root.nodeType !== 1) return;
  if (skipped(root)) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (skipped(n.parentElement) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(doText);
  const els = [root, ...root.querySelectorAll('[title], [aria-label], [placeholder]')];
  for (const el of els) for (const a of ATTRS) if (el.hasAttribute?.(a)) doAttr(el, a);
}

function reapply() {
  const root = document.documentElement;
  const mode = effectiveMode();
  root.dataset.langMode = mode;
  root.lang = mode === 'yue' ? 'zh-HK' : 'en';
  scan(document.body);
  observer?.takeRecords();
}

function onMutations(muts) {
  for (const m of muts) {
    if (m.type === 'characterData') doText(m.target);
    else if (m.type === 'attributes') doAttr(m.target, m.attributeName);
    else for (const n of m.addedNodes) scan(n);
  }
  observer.takeRecords(); // our own writes are not new work
}

const STYLE = `html[data-lang-mode="both"] :is(h1,h2,h3,h4,p,.lbl,.help,.lead,legend,.toast b){white-space:pre-line}
html[data-lang-mode="yue"] body{font-family:"Noto Sans HK","PingFang HK","Microsoft JhengHei",var(--sans,system-ui),sans-serif}`;

export default {
  id: 'language',
  title: 'Language',
  icon: 'M3 5h12M9 3v2m1.5 14L15 9l4.5 10M12 15h6M5 9c1 3 3.5 5.5 7 7',
  category: 'personal',
  description: 'English, playful Cantonese, or both together. The change applies at once.',
  async init(ctx) {
    shared.mode = normaliseMode(ctx.store.get('mode', 'en'));
    const st = document.createElement('style');
    st.id = 'mqb-language-style';
    st.textContent = STYLE;
    document.head.appendChild(st);
    window.__mqbT = (text) => (typeof text === 'string' ? pipeline(text, null) : text);
    shared.refresh = reapply;
    shared.on(reapply);
    observer = new MutationObserver(onMutations);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    reapply();
  },
  async settings(host, ctx) {
    if (shared.school) { host.closest('.card')?.setAttribute('hidden', ''); return; }
    const modes = [['en', 'English'], ['yue', 'Cantonese'], ['both', 'Bilingual']];
    host.innerHTML = `<div class="setting"><span class="lbl">Language</span><p class="help">Bilingual shows English with the Cantonese under it.</p><div class="ctl"><div class="seg" id="lang-seg" role="group" aria-label="Language">${modes.map(([v, l]) => `<button data-v="${v}" aria-pressed="${shared.mode === v}">${l}</button>`).join('')}</div></div></div>`;
    host.querySelectorAll('#lang-seg button').forEach((b) => (b.onclick = () => {
      setMode(ctx, b.dataset.v);
      host.querySelectorAll('#lang-seg button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    }));
  },
  commands(ctx) {
    if (shared.school) return [];
    return [['Language: English', '', () => setMode(ctx, 'en')], ['Language: Cantonese', '', () => setMode(ctx, 'yue')], ['Language: Bilingual', '', () => setMode(ctx, 'both')]];
  },
};

function setMode(ctx, mode) {
  shared.mode = normaliseMode(mode);
  ctx.store.set('mode', shared.mode);
  shared.emit();
}
