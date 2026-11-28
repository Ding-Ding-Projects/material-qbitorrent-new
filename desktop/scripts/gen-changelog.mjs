#!/usr/bin/env node
// Writes src/changelog.json from `git log`. Run it in CI before building the app:
//   node desktop/scripts/gen-changelog.mjs [--out path] [--max 500] [--repo path]
// Each entry: { date (ISO 8601 with time zone), sha (short), fullSha, subject, body, codeName? }.
// codeName comes from a release tag such as material-v0.1.0-Ma-Lai-Go-r32 (dim-sum name "Ma Lai Go").
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SEP = '\u001f';
const REC = '\u001e';

/** "material-v0.1.0-Ma-Lai-Go-r32" -> { version: "0.1.0", codeName: "Ma Lai Go", build: 32 } or null. */
export function parseTag(tag) {
  const m = /-v(\d+\.\d+\.\d+)-(.+?)-r(\d+)$/.exec(tag);
  return m ? { tag, version: m[1], codeName: m[2].replace(/-/g, ' '), build: +m[3] } : null;
}

/** Parses the output of the log format used below. Pure, so it is tested without git. */
export function parseLog(raw, tagsBySha = new Map()) {
  return String(raw).split(REC).map((r) => r.replace(/^\n+/, '')).filter(Boolean).map((r) => {
    const [fullSha, date, subject, body = ''] = r.split(SEP);
    const tags = (tagsBySha.get(fullSha) || []).map(parseTag).filter(Boolean);
    const e = { date, sha: fullSha.slice(0, 8), fullSha, subject, body: body.split('\n').filter((l) => !/^(Co-Authored-By|Claude-Session|Signed-off-by):/i.test(l)).join('\n').trim() };
    if (tags.length) { e.codeName = tags[0].codeName; e.version = tags[0].version; e.tag = tags[0].tag; }
    return e;
  });
}

function git(args, cwd) { return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }); }

export function generate({ repo = here, max = 500 } = {}) {
  const tagsBySha = new Map();
  try {
    for (const line of git(['for-each-ref', 'refs/tags', '--format=%(objectname)%09%(*objectname)%09%(refname:short)'], repo).split('\n')) {
      const [obj, peeled, name] = line.split('\t');
      if (!name) continue;
      const sha = peeled || obj;
      (tagsBySha.get(sha) || tagsBySha.set(sha, []).get(sha)).push(name);
    }
  } catch { /* no tags */ }
  const raw = git(['log', `--max-count=${max}`, `--format=%H${SEP}%aI${SEP}%s${SEP}%b${REC}`], repo);
  return parseLog(raw, tagsBySha);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const arg = (n, d) => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : d; };
  const out = path.resolve(arg('--out', path.join(here, '..', 'src', 'changelog.json')));
  const entries = generate({ repo: arg('--repo', here), max: +arg('--max', 500) });
  const doc = { schema: 'mqb-changelog/1', repository: 'Ding-Ding-Projects/material-qbitorrent-new', generatedAt: new Date().toISOString(), entries };
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(doc, null, 1) + '\n');
  console.log(`Wrote ${entries.length} entries to ${out}`);
}
