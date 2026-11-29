import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { downloadResumable, vagrantFailure, addBoxWithRetry, backoff } from '../src/main/download.mjs';
import { ImageCache } from '../src/main/vm.mjs';
import { throttled } from '../src/renderer/morph.js';

const body = crypto.randomBytes(300_000);
const temp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mqb-dl-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const now = async () => {};
// A real server that cuts the connection after "piece" bytes, like a dropped download.
async function flaky(t, { piece = 100_000, ranges = true, status, onlyFirst = false } = {}) {
  const asked = [];
  const server = http.createServer((req, res) => {
    asked.push(req.headers.range || '');
    if (status) { res.writeHead(status); return res.end(); }
    const from = ranges ? +(/bytes=(\d+)-/.exec(req.headers.range || '')?.[1] || 0) : 0;
    res.writeHead(from ? 206 : 200, { 'content-length': body.length - from });
    const send = body.subarray(from, from + (onlyFirst && asked.length > 1 ? 0 : piece));
    res.write(send, () => (from + send.length >= body.length ? res.end() : setTimeout(() => res.destroy(), 60)));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  return { url: `http://127.0.0.1:${server.address().port}/file`, asked };
}

test('a download that keeps dropping is resumed until the whole file is there', async (t) => {
  const s = await flaky(t);
  const part = path.join(temp(t), 'f.part');
  const retries = [];
  const r = await downloadResumable({ url: s.url, part, wait: now, onRetry: (x) => retries.push(x) });
  assert.equal(r.bytes, body.length);
  assert.ok(fs.readFileSync(part).equals(body), 'every byte matches');
  assert.ok(r.attempts >= 3 && retries.length === r.attempts - 1);
  assert.ok(s.asked.slice(1).every((range) => /^bytes=\d+-$/.test(range)), 'later tries ask only for the rest');
});

test('a part left from earlier is continued, not downloaded again', async (t) => {
  const s = await flaky(t, { piece: body.length });
  const part = path.join(temp(t), 'f.part');
  fs.writeFileSync(part, body.subarray(0, 120_000));
  const r = await downloadResumable({ url: s.url, part, wait: now });
  assert.deepEqual([r.resumedFrom, s.asked], [120_000, ['bytes=120000-']]);
  assert.ok(fs.readFileSync(part).equals(body));
});

test('it gives up when nothing new arrives, and keeps what it has', async (t) => {
  const s = await flaky(t, { piece: 50_000, onlyFirst: true });
  const part = path.join(temp(t), 'f.part');
  await assert.rejects(downloadResumable({ url: s.url, part, wait: now, failures: 3 }), /kept stopping/);
  assert.ok(s.asked.length <= 6, `asked ${s.asked.length} times`);
  assert.equal(fs.statSync(part).size, 50_000);
});

test('a refused address is not retried, a server fault is', async (t) => {
  const gone = await flaky(t, { status: 404 });
  await assert.rejects(downloadResumable({ url: gone.url, part: path.join(temp(t), 'a'), wait: now }), /404/);
  assert.equal(gone.asked.length, 1);
  const busy = await flaky(t, { status: 503 });
  await assert.rejects(downloadResumable({ url: busy.url, part: path.join(temp(t), 'b'), wait: now, failures: 2 }), /503/);
  assert.equal(busy.asked.length, 3);
  assert.deepEqual([1, 2, 3, 9].map(backoff), [1000, 2000, 4000, 30000]);
});

test('Vagrant output is sorted into waiting, resuming, restarting and stopping', () => {
  assert.equal(vagrantFailure('An error occurred while downloading the remote file. The error\nmessage:\nend of response with 2681529199 bytes missing'), 'dropped');
  assert.equal(vagrantFailure('download is already in progress. This may be caused by other\nVagrant processes attempting to download a file to the same location.\nLock file path: C:/x.lock'), 'busy');
  assert.equal(vagrantFailure('curl: (33) HTTP server does not seem to support byte ranges. Cannot resume.'), 'restart');
  assert.equal(vagrantFailure("The box 'x' could not be found or could not be accessed. The requested URL returned error: 404"), 'fatal');
  assert.equal(vagrantFailure('The requested URL returned error: 503'), 'dropped');
});

test('a box download is resumed after drops, waits for another Vagrant, and cleans only when it must', async () => {
  const outcomes = [
    { out: 'end of response with 5 bytes missing', pct: 20 },
    { out: 'other Vagrant processes attempting to download', pct: 0 },
    { out: 'curl: (33) cannot resume', pct: 0 },
    { out: 'transfer closed with 2 bytes remaining', pct: 60 },
    { ok: true, out: 'Successfully added box', pct: 100 },
  ];
  const cleans = []; const waits = [];
  const r = await addBoxWithRetry(async ({ clean }) => { cleans.push(clean); return outcomes[cleans.length - 1]; }, { wait: async (ms) => waits.push(ms) });
  assert.equal(r.ok, true);
  assert.deepEqual(cleans, [false, false, false, true, false], 'cleaned only on the try after "cannot continue"');
  assert.ok(waits.includes(30_000), 'waits for the other Vagrant');
  let runs = 0;
  const stuck = await addBoxWithRetry(async () => { runs++; return { ok: false, out: 'Connection reset', pct: 0 }; }, { wait: now, failures: 4 });
  assert.equal(stuck.ok, false);
  assert.equal(runs, 5);
});

test('two requests for the same box share one download', async (t) => {
  const images = new ImageCache({ dir: temp(t) });
  await images.load();
  let runs = 0; let finish;
  images.runBoxAdd = () => { runs++; return new Promise((r) => { finish = () => r({ ok: true, out: '', pct: 100 }); }); };
  const first = images.addBox('ubuntu', 'virtualbox');
  const second = images.ensure('ubuntu', 'virtualbox');
  let settled = false; second.then(() => { settled = true; });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(settled, false, 'the second caller waits instead of starting Vagrant again');
  finish();
  assert.deepEqual((await Promise.all([first, second])).map((r) => r.ok), [true, true]);
  assert.equal(runs, 1);
});

test('a flood of redraw requests becomes a few redraws', async () => {
  let draws = 0;
  const ask = throttled(async () => { draws++; await new Promise((r) => setTimeout(r, 20)); }, 100);
  const end = Date.now() + 350;
  while (Date.now() < end) { ask(); await new Promise((r) => setTimeout(r, 5)); }
  await new Promise((r) => setTimeout(r, 250));
  assert.ok(draws >= 3 && draws <= 6, `drew ${draws} times for about 60 requests`);
});
