// One table of commands and key bindings. The keydown handler, the command
// palette, the context menus and the Help keyboard card all read this file,
// so a label can never disagree with the key that really runs the command.

// Destinations in page order. Ctrl+1 ... Ctrl+9 map to these, in this order.
export const TAB_ORDER = ['transfers', 'machines', 'activity', 'tools', 'rss', 'searchv', 'log', 'help', 'settings'];
export const TAB_LABEL = {
  transfers: 'Transfers', machines: 'Download machines', activity: 'Activity', tools: 'Tools', rss: 'RSS',
  searchv: 'Search', log: 'Log', help: 'Help', settings: 'Settings',
};

// scope: 'global' works everywhere (even while typing), 'idle' only when no text field has focus,
// 'list' only when focus is on the page itself or the torrent list and no dialog is open.
const BASE = [
  { id: 'palette', label: 'Command palette', keys: 'Ctrl+Shift+F', scope: 'global', help: 'Command palette' },
  { id: 'add', label: 'Add torrent', keys: 'Ctrl+N', scope: 'idle', help: 'Add a torrent' },
  { id: 'paste', label: 'Paste magnet link', keys: 'Ctrl+V', scope: 'idle', help: 'Paste a magnet link' },
  { id: 'pause', label: 'Pause selected', keys: 'Ctrl+P', scope: 'idle', help: 'Pause selected' },
  { id: 'resume', label: 'Resume selected', keys: 'Ctrl+R', scope: 'idle', help: 'Resume selected' },
  { id: 'remove', label: 'Remove selected', keys: 'Delete', scope: 'list', help: 'Remove selected' },
  { id: 'openFolder', label: 'Open the folder', keys: 'Enter', scope: 'list', help: 'Open the folder' },
  { id: 'copyMagnet', label: 'Copy magnet link', keys: 'Ctrl+M', scope: 'idle', help: 'Copy magnet link' },
  { id: 'selectAll', label: 'Select all visible', keys: 'Ctrl+A', scope: 'idle', help: 'Select all visible' },
  { id: 'invertSelection', label: 'Invert selection', keys: 'Ctrl+I', scope: 'idle', help: 'Invert the selection' },
  { id: 'toggleDetails', label: 'Toggle details panel', keys: 'Ctrl+D', scope: 'idle', help: 'Details panel' },
  { id: 'toggleRegex', label: 'Toggle regex search', keys: 'Alt+R', scope: 'global', help: 'Regex search' },
  { id: 'a11yMenu', label: 'Accessibility menu', keys: 'Alt+Shift+A', scope: 'global', help: 'Accessibility menu' },
  { id: 'notifications', label: 'Notifications', keys: 'Ctrl+Shift+N', scope: 'global', help: 'Notification centre' },
  { id: 'newTab', label: 'New tab catalogue', keys: 'Ctrl+T', scope: 'idle', help: 'New tab catalogue' },
  { id: 'closeTab', label: 'Close current tab', keys: 'Ctrl+W', scope: 'idle', help: 'Close the current tab' },
  { id: 'tabLeft', label: 'Move tab left', keys: 'Ctrl+Shift+ArrowLeft', scope: 'idle', help: 'Move the current tab left' },
  { id: 'tabRight', label: 'Move tab right', keys: 'Ctrl+Shift+ArrowRight', scope: 'idle', help: 'Move the current tab right' },
  // Commands without a key still live here so the palette and menus have one name for them.
  { id: 'pinTab', label: 'Pin or unpin current tab', keys: '', scope: 'idle' },
  { id: 'openEveryTab', label: 'Open every tab', keys: '', scope: 'idle' },
  { id: 'toggleSeeding', label: 'Toggle seeding', keys: '', scope: 'idle' },
  { id: 'toggleAlt', label: 'Toggle alternative speed limits', keys: '', scope: 'idle' },
  { id: 'create', label: 'Create a torrent', keys: '', scope: 'idle' },
  { id: 'recheck', label: 'Force recheck', keys: '', scope: 'idle' },
  { id: 'reannounce', label: 'Reannounce', keys: '', scope: 'idle' },
  { id: 'exportTorrent', label: 'Export .torrent', keys: '', scope: 'idle' },
  { id: 'share', label: 'Share selected torrent as a link', keys: '', scope: 'idle' },
  { id: 'moveToMachine', label: 'Move to a download machine', keys: '', scope: 'idle' },
  { id: 'tour', label: 'Take a tour', keys: '', scope: 'idle' },
  { id: 'copyHash', label: 'Copy info hash', keys: '', scope: 'idle' },
  { id: 'selectEvery', label: 'Select every match', keys: '', scope: 'idle' },
  { id: 'selectNone', label: 'Select none', keys: '', scope: 'idle' },
  { id: 'dismissAll', label: 'Dismiss all notifications', keys: '', scope: 'idle' },
  { id: 'clearRead', label: 'Clear read notifications', keys: '', scope: 'idle' },
];

export const tabCommandId = (view) => `go-${view}`;

// Ctrl+1 ... Ctrl+9 follow TAB_ORDER exactly.
const TAB_COMMANDS = TAB_ORDER.map((view, i) => ({
  id: tabCommandId(view), label: `Go to ${TAB_LABEL[view]}`, keys: `Ctrl+${i + 1}`, scope: 'global', tab: view,
  help: null,
}));

export const COMMANDS = [...BASE, ...TAB_COMMANDS];

const MOD_ORDER = ['Ctrl', 'Alt', 'Shift'];
const KEY_ALIASES = { del: 'delete', esc: 'escape', left: 'arrowleft', right: 'arrowright', up: 'arrowup', down: 'arrowdown', return: 'enter', space: ' ' };

export function parseBinding(spec) {
  if (!spec) return null;
  const parts = String(spec).split('+').map((p) => p.trim()).filter(Boolean);
  const b = { ctrl: false, alt: false, shift: false, key: '' };
  for (const p of parts) {
    const l = p.toLowerCase();
    if (l === 'ctrl' || l === 'control' || l === 'cmd' || l === 'mod') b.ctrl = true;
    else if (l === 'alt' || l === 'option') b.alt = true;
    else if (l === 'shift') b.shift = true;
    else b.key = KEY_ALIASES[l] || l;
  }
  return b.key ? b : null;
}

const KEY_DISPLAY = { delete: 'Del', arrowleft: 'Left', arrowright: 'Right', arrowup: 'Up', arrowdown: 'Down', ' ': 'Space', enter: 'Enter', escape: 'Esc' };

// The label shown in menus, the palette and Help comes from here, derived from the binding itself.
export function formatBinding(spec) {
  const b = typeof spec === 'string' ? parseBinding(spec) : spec;
  if (!b) return '';
  const mods = MOD_ORDER.filter((m) => b[m.toLowerCase()]);
  const key = KEY_DISPLAY[b.key] || (b.key.length === 1 ? b.key.toUpperCase() : b.key[0].toUpperCase() + b.key.slice(1));
  return [...mods, key].join('+');
}

// aria-keyshortcuts uses full key names.
export function ariaKeys(spec) {
  const b = parseBinding(spec);
  if (!b) return '';
  const key = { delete: 'Delete', arrowleft: 'ArrowLeft', arrowright: 'ArrowRight', enter: 'Enter', ' ': 'Space' }[b.key] || b.key.toUpperCase();
  return [b.ctrl && 'Control', b.alt && 'Alt', b.shift && 'Shift', key].filter(Boolean).join('+');
}

export function normalizeBinding(spec) {
  const b = parseBinding(spec);
  return b ? `${b.ctrl ? 'C' : ''}${b.alt ? 'A' : ''}${b.shift ? 'S' : ''}:${b.key}` : '';
}

export function matchEvent(e, spec) {
  const b = typeof spec === 'string' ? parseBinding(spec) : spec;
  if (!b) return false;
  const mod = !!(e.ctrlKey || e.metaKey);
  if (mod !== b.ctrl || !!e.altKey !== b.alt || !!e.shiftKey !== b.shift) return false;
  return String(e.key).toLowerCase() === b.key;
}

export const getCommand = (id) => COMMANDS.find((c) => c.id === id) || null;
export const keysFor = (id) => formatBinding(getCommand(id)?.keys || '');

// ctx: { typing: bool, modalOpen: bool, listFocus: bool, has(id): bool }
export function findCommand(e, ctx = {}) {
  for (const c of COMMANDS) {
    if (!c.keys || !matchEvent(e, c.keys)) continue;
    if (ctx.has && !ctx.has(c.id)) continue;
    if (c.scope === 'global') return c;
    if (c.scope === 'idle' && !ctx.typing && !ctx.modalOpen) return c;
    if (c.scope === 'list' && !ctx.typing && !ctx.modalOpen && ctx.listFocus) return c;
  }
  return null;
}

// Rows for the Help keyboard card, generated from the table.
export function helpRows() {
  const rows = [];
  for (const c of COMMANDS) if (c.keys && c.help) rows.push([formatBinding(c.keys), c.help]);
  rows.push([`Ctrl+1 to Ctrl+${TAB_ORDER.length}`, 'Go to the tabs in order']);
  return rows;
}

// Problems in the table: duplicate ids, or two commands answering to the same key in overlapping scopes.
export function validate(list = COMMANDS) {
  const problems = [];
  const ids = new Set();
  const keys = new Map();
  for (const c of list) {
    if (ids.has(c.id)) problems.push(`duplicate id ${c.id}`);
    ids.add(c.id);
    if (!c.keys) continue;
    const n = normalizeBinding(c.keys);
    if (!n) problems.push(`unparseable binding for ${c.id}`);
    if (keys.has(n)) problems.push(`${c.id} and ${keys.get(n)} share ${c.keys}`);
    keys.set(n, c.id);
  }
  return problems;
}
