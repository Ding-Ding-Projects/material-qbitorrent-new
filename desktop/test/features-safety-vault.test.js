import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createVault } from '../src/main/features/safety/vault.mjs';

const fake = { available: () => true, encrypt: (s) => Buffer.from(`enc:${s.split('').reverse().join('')}`).toString('base64'), decrypt: (b) => Buffer.from(b, 'base64').toString().slice(4).split('').reverse().join('') };
const SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

test('vault stores secrets encrypted and lists codes only', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'vault-'));
  const file = path.join(dir, 'v.json');
  const v = createVault({ file, crypto: async () => fake, now: () => 59 });
  const { id } = await v.save({ label: 'me', secret: SECRET, digits: 8 });
  const raw = await fs.readFile(file, 'utf8');
  assert.ok(!raw.includes(SECRET));
  const l = await v.list();
  assert.equal(l.accounts[0].code, '94287082');
  assert.equal(JSON.stringify(l).includes(SECRET), false);
  assert.equal(await v.verify(id, '94287082'), true);
  assert.equal(await v.verify(id, '00000000'), false);
  await v.remove(id);
  assert.equal((await v.list()).accounts.length, 0);
});

test('vault refuses to save when secure storage is unavailable', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'vault-'));
  const v = createVault({ file: path.join(dir, 'v.json'), crypto: async () => ({ ...fake, available: () => false }) });
  await assert.rejects(v.save({ label: 'x', secret: SECRET }));
});
