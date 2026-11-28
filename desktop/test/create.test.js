import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BuiltinEngine } from '../src/main/engines/builtin.mjs';
import { parseMagnet } from '../src/shared/magnet.js';

test('creates a torrent from a folder, seeds it, exports the .torrent', { timeout: 60000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mqb-create-'));
  const share = path.join(dir, 'share');
  fs.mkdirSync(share);
  fs.writeFileSync(path.join(share, 'a.txt'), 'hello torrent'.repeat(1000));
  fs.writeFileSync(path.join(share, 'b.bin'), Buffer.alloc(70000, 7));
  const e = new BuiltinEngine({ dataDir: dir, defaultSavePath: dir });
  await e.start();
  try {
    const r = await e.createTorrent([share], { name: 'share', comment: 'test', trackers: ['udp://tracker.example:1337/announce'] });
    assert.equal(r.name, 'share');
    const m = parseMagnet(r.magnet);
    assert.equal(m.ok, true);
    assert.equal(m.infoHash, r.id);
    assert.ok(r.torrentFile.length > 50);
    const listed = e.list().find((t) => t.id === r.id);
    assert.ok(listed, 'listed');
    assert.equal(listed.progress, 1);
    const exp = await e.exportTorrent(r.id);
    assert.ok(exp.equals(r.torrentFile));
    const d = e.details(r.id);
    assert.equal(d.files.length, 2);
    await e.setCategory([r.id], 'mine');
    await e.setTags([r.id], ['a', 'b', 'a']);
    const again = e.list().find((t) => t.id === r.id);
    assert.equal(again.category, 'mine');
    assert.deepEqual(again.tags, ['a', 'b']);
    await assert.rejects(e.recheck([r.id]), /qBittorrent engine/);
    await e.setTorrentLimits([r.id], { dl: 100 * 1024, up: 20 * 1024 });
    const lim = e.list().find((x) => x.id === r.id);
    assert.equal(lim.dlLimit, 100 * 1024);
    assert.equal(lim.upLimit, 20 * 1024);
    const tor = e.client.torrents.find((x) => x.infoHash === r.id);
    assert.equal(tor.client.throttleGroups.down.getRate?.() ?? tor.client.throttleGroups.down.rate, 100 * 1024);
  } finally {
    await e.stop();
  }
});
