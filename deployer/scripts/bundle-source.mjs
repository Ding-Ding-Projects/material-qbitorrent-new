// Bundles the exact committed repository source into the deployer, plus the
// shared window styles and fonts. Run from a git checkout.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(root, '..');
const res = path.join(root, 'resources');
fs.mkdirSync(res, { recursive: true });
const commit = execFileSync('git', ['-C', repo, 'rev-parse', 'HEAD']).toString().trim();
const out = path.join(res, 'source.tar.gz');
execFileSync('git', ['-C', repo, 'archive', '--format=tar.gz', '-o', out, commit]);
const sha256 = crypto.createHash('sha256').update(fs.readFileSync(out)).digest('hex');
fs.writeFileSync(path.join(res, 'source.json'), JSON.stringify({ commit, sha256, bytes: fs.statSync(out).size, bundledAt: new Date().toISOString() }, null, 2));
const ui = path.join(root, 'src', 'ui');
fs.mkdirSync(path.join(ui, 'fonts'), { recursive: true });
const rend = path.join(repo, 'desktop', 'src', 'renderer');
for (const f of ['styles.css', 'fonts.css']) fs.copyFileSync(path.join(rend, f), path.join(ui, f));
for (const f of fs.readdirSync(path.join(rend, 'fonts'))) fs.copyFileSync(path.join(rend, 'fonts', f), path.join(ui, 'fonts', f));
console.log(`Bundled source ${commit} (${sha256.slice(0, 12)}…)`);
