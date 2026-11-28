import test from 'node:test';
import assert from 'node:assert/strict';
import { COMMANDS, TAB_ORDER, TAB_LABEL, validate, formatBinding, parseBinding, matchEvent, findCommand, keysFor, helpRows, normalizeBinding } from '../src/renderer/shell/shortcuts.js';

const evFor = (spec) => { const b = parseBinding(spec); return { ctrlKey: b.ctrl, altKey: b.alt, shiftKey: b.shift, metaKey: false, key: b.key === 'delete' ? 'Delete' : b.key === 'enter' ? 'Enter' : b.key.startsWith('arrow') ? `Arrow${b.key.slice(5, 6).toUpperCase()}${b.key.slice(6)}` : b.key }; };

test('registry has no duplicate ids or bindings', () => { assert.deepEqual(validate(), []); });

test('validate reports a clash', () => {
  const bad = [...COMMANDS, { id: 'x', label: 'x', keys: 'Ctrl+N', scope: 'idle' }];
  assert.ok(validate(bad).some((p) => p.includes('Ctrl+N')));
});

test('Ctrl+1..9 map to the nine tabs in order and labels say so', () => {
  assert.equal(TAB_ORDER.length, 9);
  TAB_ORDER.forEach((view, i) => {
    const c = COMMANDS.find((x) => x.tab === view);
    assert.equal(c.keys, `Ctrl+${i + 1}`);
    assert.equal(keysFor(c.id), `Ctrl+${i + 1}`);
    assert.equal(c.label, `Go to ${TAB_LABEL[view]}`);
    assert.equal(findCommand({ ctrlKey: true, key: String(i + 1) }, {})?.tab, view);
  });
  assert.equal(keysFor('go-activity'), 'Ctrl+3'); // the old palette said RSS here
  assert.equal(keysFor('go-rss'), 'Ctrl+5');
});

test('every label is derived from the binding that really fires', () => {
  for (const c of COMMANDS.filter((x) => x.keys)) {
    const label = formatBinding(c.keys);
    assert.ok(label, c.id);
    assert.equal(normalizeBinding(label.replace('Del', 'Delete')), normalizeBinding(c.keys), c.id);
    assert.ok(matchEvent(evFor(c.keys), c.keys), c.id);
    const found = findCommand(evFor(c.keys), { typing: false, modalOpen: false, listFocus: true });
    assert.equal(found?.id, c.id, `${c.keys} fires ${found?.id}`);
  }
});

test('scopes: idle shortcuts stay quiet while typing, global ones still work', () => {
  const ctrlN = { ctrlKey: true, key: 'n' };
  assert.equal(findCommand(ctrlN, { typing: true })?.id, undefined);
  assert.equal(findCommand(ctrlN, { typing: false })?.id, 'add');
  assert.equal(findCommand({ ctrlKey: true, shiftKey: true, key: 'F' }, { typing: true })?.id, 'palette');
  assert.equal(findCommand({ key: 'Delete' }, { typing: false, listFocus: false }), null);
  assert.equal(findCommand({ key: 'Delete' }, { typing: false, listFocus: true })?.id, 'remove');
  assert.equal(findCommand({ ctrlKey: true, key: 'n' }, { modalOpen: true }), null);
});

test('help rows come from the table', () => {
  const rows = helpRows();
  assert.ok(rows.some(([k, d]) => k === 'Ctrl+Shift+F' && d === 'Command palette'));
  assert.ok(rows.some(([k]) => k === 'Ctrl+1 to Ctrl+9'));
});
