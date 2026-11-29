// Shared automation for the desktop app and the hosted server:
// share limits, download queue, alternative speed limits with a scheduler,
// a watched folder, RSS feeds with auto-download rules, and an execution log.
import fs from 'node:fs/promises';
import fssync from 'node:fs';
import path from 'node:path';
import { XMLParser } from 'fast-xml-parser';
import { parseMagnet } from '../shared/magnet.js';

export const AUTOMATION_DEFAULTS = () => ({
  maxRatio: 0, // 0 = no limit
  maxSeedMinutes: 0,
  limitAction: 'pause', // pause | remove
  maxActiveDownloads: 0, // 0 = unlimited
  altLimits: { dl: 512 * 1024, up: 128 * 1024 },
  altEnabled: false,
  schedule: { enabled: false, from: '08:00', to: '23:00', days: [1, 2, 3, 4, 5] },
  watchDir: '',
  rss: { refreshMinutes: 30, autoDownload: true, feeds: [], rules: [] },
  goals: {}, // torrent id -> { type: 'percent' | 'bytes', value, reached?, at? }
  seeding: false, // off by default: finished torrents stop instead of uploading
  stoppedBySeedOff: [],
  vpnRotation: { enabled: false, everyGb: 2, everyMinutes: 0, sameCountry: true },
  // Smart speed limits: every active rule caps speed; the lowest cap wins.
  speedRules: [],
  homeAssistant: { url: '', tokenEnc: '' },
  defaultGoal: null, // { type, value } applied to newly added torrents, or null
});

/** Has this torrent reached its partial-download goal? */
export function goalReached(goal, t) {
  if (!goal || !t) return false;
  if (goal.type === 'percent') return t.progress * 100 >= goal.value;
  if (goal.type === 'bytes') return (t.size ? t.progress * t.size : t.downloaded || 0) >= goal.value;
  return false;
}

const XML = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@' });
const asArray = (x) => (Array.isArray(x) ? x : x == null ? [] : [x]);
const text = (x) => (typeof x === 'object' && x !== null ? x['#text'] ?? '' : x ?? '');

export function parseFeed(xml) {
  const doc = XML.parse(xml);
  const channel = doc?.rss?.channel;
  if (channel) {
    return {
      title: text(channel.title),
      items: asArray(channel.item).map((it) => {
        const enc = asArray(it.enclosure)[0];
        const link = (enc && enc['@url']) || text(it.link) || '';
        const magnet = asArray(it['torrent:magnetURI'] ?? it.magnetURI)[0];
        return { id: text(it.guid) || link || text(it.title), title: text(it.title), link: text(magnet) || link, date: text(it.pubDate) || '', size: +(enc?.['@length'] || 0) };
      }),
    };
  }
  const feed = doc?.feed;
  if (feed) {
    return {
      title: text(feed.title),
      items: asArray(feed.entry).map((e) => {
        const links = asArray(e.link);
        const l = links.find((x) => x['@type'] === 'application/x-bittorrent') || links.find((x) => String(x['@href'] || '').startsWith('magnet:')) || links[0];
        return { id: text(e.id) || l?.['@href'], title: text(e.title), link: l?.['@href'] || '', date: text(e.updated) || '', size: 0 };
      }),
    };
  }
  throw new Error('This address did not return an RSS or Atom feed.');
}

export function ruleMatches(rule, title) {
  if (!rule.enabled) return false;
  const re = (p) => { try { return p ? new RegExp(p, 'i') : null; } catch { return null; } };
  const must = re(rule.mustContain);
  const not = re(rule.mustNotContain);
  if (rule.mustContain && !must) return false;
  if (must && !must.test(title)) return false;
  if (not && not.test(title)) return false;
  return true;
}

function minutesOf(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || '');
  return m ? +m[1] * 60 + +m[2] : null;
}
export function scheduleActive(schedule, now = new Date()) {
  if (!schedule?.enabled) return false;
  if (!schedule.days?.includes(now.getDay())) return false;
  const from = minutesOf(schedule.from);
  const to = minutesOf(schedule.to);
  if (from == null || to == null) return false;
  const cur = now.getHours() * 60 + now.getMinutes();
  return from <= to ? cur >= from && cur < to : cur >= from || cur < to;
}

/**
 * Does a speed rule apply right now?
 * facts: { now, torrents, processes: string[] | null, vpnOn: boolean | null, ha: Map(entity -> state) }
 */
export function ruleActive(rule, facts) {
  if (!rule?.enabled) return false;
  const w = rule.when || {};
  switch (w.type) {
    case 'schedule': return scheduleActive({ enabled: true, from: w.from, to: w.to, days: w.days || [0, 1, 2, 3, 4, 5, 6] }, facts.now);
    case 'size': {
      const min = (+w.minGb || 0) * 1073741824;
      return facts.torrents.some((t) => t.progress < 1 && t.state !== 'paused' && t.size >= min);
    }
    case 'process': {
      if (!facts.processes) return false;
      const names = String(w.names || '').split(/[,\n]/).map((x) => x.trim().toLowerCase()).filter(Boolean);
      return facts.processes.some((p) => {
        const lp = p.toLowerCase();
        if (w.steam && /steamapps[\\/]common[\\/]/i.test(p)) return true;
        return names.some((n) => lp.endsWith(n) || lp.includes(`/${n}`) || lp.includes(`\\${n}`) || lp === n);
      });
    }
    case 'vpn': return facts.vpnOn != null && (w.state === 'on' ? facts.vpnOn : !facts.vpnOn);
    case 'homeassistant': {
      const st = facts.ha?.get(w.entity);
      if (st == null) return false;
      const want = String(w.value ?? '').trim().toLowerCase();
      const got = String(st).toLowerCase();
      return w.op === 'not' ? got !== want : got === want;
    }
    default: return false;
  }
}

/** Combine base limits with every active cap: the lowest positive value wins (-1 = unlimited). */
export function combineLimits(base, caps) {
  const pick = (k) => {
    const vals = [base?.[k], ...caps.map((c) => c?.[k])].map((v) => +v).filter((v) => v > 0);
    return vals.length ? Math.min(...vals) : -1;
  };
  return { dl: pick('dl'), up: pick('up') };
}

export class Automation {
  constructor({ getEngine, getSettings, saveSettings, dataDir, onEvent, fetchImpl = fetch, getRotator = () => null, listProcesses = null, getVpnOn = null, decrypt = (x) => x, encrypt = (x) => x }) {
    this.listProcesses = listProcesses; // async () => string[] (process paths or names), desktop only
    this.getVpnOn = getVpnOn; // async () => boolean | null
    this.decrypt = decrypt; this.encrypt = encrypt;
    this.facts = { processes: null, vpnOn: null, ha: new Map(), at: 0 };
    this.activeRules = [];
    this.getRotator = getRotator; // (key) => async () => ({ ok, server, ip }) or null
    this.rot = new Map(); // key -> { bytes, since, last: Map(torrentId -> downloaded), busy }
    this.getEngine = getEngine;
    this.getSettings = getSettings;
    this.saveSettings = saveSettings;
    this.dataDir = dataDir;
    this.onEvent = onEvent ?? (() => {});
    this.fetch = fetchImpl;
    this.log = [];
    this.rssState = { feeds: {}, seen: [] };
    this.timers = [];
    this.watcher = null;
    this.queuedByApp = new Set();
    this.seedStart = new Map();
    this.altApplied = null;
  }

  get cfg() {
    // Fill in missing keys in place so every caller shares one object.
    const s = this.getSettings();
    const d = AUTOMATION_DEFAULTS();
    const a = (s.automation ||= {});
    for (const [k, v] of Object.entries(d)) if (a[k] === undefined) a[k] = v;
    for (const k of ['rss', 'schedule', 'vpnRotation', 'homeAssistant']) for (const [k2, v2] of Object.entries(d[k])) if (a[k][k2] === undefined) a[k][k2] = v2;
    return a;
  }

  note(level, message) {
    const entry = { at: new Date().toISOString(), level, message };
    this.log.push(entry);
    if (this.log.length > 1000) this.log.shift();
    this.onEvent({ type: 'log', ...entry });
  }

  async start() {
    try { this.rssState = JSON.parse(await fs.readFile(path.join(this.dataDir, 'rss.json'), 'utf8')); } catch { /* first run */ }
    this.timers.push(setInterval(() => this.tick().catch((e) => this.note('error', `Automation: ${e.message}`)), 5000));
    this.timers.push(setInterval(() => this.refreshAllFeeds().catch(() => {}), 60_000));
    this.restartWatch();
    this.refreshAllFeeds().catch(() => {});
    this.note('info', 'Automation started');
  }

  stop() {
    this.timers.forEach(clearInterval);
    this.timers = [];
    this.watcher?.close();
  }

  // ---------- limits, queue, scheduler ----------
  async tick() {
    const engine = this.getEngine();
    if (!engine) return;
    const c = this.cfg;
    const list = engine.list();

    // Speed limits: base, alternative (manual or scheduled) and smart rules; the lowest cap wins.
    await this.refreshFacts();
    const alt = c.altEnabled || scheduleActive(c.schedule);
    const facts = { now: new Date(), torrents: list, ...this.facts };
    const active = (c.speedRules || []).filter((r) => ruleActive(r, facts));
    const base = this.getSettings().limits || { dl: -1, up: -1 };
    const caps = [...(alt ? [c.altLimits] : []), ...active.map((r) => ({ dl: (+r.dlKb || 0) * 1024, up: (+r.upKb || 0) * 1024 }))];
    const want = combineLimits(base, caps);
    const key = JSON.stringify(want);
    const names = active.map((r) => r.name).join(', ');
    if (key !== this.appliedKey || Date.now() - (this.appliedAt || 0) > 30_000) {
      await engine.setLimits(want);
      const changed = key !== this.appliedKey;
      this.appliedKey = key; this.appliedAt = Date.now();
      if (changed) {
      const kb = (v) => (v > 0 ? `${Math.round(v / 1024)} KB/s` : 'unlimited');
      this.note('info', `Speed limits now ↓ ${kb(want.dl)} ↑ ${kb(want.up)}${alt ? ' (alternative limits)' : ''}${names ? ` because of: ${names}` : ''}`);
      this.onEvent({ type: 'speed-limits', limits: want, rules: active.map((r) => r.name), alt });
      }
    }
    if (alt !== this.altApplied) { this.altApplied = alt; this.onEvent({ type: 'alt-limits', on: alt }); }
    this.activeRules = active.map((r) => r.name);

    // Seeding off: finished torrents stop instead of uploading.
    c.stoppedBySeedOff ||= [];
    if (!c.seeding) {
      const done = list.filter((t) => t.progress >= 1 && t.state === 'seeding');
      if (done.length) {
        await engine.pause(done.map((t) => t.id));
        c.stoppedBySeedOff = [...new Set([...c.stoppedBySeedOff, ...done.map((t) => t.id)])];
        await this.saveSettings();
        for (const t of done) this.note('info', `${t.name}: finished, seeding is off so it stopped`);
      }
    }

    // NordVPN rotation: switch to a different server every N GB downloaded and/or N minutes.
    const r = c.vpnRotation || {};
    if (r.enabled) {
      const groups = new Map();
      for (const t of list) { const k = t.machine || 'local'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); }
      for (const [key, ts] of groups) {
        const rotate = this.getRotator(key);
        if (!rotate) continue;
        const st = this.rot.get(key) || { bytes: 0, since: Date.now(), last: new Map(), busy: false };
        for (const t of ts) { const prev = st.last.get(t.id); const now = t.downloaded || 0; if (prev != null && now > prev) st.bytes += now - prev; st.last.set(t.id, now); }
        this.rot.set(key, st);
        const byBytes = r.everyGb > 0 && st.bytes >= r.everyGb * 1073741824;
        const byTime = r.everyMinutes > 0 && Date.now() - st.since >= r.everyMinutes * 60_000 && ts.some((t) => t.dlspeed > 0 || t.upspeed > 0);
        if ((byBytes || byTime) && !st.busy) {
          st.busy = true;
          this.onEvent({ type: 'vpn-rotating', key });
          rotate().then((res) => {
            st.bytes = 0; st.since = Date.now(); st.busy = false;
            this.note(res?.ok ? 'info' : 'warn', res?.ok ? `NordVPN changed server${key !== 'local' ? ` in ${key}` : ''}: ${res.server || ''} ${res.ip ? `(${res.ip})` : ''}`.trim() : `NordVPN server change failed: ${res?.error || 'unknown'}`);
            this.onEvent({ type: 'vpn-rotated', key, ...res });
          }).catch((e) => { st.busy = false; this.note('warn', `NordVPN server change failed: ${e.message}`); });
        }
      }
    }

    // Partial-download goals: pause at the goal, keep the data, finish later on Resume.
    const goals = c.goals || {};
    for (const [id, g] of Object.entries(goals)) {
      const t = list.find((x) => x.id === id);
      if (!t) continue;
      if (t.progress >= 1) { delete goals[id]; await this.saveSettings(); continue; }
      if (g.reached) {
        // The user pressed Resume after the goal: drop the goal so the rest finishes.
        if (t.state !== 'paused' && t.state !== 'error') { delete goals[id]; await this.saveSettings(); this.note('info', `${t.name}: resumed after its goal, finishing the rest`); }
        continue;
      }
      if (goalReached(g, t)) {
        await engine.pause([id]);
        g.reached = true; g.at = new Date().toISOString();
        await this.saveSettings();
        const what = g.type === 'percent' ? `${g.value}%` : `${(g.value / 1073741824).toFixed(g.value % 1073741824 ? 1 : 0)} GB`;
        this.note('info', `${t.name}: reached its goal of ${what}, paused. Resume to finish the rest.`);
        this.onEvent({ type: 'goal-reached', id, name: t.name, goal: what });
      }
    }

    // Share limits.
    for (const t of list) {
      if (t.progress < 1 || t.state === 'paused' || t.state === 'completed') { this.seedStart.delete(t.id); continue; }
      if (!this.seedStart.has(t.id)) this.seedStart.set(t.id, Date.now());
      const ratioHit = c.maxRatio > 0 && t.ratio >= c.maxRatio;
      const timeHit = c.maxSeedMinutes > 0 && Date.now() - this.seedStart.get(t.id) >= c.maxSeedMinutes * 60_000;
      if (ratioHit || timeHit) {
        if (c.limitAction === 'remove') await engine.remove([t.id], false);
        else await engine.pause([t.id]);
        this.seedStart.delete(t.id);
        this.note('info', `${t.name}: share limit reached (${ratioHit ? `ratio ${t.ratio.toFixed(2)}` : `${c.maxSeedMinutes} min seeding`}), ${c.limitAction === 'remove' ? 'removed' : 'paused'}`);
        this.onEvent({ type: 'share-limit', id: t.id, name: t.name });
      }
    }

    // Download queue (built-in engine; qBittorrent keeps its own queue).
    if (engine.kind === 'builtin') {
      const max = c.maxActiveDownloads;
      // Downloads in download machines, or on their way there, do not count for this computer's queue.
      const downloading = list.filter((t) => !t.machine && !t.moving && t.progress < 1 && t.state !== 'paused' && t.state !== 'error');
      if (max > 0 && downloading.length > max) {
        const extra = [...downloading].sort((a, b) => b.addedOn - a.addedOn).slice(0, downloading.length - max);
        await engine.pause(extra.map((t) => t.id));
        extra.forEach((t) => this.queuedByApp.add(t.id));
        this.note('info', `Queued ${extra.length} torrent(s): at most ${max} download at once`);
      } else if (this.queuedByApp.size) {
        const free = max > 0 ? max - downloading.length : Infinity;
        const waiting = list.filter((t) => this.queuedByApp.has(t.id)).sort((a, b) => a.addedOn - b.addedOn).slice(0, Math.max(0, free));
        if (waiting.length) {
          await engine.resume(waiting.map((t) => t.id));
          waiting.forEach((t) => this.queuedByApp.delete(t.id));
        }
      }
    }
  }
  queuedIds() { return [...this.queuedByApp]; }

  async refreshFacts() {
    if (Date.now() - this.facts.at < 10_000) return;
    this.facts.at = Date.now();
    const rules = (this.cfg.speedRules || []).filter((r) => r.enabled);
    if (this.listProcesses && rules.some((r) => r.when?.type === 'process')) {
      try { this.facts.processes = await this.listProcesses(); } catch { this.facts.processes = null; }
    }
    if (this.getVpnOn && rules.some((r) => r.when?.type === 'vpn')) {
      try { this.facts.vpnOn = await this.getVpnOn(); } catch { this.facts.vpnOn = null; }
    }
    const entities = [...new Set(rules.filter((r) => r.when?.type === 'homeassistant').map((r) => r.when.entity))];
    for (const e of entities) {
      const st = await this.haState(e).catch(() => null);
      if (st != null) this.facts.ha.set(e, st.state); else this.facts.ha.delete(e);
    }
  }

  async haState(entity) {
    const ha = this.cfg.homeAssistant || {};
    if (!ha.url || !ha.tokenEnc) throw new Error('Connect Home Assistant first.');
    if (!/^[a-z_]+\.[a-z0-9_]+$/i.test(entity || '')) throw new Error('Use an entity id like person.alex.');
    const res = await this.fetch(`${ha.url.replace(/\/+$/, '')}/api/states/${entity}`, { headers: { Authorization: `Bearer ${this.decrypt(ha.tokenEnc)}` }, signal: AbortSignal.timeout(8000) });
    if (res.status === 404) throw new Error(`Home Assistant has no entity ${entity}.`);
    if (!res.ok) throw new Error(`Home Assistant answered ${res.status}.`);
    const j = await res.json();
    return { state: j.state, name: j.attributes?.friendly_name || entity };
  }

  // ---------- watched folder ----------
  restartWatch() {
    this.watcher?.close();
    this.watcher = null;
    const dir = this.cfg.watchDir;
    if (!dir) return;
    if (!fssync.existsSync(dir)) { this.note('warn', `Watched folder not found: ${dir}`); return; }
    const scan = async () => {
      for (const f of await fs.readdir(dir).catch(() => [])) {
        if (!/\.torrent$/i.test(f)) continue;
        const full = path.join(dir, f);
        try {
          const buf = await fs.readFile(full);
          await this.getEngine()?.addTorrentFile(buf, { savePath: this.getSettings().savePath });
          await fs.rename(full, `${full}.added`);
          this.note('info', `Added from watched folder: ${f}`);
          this.onEvent({ type: 'added', name: f });
        } catch (e) {
          this.note('error', `Watched folder: ${f}: ${e.message}`);
        }
      }
    };
    this.watcher = fssync.watch(dir, () => setTimeout(scan, 500));
    scan();
    this.note('info', `Watching ${dir} for .torrent files`);
  }

  // ---------- RSS ----------
  async saveRss() {
    this.rssState.seen = this.rssState.seen.slice(-5000);
    await fs.writeFile(path.join(this.dataDir, 'rss.json'), JSON.stringify(this.rssState));
  }

  async refreshFeed(feed) {
    const res = await this.fetch(feed.url, { headers: { 'User-Agent': 'MaterialQBittorrent/0.1 (+RSS)' }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`The feed answered ${res.status}`);
    const parsed = parseFeed(await res.text());
    const state = this.rssState.feeds[feed.url] = { title: parsed.title, items: parsed.items.slice(0, 200), at: Date.now(), error: null };
    const c = this.cfg.rss;
    if (c.autoDownload) {
      for (const item of state.items) {
        if (this.rssState.seen.includes(item.id)) continue;
        const rule = c.rules.find((r) => ruleMatches(r, item.title) && (!r.feeds?.length || r.feeds.includes(feed.url)));
        if (rule) {
          try {
            await this.addLink(item.link, { savePath: rule.savePath || this.getSettings().savePath, category: rule.category });
            this.note('info', `RSS rule "${rule.name}" downloaded: ${item.title}`);
            this.onEvent({ type: 'rss-download', title: item.title, rule: rule.name });
          } catch (e) {
            this.note('error', `RSS rule "${rule.name}": ${item.title}: ${e.message}`);
          }
        }
        this.rssState.seen.push(item.id);
      }
    } else {
      for (const item of state.items) if (!this.rssState.seen.includes(item.id)) this.rssState.seen.push(item.id);
    }
    await this.saveRss();
    return state;
  }

  async refreshAllFeeds(force = false) {
    const c = this.cfg.rss;
    for (const feed of c.feeds.filter((f) => f.enabled !== false)) {
      const st = this.rssState.feeds[feed.url];
      if (!force && st && Date.now() - st.at < c.refreshMinutes * 60_000) continue;
      try { await this.refreshFeed(feed); }
      catch (e) {
        this.rssState.feeds[feed.url] = { ...(st || { items: [] }), at: Date.now(), error: e.message };
        this.note('warn', `RSS ${feed.name || feed.url}: ${e.message}`);
      }
    }
  }

  // ---------- add from link (magnet or .torrent URL) ----------
  async addLink(link, opts = {}) {
    const engine = this.getEngine();
    if (!engine) throw new Error('The engine is not running.');
    if (/^magnet:/i.test(link)) {
      const m = parseMagnet(link);
      if (!m.ok) throw new Error(m.error);
      return engine.addMagnet(m.uri, opts);
    }
    if (!/^https?:\/\//i.test(link)) throw new Error('Use a magnet link or an http(s) link to a .torrent file.');
    const res = await this.fetch(link, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`The link answered ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 20 * 1024 * 1024) throw new Error('That file is too large to be a .torrent.');
    if (buf[0] !== 0x64) throw new Error('That link did not return a .torrent file.');
    return engine.addTorrentFile(buf, opts);
  }

  // ---------- IPC/HTTP handlers shared by both shells ----------
  handlers() {
    const save = async (patch) => { Object.assign(this.cfg, patch); await this.saveSettings(); return this.cfg; };
    const E = () => { const e = this.getEngine(); if (!e) throw new Error('The engine is not running.'); return e; };
    const ids = (x) => (Array.isArray(x) ? x : [x]).filter((v) => typeof v === 'string' && /^[a-f0-9]{40,64}$/i.test(v));
    return {
      'auto:get': () => ({ ...this.cfg, scheduleActive: scheduleActive(this.cfg.schedule), altActive: !!this.altApplied, queued: this.queuedIds() }),
      'auto:set': async (patch = {}) => {
        const allowed = ['maxRatio', 'maxSeedMinutes', 'limitAction', 'maxActiveDownloads', 'altLimits', 'altEnabled', 'schedule', 'watchDir'];
        const clean = Object.fromEntries(Object.entries(patch).filter(([k]) => allowed.includes(k)));
        const out = await save(clean);
        if ('watchDir' in clean) this.restartWatch();
        await this.tick();
        return out;
      },
      'log:get': () => this.log.slice(-500),
      'seeding:get': () => ({ seeding: !!this.cfg.seeding, stopped: (this.cfg.stoppedBySeedOff || []).length }),
      'seeding:set': async (on) => {
        const c = this.cfg;
        c.seeding = !!on;
        if (c.seeding && c.stoppedBySeedOff?.length) {
          const engine = E();
          const ids2 = c.stoppedBySeedOff.filter((id) => engine.list().some((t) => t.id === id));
          if (ids2.length) await engine.resume(ids2);
          this.note('info', `Seeding on: ${ids2.length} finished torrent(s) seeding again`);
          c.stoppedBySeedOff = [];
        }
        await this.saveSettings();
        await this.tick();
        return { ok: true, seeding: c.seeding };
      },
      'rotation:get': () => {
        const r = this.cfg.vpnRotation;
        const status = [...this.rot.entries()].map(([key, st]) => ({ key, bytes: st.bytes, since: st.since, busy: st.busy, nextInBytes: r.everyGb > 0 ? Math.max(0, r.everyGb * 1073741824 - st.bytes) : null, nextInSeconds: r.everyMinutes > 0 ? Math.max(0, Math.round((st.since + r.everyMinutes * 60_000 - Date.now()) / 1000)) : null }));
        return { ...r, status };
      },
      'rotation:set': async (patch = {}) => {
        const r = this.cfg.vpnRotation;
        if (typeof patch.enabled === 'boolean') r.enabled = patch.enabled;
        if (patch.everyGb != null) r.everyGb = Math.max(0, Math.min(10000, +patch.everyGb || 0));
        if (patch.everyMinutes != null) r.everyMinutes = Math.max(0, Math.min(10080, Math.round(+patch.everyMinutes || 0)));
        if (typeof patch.sameCountry === 'boolean') r.sameCountry = patch.sameCountry;
        if (r.enabled && !r.everyGb && !r.everyMinutes) return { ok: false, error: 'Choose gigabytes, minutes, or both.' };
        await this.saveSettings();
        return { ok: true, ...r };
      },
      'rotation:now': async ({ key = 'local' } = {}) => { const fn = this.getRotator(key); if (!fn) return { ok: false, error: 'NordVPN is not running here.' }; const res = await fn(); const st = this.rot.get(key); if (st) { st.bytes = 0; st.since = Date.now(); } this.note(res?.ok ? 'info' : 'warn', res?.ok ? `NordVPN changed server: ${res.server || ''}` : `NordVPN server change failed: ${res?.error}`); return res; },
      'speed:get': () => ({ rules: this.cfg.speedRules || [], active: this.activeRules, ha: { url: this.cfg.homeAssistant?.url || '', connected: !!this.cfg.homeAssistant?.tokenEnc }, processesAvailable: !!this.listProcesses, vpnAvailable: !!this.getVpnOn }),
      'speed:save-rule': async (rule = {}) => {
        const types = ['schedule', 'size', 'process', 'vpn', 'homeassistant'];
        const w = rule.when || {};
        if (!rule.name) return { ok: false, error: 'Give the rule a name.' };
        if (!types.includes(w.type)) return { ok: false, error: 'Pick when the rule applies.' };
        const dl = Math.max(0, +rule.dlKb || 0); const up = Math.max(0, +rule.upKb || 0);
        if (!dl && !up) return { ok: false, error: 'Set a download cap, an upload cap, or both.' };
        const when = { type: w.type };
        if (w.type === 'schedule') Object.assign(when, { from: String(w.from || '00:00'), to: String(w.to || '23:59'), days: (w.days || []).map(Number).filter((d) => d >= 0 && d <= 6) });
        if (w.type === 'size') when.minGb = Math.max(0, +w.minGb || 0);
        if (w.type === 'process') Object.assign(when, { names: String(w.names || '').slice(0, 2000), steam: !!w.steam });
        if (w.type === 'vpn') when.state = w.state === 'off' ? 'off' : 'on';
        if (w.type === 'homeassistant') { if (!/^[a-z_]+\.[a-z0-9_]+$/i.test(w.entity || '')) return { ok: false, error: 'Use an entity id like person.alex.' }; Object.assign(when, { entity: w.entity, op: w.op === 'not' ? 'not' : 'is', value: String(w.value ?? '').slice(0, 100) }); }
        const clean = { name: String(rule.name).slice(0, 60), enabled: rule.enabled !== false, when, dlKb: dl, upKb: up };
        const list = this.cfg.speedRules ||= [];
        const i = list.findIndex((r) => r.name === clean.name);
        if (i >= 0) list[i] = clean; else list.push(clean);
        await this.saveSettings();
        this.facts.at = 0; this.appliedKey = null;
        await this.tick();
        return { ok: true };
      },
      'speed:remove-rule': async ({ name } = {}) => { this.cfg.speedRules = (this.cfg.speedRules || []).filter((r) => r.name !== name); await this.saveSettings(); this.appliedKey = null; await this.tick(); return { ok: true }; },
      'speed:toggle-rule': async ({ name, enabled } = {}) => { const r = (this.cfg.speedRules || []).find((x) => x.name === name); if (r) r.enabled = !!enabled; await this.saveSettings(); this.facts.at = 0; this.appliedKey = null; await this.tick(); return { ok: true }; },
      'ha:connect': async ({ url, token } = {}) => {
        if (!/^https?:\/\/[^\s/]+/i.test(url || '')) return { ok: false, error: 'Use the Home Assistant address, like http://homeassistant.local:8123' };
        const ha = this.cfg.homeAssistant ||= {};
        ha.url = url.trim();
        if (token) ha.tokenEnc = this.encrypt(String(token).trim());
        try {
          const res = await this.fetch(`${ha.url.replace(/\/+$/, '')}/api/`, { headers: { Authorization: `Bearer ${this.decrypt(ha.tokenEnc)}` }, signal: AbortSignal.timeout(8000) });
          if (!res.ok) throw new Error(res.status === 401 ? 'Home Assistant refused the token.' : `Home Assistant answered ${res.status}.`);
          await this.saveSettings();
          return { ok: true };
        } catch (e) { await this.saveSettings(); return { ok: false, error: e.message }; }
      },
      'ha:state': async ({ entity } = {}) => { try { return { ok: true, ...(await this.haState(entity)) }; } catch (e) { return { ok: false, error: e.message }; } },
      'goals:get': () => ({ goals: this.cfg.goals || {}, defaultGoal: this.cfg.defaultGoal || null }),
      'goals:set': async ({ ids: list, type, value } = {}) => {
        const g = this.cfg.goals ||= {};
        const clean = ids(list);
        if (type === 'none' || !type) { for (const id of clean) delete g[id]; await this.saveSettings(); return { ok: true }; }
        const v = +value;
        if (type === 'percent' && !(v > 0 && v < 100)) return { ok: false, error: 'Use a percentage between 1 and 99.' };
        if (type === 'bytes' && !(v > 0)) return { ok: false, error: 'Use a size above 0.' };
        if (!['percent', 'bytes'].includes(type)) return { ok: false, error: 'Unknown goal.' };
        for (const id of clean) g[id] = { type, value: v };
        await this.saveSettings();
        await this.tick();
        return { ok: true };
      },
      'goals:set-default': async (goal = null) => {
        this.cfg.defaultGoal = goal && ['percent', 'bytes'].includes(goal.type) && +goal.value > 0 ? { type: goal.type, value: +goal.value } : null;
        await this.saveSettings();
        return { ok: true, defaultGoal: this.cfg.defaultGoal };
      },
      'rss:get': () => ({ config: this.cfg.rss, state: this.rssState.feeds }),
      'rss:add-feed': async ({ url, name } = {}) => {
        if (!/^https?:\/\//i.test(url || '')) return { ok: false, error: 'Use an http(s) feed address.' };
        const c = this.cfg.rss;
        if (c.feeds.some((f) => f.url === url)) return { ok: false, error: 'That feed is already added.' };
        c.feeds.push({ url, name: name || '', enabled: true });
        await this.saveSettings();
        try { const st = await this.refreshFeed({ url }); if (!name) { c.feeds.at(-1).name = st.title; await this.saveSettings(); } return { ok: true, title: st.title, items: st.items.length }; }
        catch (e) { return { ok: true, warning: e.message }; }
      },
      'rss:remove-feed': async ({ url } = {}) => { const c = this.cfg.rss; c.feeds = c.feeds.filter((f) => f.url !== url); delete this.rssState.feeds[url]; await this.saveSettings(); await this.saveRss(); return { ok: true }; },
      'rss:refresh': async () => { await this.refreshAllFeeds(true); return { ok: true }; },
      'rss:set': async (patch = {}) => { const c = this.cfg.rss; for (const k of ['refreshMinutes', 'autoDownload']) if (k in patch) c[k] = patch[k]; await this.saveSettings(); return c; },
      'rss:save-rule': async (rule = {}) => {
        if (!rule.name) return { ok: false, error: 'Give the rule a name.' };
        for (const p of [rule.mustContain, rule.mustNotContain]) { if (p) { try { new RegExp(p); } catch { return { ok: false, error: `Not a valid pattern: ${p}` }; } } }
        const c = this.cfg.rss;
        const clean = { name: String(rule.name), mustContain: String(rule.mustContain || ''), mustNotContain: String(rule.mustNotContain || ''), category: String(rule.category || ''), savePath: String(rule.savePath || ''), enabled: rule.enabled !== false, feeds: Array.isArray(rule.feeds) ? rule.feeds : [] };
        const i = c.rules.findIndex((r) => r.name === clean.name);
        if (i >= 0) c.rules[i] = clean; else c.rules.push(clean);
        await this.saveSettings();
        return { ok: true };
      },
      'rss:remove-rule': async ({ name } = {}) => { const c = this.cfg.rss; c.rules = c.rules.filter((r) => r.name !== name); await this.saveSettings(); return { ok: true }; },
      'rss:download': async ({ link } = {}) => { try { await this.addLink(link, { savePath: this.getSettings().savePath }); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; } },
      'torrents:add-url': async ({ url, savePath, paused, limits } = {}) => { try { const r = await this.addLink(String(url || '').trim(), { savePath: savePath || this.getSettings().savePath, paused, limits: limits && (+limits.dl > 0 || +limits.up > 0) ? { dl: +limits.dl > 0 ? Math.round(+limits.dl) : -1, up: +limits.up > 0 ? Math.round(+limits.up) : -1 } : undefined }); return { ok: true, id: r?.id }; } catch (e) { return { ok: false, error: e.message }; } },
      'torrents:file-priority': async ({ id, index, priority } = {}) => E().setFilePriority(ids(id)[0], +index, +priority),
      'torrents:set-category': async ({ ids: list, category } = {}) => E().setCategory(ids(list), String(category || '')),
      'torrents:set-tags': async ({ ids: list, tags } = {}) => E().setTags(ids(list), (Array.isArray(tags) ? tags : []).map(String).filter(Boolean)),
      'torrents:limits': async ({ ids: list, dl = -1, up = -1 } = {}) => {
        const n = (v) => (+v > 0 ? Math.round(+v) : -1);
        const e = E();
        if (!e.setTorrentLimits) return { ok: false, error: 'This engine cannot limit single torrents.' };
        return e.setTorrentLimits(ids(list), { dl: n(dl), up: n(up) });
      },
      'torrents:sequential': async ({ ids: list, on } = {}) => E().setSequential(ids(list), !!on),
      'torrents:recheck': async ({ ids: list } = {}) => E().recheck(ids(list)),
      'torrents:reannounce': async ({ ids: list } = {}) => E().reannounce(ids(list)),
      'torrents:add-trackers': async ({ id, urls } = {}) => E().addTrackers(ids(id)[0], (Array.isArray(urls) ? urls : String(urls || '').split(/\s+/)).filter((u) => /^(udp|https?|wss?):\/\//i.test(u))),
      'torrents:export': async ({ id } = {}) => { const buf = await E().exportTorrent(ids(id)[0]); return buf ? { ok: true, base64: Buffer.from(buf).toString('base64') } : { ok: false, error: 'The .torrent file is not available until the metadata has arrived.' }; },
      'torrents:list-export': async ({ format = 'json' } = {}) => {
        const list = E().list();
        if (format === 'csv') {
          const cols = ['name', 'id', 'size', 'progress', 'state', 'ratio', 'uploaded', 'downloaded', 'category', 'tags', 'savePath', 'addedOn', 'magnet'];
          const q = (v) => `"${String(Array.isArray(v) ? v.join(';') : v ?? '').replace(/"/g, '""')}"`;
          return { ok: true, text: [cols.join(','), ...list.map((t) => cols.map((c) => q(t[c])).join(','))].join('\n'), mime: 'text/csv', ext: 'csv' };
        }
        if (format === 'magnets') return { ok: true, text: list.map((t) => t.magnet).filter(Boolean).join('\n'), mime: 'text/plain', ext: 'txt' };
        return { ok: true, text: JSON.stringify(list, null, 2), mime: 'application/json', ext: 'json' };
      },
      'search:plugins': async () => (E().searchPlugins ? E().searchPlugins() : { ok: false, error: 'Search uses qBittorrent search plugins. Switch the engine to qBittorrent Web API in Settings > Engine to use it.' }),
      'search:start': async ({ pattern, category, plugins } = {}) => (E().searchStart ? E().searchStart(String(pattern || ''), String(category || 'all'), String(plugins || 'enabled')) : { ok: false, error: 'Search needs the qBittorrent engine.' }),
      'search:results': async ({ id, offset } = {}) => (E().searchResults ? E().searchResults(+id, +offset || 0) : { ok: false }),
      'search:stop': async ({ id } = {}) => (E().searchStop ? E().searchStop(+id) : { ok: false }),
      'search:install-plugin': async ({ url } = {}) => (E().searchInstallPlugin ? E().searchInstallPlugin(String(url || '')) : { ok: false, error: 'Search needs the qBittorrent engine.' }),
    };
  }
}
