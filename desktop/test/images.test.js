import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SRV = process.env.MQB_TEST_IMAGE_SERVER;

test('downloads, verifies and caches the Ubuntu image, then reuses it', { skip: !SRV, timeout: 60000 }, async () => {
  process.env.MQB_UBUNTU_IMAGE_BASE = SRV;
  const { ImageCache } = await import(`../src/main/vm.mjs?${Date.now()}`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mqb-img-'));
  const events = [];
  const c = new ImageCache({ dir, onEvent: (e) => events.push(e) });
  await c.load();
  assert.equal(c.ubuntuPath(), null);
  const r = await c.downloadUbuntu();
  assert.equal(r.ok, true, r.error);
  assert.ok(c.ubuntuPath());
  assert.ok(events.some((e) => e.state === 'verifying'));
  const again = await c.downloadUbuntu();
  assert.equal(again.cached, true);
  const c2 = new ImageCache({ dir });
  await c2.load();
  assert.ok(c2.ubuntuPath(), 'cache survives a restart');
  await c2.remove('ubuntu-24.04-cloud');
  assert.equal(c2.ubuntuPath(), null);
});

test('a corrupted download is refused and deleted', { skip: !SRV, timeout: 60000 }, async () => {
  process.env.MQB_UBUNTU_IMAGE_BASE = `${SRV}/bad`;
  const { ImageCache } = await import(`../src/main/vm.mjs?bad${Date.now()}`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mqb-img-'));
  const c = new ImageCache({ dir });
  await c.load();
  const r = await c.downloadUbuntu();
  assert.equal(r.ok, false);
  assert.match(r.error, /checksum/);
  assert.equal(fs.readdirSync(dir).filter((f) => f.endsWith('.img') || f.endsWith('.part')).length, 0);
});
