// Toasts and the notification centre. Errors stay until dismissed, warnings have their own
// colour and icon, toasts can carry action buttons, and the centre keeps the last 200 entries.

export const NOTIFY_KEY = 'mqb.notifications';
export const MAX_ENTRIES = 200;
const MAX_TOASTS = 6;

export const KINDS = ['ok', 'info', 'warn', 'bad'];
// Pure helpers (also used by the tests).
export function trimEntries(list, max = MAX_ENTRIES) { return list.slice(0, max); }
export function parseEntries(raw) {
  try {
    const v = JSON.parse(raw || '[]');
    if (!Array.isArray(v)) return [];
    return trimEntries(v.filter((n) => n && typeof n.title === 'string').map((n) => ({
      id: String(n.id || `${n.at}-${Math.random().toString(36).slice(2, 7)}`), kind: KINDS.includes(n.kind) ? n.kind : 'info',
      title: n.title, body: String(n.body ?? ''), at: Number(n.at) || Date.now(), read: !!n.read,
    })));
  } catch { return []; }
}
export function filterEntries(list, q, regex = false) {
  const text = String(q || '').trim();
  if (!text) return list;
  let test;
  if (regex) { try { const re = new RegExp(text, 'i'); test = (s) => re.test(s); } catch { return list; } }
  else { const low = text.toLowerCase(); test = (s) => s.toLowerCase().includes(low); }
  return list.filter((n) => test(`${n.title} ${n.body} ${n.kind}`));
}
export const unreadCount = (list) => list.filter((n) => !n.read).length;

const ICON = {
  ok: 'M20 6 9 17l-5-5',
  bad: 'M15 9l-6 6M9 9l6 6M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18',
  warn: 'M12 8v5m0 3h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0',
  info: 'M12 16v-5m0-3h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18',
};
const X = 'M6 6l12 12M18 6 6 18';
const TRASH = 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3';
const svg = (d) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// deps: { $, sound(kind), attachRegexBuilder, storage }
export function createNotifier({ $, sound = () => {}, attachRegexBuilder, storage = globalThis.localStorage }) {
  let entries = parseEntries(storage?.getItem(NOTIFY_KEY));
  let query = '';
  let regexOn = false;
  const live = new Map(); // id -> toast element
  const persist = () => { try { storage?.setItem(NOTIFY_KEY, JSON.stringify(entries)); } catch { /* storage off */ } };
  const bell = () => $('#btn-bell');
  function updateBell() {
    const n = unreadCount(entries);
    const b = bell();
    if (!b) return;
    b.setAttribute('aria-label', n ? `Notifications, ${n} unread` : 'Notifications');
    let badge = b.querySelector('.badge');
    if (n && !badge) { badge = document.createElement('span'); badge.className = 'badge'; badge.setAttribute('aria-hidden', 'true'); b.appendChild(badge); }
    if (badge) { badge.textContent = n > 99 ? '99+' : String(n); badge.hidden = !n; }
  }

  function dismissToast(id, { markRead = true } = {}) {
    const el = live.get(id);
    if (el) {
      live.delete(id);
      el.classList.add('leaving');
      setTimeout(() => el.remove(), document.documentElement.classList.contains('motion') ? 300 : 0);
    }
    if (markRead) { const e = entries.find((n) => n.id === id); if (e && !e.read) { e.read = true; persist(); updateBell(); if (!$('#drawer').hidden) renderDrawer(); } }
  }

  function notify(kind, title, body = '', opts = {}) {
    if (!KINDS.includes(kind)) kind = 'info';
    const { burst = false, actions = [] } = opts;
    sound(kind === 'bad' ? 'error' : burst ? 'done' : kind === 'ok' ? 'add' : 'click');
    const id = `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    entries.unshift({ id, kind, title: String(title), body: String(body ?? ''), at: Date.now(), read: false });
    entries = trimEntries(entries);
    persist();
    updateBell();
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.setAttribute('role', kind === 'bad' ? 'alert' : 'status');
    el.innerHTML = `<span class="ti">${svg(ICON[kind])}</span><div class="tbody"><b>${esc(title)}</b><span>${esc(body)}</span></div><button class="iconbtn x" aria-label="Dismiss">${svg(X)}</button>`;
    if (actions.length) {
      const bar = document.createElement('div');
      bar.className = 'tact';
      actions.forEach((a) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'btn'; b.textContent = a.label;
        b.onclick = () => { dismissToast(id); try { a.run?.(); } catch (e) { console.error(e); } };
        bar.appendChild(b);
      });
      el.querySelector('.tbody').appendChild(bar);
    }
    if (burst) {
      const b = document.createElement('div');
      b.className = 'burst';
      for (let i = 0; i < 14; i++) {
        const p = document.createElement('i');
        const a = (i / 14) * Math.PI * 2;
        p.style.setProperty('--dx', `${Math.cos(a) * 90}px`);
        p.style.setProperty('--dy', `${Math.sin(a) * 60}px`);
        p.style.background = i % 2 ? 'var(--accent)' : 'var(--ok)';
        b.appendChild(p);
      }
      el.appendChild(b);
    }
    el.querySelector('.x').onclick = () => dismissToast(id);
    const host = $('#toasts');
    host.appendChild(el);
    live.set(id, el);
    // Errors never time out. Everything else leaves by itself; an action toast stays a little longer.
    if (kind !== 'bad') setTimeout(() => dismissToast(id, { markRead: false }), actions.length ? 12000 : kind === 'warn' ? 8000 : 5000);
    // Keep the screen readable: drop the oldest non-error toasts first (they stay in the centre).
    while (live.size > MAX_TOASTS) {
      const old = [...live.entries()].find(([k]) => entries.find((n) => n.id === k)?.kind !== 'bad') || [...live.entries()][0];
      dismissToast(old[0], { markRead: false });
    }
    if (!$('#drawer').hidden) renderDrawer();
    return id;
  }

  function dismissAll() {
    [...live.keys()].forEach((id) => dismissToast(id, { markRead: false }));
    entries.forEach((n) => { n.read = true; });
    persist(); updateBell(); renderDrawer();
  }
  function clearRead() { entries = entries.filter((n) => !n.read); persist(); updateBell(); renderDrawer(); }
  function clearAll() { entries = []; persist(); updateBell(); renderDrawer(); }

  function renderDrawer() {
    const d = $('#drawer');
    const keep = document.activeElement?.id === 'drawer-q' ? { start: document.activeElement.selectionStart } : null;
    const shown = filterEntries(entries, query, regexOn);
    const unread = unreadCount(entries);
    d.setAttribute('role', 'dialog');
    d.innerHTML = `<h2>Notifications<span class="count-pill" aria-live="polite">${unread ? `${unread} unread` : 'all read'}</span><button class="iconbtn" style="margin-left:auto" id="drawer-clear" aria-label="Clear all" title="Clear all">${svg(TRASH)}</button><button class="iconbtn" id="drawer-close" aria-label="Close">${svg(X)}</button></h2>
      <div class="drawer-tools"><label class="search"><span class="sr-only">Search notifications</span><input id="drawer-q" placeholder="Search notifications" autocomplete="off" value="${esc(query)}"><button class="iconbtn" id="drawer-rx" aria-pressed="${regexOn}" aria-label="Use regular expression" title="Regex">${svg('M17 3v10M12.7 5.5l8.6 5M12.7 10.5l8.6-5M4 21a2 2 0 1 0 4 0 2 2 0 0 0-4 0')}</button></label>
      <div class="drawer-btns"><button class="btn" id="drawer-dismiss">Dismiss all</button><button class="btn" id="drawer-clear-read">Clear read</button></div></div>
      <div id="drawer-list" role="list">` +
      (shown.length ? shown.map((n) => `<div class="item nitem ${n.kind} ${n.read ? 'read' : ''}" role="listitem"><span class="ti">${svg(ICON[n.kind])}</span><div><b>${esc(n.title)}</b><div>${esc(n.body)}</div><time>${new Date(n.at).toLocaleString()}</time></div></div>`).join('')
        : `<p style="color:var(--muted)">${entries.length ? 'No notification matches your search.' : 'Nothing yet. Finished downloads and problems show up here.'}</p>`) + '</div>';
    $('#drawer-clear').onclick = clearAll;
    $('#drawer-close').onclick = closeDrawer;
    $('#drawer-dismiss').onclick = dismissAll;
    $('#drawer-clear-read').onclick = clearRead;
    const q = $('#drawer-q');
    q.oninput = () => { query = q.value; renderDrawer(); };
    $('#drawer-rx').onclick = () => { regexOn = !regexOn; renderDrawer(); };
    if (attachRegexBuilder) attachRegexBuilder(q, { sample: () => entries.map((n) => n.title), onApply: () => { regexOn = true; query = q.value; renderDrawer(); } });
    if (keep) { q.focus(); try { q.setSelectionRange(keep.start, keep.start); } catch { /* not supported */ } }
  }
  let opener = null;
  function openDrawer() {
    opener = document.activeElement;
    const d = $('#drawer');
    d.hidden = false;
    renderDrawer();
    entries.forEach((n) => { n.read = true; }); // seen now; "Clear read" removes them
    persist(); updateBell();
    d.querySelector('#drawer-q')?.focus();
  }
  function closeDrawer() {
    $('#drawer').hidden = true;
    if (opener && document.contains(opener)) opener.focus();
    opener = null;
  }
  function toggleDrawer() { $('#drawer').hidden ? openDrawer() : closeDrawer(); }
  updateBell();
  return { notify, openDrawer, closeDrawer, toggleDrawer, dismissAll, clearRead, entries: () => entries, renderDrawer };
}
