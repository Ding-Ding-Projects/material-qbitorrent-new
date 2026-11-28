// Warns when a torrent over 50 GB starts. Protocol: one JSON message per line on stdin and stdout.
const readline = require('node:readline');

const LIMIT = 50 * 1024 ** 3;
const seen = new Set();
const out = (m) => process.stdout.write(`${JSON.stringify(m)}\n`);

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  if (msg.type !== 'event') return;
  const e = msg.event || {};
  if ((e.type === 'metadata' || e.type === 'added' || e.type === 'started') && e.size > LIMIT && !seen.has(e.id)) {
    seen.add(e.id);
    out({ type: 'notify', title: 'Big download', body: `${e.name} is ${(e.size / 1024 ** 3).toFixed(1)} GB. Check you have enough free space.` });
  }
  out({ type: 'ack', id: msg.id });
});
