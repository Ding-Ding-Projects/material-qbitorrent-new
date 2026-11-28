// A very small DOM stand-in for tests (no jsdom in this project).
class Node_ {
  constructor(tag, text) { this.tagName = tag; this.attrs = {}; this.children = []; this.text = text; this.listeners = {}; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  appendChild(c) { if (c.tagName === '#fragment') this.children.push(...c.children); else this.children.push(c); return c; }
  addEventListener(n, fn) { (this.listeners[n] ||= []).push(fn); }
  get textContent() { return this.text !== undefined ? this.text : this.children.map((c) => c.textContent).join(''); }
}
export const fakeDocument = {
  createElement: (t) => new Node_(t.toUpperCase()),
  createTextNode: (s) => new Node_('#text', String(s)),
  createDocumentFragment: () => new Node_('#fragment'),
};
export function walk(n, fn) { fn(n); n.children.forEach((c) => walk(c, fn)); }
export function all(n, tag) { const out = []; walk(n, (x) => { if (x.tagName === tag.toUpperCase()) out.push(x); }); return out; }
export function serialize(n) {
  if (n.tagName === '#text') return n.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const a = Object.entries(n.attrs).map(([k, v]) => ` ${k}="${v.replace(/"/g, '&quot;')}"`).join('');
  const inner = n.children.map(serialize).join('');
  return n.tagName === '#fragment' ? inner : `<${n.tagName.toLowerCase()}${a}>${inner}</${n.tagName.toLowerCase()}>`;
}
