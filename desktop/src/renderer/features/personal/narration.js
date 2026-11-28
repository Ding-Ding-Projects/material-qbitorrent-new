// Narrator: reads notifications aloud with the browser's speech synthesis. Off by default.
import { shared, effectiveMode, switchHtml, bindSwitch, row } from './shared.js';

const synth = () => (typeof speechSynthesis !== 'undefined' ? speechSynthesis : null);
const MAX_QUEUE = 4;
let ctxRef = null;
let queued = 0;
const recent = new Map(); // text -> time, to avoid reading the same thing twice

export const clamp = (v, lo, hi, fallback) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback; };

// Picks a voice: the saved one when it still exists, otherwise the best match for the language.
export function pickVoice(voices, savedUri, wantYue) {
  if (!voices?.length) return null;
  if (savedUri) { const v = voices.find((x) => x.voiceURI === savedUri); if (v) return v; }
  const lang = (x) => (x.lang || '').toLowerCase().replace('_', '-');
  if (wantYue) return voices.find((x) => /^(yue|zh-hk)/.test(lang(x))) || voices.find((x) => lang(x).startsWith('zh')) || voices[0];
  return voices.find((x) => lang(x).startsWith('en') && x.default) || voices.find((x) => lang(x).startsWith('en')) || voices[0];
}

function enabled() { return !!ctxRef?.store.get('on', false); }

function speak(text, force = false) {
  const s = synth();
  if (!s || (!force && !enabled()) || !text) return;
  const now = Date.now();
  for (const [k, t] of recent) if (now - t > 5000) recent.delete(k);
  if (recent.has(text)) return;
  recent.set(text, now);
  if (queued >= MAX_QUEUE) return; // rate limit: drop extra chatter
  const u = new SpeechSynthesisUtterance(text.replace(/\s*\n\s*/g, '. '));
  const wantYue = effectiveMode() === 'yue';
  const voice = pickVoice(s.getVoices(), ctxRef.store.get('voice', ''), wantYue);
  if (voice) { u.voice = voice; u.lang = voice.lang; } else if (wantYue) u.lang = 'zh-HK';
  u.rate = clamp(ctxRef.store.get('rate', 1), 0.5, 2, 1);
  u.pitch = clamp(ctxRef.store.get('pitch', 1), 0, 2, 1);
  queued += 1;
  const done = () => { queued = Math.max(0, queued - 1); };
  u.onend = done; u.onerror = done;
  s.speak(u);
}

function readToast(el) {
  const title = el.querySelector('b')?.textContent?.trim() || '';
  const body = el.querySelector('span:not(.ti):not(.burst)')?.textContent?.trim() || '';
  speak([title, body].filter(Boolean).join('. '));
}

function readSelected() {
  const rows = [...document.querySelectorAll('.row[aria-selected="true"]')];
  if (!rows.length) { ctxRef.notify('info', 'Nothing selected', 'Pick a torrent in the list first.'); return; }
  const s = synth();
  for (const r of rows.slice(0, 3)) {
    const name = r.querySelector('.name')?.textContent?.trim() || 'Torrent';
    const rest = [...r.querySelectorAll('.state, .pct, .meta')].map((x) => x.textContent.trim()).filter(Boolean).join(', ');
    const text = `${name}. ${rest}`;
    if (!s) { ctxRef.notify('info', 'Narrator is not available', 'This computer has no speech voices.'); return; }
    recent.delete(text);
    speak(text, true);
  }
}

export default {
  id: 'narration',
  title: 'Narrator',
  icon: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  category: 'personal',
  description: 'Reads notifications aloud. Pick a voice, speed and pitch.',
  async init(ctx) {
    ctxRef = ctx;
    const toasts = document.getElementById('toasts');
    if (toasts) new MutationObserver((muts) => {
      for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1 && n.classList.contains('toast')) readToast(n);
    }).observe(toasts, { childList: true });
    // Engine events that do not produce a toast of their own.
    ctx.onEvent((e) => {
      if (e?.type === 'alt-limits') speak(e.on ? 'Alternative speed limits on' : 'Alternative speed limits off');
    });
  },
  async settings(host, ctx) {
    const s = synth();
    host.innerHTML = row('Read notifications aloud', 'Off until you turn it on. Reads one message at a time.', switchHtml('nar-on', ctx.store.get('on', false), 'Read notifications aloud'))
      + row('Voice', 'Choose automatically picks a voice for your language.', '<select class="field" id="nar-voice" aria-label="Voice"></select>')
      + '<p class="help" id="nar-now" data-no-translate></p>'
      + row('Rate', 'How fast it speaks, from 0.5 to 2.', `<input type="range" id="nar-rate" min="0.5" max="2" step="0.1" value="${clamp(ctx.store.get('rate', 1), 0.5, 2, 1)}" aria-label="Rate">`)
      + row('Pitch', 'How high it sounds, from 0 to 2.', `<input type="range" id="nar-pitch" min="0" max="2" step="0.1" value="${clamp(ctx.store.get('pitch', 1), 0, 2, 1)}" aria-label="Pitch"><button class="btn" id="nar-test">Test voice</button>`);
    bindSwitch(host.querySelector('#nar-on'), (v) => ctx.store.set('on', v));
    const sel = host.querySelector('#nar-voice');
    const fill = () => {
      const voices = s ? s.getVoices() : [];
      const saved = ctx.store.get('voice', '');
      sel.innerHTML = `<option value="">Choose automatically</option>` + voices.map((v) => `<option value="${ctx.esc(v.voiceURI)}" ${v.voiceURI === saved ? 'selected' : ''}>${ctx.esc(`${v.name} (${v.lang})`)}</option>`).join('');
      const v = pickVoice(voices, saved, effectiveMode() === 'yue');
      host.querySelector('#nar-now').textContent = s ? (v ? `In use: ${v.name} (${v.lang})` : 'No voices are installed on this computer.') : 'Speech is not available on this computer.';
    };
    fill();
    if (s) s.addEventListener?.('voiceschanged', fill); // voices can arrive after the first look
    sel.onchange = () => { ctx.store.set('voice', sel.value); fill(); };
    host.querySelector('#nar-rate').oninput = (e) => ctx.store.set('rate', clamp(e.target.value, 0.5, 2, 1));
    host.querySelector('#nar-pitch').oninput = (e) => ctx.store.set('pitch', clamp(e.target.value, 0, 2, 1));
    host.querySelector('#nar-test').onclick = () => {
      if (!s) return;
      recent.clear();
      speak('This is how the narrator sounds.', true);
    };
  },
  commands(ctx) {
    ctxRef = ctx;
    return [
      ['Read the selected torrent', '', readSelected],
      ['Toggle narrator', '', () => { const v = !ctx.store.get('on', false); ctx.store.set('on', v); ctx.notify('info', 'Narrator', v ? 'On' : 'Off'); }],
    ];
  },
};
