// Safe Markdown renderer. Text is parsed into a small tree, then built with DOM
// calls (createElement and textContent only). Provider text is never assigned to
// innerHTML, raw HTML is shown as plain text, and every URL is checked first.

const IMAGE_DATA = /^data:image\/(png|jpe?g|gif|webp|avif|bmp);/i;

/** Allows only http and https links. Returns the cleaned URL or null. */
export function safeLinkUrl(href) {
  const s = String(href ?? '').trim().replace(/[\u0000-\u001f\u007f\s]+/g, '');
  if (!/^https?:\/\//i.test(s)) return null;
  try { const u = new URL(s); return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null; } catch { return null; }
}

/** Allows images from the same origin, or data URLs that are raster images. */
export function safeImageUrl(src, origin = (globalThis.location && globalThis.location.origin) || '') {
  const raw = String(src ?? '').trim();
  const s = raw.replace(/[\u0000-\u001f\u007f]+/g, '');
  if (IMAGE_DATA.test(s)) return s;
  if (!s || /^(javascript|vbscript|file|blob|data):/i.test(s) || s.startsWith('//')) return null;
  if (/^https?:\/\//i.test(s)) { try { return origin && new URL(s).origin === origin ? s : null; } catch { return null; } }
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return null; // any other scheme
  return s; // a relative path, which resolves against this origin
}

export function slugify(text) {
  return String(text).toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s+/g, '-') || 'section';
}

// ---------- inline ----------
const ESCAPABLE = '\\`*_{}[]()#+-.!|~<>"\'';

/** Parses inline Markdown into nodes: {t:'text'|'code'|'em'|'strong'|'del'|'link'|'image'|'br', ...}. */
export function parseInline(src) {
  const out = [];
  let buf = '';
  const flush = () => { if (buf) { out.push({ t: 'text', v: buf }); buf = ''; } };
  let i = 0;
  const s = String(src);
  while (i < s.length) {
    const c = s[i];
    if (c === '\\' && i + 1 < s.length) {
      if (s[i + 1] === '\n') { flush(); out.push({ t: 'br' }); i += 2; continue; }
      if (ESCAPABLE.includes(s[i + 1])) { buf += s[i + 1]; i += 2; continue; }
    }
    if (c === ' ' && s.startsWith('  \n', i)) { flush(); out.push({ t: 'br' }); i += 3; continue; }
    if (c === '`') {
      const m = /^(`+)([\s\S]*?[^`])\1(?!`)/.exec(s.slice(i));
      if (m) { flush(); out.push({ t: 'code', v: m[2].replace(/\n/g, ' ').replace(/^ (.*[^ ].*) $/, '$1') }); i += m[0].length; continue; }
    }
    if (c === '!' && s[i + 1] === '[') {
      const l = matchLink(s, i + 1);
      if (l) { flush(); out.push({ t: 'image', alt: l.text, src: l.href, title: l.title }); i = l.end; continue; }
    }
    if (c === '[') {
      const l = matchLink(s, i);
      if (l) { flush(); out.push({ t: 'link', href: l.href, title: l.title, kids: parseInline(l.text) }); i = l.end; continue; }
    }
    if (c === '<') {
      const m = /^<(https?:\/\/[^\s<>]+)>/i.exec(s.slice(i));
      if (m) { flush(); out.push({ t: 'link', href: m[1], kids: [{ t: 'text', v: m[1] }] }); i += m[0].length; continue; }
    }
    if (c === '~' && s[i + 1] === '~') {
      const e = s.indexOf('~~', i + 2);
      if (e > i + 2) { flush(); out.push({ t: 'del', kids: parseInline(s.slice(i + 2, e)) }); i = e + 2; continue; }
    }
    if (c === '*' || c === '_') {
      const run = /^[*_]+/.exec(s.slice(i))[0];
      const n = run[0] === c && run.length >= 2 && s[i + 2] !== c ? 2 : 1;
      const mark = c.repeat(n);
      const prev = s[i - 1];
      const intra = c === '_' && prev && /[\p{L}\p{N}]/u.test(prev); // snake_case stays plain
      if (!intra && !/\s/.test(s[i + n] || ' ')) {
        let e = i + n;
        for (; e < s.length; e++) {
          if (s[e] === '\\') { e++; continue; }
          if (s.startsWith(mark, e) && !/\s/.test(s[e - 1]) && (c === '*' || !/[\p{L}\p{N}]/u.test(s[e + n] || ' ')) && (n === 2 || s[e + 1] !== c)) break;
        }
        if (e < s.length && e > i + n) { flush(); out.push({ t: n === 2 ? 'strong' : 'em', kids: parseInline(s.slice(i + n, e)) }); i = e + n; continue; }
      }
      buf += run; i += run.length; continue;
    }
    buf += c; i++;
  }
  flush();
  return out;
}

function matchLink(s, at) {
  // s[at] === '['. Find the matching ']' then "(url "title")".
  let depth = 0; let j = at;
  for (; j < s.length; j++) {
    if (s[j] === '\\') { j++; continue; }
    if (s[j] === '[') depth++;
    else if (s[j] === ']' && --depth === 0) break;
  }
  if (j >= s.length || s[j + 1] !== '(') return null;
  const m = /^\(\s*(<[^>]*>|[^\s()]*(?:\([^\s()]*\)[^\s()]*)*)(?:\s+"([^"]*)")?\s*\)/.exec(s.slice(j + 1));
  if (!m) return null;
  return { text: s.slice(at + 1, j), href: m[1].replace(/^<|>$/g, ''), title: m[2] || '', end: j + 1 + m[0].length };
}

// ---------- blocks ----------
const isBlank = (l) => !l.trim();
const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)[^`]*$/;
const HR = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const ATX = /^ {0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const TABLE_SEP = /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/;

function splitRow(line) {
  let t = line.trim();
  if (t.startsWith('|')) t = t.slice(1);
  if (t.endsWith('|') && !t.endsWith('\\|')) t = t.slice(0, -1);
  const cells = []; let cur = '';
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '\\' && t[i + 1] === '|') { cur += '|'; i++; } else if (t[i] === '|') { cells.push(cur.trim()); cur = ''; } else cur += t[i];
  }
  cells.push(cur.trim());
  return cells;
}

/** Parses Markdown text into blocks. Pure, so it can be tested without a DOM. */
export function parseBlocks(text) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line)) { i++; continue; }
    let m = FENCE.exec(line);
    if (m) {
      const fence = m[1]; const body = []; i++;
      while (i < lines.length && !new RegExp(`^ {0,3}${fence[0]}{${fence.length},}\\s*$`).test(lines[i])) body.push(lines[i++]);
      i++;
      out.push({ t: 'code', lang: m[2].replace(/[^\w+#.-]/g, ''), v: body.join('\n') });
      continue;
    }
    if ((m = ATX.exec(line))) { out.push({ t: 'heading', level: m[1].length, inline: parseInline(m[2]), text: m[2] }); i++; continue; }
    if (HR.test(line)) { out.push({ t: 'hr' }); i++; continue; }
    if (/^ {0,3}>/.test(line)) {
      const q = [];
      while (i < lines.length && /^ {0,3}>/.test(lines[i])) q.push(lines[i++].replace(/^ {0,3}> ?/, ''));
      out.push({ t: 'quote', kids: parseBlocks(q.join('\n')) });
      continue;
    }
    if (line.includes('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]) && lines[i + 1].includes('-') && splitRow(lines[i + 1]).length === splitRow(line).length) {
      const head = splitRow(line);
      const align = splitRow(lines[i + 1]).map((c) => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : c.startsWith(':') ? 'left' : ''));
      i += 2; const rows = [];
      while (i < lines.length && !isBlank(lines[i]) && lines[i].includes('|')) { const r = splitRow(lines[i++]); while (r.length < head.length) r.push(''); rows.push(r.slice(0, head.length)); }
      out.push({ t: 'table', head: head.map(parseInline), align, rows: rows.map((r) => r.map(parseInline)) });
      continue;
    }
    if ((m = ITEM.exec(line))) {
      const base = m[1].length; const ordered = /\d/.test(m[2][0]);
      const items = []; let cur = null;
      while (i < lines.length) {
        const l = lines[i];
        const im = ITEM.exec(l);
        if (im && im[1].length <= base + 1 && !HR.test(l)) {
          if (/\d/.test(im[2][0]) !== ordered) break;
          cur = { first: im[3], rest: [], indent: im[1].length + im[2].length + 1 };
          items.push(cur); i++; continue;
        }
        if (isBlank(l)) {
          let k = i; while (k < lines.length && isBlank(lines[k])) k++;
          if (k < lines.length && cur && (/^\s+\S/.test(lines[k]) && lines[k].search(/\S/) > base)) { cur.rest.push(''); i++; continue; }
          break;
        }
        if (cur && l.search(/\S/) > base) { cur.rest.push(l.slice(Math.min(l.search(/\S/), cur.indent))); i++; continue; }
        if (cur && cur.rest[cur.rest.length - 1] !== '' && !ATX.test(l) && !FENCE.test(l) && !/^ {0,3}>/.test(l)) { cur.rest.push(l.trim()); i++; continue; } // lazy continuation
        break;
      }
      out.push({
        t: 'list', ordered, start: ordered ? parseInt(m[2], 10) : 1,
        items: items.map((it) => {
          let first = it.first; let task = null;
          const tm = /^\[([ xX])\]\s+(.*)$/.exec(first);
          if (tm) { task = tm[1] !== ' '; first = tm[2]; }
          return { task, kids: parseBlocks([first, ...it.rest].join('\n')) };
        }),
      });
      continue;
    }
    // paragraph (with setext headings)
    const para = [line]; i++;
    while (i < lines.length && !isBlank(lines[i]) && !FENCE.test(lines[i]) && !ATX.test(lines[i]) && !/^ {0,3}>/.test(lines[i]) && !HR.test(lines[i]) && !ITEM.test(lines[i])) {
      if (/^ {0,3}(=+|-+)\s*$/.test(lines[i])) { const lvl = lines[i].trim()[0] === '=' ? 1 : 2; i++; out.push({ t: 'heading', level: lvl, inline: parseInline(para.join(' ')), text: para.join(' ') }); para.length = 0; break; }
      if (lines[i].includes('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]) && lines[i + 1].includes('-') && para.length) break;
      para.push(lines[i++]);
    }
    if (para.length) out.push({ t: 'para', inline: parseInline(para.map((p, k) => (k < para.length - 1 && / {2}$/.test(p) ? p.replace(/ +$/, '') + '  ' : p.replace(/^\s+/, ''))).join('\n')) });
  }
  return out;
}

/** Heading list for a table of contents: [{level, text, id}] with unique ids. */
export function extractHeadings(text) {
  const used = new Map(); const out = [];
  const walk = (blocks) => blocks.forEach((b) => {
    if (b.t === 'heading') { let id = slugify(plain(b.inline)); const n = used.get(id) || 0; used.set(id, n + 1); if (n) id += `-${n}`; out.push({ level: b.level, text: plain(b.inline), id }); }
    else if (b.t === 'quote') walk(b.kids);
  });
  walk(parseBlocks(text));
  return out;
}

export function plain(nodes) { return nodes.map((n) => (n.kids ? plain(n.kids) : n.t === 'image' ? n.alt : n.t === 'br' ? ' ' : n.v || '')).join(''); }

// ---------- DOM ----------
/**
 * Renders Markdown to a DocumentFragment.
 * opts: { document, origin, idPrefix, onLink(href) -> bool (true = handled in app),
 *         emptyText, label }
 */
export function renderMarkdown(text, opts = {}) {
  const doc = opts.document || globalThis.document;
  const frag = doc.createDocumentFragment();
  const el = (tag, attrs, ...kids) => {
    const e = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v);
    for (const k of kids) e.appendChild(typeof k === 'string' ? doc.createTextNode(k) : k);
    return e;
  };
  const src = String(text ?? '');
  if (!src.trim()) {
    frag.appendChild(el('p', { class: 'md-empty' }, opts.emptyText || 'No notes were provided.'));
    return frag;
  }
  const used = new Map();
  const inline = (nodes, parent) => {
    for (const n of nodes) {
      if (n.t === 'text') parent.appendChild(doc.createTextNode(n.v));
      else if (n.t === 'br') parent.appendChild(el('br'));
      else if (n.t === 'code') parent.appendChild(el('code', {}, n.v));
      else if (n.t === 'em' || n.t === 'strong' || n.t === 'del') { const e = el(n.t === 'del' ? 's' : n.t); inline(n.kids, e); parent.appendChild(e); }
      else if (n.t === 'link') {
        const url = safeLinkUrl(n.href);
        const internal = !url && opts.onLink && /^[\w./-]+\.md(#[\w-]*)?$/.test(String(n.href));
        if (!url && !internal) { inline(n.kids, parent); continue; } // unsafe link: keep the words, drop the link
        const a = el('a', { href: internal ? '#' : url });
        if (internal) { a.addEventListener('click', (ev) => { ev.preventDefault(); opts.onLink(n.href); }); a.setAttribute('data-doc-link', n.href); } else { a.setAttribute('rel', 'noopener noreferrer'); a.setAttribute('target', '_blank'); }
        if (n.title) a.setAttribute('title', n.title);
        inline(n.kids, a); parent.appendChild(a);
      } else if (n.t === 'image') {
        const url = safeImageUrl(n.src, opts.origin);
        if (!url) { parent.appendChild(doc.createTextNode(n.alt ? `[image: ${n.alt}]` : '[image blocked]')); continue; }
        const img = el('img', { src: url, alt: n.alt || '', loading: 'lazy' });
        if (n.title) img.setAttribute('title', n.title);
        parent.appendChild(img);
      }
    }
  };
  const block = (b, parent, tight = false) => {
    if (b.t === 'heading') {
      const base = slugify(plain(b.inline)); const k = used.get(base) || 0; used.set(base, k + 1);
      const h = el(`h${b.level}`, { id: (opts.idPrefix || '') + (k ? `${base}-${k}` : base) });
      inline(b.inline, h); parent.appendChild(h);
    } else if (b.t === 'para') {
      if (tight) inline(b.inline, parent); else { const p = el('p'); inline(b.inline, p); parent.appendChild(p); }
    } else if (b.t === 'code') {
      const code = el('code', b.lang ? { class: `language-${b.lang}` } : {}, b.v);
      parent.appendChild(el('pre', {}, code));
    } else if (b.t === 'hr') parent.appendChild(el('hr'));
    else if (b.t === 'quote') { const q = el('blockquote'); b.kids.forEach((k) => block(k, q)); parent.appendChild(q); }
    else if (b.t === 'list') {
      const l = el(b.ordered ? 'ol' : 'ul'); if (b.ordered && b.start !== 1) l.setAttribute('start', String(b.start));
      for (const it of b.items) {
        const li = el('li', it.task === null ? {} : { class: 'md-task' });
        if (it.task !== null) { const cb = el('input', { type: 'checkbox', disabled: '', 'aria-label': it.task ? 'Done' : 'Not done' }); if (it.task) cb.setAttribute('checked', ''); li.appendChild(cb); li.appendChild(doc.createTextNode(' ')); }
        const only = it.kids.length === 1 && it.kids[0].t === 'para';
        it.kids.forEach((k) => block(k, li, only));
        l.appendChild(li);
      }
      parent.appendChild(l);
    } else if (b.t === 'table') {
      const wrap = el('div', { class: 'md-table', role: 'region', tabindex: '0', 'aria-label': 'Table' });
      const tbl = el('table'); const tr = el('tr');
      b.head.forEach((c, k) => { const th = el('th', { scope: 'col' }); if (b.align[k]) th.setAttribute('style', `text-align:${b.align[k]}`); inline(c, th); tr.appendChild(th); });
      tbl.appendChild(el('thead', {}, tr)); const tb = el('tbody');
      b.rows.forEach((r) => { const row = el('tr'); r.forEach((c, k) => { const td = el('td'); if (b.align[k]) td.setAttribute('style', `text-align:${b.align[k]}`); inline(c, td); row.appendChild(td); }); tb.appendChild(row); });
      tbl.appendChild(tb); wrap.appendChild(tbl); parent.appendChild(wrap);
    }
  };
  const root = el('div', { class: 'md', role: 'region', 'aria-label': opts.label || 'Document' });
  parseBlocks(src).forEach((b) => block(b, root));
  frag.appendChild(root);
  return frag;
}

if (typeof window !== 'undefined') window.__mqbRenderMarkdown = renderMarkdown;
