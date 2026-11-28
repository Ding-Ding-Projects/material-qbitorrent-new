// Reads the bundled feature articles (desktop/docs/features/*.md) for the offline documentation browser.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DOCS_DIR = path.resolve(here, '../../../../docs/features');
export const CHANGELOG_FILE = path.resolve(here, '../../../changelog.json');

const SLUG = /^[a-z0-9][a-z0-9-]*$/;

/** First "# Heading" of a Markdown file, or the file name. */
export function titleOf(md, fallback) { const m = /^#\s+(.+?)\s*#*\s*$/m.exec(md); return m ? m[1] : fallback; }

/** Front-matter-free summary: the first paragraph after the title. */
export function summaryOf(md) {
  const body = md.replace(/^#.*\n+/, '');
  const para = body.split(/\n\s*\n/).find((p) => p.trim() && !/^[#>|`-]/.test(p.trim()));
  return (para || '').replace(/\s+/g, ' ').trim().slice(0, 220);
}

export function listArticles(dir = DOCS_DIR) {
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.md') && n.toLowerCase() !== 'readme.md'); } catch { return []; }
  return names.sort().map((n) => {
    const slug = n.slice(0, -3);
    const md = fs.readFileSync(path.join(dir, n), 'utf8');
    return { slug, title: titleOf(md, slug), summary: summaryOf(md), group: (/^<!--\s*group:\s*(.+?)\s*-->/m.exec(md) || [])[1] || 'General', bytes: Buffer.byteLength(md) };
  });
}

export function readArticle(slug, dir = DOCS_DIR) {
  const s = String(slug || '').replace(/\.md$/, '');
  if (!SLUG.test(s)) return null; // no path separators or dots can get through
  const file = path.join(dir, `${s}.md`);
  if (path.dirname(file) !== dir) return null;
  try { return fs.readFileSync(file, 'utf8'); } catch { return null; }
}

export function readChangelog(file = CHANGELOG_FILE) {
  try { const doc = JSON.parse(fs.readFileSync(file, 'utf8')); return Array.isArray(doc.entries) ? doc : null; } catch { return null; }
}
