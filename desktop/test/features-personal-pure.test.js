import test from 'node:test';
import assert from 'node:assert/strict';
import { YUE } from '../src/renderer/features/personal/dictionary.js';
import { translate, lookupYue, dictionarySize } from '../src/renderer/features/personal/translate.js';
import { hashPin, verifyPin, isValidPin, makeSalt, sha256Hex } from '../src/renderer/features/personal/pin.js';
import { createTimer, startTimer, pauseTimer, resetTimer, tickTimer, formatClock, clampMin } from '../src/renderer/features/personal/timer.js';
import { funnyVariant, VARIANTS } from '../src/renderer/features/personal/funny.js';
import { DISHES, pickDish, shouldShow } from '../src/renderer/features/personal/dishes.js';
import { schoolText } from '../src/renderer/features/personal/school-mode.js';
import { pickVoice, clamp } from '../src/renderer/features/personal/narration.js';
import group from '../src/renderer/features/group-personal.js';

test('dictionary covers at least 150 strings and no value is empty', () => {
  assert.ok(dictionarySize() >= 150, `only ${dictionarySize()}`);
  for (const [k, v] of Object.entries(YUE)) { assert.ok(k.trim() && v.trim(), k); assert.notEqual(k, v); }
});

test('translation: English unchanged, Cantonese, bilingual and fallback', () => {
  assert.equal(translate('Settings', 'en'), 'Settings');
  assert.equal(translate('Settings', 'yue'), YUE.Settings);
  assert.equal(translate('Settings', 'both'), `Settings · ${YUE.Settings}`);
  assert.equal(translate('Settings', 'both', { block: true }), `Settings\n${YUE.Settings}`);
  assert.equal(translate('Some unknown sentence 42', 'yue'), 'Some unknown sentence 42');
  assert.equal(translate('Settings', 'nonsense'), 'Settings');
});

test('lookup keeps surrounding whitespace, punctuation and handles case and patterns', () => {
  assert.equal(lookupYue('  Settings '), `  ${YUE.Settings} `);
  assert.equal(lookupYue('refreshing feeds…'), YUE['Refreshing feeds…']);
  assert.equal(lookupYue('Download finished.'), `${YUE['Download finished']}.`);
  assert.match(lookupYue('DHT 12 nodes'), /12/);
  assert.equal(lookupYue(''), null);
  assert.equal(lookupYue(5), null);
  assert.equal(lookupYue('Torrent added, nice one', new Map([['Torrent added, nice one', 'X']])), 'X');
});

test('PIN validation and salted hashing', async () => {
  assert.ok(isValidPin('0420'));
  for (const bad of ['123', '12345', 'abcd', '', 1234, null]) assert.equal(isValidPin(bad), false);
  const salt = makeSalt();
  const h = await hashPin('1234', salt);
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(h, await sha256Hex(`${salt}:1234`));
  assert.notEqual(h, await hashPin('1234', makeSalt()));
  assert.ok(await verifyPin('1234', salt, h));
  assert.equal(await verifyPin('1235', salt, h), false);
  assert.equal(await verifyPin('1234', salt, ''), false);
  await assert.rejects(() => hashPin('12', salt));
  assert.equal(h.includes('1234'), false);
});

test('timer state: start, tick, phase switch, pause, reset', () => {
  let s = createTimer({ focusMin: 1, breakMin: 1 });
  assert.equal(s.remaining, 60);
  assert.equal(tickTimer(s, 10).state.remaining, 60, 'does not run while paused');
  s = startTimer(s);
  let r = tickTimer(s, 10);
  assert.equal(r.state.remaining, 50);
  assert.equal(r.finished, null);
  r = tickTimer(r.state, 50);
  assert.equal(r.finished, 'focus');
  assert.equal(r.state.phase, 'break');
  assert.equal(r.state.cycles, 1);
  assert.equal(r.state.running, true);
  r = tickTimer(r.state, 60);
  assert.equal(r.finished, 'break');
  assert.equal(r.state.phase, 'focus');
  assert.equal(pauseTimer(r.state).running, false);
  assert.deepEqual([resetTimer(r.state).phase, resetTimer(r.state).remaining, resetTimer(r.state).running], ['focus', 60, false]);
  assert.equal(formatClock(65), '01:05');
  assert.equal(formatClock(-3), '00:00');
  assert.equal(clampMin(0, 25), 1);
  assert.equal(clampMin(999, 25), 180);
  assert.equal(clampMin('x', 25), 25);
  assert.equal(createTimer().focusMin, 25);
});

test('funny level 0 changes nothing; higher levels vary fixed titles only', () => {
  assert.equal(funnyVariant('Torrent added', 0), null);
  assert.equal(funnyVariant('Something with 12 numbers', 3), null);
  assert.equal(funnyVariant('Torrent problem', 3), null, 'errors are never varied');
  for (const lv of [1, 2, 3]) assert.ok(funnyVariant('Download finished', lv));
  assert.notEqual(funnyVariant('Download finished', 1), funnyVariant('Download finished', 3));
  assert.ok(funnyVariant('Download finished', 3, 'yue'));
  for (const list of Object.values(VARIANTS)) { assert.equal(list.length, 3); for (const v of list) assert.ok(!/\d/.test(v.en)); }
});

test('dim sum list, picker and frequency rule', () => {
  assert.equal(DISHES.length, 40);
  assert.equal(new Set(DISHES.map((d) => d.en)).size, 40);
  for (const d of DISHES) assert.ok(d.en && d.yue && d.desc);
  assert.equal(pickDish(() => 0).en, DISHES[0].en);
  assert.notEqual(pickDish(() => 0, DISHES[0].en).en, undefined);
  assert.equal(shouldShow('off', '', '2026-11-28'), false);
  assert.equal(shouldShow('launch', '2026-11-28', '2026-11-28'), true);
  assert.equal(shouldShow('daily', '2026-11-28', '2026-11-28'), false);
  assert.equal(shouldShow('daily', '2026-11-27', '2026-11-28'), true);
});

test('school wording and voice choice', () => {
  assert.equal(schoolText('NordVPN is on'), 'secure network is on');
  assert.equal(schoolText('Add torrent'), 'Add torrent');
  const voices = [{ voiceURI: 'a', lang: 'de-DE' }, { voiceURI: 'b', lang: 'en-US' }, { voiceURI: 'c', lang: 'zh-HK' }];
  assert.equal(pickVoice(voices, '', false).voiceURI, 'b');
  assert.equal(pickVoice(voices, '', true).voiceURI, 'c');
  assert.equal(pickVoice(voices, 'a', true).voiceURI, 'a');
  assert.equal(pickVoice(voices, 'gone', false).voiceURI, 'b');
  assert.equal(pickVoice([], '', false), null);
  assert.equal(clamp(9, 0.5, 2, 1), 2);
  assert.equal(clamp('x', 0.5, 2, 1), 1);
});

test('the group exports the personal features with the module contract', () => {
  assert.deepEqual(group.map((f) => f.id), ['school-mode', 'language', 'funny-emoji', 'adhd-modes', 'narration', 'dim-sum', 'appearance-editor', 'logo-customization']);
  for (const f of group) { assert.ok(f.title && f.icon && f.category === 'personal'); assert.equal(typeof f.settings, 'function'); assert.equal(typeof f.commands, 'function'); }
});
