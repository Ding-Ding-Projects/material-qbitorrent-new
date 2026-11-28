// State shared by the personal feature modules (ES modules are singletons, so this is one object per window).
export const shared = {
  school: false,          // School mode forces English, no funny wording, no dim sum
  mode: 'en',             // chosen language mode: en | yue | both
  funny: 0,               // chosen fun level 0..3
  emoji: false,           // dialog emoji switch
  extra: new Map(),       // extra English -> Cantonese pairs registered by other modules
  pre: [],                // (text, node) => text, runs before translation
  post: [],               // (text, node) => text, runs after translation
  listeners: new Set(),
  refresh: () => {},      // replaced by the language module: re-runs the pipeline over the page
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
  emit() { for (const fn of this.listeners) { try { fn(); } catch { /* listener */ } } },
};
export const effectiveMode = () => (shared.school ? 'en' : shared.mode);
export const effectiveFunny = () => (shared.school ? 0 : shared.funny);

// Small DOM helpers for the settings sections.
export function switchHtml(id, on, label) { return `<button class="switch" role="switch" id="${id}" aria-checked="${!!on}" aria-label="${label}"></button>`; }
export function bindSwitch(el, onChange) {
  el.onclick = () => { const v = el.getAttribute('aria-checked') !== 'true'; el.setAttribute('aria-checked', String(v)); onChange(v); };
}
export function row(label, help, ctl) {
  return `<div class="setting"><span class="lbl">${label}</span><p class="help">${help}</p><div class="ctl">${ctl}</div></div>`;
}
