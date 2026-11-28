// School mode: a calm, high-contrast simple theme with bigger text, no gaming or VPN wording,
// English only, and no playful extras. An optional 4-digit PIN guards turning it off.
// The PIN is a user-experience lock, not a security boundary: clearing local data resets it.
import { shared, switchHtml, bindSwitch, row } from './shared.js';
import { isValidPin, hashPin, verifyPin, makeSalt } from './pin.js';

const STYLE = `html.school-mode{--accent:#0b57d0;--accent-on:#fff;--accent-soft:#dbe7fb;--accent-glow:#9fbdf0;--text:#111;--muted:#333;--outline:#555;--surface:#fff;--surface-top:#f4f4f4;--bg:#fff;font-size:17px!important;color-scheme:light}
html.school-mode body,html.school-mode .app{background:#fff;color:#111}
html.school-mode .backdrop{display:none}
html.school-mode *{animation:none!important;transition:none!important}
html.school-mode .card,html.school-mode .toast,html.school-mode .dialog{background:#fff;color:#111;border:2px solid #333;box-shadow:none}
html.school-mode .btn.primary,html.school-mode .chip[aria-pressed="true"],html.school-mode .seg button[aria-pressed="true"]{background:#0b57d0;color:#fff}
html.school-mode #vpn-banner,html.school-mode #set-vpn{display:none!important}
.school-chip{display:none;align-items:center;height:28px;padding:0 12px;margin-left:10px;border-radius:999px;font:700 13px var(--sans,system-ui);background:#0b57d0;color:#fff;border:2px solid #fff}
html.school-mode .school-chip{display:inline-flex}`;

// Wording that is hidden in School mode.
const REPLACEMENTS = [[/NordVPN/g, 'secure network'], [/\bVPN\b/g, 'secure network'], [/Kill switch/gi, 'Safety stop']];
export const schoolText = (t) => REPLACEMENTS.reduce((s, [re, v]) => s.replace(re, v), t);

let chip = null;

function apply(on) {
  shared.school = !!on;
  document.documentElement.classList.toggle('school-mode', shared.school);
  if (chip) chip.hidden = !shared.school;
  shared.emit();
}

async function state(ctx) { return { on: !!ctx.store.get('on', false), salt: ctx.store.get('salt', ''), hash: ctx.store.get('hash', '') }; }

// Turns School mode off after checking the PIN when one is set. Returns { ok, error }.
async function tryTurnOff(ctx, pin) {
  const s = await state(ctx);
  if (s.hash && !(await verifyPin(pin || '', s.salt, s.hash))) return { ok: false, error: 'That PIN is not right.' };
  ctx.store.set('on', false);
  apply(false);
  return { ok: true };
}
function turnOn(ctx) { ctx.store.set('on', true); apply(true); }

export default {
  id: 'school-mode',
  title: 'School mode',
  icon: 'M3 9l9-5 9 5-9 5-9-5zM7 12v5c0 1 2.2 2 5 2s5-1 5-2v-5',
  category: 'personal',
  description: 'A calm, simple, high-contrast look with bigger text. It can be locked with a 4-digit PIN.',
  async init(ctx) {
    const st = document.createElement('style');
    st.id = 'mqb-school-style';
    st.textContent = STYLE;
    document.head.appendChild(st);
    chip = document.createElement('span');
    chip.className = 'school-chip';
    chip.setAttribute('data-no-translate', '');
    chip.textContent = 'School mode';
    chip.hidden = true;
    const bar = document.querySelector('.titlebar');
    bar?.insertBefore(chip, bar.querySelector('.winctl'));
    shared.pre.push((text) => (shared.school ? schoolText(text) : null));
    if (ctx.store.get('on', false)) apply(true);
  },
  async settings(host, ctx) {
    const s = await state(ctx);
    host.innerHTML = row('School mode', 'Hides gaming and VPN wording, uses English only and a calm high-contrast theme with bigger text.', switchHtml('sm-on', s.on, 'School mode'))
      + row('PIN', s.hash ? 'A PIN is set. Turning School mode off asks for it.' : 'Optional. Four digits that must be entered to turn School mode off. This is a convenience lock, not a security boundary.',
        `<input class="field" id="sm-pin" type="password" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="PIN" aria-label="Current PIN" style="width:110px"><input class="field" id="sm-new" type="password" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="New PIN" aria-label="New PIN" style="width:110px"><button class="btn" id="sm-set">${s.hash ? 'Change PIN' : 'Set PIN'}</button>${s.hash ? '<button class="btn" id="sm-clear">Remove PIN</button>' : ''}`)
      + '<p class="help" id="sm-msg" role="status"></p>';
    const msg = (t) => (host.querySelector('#sm-msg').textContent = t);
    const pinVal = () => host.querySelector('#sm-pin').value;
    bindSwitch(host.querySelector('#sm-on'), async (v) => {
      if (v) { turnOn(ctx); ctx.rerenderSettings?.(); return; }
      const r = await tryTurnOff(ctx, pinVal());
      if (!r.ok) { host.querySelector('#sm-on').setAttribute('aria-checked', 'true'); msg(r.error); host.querySelector('#sm-pin').focus(); return; }
      ctx.rerenderSettings?.();
    });
    host.querySelector('#sm-set').onclick = async () => {
      const next = host.querySelector('#sm-new').value;
      if (!isValidPin(next)) return msg('The new PIN must be exactly 4 digits.');
      if (s.hash && !(await verifyPin(pinVal(), s.salt, s.hash))) return msg('Enter the current PIN first.');
      const salt = makeSalt();
      ctx.store.set('salt', salt);
      ctx.store.set('hash', await hashPin(next, salt));
      ctx.rerenderSettings?.();
    };
    host.querySelector('#sm-clear')?.addEventListener('click', async () => {
      if (!(await verifyPin(pinVal(), s.salt, s.hash))) return msg('Enter the current PIN first.');
      ctx.store.set('salt', ''); ctx.store.set('hash', '');
      ctx.rerenderSettings?.();
    });
  },
  commands(ctx) {
    return [['Toggle School mode', '', async () => {
      if (!shared.school) { turnOn(ctx); return; }
      const s = await state(ctx);
      if (s.hash) { ctx.notify('info', 'School mode is locked', 'Turn it off in Settings, Extras, and enter the PIN.'); return; }
      await tryTurnOff(ctx, '');
    }]];
  },
};
