// Changelog page: filter by text or /regex/ and by kind, with the app's own changelog logic
// (features/docs/changelog-core.js), and export exactly the visible changes as Markdown.
import { filterEntries, exportChangelog, TYPES } from '../shared-ui/features/docs/changelog-core.js';
import { parseRegexQuery } from '../shared-ui/shell/fuzzy.js';
import { attachRegexBuilder } from '../shared-ui/regex-builder.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const data = JSON.parse($('#cl-data').textContent);
const entries = data.entries || [];
const input = $('[data-cl-field] input');
let kind = '';
let visible = entries;

function filters() {
  const q = input.value;
  const rx = parseRegexQuery(q);
  const m = rx ? /^\/(.*?)(?:\/[a-z]*)?$/s.exec(q) : null;
  return { query: rx ? (m ? m[1] : '') : q.trim(), regex: !!rx, types: kind ? [kind] : [] };
}
function run() {
  const f = filters();
  const r = filterEntries(entries, f);
  visible = r.ok ? r.entries : [];
  const keep = new Set(visible);
  entries.forEach((e, i) => { const li = $(`[data-cl-entry="${i}"]`); if (li) li.hidden = !keep.has(e); });
  $$('[data-cl-day]').forEach((d) => { d.hidden = !d.querySelector('[data-cl-entry]:not([hidden])'); });
  $('[data-cl-count]').textContent = r.ok ? `${visible.length} of ${entries.length} changes` : 'That regular expression is not valid.';
  const empty = $('[data-cl-empty]');
  empty.hidden = visible.length > 0;
  $('[data-cl-empty-t]').textContent = !r.ok ? 'That regular expression is not valid.' : f.query ? `No change matches "${input.value}"${kind ? ` among ${kind} changes` : ''}` : `No ${kind} changes yet`;
  $('[data-cl-export] span').textContent = `Export ${visible.length} as Markdown`;
}
input.addEventListener('input', run);
attachRegexBuilder(input, { sample: () => entries.map((e) => e.subject), onApply: (p) => { input.value = `/${p}/`; run(); } });
$$('[data-kind]').forEach((b) => b.addEventListener('click', () => {
  kind = TYPES.includes(b.dataset.kind) ? b.dataset.kind : '';
  $$('[data-kind]').forEach((x) => { const on = x === b; x.setAttribute('aria-pressed', String(on)); x.classList.toggle('on', on); });
  run();
}));
$('[data-cl-clear]').addEventListener('click', () => { input.value = ''; kind = ''; $$('[data-kind]').forEach((x, i) => { x.setAttribute('aria-pressed', String(i === 0)); x.classList.toggle('on', i === 0); }); run(); input.focus(); });
$('[data-cl-export]').addEventListener('click', () => {
  const r = exportChangelog(visible, 'md', filters());
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([r.text], { type: r.mime }));
  a.download = 'material-qbittorrent-changelog.md';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  window.mqbSite?.notify('ok', 'Changelog exported', `${r.rowCount} change${r.rowCount === 1 ? '' : 's'} saved as material-qbittorrent-changelog.md.`);
});
run();
