import test from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown, safeLinkUrl, safeImageUrl, parseBlocks, extractHeadings } from '../src/renderer/features/docs/markdown.js';
import { fakeDocument as document, all, serialize } from './docs-fake-dom.js';

const html = (md, o = {}) => serialize(renderMarkdown(md, { document, origin: 'app://mqb', ...o }));

test('markdown: headings, emphasis, code and lists render', () => {
  const out = html('# Title\n\nSome **bold**, *soft* and `code` text.\n\n- one\n- two\n\n1. first\n2. second\n\n```js\nlet a = 1 < 2;\n```');
  assert.match(out, /<h1 id="title">Title<\/h1>/);
  assert.match(out, /<strong>bold<\/strong>/);
  assert.match(out, /<em>soft<\/em>/);
  assert.match(out, /<code>code<\/code>/);
  assert.match(out, /<ul><li>one<\/li><li>two<\/li><\/ul>/);
  assert.match(out, /<ol><li>first<\/li><li>second<\/li><\/ol>/);
  assert.match(out, /<pre><code class="language-js">let a = 1 &lt; 2;<\/code><\/pre>/);
});

test('markdown: text is escaped and raw HTML stays text', () => {
  const out = html('Hello <b onclick="x()">there</b> & <script>alert(1)</script>');
  assert.doesNotMatch(out, /<script/);
  assert.doesNotMatch(out, /<b /);
  assert.match(out, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(out, /&amp;/);
});

test('markdown: only http and https links, with rel=noopener', () => {
  const out = html('[ok](https://example.com/a "T") [bad](javascript:alert(1)) [data](data:text/html,x) [vb](vbscript:x) [tab](jav\tascript:alert(1)) [rel](/local)');
  assert.match(out, /<a href="https:\/\/example.com\/a" rel="noopener noreferrer" target="_blank" title="T">ok<\/a>/);
  assert.doesNotMatch(out, /javascript:|vbscript:|data:text/);
  assert.equal(all(renderMarkdown('[x](javascript:alert(1))', { document }), 'a').length, 0);
  assert.equal(safeLinkUrl('mailto:a@b.c'), null);
  assert.equal(safeLinkUrl('HTTP://Example.com'), 'http://example.com/');
});

test('markdown: script-injection attempts stay inert', () => {
  const attempts = [
    '![x](javascript:alert(1))', '![x" onerror="alert(1)](https://evil.example/x.png)', '[<img src=x onerror=alert(1)>](https://a.example)',
    '<img src=x onerror=alert(1)>', '[a](https://a.example" onclick="alert(1))', '`</code><script>alert(1)</script>`', '# <script>alert(1)</script>',
    '| a |\n|---|\n| <script>alert(1)</script> |',
  ];
  for (const a of attempts) {
    const frag = renderMarkdown(a, { document, origin: 'app://mqb' });
    const out = serialize(frag);
    assert.equal(all(frag, 'script').length, 0, a);
    assert.doesNotMatch(out, /<script|<img src=x|javascript:/i, a);
    walkAttrs(frag, (k) => assert.ok(!/^on/i.test(k), `${a}: attribute ${k}`));
  }
  function walkAttrs(n, fn) { Object.keys(n.attrs || {}).forEach(fn); (n.children || []).forEach((c) => walkAttrs(c, fn)); }
});

test('markdown: images only from the same origin or image data URLs', () => {
  assert.equal(safeImageUrl('https://evil.example/x.png', 'https://app.example'), null);
  assert.equal(safeImageUrl('https://app.example/x.png', 'https://app.example'), 'https://app.example/x.png');
  assert.equal(safeImageUrl('docs/pic.png', 'https://app.example'), 'docs/pic.png');
  assert.equal(safeImageUrl('//evil.example/x.png', 'https://app.example'), null);
  assert.ok(safeImageUrl('data:image/png;base64,AAAA'));
  assert.equal(safeImageUrl('data:image/svg+xml;base64,AAAA'), null);
  assert.equal(safeImageUrl('data:text/html;base64,AAAA'), null);
  assert.match(html('![logo](https://evil.example/x.png)'), /\[image: logo\]/);
  assert.match(html('![logo](pic.png)'), /<img src="pic.png" alt="logo" loading="lazy">/);
});

test('markdown: tables, alignment, escaped pipes and task lists', () => {
  const out = html('| Name | Size |\n|:-----|-----:|\n| a \\| b | 1 |\n| c | 2 |\n\n- [x] done\n- [ ] todo');
  assert.match(out, /<th scope="col" style="text-align:left">Name<\/th>/);
  assert.match(out, /<th scope="col" style="text-align:right">Size<\/th>/);
  assert.match(out, /<td style="text-align:left">a \| b<\/td>/);
  assert.equal(all(renderMarkdown('| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |', { document }), 'tr').length, 3);
  assert.match(out, /<li class="md-task"><input type="checkbox" disabled="" aria-label="Done" checked="">/);
  assert.match(out, /aria-label="Not done"/);
});

test('markdown: nested lists, quotes, empty state and headings list', () => {
  const blocks = parseBlocks('- a\n  - b\n  - c\n- d\n\n> quote **x**');
  assert.equal(blocks[0].items.length, 2);
  assert.equal(blocks[0].items[0].kids[1].t, 'list');
  assert.equal(blocks[1].t, 'quote');
  assert.match(html(''), /No notes were provided\./);
  assert.match(html('   ', { emptyText: 'Nothing here.' }), /Nothing here\./);
  assert.deepEqual(extractHeadings('# A\n## B\n## B\n').map((h) => h.id), ['a', 'b', 'b-1']);
});

test('markdown: internal .md links go to the handler, not the browser', () => {
  let got = null;
  const frag = renderMarkdown('[next](other.md#top)', { document, onLink: (h) => { got = h; } });
  const a = all(frag, 'a')[0];
  assert.equal(a.attrs.href, '#');
  a.listeners.click[0]({ preventDefault() {} });
  assert.equal(got, 'other.md#top');
});
