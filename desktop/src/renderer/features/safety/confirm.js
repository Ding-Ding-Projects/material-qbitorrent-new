// Two-key confirmation: type the shown phrase AND hold the button for 1.5 s.
import { openModal, esc } from './ui.js';

export const HOLD_MS = 1500;

export function superConfirm({ title = 'Are you sure?', detail = '', phrase = 'delete', holdMs = HOLD_MS } = {}) {
  return new Promise((resolve) => {
    const m = openModal(`
      <h2>${esc(title)}</h2>
      <p class="lead">${esc(detail)}</p>
      <p>Key 1: type <span class="mqb-phrase">${esc(phrase)}</span></p>
      <input type="text" data-k="phrase" autocomplete="off" spellcheck="false" aria-label="Type the phrase to confirm">
      <p class="mqb-note">Key 2: after the phrase matches, press and hold the button for ${(holdMs / 1000).toFixed(1)} seconds. Releasing early starts over. Keyboard: hold Space or Enter.</p>
      <div class="mqb-keys" aria-live="polite"><span data-s="k1">Phrase: <b>waiting</b></span><span data-s="k2">Hold: <b>waiting</b></span></div>
      <footer>
        <button class="btn ghost" data-k="exit">Emergency exit</button>
        <button class="btn danger mqb-hold" data-k="hold" disabled><i></i><span>Hold to confirm</span></button>
      </footer>`, { label: title, onEscape: () => done(false) });
    const q = (s) => m.dialog.querySelector(s);
    const input = q('[data-k=phrase]'); const hold = q('[data-k=hold]'); const bar = hold.querySelector('i');
    let timer = null; let start = 0; let raf = 0; let finished = false;
    function done(ok) { if (finished) return; finished = true; stop(); m.close(); resolve(ok); }
    function stop() { clearTimeout(timer); cancelAnimationFrame(raf); timer = null; bar.style.width = '0'; q('[data-s=k2] b').textContent = 'waiting'; }
    function tick() { bar.style.width = `${Math.min(100, ((performance.now() - start) / holdMs) * 100)}%`; if (timer) raf = requestAnimationFrame(tick); }
    function begin() {
      if (hold.disabled || timer || finished) return;
      start = performance.now(); q('[data-s=k2] b').textContent = 'holding';
      timer = setTimeout(() => { bar.style.width = '100%'; q('[data-s=k2] b').textContent = 'done'; done(true); }, holdMs);
      tick();
    }
    input.addEventListener('input', () => {
      const ok = input.value.trim() === phrase;
      hold.disabled = !ok; if (!ok) stop();
      const k1 = q('[data-s=k1]'); k1.classList.toggle('on', ok); k1.querySelector('b').textContent = ok ? 'matches' : 'waiting';
    });
    hold.addEventListener('pointerdown', (e) => { e.preventDefault(); begin(); });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) hold.addEventListener(ev, stop);
    hold.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) begin(); } });
    hold.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') stop(); });
    q('[data-k=exit]').onclick = () => done(false);
    input.focus();
  });
}
