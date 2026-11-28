// Deep links of the form  #where=<view>/<anchor>[/<path>]
//   anchor: "id:foo" (an element id) or "sid:card.row" (a settings row id)
//   path:   dot-separated child indices below the anchor, for example 2.0.1
// The same link works for the palette teleport and for the "Copy link to this place" menu item.
const SAFE = /^[A-Za-z0-9_.:-]+$/;
export const WHERE_PREFIX = '#where=';

export function buildWhere({ view, anchor, path = [] } = {}) {
  if (!view || !SAFE.test(view)) return '';
  const parts = [view];
  if (anchor && SAFE.test(anchor)) {
    parts.push(anchor);
    if (path.length && path.every((n) => Number.isInteger(n) && n >= 0)) parts.push(path.join('.'));
  }
  return WHERE_PREFIX + parts.map(encodeURIComponent).join('/');
}

export function parseWhere(input, { views = null } = {}) {
  let s = String(input ?? '');
  const i = s.indexOf('where=');
  if (i < 0) return null;
  s = s.slice(i + 6);
  if (!s || s.length > 400) return null;
  let parts;
  try { parts = s.split('/').map(decodeURIComponent); } catch { return null; }
  const [view, anchor, pathStr] = parts;
  if (!view || !SAFE.test(view) || parts.length > 3) return null;
  if (views && !views.includes(view)) return null;
  const out = { view, anchor: null, path: [] };
  if (anchor !== undefined && anchor !== '') {
    if (!SAFE.test(anchor)) return null;
    const m = /^(id|sid):(.+)$/.exec(anchor);
    if (!m) return null;
    out.anchor = { type: m[1], value: m[2] };
  }
  if (pathStr) {
    if (!/^\d+(\.\d+)*$/.test(pathStr) || pathStr.split('.').length > 24) return null;
    out.path = pathStr.split('.').map(Number);
  }
  return out;
}

// Walks child indices from an anchor element. Returns the deepest element that exists.
export function walkPath(root, path) {
  let el = root;
  for (const n of path) { const next = el?.children?.[n]; if (!next) break; el = next; }
  return el;
}
// The path (child indices) from an ancestor to a descendant, or null.
export function pathBetween(ancestor, el) {
  const out = [];
  let cur = el;
  while (cur && cur !== ancestor) {
    const parent = cur.parentElement;
    if (!parent) return null;
    out.unshift(Array.prototype.indexOf.call(parent.children, cur));
    cur = parent;
  }
  return cur === ancestor ? out : null;
}
