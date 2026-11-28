// Appends the name of each finished torrent to a log file. Protocol: one JSON message per line on stdin and stdout.
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline');

const dataDir = process.env.EXTENSION_DATA_DIR || __dirname;
fs.mkdirSync(dataDir, { recursive: true });
const out = (m) => process.stdout.write(`${JSON.stringify(m)}\n`);

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  if (msg.type !== 'event') return;
  if (msg.event && msg.event.type === 'finished') {
    fs.appendFileSync(path.join(dataDir, 'finished-downloads.log'), `${new Date().toISOString()}\t${msg.event.name}\n`);
    out({ type: 'log', message: `Logged ${msg.event.name}` });
  }
  out({ type: 'ack', id: msg.id });
});
