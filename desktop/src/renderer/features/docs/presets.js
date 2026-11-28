// Starter presets for editors that open empty. Each preset says what it creates and sets.
// window.__mqbPresets = { list(kind), apply(kind, id, extra), kinds() }
import { cleanPatch } from '../system/schedule-core.js';

const KB = 1;
export const KINDS = {
  'rss-rule': { label: 'RSS rules', channel: 'rss:save-rule', blurb: 'Rules that pick items out of your feeds. Presets are created switched off.' },
  'speed-rule': { label: 'Smart speed rules', channel: 'speed:save-rule', blurb: 'Caps that apply while a condition is true. The lowest cap wins.' },
  'scheduled-settings': { label: 'Scheduled settings', channel: 'auto:set', blurb: 'Change the look on a schedule, or switch to the alternative speed limits at set hours.' },
  'torrent-creator': { label: 'Torrent creator', channel: null, blurb: 'Tracker sets for public Linux ISOs and a piece size that fits the total size.' },
  categories: { label: 'Categories', channel: 'torrents:set-category', blurb: 'Category names with a suggested folder.' },
};

/** Piece length (bytes) by total size, the usual 1,000 to 2,000 pieces rule of thumb. */
export function pieceSizeFor(totalBytes) {
  const MiB = 1024 * 1024; const GiB = 1024 * MiB; const n = +totalBytes || 0;
  const table = [[50 * MiB, 32], [150 * MiB, 64], [350 * MiB, 128], [512 * MiB, 256], [1 * GiB, 512], [2 * GiB, 1024], [4 * GiB, 2048], [8 * GiB, 4096], [16 * GiB, 8192]];
  for (const [limit, kib] of table) if (n < limit) return kib * 1024;
  return 16384 * 1024;
}
export const PIECE_TABLE = [['under 50 MiB', '32 KiB'], ['50 to 150 MiB', '64 KiB'], ['150 to 350 MiB', '128 KiB'], ['350 to 512 MiB', '256 KiB'], ['512 MiB to 1 GiB', '512 KiB'], ['1 to 2 GiB', '1 MiB'], ['2 to 4 GiB', '2 MiB'], ['4 to 8 GiB', '4 MiB'], ['8 to 16 GiB', '8 MiB'], ['16 GiB and over', '16 MiB']];

const LINUX_FEED_NOTE = 'It matches titles only. Add the feeds it should read in the RSS tab (an empty feed list means every feed).';
const rss = (id, title, mustContain, mustNotContain, category, extra = '') => ({
  id, title, description: `Matches titles like ${title}.`,
  creates: `One RSS rule named "${title}", switched off. ${LINUX_FEED_NOTE}${extra}`,
  sets: { mustContain, mustNotContain, category, enabled: false },
  payload: { name: title, mustContain, mustNotContain, category, savePath: '', enabled: false, feeds: [] },
});

const speed = (id, title, description, when, dlKb, upKb) => ({
  id, title, description,
  creates: `One smart speed rule named "${title}", switched on. Download cap ${dlKb ? `${dlKb} KB/s` : 'none'}, upload cap ${upKb ? `${upKb} KB/s` : 'none'}.`,
  sets: { when, dlKb, upKb },
  payload: { name: title, enabled: true, when, dlKb, upKb },
});

const PRESETS = {
  'rss-rule': [
    rss('ubuntu-desktop', 'Ubuntu desktop ISO', 'ubuntu.*desktop.*amd64', '(beta|daily|dev|testing)', 'Linux ISOs'),
    rss('debian-install', 'Debian installer', 'debian.*(netinst|dvd).*amd64', '(testing|weekly|daily)', 'Linux ISOs'),
    rss('fedora-workstation', 'Fedora Workstation', 'fedora.*workstation.*x86_64', '(beta|rawhide|nightly)', 'Linux ISOs'),
    rss('any-iso-stable', 'Any stable ISO', '\\.iso\\b', '(nightly|daily|beta|rc\\d+|alpha)', 'Linux ISOs', ' It accepts any title that mentions an ISO file and skips pre-release words.'),
  ],
  'speed-rule': [
    speed('working-hours', 'Working hours', 'Leaves bandwidth for video calls on weekdays, 09:00 to 17:00.', { type: 'schedule', from: '09:00', to: '17:00', days: [1, 2, 3, 4, 5] }, 2048 * KB, 256 * KB),
    speed('large-downloads', 'Large downloads, gentle', 'Caps speed while any download of 10 GB or more is running.', { type: 'size', minGb: 10 }, 8192 * KB, 512 * KB),
    speed('while-gaming', 'While gaming', 'Caps speed while a game launcher or game is running. Desktop app only.', { type: 'process', names: 'steam.exe, EpicGamesLauncher.exe', steam: true }, 512 * KB, 128 * KB),
    speed('vpn-off', 'VPN is off', 'Keeps traffic very low while the VPN is disconnected.', { type: 'vpn', state: 'off' }, 64 * KB, 16 * KB),
  ],
  'scheduled-settings': [
    {
      id: 'dark-at-night', title: 'Dark theme at night', description: 'Dark theme from 21:00 to 07:00, every day.', target: 'local',
      creates: 'One scheduled-settings rule. The earlier theme comes back when the window ends.', sets: { 'appearance.theme': 'dark' },
      payload: { id: 'preset-dark-at-night', name: 'Dark theme at night', enabled: true, days: [], from: '21:00', to: '07:00', patch: { 'appearance.theme': 'dark' } },
    },
    {
      id: 'calm-evenings', title: 'Calm evenings', description: 'Motion off and sounds off from 22:00 to 07:00.', target: 'local',
      creates: 'One scheduled-settings rule. The earlier values come back when the window ends.', sets: { 'appearance.motion': 'off', 'appearance.sounds': false },
      payload: { id: 'preset-calm-evenings', name: 'Calm evenings', enabled: true, days: [], from: '22:00', to: '07:00', patch: { 'appearance.motion': 'off', 'appearance.sounds': false } },
    },
    {
      id: 'daytime-alt-limits', title: 'Alternative limits on weekdays', description: 'Uses the alternative speed limits 08:00 to 18:00, Monday to Friday.', target: 'auto',
      creates: 'Turns the speed-limit scheduler on for weekdays 08:00 to 18:00. The alternative limits keep their current values.', sets: { schedule: { enabled: true, from: '08:00', to: '18:00', days: [1, 2, 3, 4, 5] } },
      payload: { schedule: { enabled: true, from: '08:00', to: '18:00', days: [1, 2, 3, 4, 5] } },
    },
    {
      id: 'night-alt-limits', title: 'Alternative limits overnight', description: 'Uses the alternative speed limits 23:00 to 07:00, every day.', target: 'auto',
      creates: 'Turns the speed-limit scheduler on for 23:00 to 07:00, every day.', sets: { schedule: { enabled: true, from: '23:00', to: '07:00', days: [0, 1, 2, 3, 4, 5, 6] } },
      payload: { schedule: { enabled: true, from: '23:00', to: '07:00', days: [0, 1, 2, 3, 4, 5, 6] } },
    },
  ],
  'torrent-creator': [
    {
      id: 'linux-iso-trackers', title: 'Public trackers for Linux ISOs', description: 'Open trackers that accept any torrent, for sharing a distribution image.',
      creates: 'Nothing is created yet. Copy the tracker list into the creator, or keep it as the default.', sets: { isPrivate: false },
      payload: { trackers: ['udp://tracker.opentrackr.org:1337/announce', 'udp://open.stealth.si:80/announce', 'udp://tracker.torrent.eu.org:451/announce', 'udp://exodus.desync.com:6969/announce'], isPrivate: false, comment: '' },
    },
    {
      id: 'ubuntu-trackers', title: 'Ubuntu release trackers', description: 'The trackers Ubuntu lists for its own images.',
      creates: 'Nothing is created yet. Copy the tracker list into the creator.', sets: { isPrivate: false },
      payload: { trackers: ['https://torrent.ubuntu.com/announce', 'https://ipv6.torrent.ubuntu.com/announce'], isPrivate: false, comment: '' },
    },
    {
      id: 'debian-trackers', title: 'Debian tracker', description: 'The tracker Debian lists for its images.',
      creates: 'Nothing is created yet. Copy the tracker list into the creator.', sets: { isPrivate: false },
      payload: { trackers: ['http://bttracker.debian.org:6969/announce'], isPrivate: false, comment: '' },
    },
    {
      id: 'piece-size-auto', title: 'Piece size from total size', description: 'Picks a piece length that keeps the torrent at about 1,000 to 2,000 pieces.',
      creates: 'Nothing is created yet. Enter the total size to see the piece length to use.', sets: { pieceLength: 'by size' },
      payload: { table: PIECE_TABLE },
    },
  ],
  categories: [
    { id: 'linux-isos', title: 'Linux ISOs', description: 'For distribution images.', creates: 'The category "Linux ISOs".', sets: { name: 'Linux ISOs' }, payload: { name: 'Linux ISOs', savePath: '' } },
    { id: 'media', title: 'Video, music and books', description: 'Three categories for media.', creates: 'The categories "Video", "Music" and "Books".', sets: { names: ['Video', 'Music', 'Books'] }, payload: { names: ['Video', 'Music', 'Books'] } },
    { id: 'software', title: 'Software and games', description: 'Two categories for installers.', creates: 'The categories "Software" and "Games".', sets: { names: ['Software', 'Games'] }, payload: { names: ['Software', 'Games'] } },
  ],
};

let bound = { call: null, storage: null };
export function bind({ call, storage } = {}) { bound = { call: call || bound.call, storage: storage || bound.storage || (typeof localStorage !== 'undefined' ? localStorage : null) }; }

export const kinds = () => Object.entries(KINDS).map(([id, k]) => ({ id, label: k.label, blurb: k.blurb }));
export const list = (kind) => (PRESETS[kind] || []).map((p) => ({ ...p, payload: structuredClone(p.payload) }));

/** Checks a preset's payload with the same rules automation applies. Returns an error string or ''. */
export function validate(kind, payload) {
  if (kind === 'rss-rule') {
    if (!payload.name) return 'Give the rule a name.';
    for (const p of [payload.mustContain, payload.mustNotContain]) { if (p) { try { new RegExp(p); } catch { return `Not a valid pattern: ${p}`; } } }
  } else if (kind === 'speed-rule') {
    if (!payload.name) return 'Give the rule a name.';
    if (!['schedule', 'size', 'process', 'vpn', 'homeassistant'].includes(payload.when?.type)) return 'Pick when the rule applies.';
    if (!(payload.dlKb > 0) && !(payload.upKb > 0)) return 'Set a download cap, an upload cap, or both.';
  } else if (kind === 'scheduled-settings' && payload.patch) {
    if (!Object.keys(cleanPatch(payload.patch)).length) return 'This rule changes no known setting.';
  }
  return '';
}

/** Applies a preset. Returns { ok, message, created? }. `extra.ids` lets a category preset tag selected torrents. */
export async function apply(kind, id, extra = {}) {
  const p = (PRESETS[kind] || []).find((x) => x.id === id);
  if (!p) return { ok: false, error: 'That preset does not exist.' };
  const payload = structuredClone(p.payload);
  const bad = validate(kind, payload);
  if (bad) return { ok: false, error: bad };
  const call = bound.call; const store = bound.storage;
  const keep = (key, value) => { try { store?.setItem(`mqb.f.blank-editors.${key}`, JSON.stringify(value)); } catch { /* storage off */ } };
  try {
    if (kind === 'rss-rule' || kind === 'speed-rule') {
      if (!call) return { ok: false, error: 'Available in the desktop app and the web app, not in a plain browser page.' };
      const res = await call(KINDS[kind].channel, payload);
      if (res && res.ok === false) return { ok: false, error: res.error || 'The app did not accept the preset.' };
      return { ok: true, message: p.creates, created: payload };
    }
    if (kind === 'scheduled-settings') {
      if (p.target === 'auto') {
        if (!call) return { ok: false, error: 'Available in the desktop app and the web app, not in a plain browser page.' };
        await call('auto:set', payload);
        return { ok: true, message: p.creates, created: payload };
      }
      const key = 'mqb.f.scheduled-settings.rules';
      let rules = []; try { rules = JSON.parse(store?.getItem(key) || '[]'); } catch { rules = []; }
      rules = rules.filter((r) => r.id !== payload.id).concat({ ...payload, patch: cleanPatch(payload.patch) });
      store?.setItem(key, JSON.stringify(rules));
      return { ok: true, message: `${p.creates} It runs within a minute.`, created: payload };
    }
    if (kind === 'torrent-creator') { keep('creator', payload); return { ok: true, message: 'Saved as the starting point for the next torrent you create.', created: payload }; }
    if (kind === 'categories') {
      const names = payload.names || [payload.name];
      keep('categories', names);
      if (extra.ids?.length && call && names.length === 1) { await call(KINDS.categories.channel, { ids: extra.ids, category: names[0] }); return { ok: true, message: `Put ${extra.ids.length} torrent(s) in "${names[0]}".`, created: payload }; }
      return { ok: true, message: `${p.creates} Categories appear in the side list once a torrent uses them, so pick a torrent and choose the category in its details.`, created: payload };
    }
  } catch (e) { return { ok: false, error: e.message }; }
  return { ok: false, error: 'Unknown preset kind.' };
}

if (typeof window !== 'undefined') window.__mqbPresets = { list, apply, kinds };
