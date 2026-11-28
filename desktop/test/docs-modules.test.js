import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import docs from '../src/renderer/features/group-docs.js';
import handlers from '../src/main/features/group-docs.mjs';
import { listArticles, readArticle, titleOf, readChangelog, DOCS_DIR } from '../src/main/features/docs/articles.mjs';
import { renderMarkdown } from '../src/renderer/features/docs/markdown.js';
import { fakeDocument } from './docs-fake-dom.js';

const ctx = { t: (x) => x, switchView() {}, notify() {}, store: { get: (k, d) => d, set() {} } };

test('docs modules follow the feature contract', () => {
  assert.deepEqual(docs.map((f) => f.id).sort(), ['blank-editors', 'changelog', 'exports', 'live-charts', 'offline-docs', 'progress-recovery', 'rendered-provider-text']);
  assert.equal(new Set(docs.map((f) => f.id)).size, docs.length);
  for (const f of docs) {
    for (const k of ['id', 'title', 'icon', 'description']) assert.equal(typeof f[k], 'string', `${f.id}.${k}`);
    assert.equal(f.category, 'docs');
    assert.equal(typeof f.render, 'function', f.id);
    assert.equal(typeof f.commands, 'function', f.id);
    const cmds = f.commands(ctx);
    assert.ok(Array.isArray(cmds));
    for (const c of cmds) { assert.equal(typeof c[0], 'string'); assert.equal(typeof c[2], 'function'); }
  }
  assert.ok(docs.find((f) => f.id === 'offline-docs').commands(ctx).some((c) => c[0] === 'Open documentation'));
});

test('main handlers exist for the docs features that need the main process', async () => {
  assert.equal(typeof handlers['offline-docs'].list, 'function');
  const list = await handlers['offline-docs'].list({});
  assert.equal(list.ok, true);
  assert.ok(list.articles.length >= 20);
  assert.equal((await handlers['offline-docs'].read({ slug: '../package' })).ok, false, 'no path traversal');
  assert.equal((await handlers.changelog.load({})).ok, true);
  assert.equal((await handlers.exports.changelog({})).ok, true);
});

test('bundled articles: one per file, a title, no empty bodies, internal links resolve', () => {
  const files = fs.readdirSync(DOCS_DIR).filter((n) => n.endsWith('.md') && n !== 'README.md');
  const arts = listArticles();
  assert.deepEqual(arts.map((a) => a.slug), files.map((n) => n.slice(0, -3)).sort());
  const slugs = new Set(arts.map((a) => a.slug));
  for (const a of arts) {
    const md = readArticle(a.slug);
    assert.ok(md.length > 600, `${a.slug} has real content`);
    assert.ok(titleOf(md, '') && titleOf(md, '') !== a.slug, `${a.slug} has a title`);
    for (const m of md.matchAll(/\]\(([\w-]+)\.md(?:#[\w-]*)?\)/g)) assert.ok(slugs.has(m[1]), `${a.slug} links to missing ${m[1]}`);
    const frag = renderMarkdown(md, { document: fakeDocument });
    assert.ok(frag.children.length);
  }
  for (const need of ['getting-started', 'download-machines', 'share-links', 'nordvpn-kill-switch', 'smart-speed-limits', 'download-goals-and-seeding', 'rss', 'search', 'automation', 'torrent-creator', 'hosted-web-app-and-ftp', 'appliance', 'deployer', 'safety-features', 'system-features', 'start-up-and-fail-safes', 'accessibility', 'language-modes', 'command-palette']) assert.ok(slugs.has(need), `missing article ${need}`);
  assert.ok(readChangelog().entries.length > 0);
});

test('articles use ordinary language only', () => {
  const banned = /\b(huikey|Yern Geen|Oak Kay|Dew|Hui\b|Gerk Tong)/;
  for (const a of listArticles()) assert.doesNotMatch(readArticle(a.slug), banned, a.slug);
  void path;
});
