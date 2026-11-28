// Fun level (0 to 3) and the dialog emoji switch.
// Toasts and empty states get friendlier wording; error details and numbers are never touched.
import { shared, effectiveFunny, switchHtml, bindSwitch, row } from './shared.js';
import { VARIANTS, funnyVariant, TITLE_EMOJI, DEFAULT_EMOJI } from './funny.js';

const LEVELS = ['Off', 'Light', 'Playful', 'Silly'];
// Containers whose fixed titles may be varied. Error toasts and toast bodies are excluded on purpose.
const VARY = '.toast:not(.bad) > div > b, .empty h2';
const DIALOG_TITLE = '.dialog h2, .onboard h2';

function setLevel(ctx, v) { shared.funny = Math.max(0, Math.min(3, Math.round(Number(v) || 0))); ctx.store.set('level', shared.funny); shared.emit(); }
function setEmoji(ctx, v) { shared.emoji = !!v; ctx.store.set('emoji', shared.emoji); shared.emit(); }

export default {
  id: 'funny-emoji',
  title: 'Fun level',
  icon: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01',
  category: 'personal',
  description: 'Friendlier wording in notifications and empty states, and emoji on dialog titles.',
  async init(ctx) {
    shared.funny = Math.max(0, Math.min(3, Number(ctx.store.get('level', 0)) || 0));
    shared.emoji = !!ctx.store.get('emoji', false);
    for (const list of Object.values(VARIANTS)) for (const v of list) shared.extra.set(v.en, v.yue);
    shared.pre.push((text, node) => {
      const lv = effectiveFunny();
      if (!lv) return null;
      const el = node ? node.parentElement : null;
      if (node && !(el && el.matches(VARY))) return null;
      return funnyVariant(text, lv, 'en');
    });
    shared.post.push((out, node, orig) => {
      if (!effectiveFunny() || !shared.emoji || !node) return null;
      const el = node.parentElement;
      if (!el || !el.matches(DIALOG_TITLE) || /^\p{Extended_Pictographic}/u.test(out)) return null;
      return `${TITLE_EMOJI[String(orig).trim()] || DEFAULT_EMOJI} ${out}`;
    });
    shared.emit();
  },
  async settings(host, ctx) {
    if (shared.school) { host.closest('.card')?.setAttribute('hidden', ''); return; }
    const sample = () => funnyVariant('Download finished', shared.funny, 'en') || 'Download finished';
    host.innerHTML = row('Fun level', 'From 0 (plain wording) to 3 (silly). It only changes the voice of notifications and empty states, never facts or error details.',
      `<input type="range" id="fun-level" min="0" max="3" step="1" value="${shared.funny}" aria-label="Fun level" aria-valuetext="${LEVELS[shared.funny]}"><output id="fun-out" for="fun-level" data-no-translate>${LEVELS[shared.funny]}</output>`)
      + `<p class="help" id="fun-sample" data-no-translate>Example: ${sample()}</p>`
      + row('Show emojis in dialog titles', 'Adds one emoji to each dialog title when the fun level is above 0. Buttons and labels never get emoji.', switchHtml('fun-emoji', shared.emoji, 'Show emojis in dialog titles'));
    const range = host.querySelector('#fun-level');
    range.oninput = () => {
      setLevel(ctx, range.value);
      range.setAttribute('aria-valuetext', LEVELS[shared.funny]);
      host.querySelector('#fun-out').textContent = LEVELS[shared.funny];
      host.querySelector('#fun-sample').textContent = `Example: ${sample()}`;
    };
    bindSwitch(host.querySelector('#fun-emoji'), (v) => setEmoji(ctx, v));
  },
  commands(ctx) {
    if (shared.school) return [];
    return [
      ['Fun level: more', '', () => { setLevel(ctx, shared.funny + 1); ctx.notify('info', 'Fun level', LEVELS[shared.funny]); }],
      ['Fun level: less', '', () => { setLevel(ctx, shared.funny - 1); ctx.notify('info', 'Fun level', LEVELS[shared.funny]); }],
      ['Toggle dialog emoji', '', () => setEmoji(ctx, !shared.emoji)],
    ];
  },
};
