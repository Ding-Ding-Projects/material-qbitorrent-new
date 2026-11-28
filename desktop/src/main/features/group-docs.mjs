// Main-process handlers for the docs group (keyed by feature id). See src/renderer/features/README.md.
import { listArticles, readArticle, readChangelog } from './docs/articles.mjs';

export default {
  'offline-docs': {
    async list() { return { ok: true, articles: listArticles() }; },
    async read(args) {
      const md = readArticle(args && args.slug);
      return md == null ? { ok: false, error: 'That article is not in this build.' } : { ok: true, slug: args.slug, markdown: md };
    },
    // Every article with its text, for search. Small: the whole set is a few hundred kilobytes.
    async all() { return { ok: true, articles: listArticles().map((a) => ({ ...a, markdown: readArticle(a.slug) || '' })) }; },
  },
  exports: {
    // The changelog rows for the Export centre (the renderer cannot read the file itself).
    async changelog() { const doc = readChangelog(); return doc ? { ok: true, entries: doc.entries } : { ok: false, error: 'The changelog file is not in this build.' }; },
  },
  changelog: {
    async load() { const doc = readChangelog(); return doc ? { ok: true, ...doc } : { ok: false, error: 'The changelog file is not in this build.' }; },
  },
};
