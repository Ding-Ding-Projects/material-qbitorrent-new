// Pure rules for scheduled settings: when a rule's window is active, and what to apply or restore.
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Settings a rule may change, with their allowed values. */
export const SETTING_SPECS = {
  'appearance.theme': { label: 'Theme', type: 'choice', values: ['system', 'dark', 'light'] },
  'appearance.motion': { label: 'Motion', type: 'choice', values: ['system', 'on', 'off'] },
  'appearance.density': { label: 'Density', type: 'choice', values: ['comfortable', 'compact'] },
  'appearance.sounds': { label: 'Sounds', type: 'bool' },
  'appearance.textSize': { label: 'Text size (%)', type: 'number', min: 85, max: 150 },
};

export function toMinutes(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm ?? ''));
  if (!m) return null;
  const h = +m[1]; const mi = +m[2];
  return h > 23 || mi > 59 ? null : h * 60 + mi;
}

/** Is the rule's window open at `date` (local time)? Windows that pass midnight belong to the day they start on. */
export function isRuleActive(rule, date = new Date()) {
  if (!rule || rule.enabled === false) return false;
  const days = Array.isArray(rule.days) && rule.days.length ? rule.days : [0, 1, 2, 3, 4, 5, 6];
  const today = date.getDay(); const yesterday = (today + 6) % 7;
  const now = date.getHours() * 60 + date.getMinutes();
  const from = toMinutes(rule.from); const to = toMinutes(rule.to);
  if (from === null || to === null || from === to) return days.includes(today); // no times: the whole day
  if (from < to) return days.includes(today) && now >= from && now < to;
  return (days.includes(today) && now >= from) || (days.includes(yesterday) && now < to);
}

/** Validates and trims a patch so only known settings with allowed values remain. */
export function cleanPatch(patch) {
  const out = {};
  for (const [k, v] of Object.entries(patch || {})) {
    const s = SETTING_SPECS[k]; if (!s) continue;
    if (s.type === 'choice' && s.values.includes(v)) out[k] = v;
    else if (s.type === 'bool' && typeof v === 'boolean') out[k] = v;
    else if (s.type === 'number' && Number.isFinite(+v) && +v >= s.min && +v <= s.max) out[k] = Math.round(+v);
  }
  return out;
}

/** Combines the patches of every active rule. Later rules in the list win, so precedence is the list order. */
export function desiredPatch(rules, date = new Date()) {
  const out = {};
  for (const r of rules || []) if (isRuleActive(r, date)) Object.assign(out, cleanPatch(r.patch));
  return out;
}

/**
 * Works out what to change this minute.
 * saved:   values from before a window opened, by key
 * applied: what we last set, by key
 * current: the settings now, by key
 */
export function planChanges({ desired, saved = {}, applied = {}, current = {} }) {
  const apply = {}; const restore = {};
  const nextSaved = { ...saved }; const nextApplied = { ...applied };
  for (const [k, v] of Object.entries(desired)) {
    if (!(k in nextSaved)) nextSaved[k] = current[k];
    if (applied[k] !== v) { apply[k] = v; nextApplied[k] = v; }
  }
  for (const k of Object.keys(saved)) {
    if (k in desired) continue;
    restore[k] = saved[k]; delete nextSaved[k]; delete nextApplied[k];
  }
  return { apply, restore, saved: nextSaved, applied: nextApplied };
}

export const toAppearance = (flat) => {
  const appearance = {};
  for (const [k, v] of Object.entries(flat)) appearance[k.split('.')[1]] = v;
  return Object.keys(appearance).length ? { appearance } : null;
};

export function describeRule(rule) {
  const days = !rule.days?.length || rule.days.length === 7 ? 'Every day' : rule.days.slice().sort().map((d) => DAYS[d]).join(', ');
  const when = rule.from && rule.to && rule.from !== rule.to ? `from ${rule.from} to ${rule.to}` : 'all day';
  const what = Object.entries(cleanPatch(rule.patch)).map(([k, v]) => `${SETTING_SPECS[k].label.replace(/ \(%\)/, '').toLowerCase()} ${typeof v === 'boolean' ? (v ? 'on' : 'off') : v}`).join(', ');
  return `${days}, ${when}: ${what || 'no changes'}`;
}
