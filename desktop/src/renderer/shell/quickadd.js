// Quick add: a "+" beside every Settings list opens the matching editor right there.
import { openForm } from './form.js';

const SPEED_TYPES = [['schedule', 'On a schedule'], ['size', 'While a big torrent downloads'], ['process', 'While a game or app is open'], ['homeassistant', 'From Home Assistant'], ['vpn', 'When NordVPN is on or off']];
const torrentOptions = (d) => d.torrents().map((t) => [t.id, t.name]);
const preselected = (d) => (d.selected().length ? d.selected() : d.torrents().length === 1 ? [d.torrents()[0].id] : []);
const done = (d, notify, title, body = '') => { notify('ok', title, body); d.changed?.(); };

export const LIST_KINDS = [
  { kind: 'rss-feed', label: 'RSS feeds', plus: 'Add an RSS feed', where: 'rss' },
  { kind: 'rss-rule', label: 'RSS download rules', plus: 'Add an RSS rule', where: 'rss' },
  { kind: 'speed-rule', label: 'Smart speed limit rules', plus: 'Add a speed rule', where: null },
  { kind: 'category', label: 'Categories', plus: 'Give torrents a category', where: 'transfers' },
  { kind: 'tag', label: 'Tags', plus: 'Tag torrents', where: 'transfers' },
  { kind: 'tracker', label: 'Trackers', plus: 'Add trackers to torrents', where: 'transfers' },
  { kind: 'watch-folder', label: 'Watched folder', plus: 'Set the watched folder', where: null },
  { kind: 'scheduled', label: 'Scheduled settings rules', plus: 'Add a scheduled rule', where: 'tools' },
];

export function openQuickAdd(kind, d, returnTo) {
  const { call, notify } = d;
  const base = { returnTo };
  switch (kind) {
    case 'rss-feed':
      return openForm({ ...base, title: 'Add an RSS feed', lead: 'Paste the address of a feed. New items appear on the RSS page and can be downloaded by rules.', submit: 'Add feed',
        fields: [{ id: 'url', label: 'Feed address', check: 'url', hint: 'For example https://example.org/feed.xml', placeholder: 'https://example.org/feed.xml' }],
        onSubmit: async ({ url }) => { const r = await call('rss:add-feed', { url: url.trim() }); return r.ok ? { ok: true, r } : { ok: false, error: r.error || 'The feed could not be read.' }; },
        onDone: (r) => done(d, notify, 'Feed added', `${r?.r?.title || ''} ${r?.r?.items != null ? `· ${r.r.items} items` : ''}`.trim()) });
    case 'rss-rule':
      return openForm({ ...base, title: 'Add an RSS download rule', lead: 'Items whose title matches are added automatically. Patterns are regular expressions, matched without case.', submit: 'Save rule',
        fields: [
          { id: 'name', label: 'Rule name', check: 'name', placeholder: 'Ubuntu desktop' },
          { id: 'must', label: 'Must contain', check: 'regex', optional: true, hint: 'Leave empty to match anything.', placeholder: 'ubuntu.*desktop' },
          { id: 'not', label: 'Must not contain', check: 'regex', optional: true, placeholder: 'beta|rc' },
          { id: 'cat', label: 'Category', check: 'name', optional: true, opts: { max: 40 } },
          { id: 'path', label: 'Save to', check: 'path', optional: true, browse: () => d.pickFolder(), hint: 'Optional. Empty uses the default save folder.' },
          { id: 'on', label: 'Enabled', type: 'switch', value: true },
        ],
        onSubmit: async (v) => { const r = await call('rss:save-rule', { name: v.name.trim(), mustContain: v.must, mustNotContain: v.not, category: v.cat.trim(), savePath: v.path.trim(), enabled: v.on }); return r.ok ? { ok: true } : { ok: false, error: r.error }; },
        onDone: () => done(d, notify, 'Rule saved') });
    case 'speed-rule':
      return openForm({ ...base, title: 'Add a smart speed limit', lead: 'Caps speed while the condition holds. When several rules apply, the lowest cap wins.', submit: 'Save rule',
        fields: [
          { id: 'name', label: 'Rule name', check: 'name', placeholder: 'Gaming time' },
          { id: 'type', label: 'When', type: 'select', options: SPEED_TYPES, value: 'schedule' },
          { id: 'from', label: 'From', type: 'time', check: 'time', value: '18:00', when: (v) => v.type === 'schedule' },
          { id: 'to', label: 'To', type: 'time', check: 'time', value: '23:00', when: (v) => v.type === 'schedule', also: (v) => (v.from && v.from === v.to ? 'Start and end are the same time.' : '') },
          { id: 'days', label: 'Days', type: 'days', value: [0, 1, 2, 3, 4, 5, 6], when: (v) => v.type === 'schedule' },
          { id: 'gb', label: 'Torrent size of at least (GB)', check: 'number', opts: { min: 0.1, max: 100000, label: 'Size' }, value: '10', when: (v) => v.type === 'size' },
          { id: 'steam', label: 'Any Steam game', type: 'switch', value: true, when: (v) => v.type === 'process' },
          { id: 'names', label: 'App or game names', optional: true, hint: 'Separate with commas, for example cs2.exe, VALORANT.exe.', when: (v) => v.type === 'process', also: (v) => (!v.steam && !String(v.names).trim() ? 'Name at least one app, or turn on Steam games.' : '') },
          { id: 'entity', label: 'Home Assistant entity', when: (v) => v.type === 'homeassistant', placeholder: 'person.brother', also: (v) => (/^[a-z_]+\.[a-z0-9_]+$/.test(v.entity.trim()) ? '' : 'An entity looks like person.brother or switch.gaming_pc.') },
          { id: 'op', label: 'Is', type: 'select', options: [['is', 'is'], ['not', 'is not']], value: 'is', when: (v) => v.type === 'homeassistant' },
          { id: 'value', label: 'State', value: 'home', when: (v) => v.type === 'homeassistant' },
          { id: 'vpn', label: 'NordVPN is', type: 'select', options: [['on', 'on'], ['off', 'off']], value: 'on', when: (v) => v.type === 'vpn' },
          { id: 'dl', label: 'Download cap (KB/s, 0 for no cap)', check: 'number', opts: { min: 0, max: 1_000_000, integer: true }, value: '500' },
          { id: 'up', label: 'Upload cap (KB/s, 0 for no cap)', check: 'number', opts: { min: 0, max: 1_000_000, integer: true }, value: '100' },
        ],
        onSubmit: async (v) => {
          const when = { type: v.type };
          if (v.type === 'schedule') Object.assign(when, { from: v.from, to: v.to, days: v.days });
          if (v.type === 'size') when.minGb = +v.gb;
          if (v.type === 'process') Object.assign(when, { names: v.names, steam: v.steam });
          if (v.type === 'homeassistant') Object.assign(when, { entity: v.entity.trim(), op: v.op, value: v.value });
          if (v.type === 'vpn') when.state = v.vpn;
          const r = await call('speed:save-rule', { name: v.name.trim(), when, dlKb: +v.dl, upKb: +v.up, enabled: true });
          return r.ok ? { ok: true } : { ok: false, error: r.error };
        },
        onDone: () => done(d, notify, 'Speed rule saved') });
    case 'category':
      return openForm({ ...base, title: 'Give torrents a category', lead: 'Categories group torrents in the side rail. Pick the torrents to put in it.', submit: 'Set category',
        fields: [
          { id: 'cat', label: 'Category', check: 'name', opts: { max: 40 }, hint: 'Pick a short name such as Movies.', placeholder: 'Movies' },
          { id: 'ids', label: 'Torrents', type: 'torrents', options: torrentOptions(d), value: preselected(d) },
        ],
        onSubmit: async (v) => { const r = await call('torrents:set-category', { ids: v.ids, category: v.cat.trim() }); return r?.ok === false ? { ok: false, error: r.error } : { ok: true }; },
        onDone: () => done(d, notify, 'Category set') });
    case 'tag':
      return openForm({ ...base, title: 'Tag torrents', lead: 'A tag is a free-form label. It is added to the torrents you pick.', submit: 'Add tag',
        fields: [
          { id: 'tag', label: 'Tag', check: 'name', opts: { max: 30 }, placeholder: 'to watch' },
          { id: 'ids', label: 'Torrents', type: 'torrents', options: torrentOptions(d), value: preselected(d) },
        ],
        onSubmit: async (v) => {
          const tag = v.tag.trim();
          for (const id of v.ids) { const t = d.torrents().find((x) => x.id === id); const tags = [...new Set([...(t?.tags || []), tag])]; const r = await call('torrents:set-tags', { ids: [id], tags }); if (r?.ok === false) return { ok: false, error: r.error }; }
          return { ok: true };
        },
        onDone: () => done(d, notify, 'Tag added') });
    case 'tracker':
      return openForm({ ...base, title: 'Add trackers', lead: 'Extra announce addresses help a torrent find more peers. Separate several with spaces.', submit: 'Add trackers',
        fields: [
          { id: 'urls', label: 'Tracker addresses', type: 'textarea', check: 'trackers', placeholder: 'udp://tracker.example:1337/announce', hint: 'Allowed: udp://, http://, https:// and wss://.' },
          { id: 'ids', label: 'Torrents', type: 'torrents', options: torrentOptions(d), value: preselected(d) },
        ],
        onSubmit: async (v) => { for (const id of v.ids) { const r = await call('torrents:add-trackers', { id, urls: v.urls.trim().split(/\s+/).join(' ') }); if (r?.ok === false) return { ok: false, error: r.error }; } return { ok: true }; },
        onDone: () => done(d, notify, 'Trackers added') });
    case 'watch-folder':
      return openForm({ ...base, title: 'Set the watched folder', lead: 'Any .torrent file saved here is added automatically, then renamed to .added.', submit: 'Use this folder',
        fields: [{ id: 'dir', label: 'Folder', check: 'path', value: d.watchDir?.() || '', browse: d.hosted ? null : () => d.pickFolder(), hint: d.hosted ? 'A path on the server, for example /downloads/watch.' : 'Browse, or type a full path. Both are checked the same way.' }],
        onSubmit: async (v) => { await call('auto:set', { watchDir: v.dir.trim() }); return { ok: true }; },
        onDone: () => done(d, notify, 'Watched folder set') });
    case 'scheduled':
      return d.openTool('scheduled-settings', 'Scheduled settings rules');
    default: return null;
  }
}
