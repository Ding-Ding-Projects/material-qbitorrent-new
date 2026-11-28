// Focus modes: Focus (dim everything but the list and details), Calm (less colour and motion),
// and a visible pomodoro timer. Each is its own switch, all off by default, plain wording.
import { shared, switchHtml, bindSwitch, row } from './shared.js';
import { createTimer, startTimer, pauseTimer, resetTimer, tickTimer, formatClock, clampMin } from './timer.js';

const STYLE = `html.adhd-focus :is(.rail,.toolbar,.status,.vpn-banner,.tabs,.brand,.winctl){opacity:.28;transition:opacity .2s}
html.adhd-focus :is(.rail,.toolbar,.status,.vpn-banner,.tabs,.brand,.winctl):is(:hover,:focus-within){opacity:1}
html.adhd-calm .app{filter:saturate(.45)}
html.adhd-calm .backdrop{display:none}
html.adhd-calm *{animation:none!important;transition:none!important}
.pomo-chip{display:none;align-items:center;gap:6px;height:28px;padding:0 12px;margin-left:10px;border-radius:999px;border:1px solid var(--outline);background:var(--surface,transparent);color:var(--text);font:600 13px var(--mono,monospace);cursor:pointer}
.pomo-chip[data-running="true"]{border-color:var(--accent);background:var(--accent-soft)}
html.adhd-timer .pomo-chip{display:inline-flex}`;

let timer = createTimer();
let chip = null, ticker = null, last = 0, ctxRef = null;
let calmBefore = null; // appearance values to restore when Calm turns off
let calmGuard = null;

function paint() {
  if (!chip) return;
  const label = timer.phase === 'focus' ? 'Focus' : 'Break';
  chip.textContent = `${label} ${formatClock(timer.remaining)}`;
  chip.dataset.running = String(timer.running);
  chip.setAttribute('aria-label', `${label} timer, ${formatClock(timer.remaining)} left, ${timer.running ? 'running' : 'paused'}. Press to ${timer.running ? 'pause' : 'start'}.`);
}
function loop() {
  const now = Date.now();
  const r = tickTimer(timer, Math.max(0, (now - last) / 1000));
  last = now;
  timer = r.state;
  if (r.finished && ctxRef) {
    if (r.finished === 'focus') ctxRef.notify('info', 'Focus time is over', `Take a ${timer.breakMin} minute break.`);
    else ctxRef.notify('info', 'Break is over', 'The next focus session has started.');
  }
  paint();
}
function setRunning(on) {
  last = Date.now();
  timer = on ? startTimer(timer) : pauseTimer(timer);
  clearInterval(ticker);
  if (on) ticker = setInterval(loop, 1000);
  paint();
}
function resetClock() { clearInterval(ticker); timer = resetTimer(timer); paint(); }

function setCalm(on) {
  const root = document.documentElement;
  root.classList.toggle('adhd-calm', on);
  if (on) {
    calmBefore = { motion: root.dataset.motion, had: root.classList.contains('motion') };
    root.dataset.motion = 'off';
    root.classList.remove('motion');
    calmGuard ||= new MutationObserver(() => { if (root.classList.contains('motion')) root.classList.remove('motion'); });
    calmGuard.observe(root, { attributes: true, attributeFilter: ['class'] });
  } else {
    calmGuard?.disconnect();
    if (calmBefore) { root.dataset.motion = calmBefore.motion || 'system'; if (calmBefore.had) root.classList.add('motion'); calmBefore = null; }
  }
}
function setFocus(on) { document.documentElement.classList.toggle('adhd-focus', on); }
function setTimerOn(on) {
  document.documentElement.classList.toggle('adhd-timer', on);
  if (!on) { clearInterval(ticker); timer = resetTimer(timer); }
  paint();
}
const flag = (ctx, key, fn) => (v) => { ctx.store.set(key, !!v); fn(!!v); };

export default {
  id: 'adhd-modes',
  title: 'Focus modes',
  icon: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 12h.01',
  category: 'personal',
  description: 'Focus, Calm and a focus timer. Each one is separate and off by default.',
  async init(ctx) {
    ctxRef = ctx;
    const st = document.createElement('style');
    st.id = 'mqb-focus-style';
    st.textContent = STYLE;
    document.head.appendChild(st);
    timer = createTimer({ focusMin: ctx.store.get('focusMin', 25), breakMin: ctx.store.get('breakMin', 5) });
    chip = document.createElement('button');
    chip.className = 'pomo-chip';
    chip.type = 'button';
    chip.setAttribute('data-no-translate', '');
    chip.onclick = () => setRunning(!timer.running);
    const bar = document.querySelector('.titlebar');
    bar?.insertBefore(chip, bar.querySelector('.winctl'));
    if (ctx.store.get('focus', false)) setFocus(true);
    if (ctx.store.get('calm', false)) setCalm(true);
    setTimerOn(!!ctx.store.get('timer', false));
  },
  async settings(host, ctx) {
    const on = (k) => !!ctx.store.get(k, false);
    host.innerHTML = row('Focus', 'Dims everything except the torrent list and the details panel. Hover or tab to a dimmed area to see it fully.', switchHtml('ad-focus', on('focus'), 'Focus'))
      + row('Calm', 'Reduces colour and turns animations off.', switchHtml('ad-calm', on('calm'), 'Calm'))
      + row('Timer', 'Shows a timer in the title bar. Press it to start or pause. You get a notification when a session ends.', switchHtml('ad-timer', on('timer'), 'Timer'))
      + row('Focus minutes', 'Length of a focus session.', `<input class="field" id="ad-fmin" type="number" min="1" max="180" value="${timer.focusMin}" aria-label="Focus minutes" style="width:90px">`)
      + row('Break minutes', 'Length of a break.', `<input class="field" id="ad-bmin" type="number" min="1" max="180" value="${timer.breakMin}" aria-label="Break minutes" style="width:90px"><button class="btn" id="ad-reset">Reset timer</button>`);
    bindSwitch(host.querySelector('#ad-focus'), flag(ctx, 'focus', setFocus));
    bindSwitch(host.querySelector('#ad-calm'), flag(ctx, 'calm', setCalm));
    bindSwitch(host.querySelector('#ad-timer'), flag(ctx, 'timer', setTimerOn));
    const mins = (id, key, fallback) => {
      host.querySelector(id).onchange = (e) => {
        const v = clampMin(e.target.value, fallback);
        e.target.value = v;
        ctx.store.set(key, v);
        timer = createTimer({ focusMin: ctx.store.get('focusMin', 25), breakMin: ctx.store.get('breakMin', 5) });
        clearInterval(ticker);
        paint();
      };
    };
    mins('#ad-fmin', 'focusMin', 25);
    mins('#ad-bmin', 'breakMin', 5);
    host.querySelector('#ad-reset').onclick = resetClock;
  },
  commands(ctx) {
    const toggle = (key, fn) => () => { const v = !ctx.store.get(key, false); ctx.store.set(key, v); fn(v); };
    return [
      ['Toggle Focus mode', '', toggle('focus', setFocus)],
      ['Toggle Calm mode', '', toggle('calm', setCalm)],
      ['Toggle focus timer', '', toggle('timer', setTimerOn)],
      ['Start or pause the timer', '', () => { if (!ctx.store.get('timer', false)) { ctx.store.set('timer', true); setTimerOn(true); } setRunning(!timer.running); }],
    ];
  },
};
