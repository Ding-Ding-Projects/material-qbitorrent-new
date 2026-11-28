// Loads every feature module, gives each its context, and builds the Tools page
// and the Settings > Extras section.
import tools from './group-tools.js';
import personal from './group-personal.js';
import safety from './group-safety.js';
import system from './group-system.js';
import docs from './group-docs.js';

export const FEATURES = [...tools, ...personal, ...safety, ...system, ...docs].filter((f) => f && f.id);
const CAT = { tools: 'Tools', personal: 'Personal', safety: 'Safety', system: 'System', docs: 'Documents and data' };

function store(id) {
  const k = (key) => `mqb.f.${id}.${key}`;
  return {
    get(key, fallback = null) { try { const v = localStorage.getItem(k(key)); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } },
    set(key, value) { try { localStorage.setItem(k(key), JSON.stringify(value)); } catch { /* storage off */ } },
  };
}

export function featureContext(base, f) {
  return { ...base, store: store(f.id), call: (action, ...args) => (base.api.feature ? base.api.feature(f.id, action, ...args) : Promise.resolve({ ok: false, error: 'Available in the desktop app.' })) };
}

export async function initFeatures(base) {
  for (const f of FEATURES) {
    if (!f.init) continue;
    try { await f.init(featureContext(base, f)); } catch (e) { console.error('feature init failed', f.id, e); }
  }
}

export async function renderTools(host, base, openId = null) {
  const esc = base.esc;
  const pages = FEATURES.filter((f) => f.render);
  const current = pages.find((f) => f.id === openId);
  if (current) {
    host.innerHTML = `<div class="row2" style="margin:0 0 12px"><button class="btn" id="tools-back">← All tools</button></div><div id="tool-host"></div>`;
    host.querySelector('#tools-back').onclick = () => renderTools(host, base);
    try { await current.render(host.querySelector('#tool-host'), featureContext(base, current)); } catch (e) { host.querySelector('#tool-host').innerHTML = `<div class="card"><p class="err-msg">${esc(e.message)}</p></div>`; }
    return;
  }
  const groups = {};
  for (const f of pages) (groups[f.category || 'tools'] ||= []).push(f);
  host.innerHTML = Object.entries(groups).map(([c, list]) => `<section><h2 style="font:700 22px var(--display);margin:18px 0 10px">${esc(CAT[c] || c)}</h2><div class="tool-grid">${list.map((f) => `<button class="tool-card" data-tool="${esc(f.id)}"><span class="tile" aria-hidden="true"><svg class="i" viewBox="0 0 24 24"><path d="${esc(f.icon || 'M4 6h16')}"/></svg></span><b>${esc(f.title)}</b><span>${esc(f.description || '')}</span></button>`).join('')}</div></section>`).join('') || '<p style="color:var(--muted)">No tools yet.</p>';
  host.querySelectorAll('[data-tool]').forEach((b) => (b.onclick = () => renderTools(host, base, b.dataset.tool)));
}

export async function renderExtras(host, base) {
  for (const f of FEATURES.filter((x) => x.settings)) {
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `<h2>${base.esc(f.title)}</h2><p>${base.esc(f.description || '')}</p><div class="feat-body"></div>`;
    host.appendChild(card);
    try { await f.settings(card.querySelector('.feat-body'), featureContext(base, f)); } catch (e) { card.querySelector('.feat-body').innerHTML = `<p class="err-msg">${base.esc(e.message)}</p>`; }
  }
}

export function featureCommands(base) {
  return FEATURES.flatMap((f) => { try { return f.commands ? f.commands(featureContext(base, f)) : []; } catch { return []; } });
}
