import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTheme, exportTheme, themeVars, elementCss, buildSelector, emptyTheme, isSafeSelector } from '../src/renderer/features/look/theme.js';
import { validateLogoDataUrl, cropRect, dataUrlBytes, PRESET_LOGOS, MAX_LOGO_BYTES } from '../src/renderer/features/look/logo.js';
import group from '../src/renderer/features/group-personal.js';

test('theme validation accepts a good theme and round-trips through JSON', () => {
  const t = { ...emptyTheme('Warm'), colors: { '--accent': '#ff8800', '--bg': '#111' }, radiusScale: 1.5, font: 'Georgia', density: 'compact', elements: { '#search': { background: '#222222', radius: '8px' } } };
  const r = validateTheme(exportTheme(t));
  assert.equal(r.ok, true, r.errors.join());
  assert.deepEqual(r.theme, t);
  const v = themeVars(r.theme);
  assert.equal(v['--accent'], '#ff8800');
  assert.equal(v['--r-xl'], '42px');
  assert.equal(v['--row-h'], '60px');
});

test('theme validation rejects bad input', () => {
  assert.equal(validateTheme('not json').ok, false);
  assert.equal(validateTheme([]).ok, false);
  const bad = validateTheme({ name: 'x', colors: { '--accent': 'red;}body{display:none', '--nope': '#fff' }, radiusScale: 9, font: 'Evil', density: 'huge', elements: { 'a{x:y}': { color: '#fff' }, '#ok': { color: 'url(x)', radius: '5px' } } });
  assert.equal(bad.ok, false);
  assert.equal(bad.errors.length >= 7, true);
  assert.deepEqual(bad.theme.colors, {});
  assert.deepEqual(bad.theme.elements, { '#ok': { radius: '5px' } });
  assert.equal(validateTheme({ colors: {} }).ok, false);
});

test('element CSS only emits validated declarations', () => {
  assert.equal(elementCss({ '#a': { color: '#fff', background: '#000', radius: '4px' } }), '#a{color:#fff!important;background:#000!important;border-radius:4px!important}');
  assert.equal(elementCss({ 'a{b}': { color: '#fff' } }), '');
  assert.equal(isSafeSelector('.btn > span'), true);
  assert.equal(isSafeSelector('a;b'), false);
});

function el(tag, { id = '', cls = [], parent = null } = {}) {
  const e = { tagName: tag.toUpperCase(), id, classList: cls, parentElement: parent, children: [] };
  if (parent) parent.children.push(e);
  return e;
}

test('selector builder is stable and skips volatile classes', () => {
  const app = el('div', { id: 'app' });
  const bar = el('header', { cls: ['top'], parent: app });
  const b1 = el('button', { cls: ['btn', 'active'], parent: bar });
  const b2 = el('button', { cls: ['btn', 'primary'], parent: bar });
  assert.equal(buildSelector(app), '#app');
  assert.equal(buildSelector(b1), '#app > header.top > button.btn:nth-of-type(1)');
  assert.equal(buildSelector(b2), '#app > header.top > button.btn.primary:nth-of-type(2)');
  assert.equal(buildSelector(b2), buildSelector(b2));
  assert.equal(isSafeSelector(buildSelector(b2)), true);
  assert.equal(buildSelector(el('div', { id: 'a:b' })), 'div');
});

test('logo validation enforces the 256 KB cap and image types', () => {
  assert.equal(validateLogoDataUrl('http://x/y.png').ok, false);
  assert.equal(validateLogoDataUrl('data:text/html,<b>').ok, false);
  const small = `data:image/png;base64,${Buffer.alloc(1000).toString('base64')}`;
  assert.equal(validateLogoDataUrl(small).ok, true);
  assert.equal(dataUrlBytes(small), 1000);
  const big = `data:image/png;base64,${Buffer.alloc(MAX_LOGO_BYTES + 10).toString('base64')}`;
  const r = validateLogoDataUrl(big);
  assert.equal(r.ok, false);
  assert.match(r.error, /256 KB/);
  for (const p of PRESET_LOGOS) assert.equal(validateLogoDataUrl(p.dataUrl).ok, true, p.id);
});

test('square crop maths', () => {
  assert.deepEqual(cropRect(200, 100), { sx: 50, sy: 0, size: 100 });
  assert.deepEqual(cropRect(200, 100, 2, -1, 1), { sx: 0, sy: 50, size: 50 });
  assert.deepEqual(cropRect(100, 100, 1, 5, 5), { sx: 0, sy: 0, size: 100 });
});

test('both look features are registered as personal features with settings()', () => {
  for (const id of ['appearance-editor', 'logo-customization']) {
    const f = group.find((x) => x.id === id);
    assert.ok(f, id);
    assert.equal(f.category, 'personal');
    assert.equal(typeof f.settings, 'function');
  }
});
