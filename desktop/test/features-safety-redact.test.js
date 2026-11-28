import test from 'node:test';
import assert from 'node:assert/strict';
import { stripSecrets } from '../src/renderer/features/safety/redact.js';
import { diffPatch, recordChange, MAX_ENTRIES } from '../src/renderer/features/safety/history.js';
import { formatTicket, logLine } from '../src/renderer/features/safety/tickets.js';

test('stripSecrets drops pass/token/secret/enc keys at any depth', () => {
  const out = stripSecrets({ engine: 'builtin', qbt: { url: 'x', passwordEnc: 'abc', username: 'u' }, apiToken: 't', client_secret: 's', list: [{ ok: 1, Password: 'p' }], encrypted: 1 });
  assert.deepEqual(out, { engine: 'builtin', qbt: { url: 'x', username: 'u' }, list: [{ ok: 1 }] });
});

test('history diff ignores unchanged and secret keys, and caps at 200 entries', () => {
  assert.deepEqual(diffPatch({ a: 1, b: 2 }, { a: 1, b: 3, token: 'x' }), { b: [2, 3] });
  assert.deepEqual(diffPatch({ a: 1 }, { a: 5 }, { a: 6 }), { a: [1, 6] });
  const mem = {}; const store = { get: (k, d) => mem[k] ?? d, set: (k, v) => { mem[k] = v; } };
  assert.equal(recordChange(store, { a: 1 }, { a: 1 }), null);
  for (let i = 0; i < 205; i++) recordChange(store, { a: i }, { a: i + 1 }, i);
  assert.equal(mem.entries.length, MAX_ENTRIES);
  assert.equal(mem.entries[0].at, 5);
});

test('ticket text and log lines', () => {
  assert.match(logLine({ at: 0, level: 'warn', message: 'hi' }), /\[warn\] hi$/);
  const txt = formatTicket({ id: 'abc', created: 0, text: 'broken', diagnostics: { version: '1', platform: 'linux', engine: 'builtin', settings: { a: 1 }, log: ['l1'] } });
  assert.match(txt, /broken/); assert.match(txt, /l1/); assert.match(txt, /secrets removed/);
});
