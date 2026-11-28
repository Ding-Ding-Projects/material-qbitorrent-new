import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { selectExpired, groupShares, parseLabels, sweepDockerShares, dockerStatus, startDockerShare, waitForTunnelUrl } from '../src/main/share/docker-share.mjs';

const row = (sid, expires, role, extra = {}) => JSON.stringify({ ID: `id-${sid}-${role}`, Names: `mqb-share-${sid}-${role}`, State: 'running', Status: 'Up 2 hours', Labels: `mqb.share=${sid},mqb.expires=${expires},mqb.role=${role},mqb.name=My%20Files%2C%20v2,mqb.max=3,mqb.torrent=abc${extra.more || ''}` });
const PS = [
  row('aaaaaa01', 1000, 'web'), row('aaaaaa01', 1000, 'tunnel'), // expired
  row('bbbbbb02', 9999999999, 'web'),                          // future
  row('cccccc03', 0, 'web'),                                   // never expires
  JSON.stringify({ ID: 'x', Names: 'other', Labels: 'com.foo=bar' }),
  'not json',
].join('\n');

test('parses labels', () => {
  assert.deepEqual(parseLabels('a=b,c=d=e,junk'), { a: 'b', c: 'd=e' });
  assert.deepEqual(parseLabels(''), {});
});

test('selects only expired labelled shares from docker ps output', () => {
  assert.deepEqual(selectExpired(PS, 5000), ['aaaaaa01']);
  assert.deepEqual(selectExpired(PS, 20000000000).sort(), ['aaaaaa01', 'bbbbbb02']);
  assert.deepEqual(selectExpired('', 5000), []);
});

test('groups containers by share and decodes the name', () => {
  const g = groupShares(PS);
  assert.equal(g.length, 3);
  const a = g.find((s) => s.shareId === 'aaaaaa01');
  assert.equal(a.containers.length, 2);
  assert.equal(a.name, 'My Files, v2');
  assert.equal(a.maxDownloads, 3);
});

function fakeDocker(psOut) {
  const calls = [];
  const run = async (args) => {
    calls.push(args.join(' '));
    if (args[0] === 'ps' && args.includes('--format')) return { stdout: psOut, stderr: '' };
    if (args[0] === 'ps') return { stdout: 'c1\nc2\n', stderr: '' };
    if (args[0] === 'network' && args[1] === 'ls') return { stdout: '', stderr: '' };
    return { stdout: '', stderr: '' };
  };
  return { run, calls };
}

test('sweep removes expired containers, network and copied files only', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sweep-'));
  for (const s of ['aaaaaa01', 'bbbbbb02']) fs.mkdirSync(path.join(dir, 'shares', s, 'files'), { recursive: true });
  const { run, calls } = fakeDocker(PS);
  const r = await sweepDockerShares({ dataDir: dir, run, nowSec: 5000 });
  assert.deepEqual(r.removed, ['aaaaaa01']);
  assert.ok(calls.includes('rm -f c1 c2'));
  assert.ok(calls.includes('network rm mqb-share-aaaaaa01'));
  assert.equal(calls.some((c) => c.includes('bbbbbb02') && /rm|network rm/.test(c) && !c.includes('--filter')), false);
  assert.equal(fs.existsSync(path.join(dir, 'shares', 'aaaaaa01')), false);
  assert.equal(fs.existsSync(path.join(dir, 'shares', 'bbbbbb02')), true);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a missing Docker is reported with the download link', async () => {
  const run = async () => { const e = new Error('Docker was not found.'); e.code = 'DOCKER_MISSING'; throw e; };
  const s = await dockerStatus(run);
  assert.equal(s.ok, false);
  assert.equal(s.code, 'DOCKER_MISSING');
  assert.equal(s.url, 'https://www.docker.com/products/docker-desktop/');
  await assert.rejects(startDockerShare({ dataDir: os.tmpdir(), torrentId: 'a', name: 'n', files: [], magnet: 'm', run }), /Docker was not found/);
});

test('start builds labelled network and two containers, then cleans up on failure', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'start-'));
  const src = path.join(dir, 'src.bin'); fs.writeFileSync(src, 'hello');
  const calls = [];
  const run = async (args) => {
    calls.push(args);
    if (args[0] === 'logs') return { stdout: '', stderr: 'INF https://calm-blue-owl.trycloudflare.com' };
    if (args[0] === 'ps') return { stdout: '', stderr: '' };
    return { stdout: '1.0', stderr: '' };
  };
  const rec = await startDockerShare({ dataDir: dir, torrentId: 'ih', name: 'src.bin', files: [{ path: 'src.bin', abs: src, size: 5 }], magnet: 'magnet:?xt=urn:btih:x', expiresHours: 1, maxDownloads: 2, run });
  assert.equal(rec.url, 'https://calm-blue-owl.trycloudflare.com');
  const net = calls.find((a) => a[0] === 'network' && a[1] === 'create');
  assert.ok(net.includes(`mqb.share=${rec.shareId}`));
  assert.ok(net.some((x) => /^mqb\.expires=\d+$/.test(x) && Number(x.split('=')[1]) > Date.now() / 1000));
  const runs = calls.filter((a) => a[0] === 'run');
  assert.equal(runs.length, 2);
  for (const r of runs) { assert.ok(r.includes('unless-stopped')); assert.ok(r.includes(`mqb.share=${rec.shareId}`)); }
  assert.ok(runs[0].includes('node:22-alpine') && runs[0].some((x) => /readonly$/.test(x)));
  assert.deepEqual(runs[1].slice(-5), ['cloudflare/cloudflared:latest', 'tunnel', '--no-autoupdate', '--url', 'http://share:8080'].slice(-5));
  assert.equal(fs.readFileSync(path.join(dir, 'shares', rec.shareId, 'files', 'src.bin'), 'utf8'), 'hello');
  assert.ok(fs.existsSync(path.join(dir, 'shares', rec.shareId, 'host', 'share-server.mjs')));

  const bad = async (args) => { if (args[0] === 'run') throw new Error('boom'); return { stdout: '1', stderr: '' }; };
  await assert.rejects(startDockerShare({ dataDir: dir, torrentId: 'ih', name: 'n', files: [{ path: 'src.bin', abs: src, size: 5 }], magnet: 'm', run: bad }), /boom/);
  assert.equal(fs.readdirSync(path.join(dir, 'shares')).length, 1); // failed share folder was removed
  fs.rmSync(dir, { recursive: true, force: true });
});

test('waitForTunnelUrl gives up with the log tail', async () => {
  const run = async () => ({ stdout: '', stderr: 'ERR no luck' });
  await assert.rejects(waitForTunnelUrl({ container: 'c', run, timeoutMs: 30, intervalMs: 5 }), /did not report a public link[\s\S]*no luck/);
});
