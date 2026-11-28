// Small JSON type inference with generators for TypeScript, JSON Schema and Python dataclasses.

// Type model: {k:'null'|'boolean'|'number'|'integer'|'string'|'any'} | {k:'array',of} | {k:'object',props:{name:{t,opt}}} | {k:'union',of:[...]}
export function infer(v) {
  if (v === null) return { k: 'null' };
  if (Array.isArray(v)) return { k: 'array', of: v.length ? v.map(infer).reduce(merge) : { k: 'any' } };
  switch (typeof v) {
    case 'boolean': return { k: 'boolean' };
    case 'number': return { k: Number.isInteger(v) ? 'integer' : 'number' };
    case 'string': return { k: 'string' };
    case 'object': return { k: 'object', props: Object.fromEntries(Object.entries(v).map(([n, x]) => [n, { t: infer(x), opt: false }])) };
    default: return { k: 'any' };
  }
}
const members = (t) => (t.k === 'union' ? t.of : [t]);
export function merge(a, b) {
  if (a.k === 'any') return b;
  if (b.k === 'any') return a;
  if (a.k === 'object' && b.k === 'object') {
    const props = {};
    for (const n of new Set([...Object.keys(a.props), ...Object.keys(b.props)])) {
      const x = a.props[n], y = b.props[n];
      props[n] = x && y ? { t: merge(x.t, y.t), opt: x.opt || y.opt } : { t: (x || y).t, opt: true };
    }
    return { k: 'object', props };
  }
  if (a.k === 'array' && b.k === 'array') return { k: 'array', of: merge(a.of, b.of) };
  const list = [];
  for (const m of [...members(a), ...members(b)]) {
    const i = list.findIndex((x) => x.k === m.k || (x.k !== 'union' && ((x.k === 'integer' && m.k === 'number') || (x.k === 'number' && m.k === 'integer'))));
    if (i === -1) list.push(m);
    else if (list[i].k === 'integer' && m.k === 'number') list[i] = m;
    else if (list[i].k === m.k && (m.k === 'object' || m.k === 'array')) list[i] = merge(list[i], m);
  }
  return list.length === 1 ? list[0] : { k: 'union', of: list };
}

const pascal = (s) => { const r = String(s).replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(''); return /^\d/.test(r) || !r ? `T${r}` : r; };
const singular = (s) => (/ies$/.test(s) ? s.replace(/ies$/, 'y') : /(ss)$/.test(s) ? s : s.replace(/s$/, ''));

// Collects named object types, depth first, de-duplicating names.
function collect(t, hint, decls) {
  if (t.k === 'object') {
    let name = pascal(hint), n = 2;
    while (decls.has(name)) name = `${pascal(hint)}${n++}`;
    decls.set(name, null);
    const props = Object.entries(t.props).map(([p, { t: pt, opt }]) => ({ name: p, opt, t: collectChild(pt, p, decls) }));
    decls.set(name, props);
    return { k: 'ref', name };
  }
  return collectChild(t, hint, decls);
}
function collectChild(t, hint, decls) {
  if (t.k === 'object') return collect(t, hint, decls);
  if (t.k === 'array') return { k: 'array', of: collectChild(t.of, singular(hint), decls) };
  if (t.k === 'union') return { k: 'union', of: t.of.map((m) => collectChild(m, hint, decls)) };
  return t;
}

const tsId = (n) => (/^[A-Za-z_$][\w$]*$/.test(n) ? n : JSON.stringify(n));
function tsType(t) {
  switch (t.k) {
    case 'null': return 'null';
    case 'boolean': return 'boolean';
    case 'number': case 'integer': return 'number';
    case 'string': return 'string';
    case 'any': return 'unknown';
    case 'ref': return t.name;
    case 'array': { const s = tsType(t.of); return t.of.k === 'union' ? `(${s})[]` : `${s}[]`; }
    case 'union': return t.of.map(tsType).join(' | ');
    default: return 'unknown';
  }
}
export function toTypeScript(value, root = 'Root') {
  const decls = new Map();
  const top = collect(infer(value), root, decls);
  const out = [];
  for (const [name, props] of decls) {
    out.push(`export interface ${name} {\n${props.map((p) => `  ${tsId(p.name)}${p.opt ? '?' : ''}: ${tsType(p.t)};`).join('\n')}\n}`);
  }
  if (top.k !== 'ref') out.push(`export type ${pascal(root)} = ${tsType(top)};`);
  return `${out.join('\n\n')}\n`;
}

export function toJsonSchema(value, root = 'Root') {
  const conv = (t) => {
    switch (t.k) {
      case 'null': return { type: 'null' };
      case 'boolean': return { type: 'boolean' };
      case 'integer': return { type: 'integer' };
      case 'number': return { type: 'number' };
      case 'string': return { type: 'string' };
      case 'any': return {};
      case 'array': return { type: 'array', items: conv(t.of) };
      case 'union': return { anyOf: t.of.map(conv) };
      case 'object': {
        const req = Object.entries(t.props).filter(([, p]) => !p.opt).map(([n]) => n);
        const o = { type: 'object', properties: Object.fromEntries(Object.entries(t.props).map(([n, p]) => [n, conv(p.t)])) };
        if (req.length) o.required = req;
        return o;
      }
      default: return {};
    }
  };
  return JSON.stringify({ $schema: 'https://json-schema.org/draft/2020-12/schema', title: pascal(root), ...conv(infer(value)) }, null, 2);
}

const pyId = (n) => { let r = String(n).replace(/[^A-Za-z0-9_]/g, '_'); if (/^\d/.test(r) || !r) r = `f_${r}`; return /^(class|def|from|import|in|is|not|and|or|if|else|for|while|return|None|True|False|lambda|global|pass|with|as|try|except|raise|del|yield|assert|break|continue|elif|finally|nonlocal|async|await)$/.test(r) ? `${r}_` : r; };
function pyType(t) {
  switch (t.k) {
    case 'null': return 'None';
    case 'boolean': return 'bool';
    case 'integer': return 'int';
    case 'number': return 'float';
    case 'string': return 'str';
    case 'any': return 'Any';
    case 'ref': return t.name;
    case 'array': return `List[${pyType(t.of)}]`;
    case 'union': { const nonNull = t.of.filter((m) => m.k !== 'null'); const base = nonNull.length === 1 ? pyType(nonNull[0]) : `Union[${nonNull.map(pyType).join(', ')}]`; return nonNull.length === t.of.length ? base : `Optional[${base}]`; }
    default: return 'Any';
  }
}
export function toPython(value, root = 'Root') {
  const decls = new Map();
  const top = collect(infer(value), root, decls);
  const classes = [...decls].reverse().map(([name, props]) => {
    const req = props.filter((p) => !p.opt), opt = props.filter((p) => p.opt);
    const line = (p, d) => { const id = pyId(p.name); const ty = p.opt ? `Optional[${pyType(p.t)}]` : pyType(p.t); return `    ${id}: ${ty}${d ? ' = None' : ''}${id !== p.name ? `  # JSON key: ${JSON.stringify(p.name)}` : ''}`; };
    const body = [...req.map((p) => line(p, false)), ...opt.map((p) => line(p, true))];
    return `@dataclass\nclass ${name}:\n${body.length ? body.join('\n') : '    pass'}`;
  });
  const header = 'from __future__ import annotations\nfrom dataclasses import dataclass\nfrom typing import Any, List, Optional, Union\n';
  let tail = '';
  if (top.k !== 'ref') tail = `\n\nRoot = ${pyType(top)}`;
  return `${header}\n\n${classes.join('\n\n\n')}${tail}\n`;
}

// Line and column of a JSON syntax error, or null when valid.
export function jsonError(text) {
  try { JSON.parse(text); return null; } catch (e) {
    const msg = String(e.message);
    let pos = /position (\d+)/.exec(msg)?.[1];
    let line, col;
    const lc = /line (\d+) column (\d+)/.exec(msg);
    if (lc) { line = +lc[1]; col = +lc[2]; }
    else if (pos !== undefined) {
      const before = text.slice(0, +pos).split('\n');
      line = before.length; col = before.at(-1).length + 1;
    } else if (text.trim() === '') { line = 1; col = 1; }
    else { const lines = text.split('\n'); line = lines.length; col = lines.at(-1).length + 1; }
    return { message: msg.replace(/^JSON\.parse: /, ''), line, column: col };
  }
}
