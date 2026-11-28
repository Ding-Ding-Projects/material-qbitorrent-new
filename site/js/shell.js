// Site shell: command palette, page tabs, menus, notifications, settings and the personal features.
// It reuses the desktop window's own modules, copied into shared-ui/ by _layout.py at build time.
// A static site has no back end: the ctx shim below has no api, and call() says so.
import { createPalette } from '../shared-ui/shell/palette.js';
import { createA11yMenu, nextTextSize, clampText } from '../shared-ui/shell/a11y.js';
import { createNotifier } from '../shared-ui/shell/notify.js';
import { createMenu } from '../shared-ui/shell/menu.js';
import { openPopover, closePopover, popoverOpen } from '../shared-ui/shell/popover.js';
import { setupCollapsibles } from '../shared-ui/shell/collapse.js';
import { formatUpdated } from '../shared-ui/shell/provenance.js';
import { parseWhere, walkPath } from '../shared-ui/shell/where.js';
import { textFor } from '../shared-ui/shell/ctxmenu.js';
import * as TS from '../shared-ui/shell/tabstate.js';
import { decorateEmptyStates } from '../shared-ui/shell/decorate.js';
import { parseRegexQuery } from '../shared-ui/shell/fuzzy.js';
import { esc, trapFocus } from '../shared-ui/shell/dom.js';
import { attachRegexBuilder } from '../shared-ui/regex-builder.js';
import language from '../shared-ui/features/personal/language.js';
import { shared, effectiveMode } from '../shared-ui/features/personal/shared.js';
import { pickVoice, clamp } from '../shared-ui/features/personal/narration.js';
import { pickDish, shouldShow } from '../shared-ui/features/personal/dishes.js';
import { VARIANTS, funnyVariant, withEmoji } from '../shared-ui/features/personal/funny.js';
import { createTimer, startTimer, pauseTimer, resetTimer, tickTimer, formatClock } from '../shared-ui/features/personal/timer.js';
import { isValidPin, hashPin, verifyPin, makeSalt } from '../shared-ui/features/personal/pin.js';
import { schoolText } from '../shared-ui/features/personal/school-mode.js';
import { PRESET_LOGOS, validateLogoDataUrl, cropRect } from '../shared-ui/features/look/logo.js';
import appearanceEditor from '../shared-ui/features/look/appearance-editor.js';
import { recordChange } from '../shared-ui/features/safety/history.js';
import { createLocks } from '../shared-ui/features/safety/locks.js';
import { desiredPatch, planChanges, describeRule } from '../shared-ui/features/system/schedule-core.js';
import { PAGES, INDEX, BUILD } from '../shared-ui/search-index.js';
import { SITE_YUE } from './site-dictionary.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement;
const PAGE = root.dataset.page || 'home';
const PAGE_FILE = (PAGES.find((p) => p.id === PAGE) || PAGES[0]).file;
const RM = matchMedia('(prefers-reduced-motion: reduce)');
const IC = (d, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const ICON = {
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1', tab: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  speak: 'M4 10v4h4l5 4V6L8 10zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11', lock: 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3', print: 'M7 9V4h10v5M6 18H4v-7h16v7h-2M7 14h10v6H7z',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4', info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 8h.01', x: 'M6 6l12 12M18 6 6 18',
  check: 'M5 12l5 5 9-10', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', up: 'M12 20V8m-5 5 5-5 5 5', down: 'M12 4v12m-5-5 5 5 5-5M5 20h14', plus: 'M12 5v14M5 12h14',
  look: 'M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z', a11y: 'M12 3.5a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zM5 8.5l7 1.8 7-1.8M12 10.3v4.2l-3 5.5M12 14.5l3 5.5',
  lang: 'M4 5h9M8.5 3v2M6 5c1 4 4 7 7 8M11 5c-1 4-4 7-7 8M13 21l4-9 4 9M14.5 18h5', fun: 'M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z', school: 'M3 9l9-5 9 5-9 5zM7 11v5c3 2 7 2 10 0v-5',
  focus: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', sched: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2', hist: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 8v4l3 2', box: 'M4 7h16v13H4zM9 7V4h6v3',
};

// ------------------------------------------------------------------ storage and the ctx shim
const PREFIX = 'mqb.site.';
const ls = {
  get(k) { try { return localStorage.getItem(PREFIX + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(PREFIX + k, v); } catch { /* storage off */ } },
  del(k) { try { localStorage.removeItem(PREFIX + k); } catch { /* storage off */ } },
};
const siteStorage = { getItem: (k) => ls.get(k), setItem: (k, v) => ls.set(k, v), removeItem: (k) => ls.del(k) };
function makeStore(ns) {
  return {
    get(k, d) { const v = ls.get(`${ns}.${k}`); if (v === null) return d; try { return JSON.parse(v); } catch { return d; } },
    set(k, v) { ls.set(`${ns}.${k}`, JSON.stringify(v)); },
  };
}
const KIND_MAP = { success: 'ok', error: 'bad', warning: 'warn' };
function makeCtx(ns) {
  return {
    store: makeStore(ns), api: {}, esc,
    call: async () => { throw new Error('Not available on the website'); },
    notify: (kind, title, body) => notify(KIND_MAP[kind] || kind, title, body),
    t: (s) => (window.__mqbT ? window.__mqbT(s) : s),
    switchView: (id) => { const p = PAGES.find((x) => x.id === id); if (p) location.href = p.file; },
  };
}

// ------------------------------------------------------------------ settings
const DEFAULTS = { theme: 'dark', accent: '#7C5CFF', radius: 28, density: 'comfortable', logo: '', motion: 'system', textSize: 100, highContrast: false, largeTargets: false,
  fun: 0, emoji: false, school: false, focus: false, calm: false, narrateNotify: false, voice: '', rate: 1, dimsum: false, dimsumFreq: 'daily' };
const LABELS = { theme: 'Theme', accent: 'Accent colour', radius: 'Corner radius', density: 'Density', logo: 'Logo', motion: 'Motion', textSize: 'Text size', highContrast: 'High contrast',
  largeTargets: 'Larger touch targets', fun: 'Fun level', emoji: 'Emoji in dialog titles', school: 'School mode', focus: 'Focus', calm: 'Calm', narrateNotify: 'Read notifications aloud',
  voice: 'Voice', rate: 'Narrator speed', dimsum: 'Dim sum surprise', dimsumFreq: 'Dim sum frequency', lang: 'Language' };
const FUN = ['Off', 'Light', 'Playful', 'Silly'];
const SWATCHES = [['#7C5CFF', 'Violet'], ['#00B3A4', 'Teal'], ['#FF8A3D', 'Orange'], ['#3D7BFF', 'Blue'], ['#FF5470', 'Pink'], ['#2FD38F', 'Green']];
const histStore = makeStore('history');
const langStore = makeStore('language');
let S = load();
function load() { let raw = {}; try { raw = JSON.parse(ls.get('settings') || '{}') || {}; } catch { raw = {}; } return { ...DEFAULTS, ...raw }; }
function save() { const out = {}; for (const k of Object.keys(DEFAULTS)) if (S[k] !== DEFAULTS[k]) out[k] = S[k]; ls.set('settings', JSON.stringify(out)); }
// Text on an accent fill: white or near-black, whichever has more contrast (as on the design boards). If neither
// reaches 4.5:1, the fill behind text is darkened (white text) or lightened (dark text) just enough.
const lum = (rgb) => { const c = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
export function accentPair(hex) {
  const h = String(hex || '#7C5CFF').replace('#', '');
  const rgb = [0, 2, 4].map((i) => parseInt(h.substr(i, 2), 16));
  const L = lum(rgb);
  const white = 1.05 / (L + 0.05) >= (L + 0.05) / 0.0553;
  const ratio = (c) => { const l = lum(c); return white ? 1.05 / (l + 0.05) : (l + 0.05) / 0.0553; };
  let fill = rgb;
  for (let t = 0; t <= 0.6 && ratio(fill) < 4.6; t += 0.02) fill = rgb.map((v) => Math.round(white ? v * (1 - t) : v + (255 - v) * t));
  return { on: white ? '#FFFFFF' : '#0E0F14', fill: `#${fill.map((v) => v.toString(16).padStart(2, '0')).join('')}` };
}
const motionOn = () => !(S.motion === 'off' || (S.motion === 'system' && RM.matches) || S.calm || S.school);
function apply(preview = null) {
  const s = preview ? { ...S, ...preview } : S;
  const theme = s.theme === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : s.theme;
  root.setAttribute('data-theme', theme);
  root.dataset.motion = s.motion;
  root.classList.toggle('motion', motionOn());
  root.classList.toggle('hc', !!s.highContrast);
  root.classList.toggle('lt', !!s.largeTargets);
  root.classList.toggle('big-text', clampText(s.textSize) >= 130);
  root.classList.toggle('adhd-calm', !!s.calm);
  root.classList.toggle('adhd-focus', !!s.focus);
  root.classList.toggle('school-mode', !!s.school);
  root.style.fontSize = clampText(s.textSize) === 100 ? '' : `${clampText(s.textSize)}%`;
  root.dataset.density = s.density;
  root.style.setProperty('--rs', String((+s.radius || 0) / 28));
  if (/^#[0-9a-f]{6}$/i.test(s.accent) && s.accent.toLowerCase() !== '#7c5cff') { const a = accentPair(s.accent); root.style.setProperty('--accent', s.accent); root.style.setProperty('--accent-on', a.on); root.style.setProperty('--accent-fill', a.fill); }
  else { root.style.removeProperty('--accent'); root.style.removeProperty('--accent-on'); root.style.removeProperty('--accent-fill'); }
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#F6F6FA' : '#0E0F14');
  applyLogo(s.logo);
  if (shared.school !== !!s.school) { shared.school = !!s.school; shared.emit(); }
}
function applyLogo(id) {
  const url = id ? (PRESET_LOGOS.find((p) => p.id === id)?.dataUrl || (id.startsWith('data:') && validateLogoDataUrl(id).ok ? id : '')) : '';
  $$('.logo-slot').forEach((slot) => {
    if (!slot.dataset.orig) slot.dataset.orig = slot.innerHTML;
    slot.innerHTML = url ? `<img src="${esc(url)}" alt="" width="30" height="30">` : slot.dataset.orig;
  });
}
// Every change goes through here, so version history, the drawer and the palette stay in step.
function setSettings(patch, { record = true } = {}) {
  const before = { ...S };
  S = { ...S, ...patch };
  save(); apply();
  if (record) recordChange(histStore, before, patch);
  renderSettings();
  return Promise.resolve(S);
}

// ------------------------------------------------------------------ notifications (with fun level, emoji and narration)
const notifier = createNotifier({ $, attachRegexBuilder, storage: siteStorage });
const SITE_VARIANTS = {
  'Link copied': [{ en: 'Link copied, off you go', yue: '連結複製咗,去啦' }, { en: 'Link copied. Paste it anywhere', yue: '複製咗,隨便貼' }, { en: 'Link copied! Share the love', yue: '複製咗!分享吓啦' }],
  'Latest release found': [{ en: 'Latest release found, nice', yue: '搵到最新版,正' }, { en: 'Found the latest release. Fresh from the steamer', yue: '最新版,啱啱出爐' }, { en: 'Ta-da! A fresh release', yue: '當當當!新版到' }],
  'Settings restored': [{ en: 'Settings restored, all good', yue: '設定還原咗,冇問題' }, { en: 'Back the way it was', yue: '變返原本咁' }, { en: 'Rewind complete!', yue: '倒帶完成!' }],
  'Dim sum surprise': [{ en: 'Dim sum surprise', yue: '點心驚喜' }, { en: 'A dim sum surprise for you', yue: '送你一件點心' }, { en: 'Yum! Dim sum surprise', yue: '好味!點心驚喜' }],
};
for (const [k, v] of Object.entries(SITE_VARIANTS)) if (!VARIANTS[k]) VARIANTS[k] = v;
function notify(kind, title, body = '', opts) {
  const fun = shared.school ? null : funnyVariant(title, S.fun, effectiveMode() === 'yue' ? 'yue' : 'en');
  const id = notifier.notify(kind, fun || title, body, opts);
  if (S.narrateNotify) speakOnce([fun || title, body].filter(Boolean).join('. '));
  return id;
}
decorateEmptyStates({ $, go: (t) => (t.startsWith('settings') ? openSettings() : (location.href = 'index.html')), clearNotifySearch: () => { const q = $('#drawer-q'); if (q) { q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); } } });

// ------------------------------------------------------------------ language (English, Cantonese, bilingual)
for (const [k, v] of Object.entries(SITE_YUE)) shared.extra.set(k, v);
shared.pre.push((t) => (shared.school ? schoolText(t) : t));
const langCtx = makeCtx('language');
const heroH1 = $('[data-yue]');
const heroOrig = heroH1?.innerHTML;
function paintLanguage() {
  const mode = effectiveMode();
  const btn = $('#btn-lang');
  btn?.setAttribute('aria-label', `Language: ${({ en: 'English', yue: 'Cantonese', both: 'Bilingual' })[mode]}`);
  if (heroH1) {
    if (mode === 'yue') {
      heroH1.innerHTML = heroH1.dataset.yue.split('|').map((w, i) => { const [t, c] = w.split(':'); return `<span class="w ${c || ''}" style="--i:${i}">${esc(t)}</span>`; }).join('');
      heroH1.lang = 'zh-HK';
    } else if (heroH1.lang === 'zh-HK') { heroH1.innerHTML = heroOrig; heroH1.lang = 'en'; }
    $$('[data-both-only]').forEach((p) => { p.hidden = mode !== 'both'; });
  }
}
function setLanguage(mode) {
  const before = { lang: shared.mode };
  shared.mode = ['en', 'yue', 'both'].includes(mode) ? mode : 'en';
  langStore.set('mode', shared.mode);
  recordChange(histStore, before, { lang: shared.mode });
  shared.emit();
  renderSettings();
}

// ------------------------------------------------------------------ narrator
const synth = typeof speechSynthesis !== 'undefined' ? speechSynthesis : null;
const narr = { blocks: [], i: 0, on: false, paused: false };
function voiceFor(u) {
  const v = pickVoice(synth.getVoices(), S.voice, effectiveMode() === 'yue');
  if (v) { u.voice = v; u.lang = v.lang; } else if (effectiveMode() === 'yue') u.lang = 'zh-HK';
  u.rate = clamp(S.rate, 0.5, 2, 1);
}
function speakOnce(text) { if (!synth || !text) return; const u = new SpeechSynthesisUtterance(text); voiceFor(u); synth.speak(u); }
function readable(from) {
  const host = $('article.doc') || $('main');
  const list = $$('h1, h2, h3, p, li, .lead', host).filter((el) => el.offsetParent !== null && !el.closest('[aria-hidden="true"], .js-only, .decor, nav, .toc') && el.textContent.trim());
  const blocks = list.filter((el) => !list.some((o) => o !== el && o.contains(el)));
  if (!from) return blocks;
  const i = blocks.findIndex((b) => b === from || b.contains(from) || (from.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING));
  return i < 0 ? blocks : blocks.slice(i);
}
function unmark() { $$('.reading').forEach((e) => e.classList.remove('reading')); }
function narrStop() {
  narr.on = false; narr.paused = false; synth?.cancel(); unmark();
  $('#narr').hidden = true;
  $$('[data-read-page]').forEach((b) => { b.setAttribute('aria-pressed', 'false'); b.querySelector('span').textContent = 'Read aloud'; });
  renderSettings();
}
function narrNext() {
  if (!narr.on) return;
  const b = narr.blocks[narr.i];
  if (!b) { narrStop(); return; }
  unmark();
  (b.closest('section') || b).classList.add('reading');
  const sec = b.closest('section')?.querySelector('h2')?.textContent.trim();
  $('#narr-t').textContent = `Reading${sec ? `: ${sec}` : ''} (${narr.i + 1} of ${narr.blocks.length})`;
  const u = new SpeechSynthesisUtterance(b.textContent.trim().replace(/\s+/g, ' '));
  voiceFor(u);
  u.onend = () => { narr.i += 1; narrNext(); };
  u.onerror = (e) => { if (e.error !== 'interrupted' && e.error !== 'canceled') { narrStop(); notify('warn', 'Narrator stopped', `This browser could not read aloud (${e.error || 'no voice'}).`); } };
  synth.speak(u);
}
function narrStart(from = null) {
  if (!synth) { notify('warn', 'Narrator is not available', 'This browser has no speech synthesis.'); return; }
  synth.cancel();
  narr.blocks = readable(from); narr.i = 0; narr.on = true; narr.paused = false;
  if (!narr.blocks.length) { notify('info', 'Nothing to read', 'This part of the page has no text to read.'); narr.on = false; return; }
  $('#narr').hidden = false; $('#narr').classList.remove('paused');
  $('#narr-pause').textContent = 'Pause';
  $$('[data-read-page]').forEach((b) => { b.setAttribute('aria-pressed', 'true'); b.querySelector('span').textContent = 'Stop reading'; });
  narrNext();
  renderSettings();
}
$('#narr-pause').onclick = () => {
  if (!synth) return;
  narr.paused = !narr.paused;
  if (narr.paused) synth.pause(); else synth.resume();
  $('#narr').classList.toggle('paused', narr.paused);
  $('#narr-pause').textContent = narr.paused ? 'Resume' : 'Pause';
};
$('#narr-stop').onclick = narrStop;

// ------------------------------------------------------------------ focus timer
let timer = createTimer({ focusMin: 25, breakMin: 5 });
let ticker = null; let lastTick = 0;
function timerTick() {
  const now = Date.now(); const r = tickTimer(timer, Math.max(0, (now - lastTick) / 1000)); lastTick = now; timer = r.state;
  if (r.finished === 'focus') notify('info', 'Focus time is over', `Take a ${timer.breakMin} minute break.`);
  if (r.finished === 'break') notify('info', 'Break is over', 'The next focus session has started.');
  paintTimer();
}
function setTimerRunning(on) { lastTick = Date.now(); timer = on ? startTimer(timer) : pauseTimer(timer); clearInterval(ticker); if (on) ticker = setInterval(timerTick, 1000); paintTimer(); }
function paintTimer() {
  const label = `${timer.phase === 'focus' ? 'Focus' : 'Break'} ${formatClock(timer.remaining)}`;
  $$('[data-timer-clock]').forEach((c) => { c.textContent = label; });
  $$('[data-timer-btn]').forEach((b) => { b.textContent = timer.running ? 'Pause' : 'Start'; });
  let chip = $('#pomo-chip');
  if (timer.running && !chip) { chip = document.createElement('button'); chip.type = 'button'; chip.id = 'pomo-chip'; chip.className = 'pomo-chip'; chip.onclick = () => setTimerRunning(!timer.running); $('.tools')?.prepend(chip); }
  if (chip) { chip.hidden = !timer.running && timer.remaining === timer.focusMin * 60; chip.textContent = label; chip.setAttribute('aria-label', `${label} left, ${timer.running ? 'running' : 'paused'}. Press to ${timer.running ? 'pause' : 'start'}.`); }
}

// ------------------------------------------------------------------ locks, appearance editor
const locks = createLocks(makeCtx('locks'));
locks.init();
const lookCtx = makeCtx('look');
appearanceEditor.init(lookCtx).catch(() => {});
const lookCommands = appearanceEditor.commands(lookCtx);

// ------------------------------------------------------------------ jump and highlight
function highlight(el) {
  if (!el) return;
  el.classList.remove('highlight'); void el.offsetWidth; el.classList.add('highlight');
  clearTimeout(el._hl); el._hl = setTimeout(() => el.classList.remove('highlight'), 3600);
}
function jumpTo(id) {
  const el = document.getElementById(id);
  if (!el) return false;
  if (el.hidden || el.closest('[hidden]')) { $$('[data-filter] input').forEach((i) => { i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); }); }
  const target = el;
  target.scrollIntoView({ block: 'start', behavior: motionOn() ? 'smooth' : 'auto' });
  if (!target.hasAttribute('tabindex') && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) target.setAttribute('tabindex', '-1');
  target.focus({ preventScroll: true });
  highlight(target);
  history.replaceState(null, '', `#${id}`);
  return true;
}
function go(href) {
  const [file, hash] = href.split('#');
  if ((!file || file === PAGE_FILE) && hash) { jumpTo(hash); return; }
  if (hash) sessionStorage.setItem(`${PREFIX}jump`, hash);
  location.href = href;
}
function arrivalJump() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (!h) return;
  if (h.startsWith('where=')) {
    const w = parseWhere(location.hash);
    const a = w?.anchor?.type === 'id' ? document.getElementById(w.anchor.value) : null;
    if (a) { const el = walkPath(a, w.path); el.scrollIntoView({ block: 'center' }); highlight(el); }
    return;
  }
  const flag = sessionStorage.getItem(`${PREFIX}jump`);
  sessionStorage.removeItem(`${PREFIX}jump`);
  if (flag === h) requestAnimationFrame(() => jumpTo(h));
}

// ------------------------------------------------------------------ small anchored pops (language, new tab catalogue)
let pop = null;
function closePop({ restore = true } = {}) {
  if (!pop) return;
  const { el, anchor } = pop; pop = null;
  el.remove(); anchor?.setAttribute('aria-expanded', 'false');
  if (restore && anchor && document.contains(anchor)) anchor.focus();
}
function openPop(anchor, label, html, bind) {
  if (pop && pop.anchor === anchor) { closePop(); return; }
  closePop({ restore: false });
  const el = document.createElement('div');
  el.className = 'pop'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', label);
  el.innerHTML = html;
  document.body.appendChild(el);
  if (innerWidth > 560) {
    const r = anchor.getBoundingClientRect();
    el.style.top = `${Math.round(r.bottom + 8)}px`;
    el.style.left = `${Math.round(Math.max(8, Math.min(r.right - el.offsetWidth, innerWidth - el.offsetWidth - 8)))}px`;
    el.style.right = 'auto';
  }
  anchor.setAttribute('aria-expanded', 'true');
  pop = { el, anchor };
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePop(); } });
  bind?.(el);
  (el.querySelector('[aria-checked="true"], button, input, a') || el).focus();
}
document.addEventListener('mousedown', (e) => { if (pop && !pop.el.contains(e.target) && !pop.anchor.contains(e.target)) closePop({ restore: false }); });
const title = (t) => (S.emoji && !S.school ? withEmoji(t) : t);
function openLanguage(anchor = $('#btn-lang')) {
  const modes = [['en', 'English', 'Plain English wording'], ['yue', 'Cantonese', 'Playful Hong Kong Cantonese'], ['both', 'Bilingual', 'Both, side by side']];
  const html = `<h2>${esc(title('Language'))}</h2><div role="radiogroup" aria-label="Language" class="plist2">${modes.map(([v, l, d]) => `<button type="button" class="pitem" role="radio" aria-checked="${shared.mode === v}" data-lang="${v}"><span><span class="pt">${l}</span><span class="ps">${d}</span></span>${shared.mode === v ? IC(ICON.check) : ''}</button>`).join('')}</div>
    <p class="note">${shared.school ? 'School mode keeps the site in English.' : 'The change applies at once. Commands, file names and code stay as they are.'}</p>`;
  openPop(anchor, 'Language', html, (el) => {
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-lang]'); if (b) { setLanguage(b.dataset.lang); closePop(); } });
    radioKeys(el.querySelector('[role="radiogroup"]'));
  });
}
function radioKeys(group) {
  group?.addEventListener('keydown', (e) => {
    if (!/^Arrow(Up|Down|Left|Right)$/.test(e.key)) return;
    const items = [...group.querySelectorAll('[role="radio"]')]; const i = items.indexOf(document.activeElement); if (i < 0) return;
    e.preventDefault(); items[(i + (/Down|Right/.test(e.key) ? 1 : items.length - 1)) % items.length].focus();
  });
}

// ------------------------------------------------------------------ page tabs (every page open by default; closed tabs stay closed)
const TAB_IDS = PAGES.map((p) => p.id);
let tabs = TS.loadState(siteStorage, TAB_IDS);
if (!TS.isOpen(tabs, PAGE)) tabs = TS.openTab(tabs, PAGE); // visiting a page opens its tab, like a browser
const saveTabs = () => siteStorage.setItem(TS.TABS_KEY, TS.serialize(tabs));
saveTabs();
function paintTabs() {
  const list = $('.ptabs');
  for (const id of tabs.order) { const w = list?.querySelector(`[data-tab="${id}"]`); if (w) { list.appendChild(w); w.hidden = !TS.isOpen(tabs, id); } }
  const n = TS.closedTabs(tabs).length;
  $('#btn-newtab')?.setAttribute('aria-label', n ? `New tab catalogue, ${n} closed` : 'New tab catalogue');
}
function closeTabId(id) {
  if (!TS.canClose(tabs, id)) return;
  const open = TS.openTabs(tabs); const i = open.indexOf(id);
  tabs = TS.closeTab(tabs, id); saveTabs(); paintTabs();
  announce(`Closed tab ${PAGES.find((p) => p.id === id)?.label}`);
  if (id === PAGE) { const next = open[i + 1] || open[i - 1] || 'home'; location.href = PAGES.find((p) => p.id === next).file; return; }
  const nextBtn = $(`[data-tab="${open[i + 1] || open[i - 1]}"] .ptab`); nextBtn?.focus();
}
$('.ptabs')?.addEventListener('click', (e) => { const x = e.target.closest('[data-close-tab]'); if (x) { e.preventDefault(); closeTabId(x.dataset.closeTab); } });
$('.ptabs')?.addEventListener('auxclick', (e) => { const w = e.target.closest('[data-tab]'); if (e.button === 1 && w && w.dataset.tab !== 'home') { e.preventDefault(); closeTabId(w.dataset.tab); } });
function openCatalogue(anchor = $('#btn-newtab')) {
  const closed = TS.closedTabs(tabs).map((id) => PAGES.find((p) => p.id === id));
  const html = `<div class="pophead"><h2>${esc(title('New tab catalogue'))}</h2><button type="button" class="small" id="nt-all"${closed.length ? '' : ' disabled'}>Open every tab</button></div>
    ${closed.length ? `<div role="list" aria-label="Closed pages" class="plist2">${closed.map((p) => `<div role="listitem" class="pitem"><span><span class="pt">${esc(p.label)}</span><span class="ps">Closed</span></span><button type="button" class="small" data-reopen="${p.id}" aria-label="Reopen ${esc(p.label)}">Reopen</button></div>`).join('')}</div>`
    : '<div class="empty" role="status"><b>Every tab is open</b><span>Close a tab with its × and it waits here until you reopen it.</span></div>'}
    <p class="note">Ctrl+T and Ctrl+W belong to your browser, so the site does not use them. Your browser's own new tab and close tab work as usual.</p>`;
  openPop(anchor, 'New tab catalogue', html, (el) => {
    el.addEventListener('click', (e) => {
      const r = e.target.closest('[data-reopen]');
      if (r) { tabs = TS.openTab(tabs, r.dataset.reopen); saveTabs(); paintTabs(); closePop({ restore: false }); openCatalogue(anchor); return; }
      if (e.target.closest('#nt-all')) { tabs = TS.openEvery(tabs); saveTabs(); paintTabs(); announce('Every tab is open'); closePop({ restore: false }); openCatalogue(anchor); }
    });
  });
}

// ------------------------------------------------------------------ command palette (Ctrl+Shift+F)
const live = (label, text, change, extra = {}) => ({ id: `live-${label}`, kind: 'live', label, path: 'Setting, changes in place', live: { text, change, ...extra }, boost: 2 });
const cap = (s) => s[0].toUpperCase() + s.slice(1);
function settingRow(label, group, hay = '') { return { id: `set-${label}`, kind: 'setting', label, path: `Settings · ${group}`, hay, run: () => openSettings(group.toLowerCase().replace(/[^a-z]+/g, '-'), label) }; }
function paletteEntries() {
  const pages = INDEX.map((e) => ({ id: e.href, kind: e.kind === 'page' ? 'page' : e.kind, label: e.label, path: e.path, hay: e.hay, run: () => go(e.href), boost: e.kind === 'page' ? 1 : 0 }));
  const lives = [
    live('Theme', () => cap(S.theme), () => setSettings({ theme: { dark: 'light', light: 'system', system: 'dark' }[S.theme] })),
    live('Motion', () => (motionOn() ? 'On' : 'Off'), () => setSettings({ motion: motionOn() ? 'off' : 'on' }), { toggle: true, on: () => motionOn() }),
    live('Language', () => ({ en: 'English', yue: 'Cantonese', both: 'Bilingual' })[shared.mode], () => setLanguage({ en: 'yue', yue: 'both', both: 'en' }[shared.mode])),
    live('High contrast', () => (S.highContrast ? 'On' : 'Off'), () => setSettings({ highContrast: !S.highContrast }), { toggle: true, on: () => !!S.highContrast }),
    live('Larger touch targets', () => (S.largeTargets ? 'On' : 'Off'), () => setSettings({ largeTargets: !S.largeTargets }), { toggle: true, on: () => !!S.largeTargets }),
    live('Text size', () => `${clampText(S.textSize)}%`, () => setSettings({ textSize: nextTextSize(S.textSize) })),
    live('Fun level', () => FUN[S.fun], () => setSettings({ fun: (S.fun + 1) % 4 })),
    live('Focus', () => (S.focus ? 'On' : 'Off'), () => setSettings({ focus: !S.focus }), { toggle: true, on: () => !!S.focus }),
    live('Calm', () => (S.calm ? 'On' : 'Off'), () => setSettings({ calm: !S.calm }), { toggle: true, on: () => !!S.calm }),
    live('Dim sum surprise', () => (S.dimsum ? 'On' : 'Off'), () => setSettings({ dimsum: !S.dimsum }), { toggle: true, on: () => !!S.dimsum }),
    live('Lock mode', () => (locks.mode ? 'On' : 'Off'), () => { locks.setMode(!locks.mode); renderSettings(); }, { toggle: true, on: () => locks.mode }),
  ];
  const sets = [['Accent colour', 'Appearance'], ['Corner radius', 'Appearance'], ['Density', 'Appearance'], ['Logo', 'Appearance'], ['Edit single elements', 'Appearance'],
    ['Emoji in dialog titles', 'Fun level'], ['School mode', 'School mode'], ['Focus timer', 'Focus modes'], ['Read notifications aloud', 'Narrator'], ['Voice and speed', 'Narrator'],
    ['Scheduled settings', 'Scheduled settings'], ['Version history', 'Version history'], ['Export and import', 'Export and import'], ['Clear all locks', 'Locks']].map(([l, g]) => settingRow(l, g));
  const cmds = [
    ['Open settings', () => openSettings()], ['Open the accessibility menu', () => a11y.open()], ['Open notifications', () => notifier.openDrawer()],
    ['Open the new tab catalogue', () => openCatalogue()], ['Open every tab', () => { tabs = TS.openEvery(tabs); saveTabs(); paintTabs(); }],
    ['Read this page aloud', () => narrStart()], ['Print / PDF edition', () => printEdition()], ['Show a dim sum surprise', () => dimSum(true)],
    ['Copy a link to this page', () => copyLink(location.href.split('#')[0])], ['Export settings', () => exportSettings()],
  ].map(([l, run]) => ({ id: `cmd-${l}`, kind: 'command', label: l, run }));
  return [...pages, ...lives, ...sets, ...cmds];
}
const palette = createPalette({ $, getEntries: paletteEntries, attachRegexBuilder });

// ------------------------------------------------------------------ accessibility menu (Alt+Shift+A)
const a11y = createA11yMenu({ $, get: () => ({ textSize: S.textSize, highContrast: S.highContrast, largeTargets: S.largeTargets, motion: S.motion }), set: (p) => setSettings(p), preview: (p) => apply(p) });

// ------------------------------------------------------------------ context menu on every element
const menu = createMenu({ $ });
let ctxKeys = null;
function sectionOf(el) { return el.closest('section[id], aside[id], li[id], article[id], .tool[id], [data-cl-entry]') || null; }
function lockable(el) { return el.closest('button[id], [role=switch][id], input[type=checkbox][id]'); }
function openContextMenu(el, x, y) {
  const sec = sectionOf(el);
  const base = location.href.split('#')[0];
  const link = sec?.id ? `${base}#${sec.id}` : base;
  const a = el.closest('a[href]');
  const ctl = lockable(el);
  const locked = ctl && locks.locks.includes(ctl.id);
  const items = [
    { k: 'c', label: sec?.id ? 'Copy link to section' : 'Copy link to this page', icon: ICON.link, keys: 'C', keyspec: 'C', run: () => copyLink(link) },
    { k: 't', label: a ? 'Open link in new tab' : 'Open in new tab', icon: ICON.tab, keys: 'T', keyspec: 'T', run: () => window.open(a ? a.href : link, '_blank', 'noopener') },
    { k: 'r', label: 'Read aloud from here', icon: ICON.speak, keys: 'R', keyspec: 'R', run: () => narrStart(el) },
    { k: 'e', label: 'Explain this', icon: ICON.info, keys: 'E', keyspec: 'E', run: () => explain(el) },
    null,
    { k: 'k', label: ctl ? (locked ? 'Unlock this control' : 'Lock this control') : 'Lock this control (buttons and switches only)', icon: ICON.lock, keys: 'K', keyspec: 'K', disabled: !ctl, run: () => ctl && locks.toggle(ctl.id) },
    { label: 'Print / PDF edition', icon: ICON.print, keys: 'Ctrl+P', keyspec: 'Ctrl+P', run: () => printEdition() },
    { label: 'Search everything', icon: ICON.search, keys: 'Ctrl+Shift+F', keyspec: 'Ctrl+Shift+F', run: () => palette.open() },
  ];
  ctxKeys = Object.fromEntries(items.filter((i) => i && i.k && !i.disabled).map((i) => [i.k, i.run]));
  const name = (sec?.querySelector('h2, h3')?.textContent || el.getAttribute?.('aria-label') || textFor(el).slice(0, 40) || 'this page').trim();
  menu.open(x, y, items.map((i) => i && { label: i.label, icon: i.icon, keys: i.keys, keyspec: i.keyspec, disabled: i.disabled, run: i.run }), { label: `Context menu: ${name}`, returnTo: el.closest('a, button, input, [tabindex]') || el });
  setTimeout(() => $('#menu [role="menuitem"]')?.focus(), 0);
}
// Accelerator keys work while the menu is open (the filter field still takes any other letter).
addEventListener('keydown', (e) => {
  if (!ctxKeys || $('#menu').hidden || !$('#menu').contains(document.activeElement) || document.activeElement.id === 'menu-q' || e.ctrlKey || e.altKey || e.metaKey) return;
  const run = ctxKeys[e.key.toLowerCase()];
  if (!run) return;
  e.preventDefault(); e.stopImmediatePropagation();
  menu.close({ restore: true }); run();
}, true);
document.addEventListener('contextmenu', (e) => {
  const t = e.target;
  if (t.closest('input, textarea, select, [contenteditable], .scrim, .pop, .menu, .popover, .drawer, .a11y-panel, dialog')) return; // fields keep the browser's own menu
  e.preventDefault();
  openContextMenu(t, e.clientX, e.clientY);
});
function explain(el) {
  const sec = sectionOf(el);
  const head = sec?.querySelector('h2, h3')?.textContent.trim();
  const info = el.closest('[data-info]');
  const what = el.closest('a[href]') ? `A link to ${el.closest('a[href]').getAttribute('href')}.`
    : el.closest('button') ? `A button: ${(el.closest('button').getAttribute('aria-label') || el.closest('button').textContent).trim()}.`
      : el.closest('h1, h2, h3') ? 'A heading.' : 'Text on this page.';
  const sections = info ? [{ h: 'What it is', text: info.dataset.info }] : [{ h: 'What this is', text: what }, { h: 'Where', text: head ? `In the section "${head}" of ${document.title}.` : document.title }];
  const excerpt = textFor(el).replace(/\s+/g, ' ').slice(0, 200);
  if (!info && excerpt) sections.push({ h: 'It says', text: excerpt + (excerpt.length >= 200 ? '…' : '') });
  openPopover(el.closest('a, button, h1, h2, h3, p, li, section') || el, { title: info?.dataset.infoTitle || head || 'This part of the page', sections, foot: 'Explanations are written from the page itself.' });
}
// Info buttons beside controls open a real popover; the title attribute is only the no-script fallback.
document.addEventListener('click', (e) => {
  const b = e.target.closest('.info[data-info]');
  if (!b) return;
  e.preventDefault();
  if (popoverOpen()) { closePopover({ restore: false }); if (b.getAttribute('aria-expanded') === 'true') { b.setAttribute('aria-expanded', 'false'); return; } }
  openPopover(b, { title: b.dataset.infoTitle, sections: [{ h: 'What it is', text: b.dataset.info }], foot: 'Material qBittorrent website' });
});
const stripTitles = (r = document) => $$('.info[data-info][title]', r).forEach((b) => { b.removeAttribute('title'); b.setAttribute('aria-expanded', 'false'); });

// ------------------------------------------------------------------ copy, print, export
function announce(text) { const l = $('#site-live'); if (l) { l.textContent = ''; setTimeout(() => { l.textContent = text; }, 30); } }
async function copyLink(url) {
  try { await navigator.clipboard.writeText(url); notify('ok', 'Link copied', url); }
  catch { notify('warn', 'Copy failed', 'The clipboard is not available here. The link is in the address bar.'); }
}
function printEdition() {
  const closed = $$('details:not([open])');
  closed.forEach((d) => { d.open = true; });
  addEventListener('afterprint', () => closed.forEach((d) => { d.open = false; }), { once: true });
  window.print();
}
function download(name, text, type = 'application/json') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function exportSettings() {
  const values = {};
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(PREFIX) && k !== `${PREFIX}release`) values[k] = localStorage.getItem(k); } } catch { /* storage off */ }
  download('material-qbittorrent-site-settings.json', `${JSON.stringify({ format: 'mqb-site-settings', version: 1, exportedAt: new Date().toISOString(), values }, null, 2)}\n`);
  notify('ok', 'Settings exported', 'material-qbittorrent-site-settings.json');
}
async function importSettings(file) {
  if (!file) return;
  if (file.size > 1024 * 1024) { notify('bad', 'Import failed', 'That file is larger than 1 MB.'); return; }
  let doc;
  try { doc = JSON.parse(await file.text()); } catch { notify('bad', 'Import failed', 'That file is not JSON.'); return; }
  if (!doc || doc.format !== 'mqb-site-settings' || typeof doc.values !== 'object') { notify('bad', 'Import failed', 'That is not a Material qBittorrent site settings file.'); return; }
  const entries = Object.entries(doc.values).filter(([k, v]) => k.startsWith(PREFIX) && typeof v === 'string');
  try { entries.forEach(([k, v]) => localStorage.setItem(k, v)); } catch { notify('bad', 'Import failed', 'This browser would not store the settings.'); return; }
  notify('ok', 'Settings restored', `${entries.length} saved values imported. The page reloads to use them.`);
  setTimeout(() => location.reload(), 900);
}

// ------------------------------------------------------------------ dim sum surprise
const dsStore = makeStore('dimsum');
function dimSum(force = false) {
  if (shared.school) { if (force) notify('info', 'Not in School mode', 'Dim sum surprises are off while School mode is on.'); return; }
  const today = new Date().toISOString().slice(0, 10);
  if (!force && (!S.dimsum || !shouldShow(S.dimsumFreq, dsStore.get('last', ''), today))) return;
  dsStore.set('last', today);
  const d = pickDish(Math.random, dsStore.get('prev', null)); dsStore.set('prev', d.en);
  notify('info', 'Dim sum surprise', `${d.en} (${d.yue}): ${d.desc}`);
}

// ------------------------------------------------------------------ scheduled settings (theme and motion only on the site)
const schStore = makeStore('schedule');
const FLAT = { 'appearance.theme': 'theme', 'appearance.motion': 'motion' };
function scheduleTick() {
  const rules = schStore.get('rules', []);
  const desired = desiredPatch(rules);
  const current = { 'appearance.theme': S.theme, 'appearance.motion': S.motion };
  const plan = planChanges({ desired, saved: schStore.get('saved', {}), applied: schStore.get('applied', {}), current });
  const patch = {};
  for (const [k, v] of Object.entries({ ...plan.apply, ...plan.restore })) if (FLAT[k] && v !== undefined) patch[FLAT[k]] = v;
  schStore.set('saved', plan.saved); schStore.set('applied', plan.applied);
  if (Object.keys(patch).length) setSettings(patch);
  return Object.keys(patch).length;
}

// ------------------------------------------------------------------ settings drawer
const schoolStore = makeStore('school');
let drawer = null; let drawerOpener = null; let sq = ''; const sfilters = { changed: false, locked: false, scheduled: false };
const sw = (id, on, labelId) => `<button type="button" class="switch" role="switch" id="${id}" aria-checked="${!!on}" aria-labelledby="${labelId}"></button>`;
const seg = (key, opts, labelId) => `<span class="seg" role="radiogroup" aria-labelledby="${labelId}">${opts.map(([v, l]) => `<button type="button" role="radio" id="s-${key}-${v}" data-set="${key}" data-v="${v}" aria-checked="${String(S[key]) === String(v)}">${l}</button>`).join('')}</span>`;
const infoB = (t, x) => `<button type="button" class="info" data-info-title="${esc(t)}" data-info="${esc(x)}" aria-label="About: ${esc(t)}">${IC(ICON.info, 16)}</button>`;
const row = (key, label, sub, ctl, info = '') => `<div class="set" data-key="${key}"><span class="l" id="l-${key}">${label}${sub ? `<small>${sub}</small>` : ''}</span>${info}${ctl}</div>`;
const grp = (id, name, icon, tint, desc, body) => `<section class="grp" id="set-${id}" aria-labelledby="h-${id}" data-group="${name}"><h3 id="h-${id}"><i style="background:${tint}">${IC(icon, 18)}</i>${name}</h3><p class="desc">${desc}</p>${body}</section>`;
const GROUPS = [['appearance', 'Appearance'], ['accessibility', 'Accessibility'], ['language', 'Language'], ['fun-level', 'Fun level'], ['school-mode', 'School mode'], ['focus-modes', 'Focus modes'],
  ['narrator', 'Narrator'], ['dim-sum-surprise', 'Dim sum surprise'], ['scheduled-settings', 'Scheduled settings'], ['version-history', 'Version history'], ['export-and-import', 'Export and import'], ['locks', 'Locks']];
function settingsBody() {
  const voices = synth ? synth.getVoices() : [];
  const rules = schStore.get('rules', []);
  const hist = histStore.get('entries', []).slice(-20).reverse();
  const pinSet = !!schoolStore.get('hash', '');
  const fmt = (v) => (v === undefined || v === null || v === '' ? 'default' : typeof v === 'boolean' ? (v ? 'on' : 'off') : String(v).startsWith('data:') ? 'your image' : String(v));
  return [
    grp('appearance', 'Appearance', ICON.look, '#7C5CFF', 'Theme, colour, corners and the logo. Changes show at once.',
      row('theme', 'Theme', '', seg('theme', [['dark', 'Dark'], ['light', 'Light'], ['system', 'System']], 'l-theme'), infoB('Theme', 'System follows your device setting.'))
      + row('accent', 'Accent colour', 'Text on the accent picks white or near-black, whichever has more contrast.', `<span class="sws" role="radiogroup" aria-labelledby="l-accent">${SWATCHES.map(([h, n]) => `<button type="button" role="radio" id="s-accent-${h.slice(1)}" data-set="accent" data-v="${h}" aria-checked="${S.accent.toLowerCase() === h.toLowerCase()}" aria-label="${n}" style="background:${h}"></button>`).join('')}<input type="color" id="s-accent-custom" value="${esc(S.accent)}" aria-label="Your own accent colour"></span>`)
      + row('radius', 'Corner radius', `${S.radius} px`, `<input type="range" id="s-radius" min="0" max="36" step="2" value="${S.radius}" aria-labelledby="l-radius" aria-valuetext="${S.radius} pixels">`)
      + row('density', 'Density', 'Space between cards.', seg('density', [['compact', 'Compact'], ['comfortable', 'Comfortable'], ['spacious', 'Spacious']], 'l-density'))
      + row('logo', 'Logo', 'A built-in logo or your own square image in the title bar.', `<span class="logos" role="radiogroup" aria-labelledby="l-logo"><button type="button" role="radio" id="s-logo-default" data-set="logo" data-v="" aria-checked="${!S.logo}" aria-label="Site logo"><img src="icon.png" alt=""></button>${PRESET_LOGOS.map((p) => `<button type="button" role="radio" id="s-logo-${p.id}" data-set="logo" data-v="${p.id}" aria-checked="${S.logo === p.id}" aria-label="${esc(p.label)}"><img src="${esc(p.dataUrl)}" alt=""></button>`).join('')}<label class="small" style="cursor:pointer">Your own image<input type="file" id="s-logo-file" accept="image/png,image/jpeg,image/webp,image/gif" class="sr"></label></span>`)
      + row('elements', 'Edit single elements', 'Click any element on the page to change its colours and corners. Press Escape to stop.', '<button type="button" class="small" id="s-look-pick">Open the appearance editor</button><button type="button" class="small" id="s-look-reset">Reset element edits</button>')),
    grp('accessibility', 'Accessibility', ICON.a11y, '#2FD38F', 'The same choices as the accessibility menu (Alt+Shift+A).',
      row('textSize', 'Text size', `${clampText(S.textSize)}%`, `<input type="range" id="s-textSize" min="85" max="200" step="5" value="${clampText(S.textSize)}" aria-labelledby="l-textSize" aria-valuetext="${clampText(S.textSize)} percent">`)
      + row('highContrast', 'High contrast', '', sw('s-highContrast', S.highContrast, 'l-highContrast'))
      + row('largeTargets', 'Larger touch targets', '', sw('s-largeTargets', S.largeTargets, 'l-largeTargets'))
      + row('motion', 'Motion', 'System follows your device. Calm and School mode also turn motion off.', seg('motion', [['system', 'System'], ['on', 'On'], ['off', 'Off']], 'l-motion'))),
    grp('language', 'Language', ICON.lang, '#FF8A3D', shared.school ? 'School mode keeps the site in English.' : 'English, playful Cantonese, or both together.',
      `<div class="set" data-key="lang"><span class="l" id="l-lang">Language</span><span class="seg" role="radiogroup" aria-labelledby="l-lang">${[['en', 'English'], ['yue', 'Cantonese'], ['both', 'Bilingual']].map(([v, l]) => `<button type="button" role="radio" id="s-lang-${v}" data-lang="${v}" aria-checked="${shared.mode === v}"${shared.school ? ' disabled' : ''}>${l}</button>`).join('')}</span></div>`),
    grp('fun-level', 'Fun level', ICON.fun, '#FF5470', 'Friendlier wording in notifications, and emoji on dialog titles.',
      row('fun', 'Fun level', FUN[S.fun], `<input type="range" id="s-fun" min="0" max="3" step="1" value="${S.fun}" aria-labelledby="l-fun" aria-valuetext="${FUN[S.fun]}">`)
      + row('emoji', 'Show emojis in dialog titles', '', sw('s-emoji', S.emoji, 'l-emoji'))),
    grp('school-mode', 'School mode', ICON.school, '#3D7BFF', 'A calm, simple, high-contrast look with bigger text, English only, no VPN wording and no playful extras. It can be locked with a 4-digit PIN.',
      row('school', 'School mode', S.school && pinSet ? 'Locked with a PIN: enter it to turn School mode off.' : '', sw('s-school', S.school, 'l-school'))
      + `<div class="set" data-key="pin"><span class="l" id="l-pin">PIN<small>${pinSet ? 'A PIN is set. The PIN is a convenience, not security: clearing this site\'s data removes it.' : 'No PIN. Anyone can turn School mode off.'}</small></span><input type="password" inputmode="numeric" maxlength="4" id="s-pin" aria-labelledby="l-pin" placeholder="4 digits" autocomplete="off"><button type="button" class="small" id="s-pin-go">${S.school && pinSet ? 'Turn off with PIN' : pinSet ? 'Change PIN' : 'Set PIN'}</button>${pinSet && !S.school ? '<button type="button" class="small" id="s-pin-clear">Remove PIN</button>' : ''}</div><p class="desc" role="status" id="s-pin-msg"></p>`),
    grp('focus-modes', 'Focus modes', ICON.focus, '#00B3A4', 'Focus, Calm and a focus timer. Each one is separate and off by default.',
      row('focus', 'Focus', 'Hides the marquee, the gallery and the decorative pictures while you read.', sw('s-focus', S.focus, 'l-focus'))
      + row('calm', 'Calm', 'Reduces colour and turns animations off.', sw('s-calm', S.calm, 'l-calm'))
      + `<div class="timer" data-key="timer"><span class="clock" role="timer" aria-label="Focus timer" data-timer-clock>Focus ${formatClock(timer.remaining)}</span><span class="grow muted small-t">Focus ${timer.focusMin} min · Break ${timer.breakMin} min</span><button type="button" class="small on" id="s-timer" data-timer-btn>${timer.running ? 'Pause' : 'Start'}</button><button type="button" class="small" id="s-timer-reset">Reset</button></div>`),
    grp('narrator', 'Narrator', ICON.speak, '#2FD38F', synth ? 'Reads the page or notifications aloud with your browser voice. Off until you turn it on.' : 'This browser has no speech synthesis, so the narrator is not available here.',
      row('read', 'Read this page aloud', 'Starts at the top, or at the place you right-clicked.', `<button type="button" class="small on" id="s-read"${synth ? '' : ' disabled'}>${narr.on ? 'Stop reading' : 'Read aloud'}</button>`)
      + row('narrateNotify', 'Read notifications aloud', '', sw('s-narrateNotify', S.narrateNotify, 'l-narrateNotify'))
      + row('voice', 'Voice', voices.length ? '' : 'Your browser has not listed any voices yet; the default voice is used.', `<select id="s-voice" aria-labelledby="l-voice"><option value="">Browser default</option>${voices.map((v) => `<option value="${esc(v.voiceURI)}"${v.voiceURI === S.voice ? ' selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('')}</select>`)
      + row('rate', 'Speed', `${(+S.rate).toFixed(1)}x`, `<input type="range" id="s-rate" min="0.5" max="2" step="0.1" value="${S.rate}" aria-labelledby="l-rate" aria-valuetext="${(+S.rate).toFixed(1)} times">`)),
    grp('dim-sum-surprise', 'Dim sum surprise', ICON.fun, '#FF8A3D', 'Now and then, a dim sum dish pops up as a notification with a short description. Off in School mode.',
      row('dimsum', 'Dim sum surprise', '', sw('s-dimsum', S.dimsum, 'l-dimsum'))
      + row('dimsumFreq', 'How often', '', seg('dimsumFreq', [['launch', 'Every visit'], ['daily', 'Once a day']], 'l-dimsumFreq') + '<button type="button" class="small" id="s-dimsum-now">Show one now</button>')),
    grp('scheduled-settings', 'Scheduled settings', ICON.sched, '#A3A7B7', 'Change the theme or motion on a schedule. When the window ends, the earlier value comes back. The site has no sounds, so only theme and motion can be scheduled.',
      (rules.length ? rules.map((r, i) => `<div class="sched" data-key="schedule"><span>${esc(describeRule(r))}</span><span class="btnrow">${sw(`s-rule-${i}`, r.enabled !== false, `s-rule-l-${i}`)}<span class="sr" id="s-rule-l-${i}">Use schedule ${i + 1}</span><button type="button" class="small" data-rule-del="${i}" aria-label="Remove schedule ${i + 1}">Remove</button></span></div>`).join('')
        : '<div class="empty"><b>No schedules yet</b><span>Add one below, for example the light theme from 08:00 to 18:00.</span></div>')
      + `<div class="set" data-key="schedule-add"><label class="l" for="s-rule-what">Add a schedule</label><select id="s-rule-what"><option value="appearance.theme=light">Theme: light</option><option value="appearance.theme=dark">Theme: dark</option><option value="appearance.motion=off">Motion: off</option><option value="appearance.motion=on">Motion: on</option></select>
        <input type="time" id="s-rule-from" value="08:00" aria-label="From"><input type="time" id="s-rule-to" value="18:00" aria-label="To"><button type="button" class="small" id="s-rule-add">Add a schedule</button><button type="button" class="small" id="s-rule-run">Run scheduled settings now</button></div>`),
    grp('version-history', 'Version history', ICON.hist, '#7C5CFF', 'Every settings change, with a Restore button. Kept in this browser only.',
      hist.length ? hist.map((h, i) => Object.entries(h.changes).map(([k, [from, to]]) => `<div class="hist" data-key="history"><span><b>${esc(LABELS[k] || k)}</b> <code>${esc(fmt(from))}</code> to <code>${esc(fmt(to))}</code></span><button type="button" class="small" data-restore="${esc(k)}" data-from="${esc(JSON.stringify(from ?? null))}" aria-label="Restore ${esc(LABELS[k] || k)} to ${esc(fmt(from))}">Restore</button><span class="when">${esc(new Date(h.at).toLocaleString())}</span></div>`).join('')).join('')
        : '<div class="empty"><b>No changes yet</b><span>Change a setting and it shows up here with a Restore button.</span></div>'),
    grp('export-and-import', 'Export and import', ICON.box, '#00B3A4', 'Settings stay in this browser. Move them to another browser with a file.',
      `<div class="btnrow" data-key="backup"><button type="button" class="small" id="s-export">${IC(ICON.down, 14)}Export settings</button><label class="small" style="cursor:pointer">${IC(ICON.up, 14)}Import settings<input type="file" id="s-import" accept="application/json,.json" class="sr"></label></div>`),
    grp('locks', 'Locks', ICON.lock, '#FF8A3D', 'Lock buttons and switches so they cannot be changed by accident. Just for convenience, not security.',
      row('lockMode', 'Lock mode', 'A small lock appears beside every button and switch.', sw('s-lockMode', locks.mode, 'l-lockMode'))
      + `<div class="set" data-key="locks"><span class="l">${locks.locks.length ? `${locks.locks.length} locked control${locks.locks.length === 1 ? '' : 's'}` : 'Nothing is locked'}</span><button type="button" class="danger" id="s-clear-locks">Clear all locks</button></div>`
      + `<div class="recover" role="note">${IC(ICON.info, 18)}<span><b>Locked out?</b> Use Clear all locks and type <b>clear locks</b>, or clear this site's data in your browser settings. Locks are a convenience, not security.</span></div>`),
  ].join('');
}
function openSettings(groupId = '', rowLabel = '') {
  if (drawer) { if (groupId) scrollToGroup(groupId, rowLabel); return; }
  drawerOpener = document.activeElement;
  closePop({ restore: false });
  const scrim = document.createElement('div');
  scrim.className = 'scrim sdrawer-scrim';
  scrim.innerHTML = `<div class="sdrawer" role="dialog" aria-modal="true" aria-labelledby="set-h">
    <nav class="rail" aria-label="Settings sections">${GROUPS.map(([id, n]) => `<a href="#set-${id}" data-rail="${id}">${n}</a>`).join('')}</nav>
    <div class="dmain"><div class="dhead"><div class="dheadrow"><h2 id="set-h">${esc(title('Site settings'))}</h2><button type="button" class="icon-btn" id="s-close" aria-label="Close settings">${IC(ICON.x, 20)}</button></div>
      <div class="sfield">${IC(ICON.search, 18)}<label class="sr" for="s-q">Search settings</label><input id="s-q" type="search" placeholder="Search settings" autocomplete="off" spellcheck="false" value="${esc(sq)}"></div>
      <div class="sfilters" data-collapsible="set-filters" data-collapsed-default="true"><h2>Filters</h2><div role="group" aria-label="Show only">${[['changed', 'Changed from default'], ['locked', 'Locked'], ['scheduled', 'Scheduled']].map(([k, l]) => `<button type="button" class="small" id="s-f-${k}" data-sfilter="${k}" aria-pressed="${sfilters[k]}">${l}</button>`).join('')}</div></div>
      <p class="sr" role="status" id="s-count"></p></div>
      <div class="dscroll" id="s-body"></div>
      <div class="dfoot"><span class="dot ok" aria-hidden="true"></span><span class="grow" role="status" id="s-saved">Saved in this browser</span><button type="button" class="small" id="s-reset">Reset all</button></div></div></div>`;
  document.body.appendChild(scrim);
  drawer = scrim;
  $('#btn-settings').setAttribute('aria-expanded', 'true');
  trapFocus(scrim);
  attachRegexBuilder($('#s-q', scrim), { sample: () => $$('.set .l, .grp h3', scrim).map((e) => e.textContent), onApply: (p) => { $('#s-q', scrim).value = `/${p}/`; sq = `/${p}/`; filterSettings(); } });
  setupCollapsibles({ root: scrim, storage: siteStorage, announce });
  scrim.addEventListener('mousedown', (e) => { if (e.target === scrim) closeSettings(); });
  scrim.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !document.querySelector('.rx-pop, .rxw-scrim, .mqb-safety, .popover')) { e.preventDefault(); closeSettings(); } });
  scrim.addEventListener('click', onSettingsClick);
  scrim.addEventListener('input', onSettingsInput);
  scrim.addEventListener('change', onSettingsChange);
  renderSettings();
  if (groupId) scrollToGroup(groupId, rowLabel); else $('#s-q', scrim).focus();
}
function scrollToGroup(id, rowLabel) {
  const g = $(`#set-${id}`, drawer); if (!g) return;
  const r = rowLabel ? $$('.set', g).find((s) => s.textContent.includes(rowLabel)) : null;
  (r || g).scrollIntoView({ block: 'start' });
  highlight(r || g);
  ($('button, input, select', r || g) || g).focus?.();
}
function closeSettings() {
  if (!drawer) return;
  drawer.remove(); drawer = null;
  $('#btn-settings').setAttribute('aria-expanded', 'false');
  if (drawerOpener && document.contains(drawerOpener)) drawerOpener.focus();
}
function renderSettings() {
  if (!drawer) return;
  const body = $('#s-body', drawer);
  const focusId = document.activeElement?.id; const top = body.scrollTop;
  body.innerHTML = settingsBody();
  stripTitles(body);
  filterSettings();
  body.scrollTop = top;
  const again = focusId && document.getElementById(focusId);
  if (again && body.contains(again) && document.activeElement !== again) again.focus({ preventScroll: true });
  if (locks.mode || locks.locks.length) locks.sweep();
  $$('.rail a', drawer).forEach((a) => a.removeAttribute('aria-current'));
}
function filterSettings() {
  if (!drawer) return;
  const rx = parseRegexQuery(sq);
  const words = rx ? null : sq.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const sched = new Set(schStore.get('rules', []).flatMap((r) => Object.keys(r.patch || {}).map((k) => FLAT[k])));
  let shown = 0;
  $$('.grp', drawer).forEach((g) => {
    let any = false;
    const gname = g.dataset.group.toLowerCase();
    $$('.set, .sched, .hist, .timer, .recover, .btnrow[data-key], .empty', g).forEach((r) => {
      const t = `${gname} ${r.textContent}`.toLowerCase();
      const key = r.dataset.key;
      let ok = rx ? (rx.re ? rx.re.test(t) : false) : words.every((w) => t.includes(w));
      if (sfilters.changed) ok = ok && key in DEFAULTS && S[key] !== DEFAULTS[key];
      if (sfilters.locked) ok = ok && !!r.querySelector('[data-mqb-locked]');
      if (sfilters.scheduled) ok = ok && sched.has(key);
      r.hidden = !ok; if (ok) any = true;
    });
    g.hidden = !any; if (any) shown++;
  });
  const body = $('#s-body', drawer);
  let empty = $('#s-empty', body);
  const none = shown === 0;
  if (none && !empty) { empty = document.createElement('div'); empty.id = 's-empty'; empty.className = 'empty'; empty.setAttribute('role', 'status'); body.prepend(empty); }
  if (empty) {
    empty.hidden = !none;
    if (none) {
      const what = rx?.error ? 'That regular expression is not valid.' : sq ? `No setting matches "${esc(sq)}"` : 'No setting matches these filters';
      empty.innerHTML = `<b>${what}</b><span>Settings are searched by name and description${Object.values(sfilters).some(Boolean) ? ', inside the filters you turned on' : ''}. Try another word, or clear the search.</span><button type="button" class="small" id="s-clear-q">Clear the search and filters</button>`;
    }
  }
  $('#s-count', drawer).textContent = none ? 'No settings shown' : `${shown} groups shown`;
}
async function onSettingsClick(e) {
  const t = e.target;
  const b = t.closest('button, a');
  if (!b) return;
  const rail = b.closest('[data-rail]');
  if (rail) { e.preventDefault(); scrollToGroup(rail.dataset.rail); $$('.rail a', drawer).forEach((a) => a.toggleAttribute('aria-current', a === rail)); rail.setAttribute('aria-current', 'true'); return; }
  if (b.id === 's-close') return closeSettings();
  if (b.dataset.set) { const k = b.dataset.set; const v = b.dataset.v; return setSettings({ [k]: typeof DEFAULTS[k] === 'number' ? +v : v }); }
  if (b.dataset.lang) return setLanguage(b.dataset.lang);
  if (b.dataset.sfilter) { sfilters[b.dataset.sfilter] = !sfilters[b.dataset.sfilter]; b.setAttribute('aria-pressed', String(sfilters[b.dataset.sfilter])); return filterSettings(); }
  if (b.matches('.switch')) {
    const id = b.id.replace(/^s-/, '');
    if (id === 'lockMode') { locks.setMode(!locks.mode); return renderSettings(); }
    if (id.startsWith('rule-')) { const rules = schStore.get('rules', []); const r = rules[+id.slice(5)]; if (r) { r.enabled = r.enabled === false; schStore.set('rules', rules); scheduleTick(); renderSettings(); } return; }
    if (id === 'school' && S.school && schoolStore.get('hash', '')) { $('#s-pin-msg', drawer).textContent = 'Enter the PIN, then press Turn off with PIN.'; $('#s-pin', drawer).focus(); return; }
    if (id in DEFAULTS) return setSettings({ [id]: !S[id] });
  }
  if (b.dataset.restore) { let v = null; try { v = JSON.parse(b.dataset.from); } catch { v = null; } const k = b.dataset.restore; if (k === 'lang') setLanguage(v || 'en'); else setSettings({ [k]: v ?? DEFAULTS[k] }); notify('ok', 'Settings restored', `${LABELS[k] || k} is back to ${v ?? 'its default'}.`); return; }
  if (b.dataset.ruleDel) { const rules = schStore.get('rules', []); rules.splice(+b.dataset.ruleDel, 1); schStore.set('rules', rules); scheduleTick(); return renderSettings(); }
  switch (b.id) {
    case 's-look-pick': closeSettings(); lookCommands[0][2](); return;
    case 's-look-reset': lookCommands[1][2](); return;
    case 's-timer': setTimerRunning(!timer.running); return;
    case 's-timer-reset': clearInterval(ticker); timer = resetTimer(timer); paintTimer(); return;
    case 's-read': if (narr.on) narrStop(); else { closeSettings(); narrStart(); } return;
    case 's-dimsum-now': dimSum(true); return;
    case 's-rule-add': {
      const [k, v] = $('#s-rule-what', drawer).value.split('=');
      const rules = schStore.get('rules', []); rules.push({ from: $('#s-rule-from', drawer).value, to: $('#s-rule-to', drawer).value, days: [], patch: { [k]: v }, enabled: true });
      schStore.set('rules', rules); scheduleTick(); return renderSettings();
    }
    case 's-rule-run': { const n = scheduleTick(); announce(n ? 'Scheduled settings applied.' : 'Nothing to change right now.'); notify('info', 'Scheduled settings', n ? 'Applied the settings of the schedules that are active now.' : 'No schedule changes anything right now.'); return; }
    case 's-export': exportSettings(); return;
    case 's-clear-locks': await locks.clearAll(); renderSettings(); return;
    case 's-clear-q': sq = ''; Object.keys(sfilters).forEach((k) => { sfilters[k] = false; }); $('#s-q', drawer).value = ''; $$('[data-sfilter]', drawer).forEach((x) => x.setAttribute('aria-pressed', 'false')); filterSettings(); $('#s-q', drawer).focus(); return;
    case 's-pin-go': return pinAction();
    case 's-pin-clear': schoolStore.set('salt', ''); schoolStore.set('hash', ''); renderSettings(); return;
    case 's-reset': {
      if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = 'Press again to reset everything'; setTimeout(() => { if (document.contains(b)) { b.dataset.armed = ''; b.textContent = 'Reset all'; } }, 4000); return; }
      setSettings({ ...DEFAULTS }); setLanguage('en'); b.textContent = 'Reset all'; b.dataset.armed = ''; $('#s-saved', drawer).textContent = 'Everything is back to the defaults'; return;
    }
    default:
  }
}
async function pinAction() {
  const pin = $('#s-pin', drawer).value.trim(); const msg = $('#s-pin-msg', drawer);
  const hash = schoolStore.get('hash', '');
  if (!isValidPin(pin)) { msg.textContent = 'A PIN is exactly 4 digits.'; return; }
  if (S.school && hash) {
    if (!(await verifyPin(pin, schoolStore.get('salt', ''), hash))) { msg.textContent = 'That PIN is not right.'; return; }
    await setSettings({ school: false }); notify('ok', 'School mode is off', ''); return;
  }
  const salt = makeSalt(); schoolStore.set('salt', salt); schoolStore.set('hash', await hashPin(pin, salt));
  renderSettings(); $('#s-pin-msg', drawer).textContent = 'PIN saved.';
}
function onSettingsInput(e) {
  const t = e.target;
  if (t.id === 's-q') { sq = t.value; return filterSettings(); }
  if (t.id === 's-textSize') { apply({ textSize: +t.value }); return; }
  if (t.id === 's-radius') { apply({ radius: +t.value }); }
}
async function onSettingsChange(e) {
  const t = e.target;
  const num = { 's-radius': 'radius', 's-textSize': 'textSize', 's-fun': 'fun', 's-rate': 'rate' }[t.id];
  if (num) return setSettings({ [num]: +t.value });
  if (t.id === 's-accent-custom') return setSettings({ accent: t.value });
  if (t.id === 's-voice') return setSettings({ voice: t.value });
  if (t.id === 's-import') return importSettings(t.files[0]);
  if (t.id === 's-logo-file') {
    const f = t.files[0]; if (!f) return;
    if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type)) { notify('bad', 'Logo not changed', 'Choose a PNG, JPEG, WebP or GIF image.'); return; }
    const img = new Image(); const url = URL.createObjectURL(f);
    img.onload = () => {
      const { sx, sy, size } = cropRect(img.naturalWidth, img.naturalHeight); const c = document.createElement('canvas'); c.width = c.height = 128;
      c.getContext('2d').drawImage(img, sx, sy, size, size, 0, 0, 128, 128); URL.revokeObjectURL(url);
      const data = c.toDataURL('image/png'); const ok = validateLogoDataUrl(data);
      if (!ok.ok) { notify('bad', 'Logo not changed', ok.error); return; }
      setSettings({ logo: data });
    };
    img.onerror = () => notify('bad', 'Logo not changed', 'That image could not be read.');
    img.src = url;
  }
}

// ------------------------------------------------------------------ filters with the regex builder (FAQ, docs)
function setupFilter(wrap) {
  const name = wrap.dataset.filter; const input = $('input', wrap);
  const items = () => (name === 'docs' ? $$('article.doc > section') : $$(`[data-filter-list="${name}"] [data-filter-item]`));
  const count = $(`[data-filter-count="${name}"]`); const empty = $(`[data-filter-empty="${name}"]`);
  const noun = name === 'docs' ? 'sections' : 'questions';
  const run = () => {
    const q = input.value; const rx = parseRegexQuery(q); const words = rx ? null : q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let n = 0; const all = items();
    all.forEach((it) => { const t = it.textContent.toLowerCase(); const ok = rx ? !!rx.re?.test(it.textContent) : words.every((w) => t.includes(w)); it.hidden = !ok; if (ok) n++; if (ok && q && it.tagName === 'DETAILS') it.open = true; });
    if (count) count.textContent = rx?.error ? 'That regular expression is not valid.' : `${n} of ${all.length} ${noun}`;
    if (empty) { empty.hidden = n > 0; const b = $('b', empty); if (b) b.textContent = rx?.error ? 'That regular expression is not valid.' : `No ${noun === 'sections' ? 'section' : 'question'} matches "${q}"`; }
  };
  input.addEventListener('input', run);
  attachRegexBuilder(input, { sample: () => items().map((i) => i.textContent.trim().slice(0, 80)), onApply: (p) => { input.value = `/${p}/`; run(); } });
  $(`[data-filter-clear="${name}"]`)?.addEventListener('click', () => { input.value = ''; run(); input.focus(); });
  run();
}

// ------------------------------------------------------------------ wiring
$('#btn-search')?.addEventListener('click', () => palette.open());
$('#btn-a11y')?.addEventListener('click', () => { a11y.open(); const h = $('#a11y-panel h2'); if (h) h.textContent = title('Accessibility'); });
$('#btn-lang')?.addEventListener('click', () => openLanguage());
$('#btn-lang2')?.addEventListener('click', (e) => openLanguage(e.currentTarget));
$('#btn-bell')?.addEventListener('click', () => { notifier.toggleDrawer(); $('#btn-bell').setAttribute('aria-expanded', String(!$('#drawer').hidden)); const h = $('#drawer h2'); if (h && S.emoji && !S.school) h.firstChild.textContent = title('Notifications'); });
$('#drawer').addEventListener('keydown', (e) => { if (e.key === 'Escape' && !document.querySelector('.rx-pop')) { e.preventDefault(); notifier.closeDrawer(); $('#btn-bell').setAttribute('aria-expanded', 'false'); } });
document.addEventListener('mousedown', (e) => { if (!$('#drawer').hidden && !e.target.closest('#drawer, #btn-bell, .rx-pop, .rxw-scrim, .toast')) { notifier.closeDrawer(); $('#btn-bell').setAttribute('aria-expanded', 'false'); } });
$('#btn-settings')?.addEventListener('click', () => openSettings());
$('#btn-newtab')?.addEventListener('click', () => openCatalogue());
$('#btn-menu')?.addEventListener('click', () => { const s = $('#menu-sheet'); s.hidden = !s.hidden; $('#btn-menu').setAttribute('aria-expanded', String(!s.hidden)); if (!s.hidden) $('a, button', s)?.focus(); });
$('#menu-sheet')?.addEventListener('keydown', (e) => { if (e.key === 'Escape') { $('#menu-sheet').hidden = true; $('#btn-menu').setAttribute('aria-expanded', 'false'); $('#btn-menu').focus(); } });
$('#marq-btn')?.addEventListener('click', (e) => { const m = $('.marq'); const p = m.classList.toggle('paused'); e.currentTarget.setAttribute('aria-pressed', String(p)); e.currentTarget.textContent = p ? 'Play' : 'Pause'; });
document.addEventListener('click', (e) => {
  const t = e.target;
  if (t.closest('[data-print]')) { e.preventDefault(); printEdition(); return; }
  if (t.closest('[data-open-palette]')) { palette.open(); return; }
  if (t.closest('[data-copy-page]')) { copyLink(location.href.split('#')[0]); return; }
  if (t.closest('[data-read-page]')) { if (narr.on) narrStop(); else narrStart(); return; }
  const lb = t.closest('[data-lightbox]');
  if (lb && $('#lightbox')?.showModal) { e.preventDefault(); const d = $('#lightbox'); $('#lightbox-img').src = lb.getAttribute('href'); $('#lightbox-img').alt = lb.dataset.cap; $('#lightbox-cap').textContent = lb.dataset.cap; d.showModal(); $('#lightbox-close').focus(); return; }
  if (t.closest('#lightbox-close')) { $('#lightbox').close(); return; }
  const tgt = t.closest('[data-targets] [data-target]');
  if (tgt) {
    $$('[data-target]').forEach((x) => x.setAttribute('aria-checked', String(x === tgt)));
    const pc = tgt.dataset.target === 'pc';
    $('[data-dep-title]').textContent = pc ? 'Deploying to this PC' : 'Deploying to home-server over SSH';
    $('[data-dep-step]').textContent = pc ? 'Started in Docker on this PC' : 'Copied and started over SSH';
    $('[data-dep-host]').textContent = pc ? 'http://localhost:8080' : 'http://home-server:8080';
    return;
  }
  const tab = t.closest('[role="tab"][aria-controls]');
  if (tab) selectTab(tab);
});
function selectTab(tab) {
  const list = tab.closest('[role="tablist"]');
  $$('[role="tab"]', list).forEach((x) => { const on = x === tab; x.setAttribute('aria-selected', String(on)); x.tabIndex = on ? 0 : -1; const p = document.getElementById(x.getAttribute('aria-controls')); if (p) p.hidden = !on; });
}
document.addEventListener('keydown', (e) => {
  const tab = e.target.closest?.('[role="tab"]');
  if (tab && /^Arrow(Left|Right)$/.test(e.key)) { const tabs2 = $$('[role="tab"]', tab.closest('[role="tablist"]')); const n = tabs2[(tabs2.indexOf(tab) + (e.key === 'ArrowRight' ? 1 : tabs2.length - 1)) % tabs2.length]; selectTab(n); n.focus(); e.preventDefault(); return; }
  const k = e.key.toLowerCase();
  if (e.ctrlKey && e.shiftKey && k === 'f') { e.preventDefault(); if (palette.isOpen()) palette.close(); else palette.open(); return; }
  if (e.altKey && e.shiftKey && k === 'a') { e.preventDefault(); a11y.open(); return; }
  if (e.altKey && !e.shiftKey && !e.ctrlKey && k === 'r') {
    const a = document.activeElement; const btn = a?.matches?.('input') && a.parentElement?.querySelector('button[aria-label="Build a regular expression"]');
    if (btn) { e.preventDefault(); btn.click(); }
    return;
  }
  if ((e.shiftKey && e.key === 'F10') || e.key === 'ContextMenu') {
    const el = document.activeElement && document.activeElement !== document.body ? document.activeElement : $('main');
    if (el.closest('input, textarea, select')) return;
    e.preventDefault(); const r = el.getBoundingClientRect(); openContextMenu(el, r.left + 12, Math.min(r.bottom, innerHeight - 40));
    return;
  }
  if (e.key === 'Escape' && !$('#menu-sheet')?.hidden) { $('#menu-sheet').hidden = true; $('#btn-menu').setAttribute('aria-expanded', 'false'); }
});
RM.addEventListener?.('change', () => apply());
matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => { if (S.theme === 'system') apply(); });
if (synth) synth.onvoiceschanged = () => renderSettings();
addEventListener('pagehide', () => synth?.cancel());

// Release lookup (download.js) becomes a notification once per release.
function onRelease(d) {
  if (!d || ls.get('notified-release') === d.tag) return;
  ls.set('notified-release', d.tag);
  notify('ok', 'Latest release found', `Version ${d.version} "${d.name}" (run ${d.run}). Download buttons now point at its files.`);
}
document.addEventListener('mqb:release', (e) => onRelease(e.detail));
onRelease(window.mqbRelease?.last);

// Footer stamp: the full local build time from the build record, through the app's provenance helper.
$$('[data-stamp]').forEach((s) => { const full = formatUpdated(BUILD.builtAt); if (full) s.title = `Site built ${full}`; });

// Start-up order: language first (it observes the page), then everything that writes text.
await language.init(langCtx);
shared.on(paintLanguage);
apply();
paintLanguage();
paintTabs();
stripTitles();
$$('[data-filter]').forEach(setupFilter);
setupCollapsibles({ root: document, storage: siteStorage, announce });
paintTimer();
scheduleTick();
setInterval(scheduleTick, 60 * 1000);
arrivalJump();
setTimeout(() => dimSum(false), 1500);
window.mqbSite = { openSettings, closeSettings, palette, a11y, notify, setLanguage, setSettings, get settings() { return { ...S, lang: shared.mode }; }, narrStart, narrStop, jumpTo, tabs: () => tabs, locks };
