// Plain-English explanation of a JavaScript regular expression.
// tokenize() walks the pattern once and returns one token per meaningful part.

const ESC = {
  d: 'a digit (0-9)', D: 'anything that is not a digit', w: 'a word character (letter, digit or underscore)',
  W: 'anything that is not a word character', s: 'whitespace', S: 'anything that is not whitespace',
  b: 'a word boundary', B: 'a position that is not a word boundary', n: 'a line feed', r: 'a carriage return',
  t: 'a tab', f: 'a form feed', v: 'a vertical tab', '0': 'a NUL character',
};

function describeEscape(src, i) {
  // src[i] is the backslash. Returns [text, description].
  const c = src[i + 1];
  if (c === undefined) return ['\\', 'a stray backslash'];
  if (c === 'u' && src[i + 2] === '{') {
    const end = src.indexOf('}', i);
    if (end > 0) return [src.slice(i, end + 1), `the Unicode character U+${src.slice(i + 3, end).toUpperCase()}`];
  }
  if (c === 'u' && /^[0-9a-fA-F]{4}$/.test(src.slice(i + 2, i + 6))) return [src.slice(i, i + 6), `the character U+${src.slice(i + 2, i + 6).toUpperCase()}`];
  if (c === 'x' && /^[0-9a-fA-F]{2}$/.test(src.slice(i + 2, i + 4))) return [src.slice(i, i + 4), `the character U+00${src.slice(i + 2, i + 4).toUpperCase()}`];
  if ((c === 'p' || c === 'P') && src[i + 2] === '{') {
    const end = src.indexOf('}', i);
    if (end > 0) return [src.slice(i, end + 1), `${c === 'p' ? 'a character with' : 'a character without'} the Unicode property ${src.slice(i + 3, end)}`];
  }
  if (c === 'k' && src[i + 2] === '<') {
    const end = src.indexOf('>', i);
    if (end > 0) return [src.slice(i, end + 1), `the same text as the group named "${src.slice(i + 3, end)}"`];
  }
  if (c === 'c' && /[A-Za-z]/.test(src[i + 2] || '')) return [src.slice(i, i + 3), `the control character Ctrl+${src[i + 2].toUpperCase()}`];
  if (/[1-9]/.test(c)) {
    let j = i + 1; while (/\d/.test(src[j] || '')) j++;
    return [src.slice(i, j), `the same text as capture group ${src.slice(i + 1, j)}`];
  }
  if (ESC[c]) return [`\\${c}`, ESC[c]];
  return [`\\${c}`, `the literal character "${c}"`];
}

function describeQuantifier(q) {
  const lazy = q.endsWith('?') && q.length > 1;
  const core = lazy ? q.slice(0, -1) : q;
  let d;
  if (core === '*') d = 'zero or more times';
  else if (core === '+') d = 'one or more times';
  else if (core === '?') d = 'optionally (zero or one time)';
  else {
    const m = /^\{(\d+)(,(\d*))?\}$/.exec(core);
    if (!m) return null;
    if (m[2] === undefined) d = `exactly ${m[1]} times`;
    else if (m[3] === '') d = `${m[1]} or more times`;
    else d = `between ${m[1]} and ${m[3]} times`;
  }
  return `${d}${lazy ? ', as few as possible (lazy)' : ', as many as possible (greedy)'}`;
}

function describeClass(body) {
  let neg = false; let s = body;
  if (s[0] === '^') { neg = true; s = s.slice(1); }
  const parts = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\') { const [t, d] = describeEscape(s, i); parts.push(d); i += t.length - 1; continue; }
    if (s[i + 1] === '-' && i + 2 < s.length) {
      const hi = s[i + 2] === '\\' ? null : s[i + 2];
      if (hi) { parts.push(`"${s[i]}" to "${hi}"`); i += 2; continue; }
    }
    parts.push(`"${s[i]}"`);
  }
  return `${neg ? 'any character except' : 'any one of'}: ${parts.join(', ') || '(nothing)'}`;
}

export function tokenize(pattern) {
  const src = String(pattern);
  const out = [];
  let depth = 0;
  const stack = [];
  const push = (text, type, desc, d = depth) => out.push({ text, type, desc, depth: d });
  for (let i = 0; i < src.length;) {
    const c = src[i];
    if (c === '\\') {
      const [t, d] = describeEscape(src, i);
      const isAnchor = t === '\\b' || t === '\\B';
      push(t, isAnchor ? 'anchor' : /^\\[dDwWsS]$/.test(t) || t.startsWith('\\p') || t.startsWith('\\P') ? 'class' : 'escape', `Matches ${d}.`);
      i += t.length; continue;
    }
    if (c === '[') {
      let j = i + 1; if (src[j] === '^') j++;
      if (src[j] === ']') j++;
      while (j < src.length && src[j] !== ']') j += src[j] === '\\' ? 2 : 1;
      if (j >= src.length) { push(src.slice(i), 'error', 'An unclosed character class: the closing "]" is missing.'); break; }
      const t = src.slice(i, j + 1);
      push(t, 'class', `Matches ${describeClass(t.slice(1, -1))}.`);
      i = j + 1; continue;
    }
    if (c === '(') {
      let t = '(', desc = 'Starts a capture group.', kind = 'group';
      const rest = src.slice(i + 1);
      if (rest.startsWith('?:')) { t = '(?:'; desc = 'Starts a group that does not capture.'; }
      else if (rest.startsWith('?=')) { t = '(?='; desc = 'Starts a lookahead: the text after this point must match, but it is not consumed.'; }
      else if (rest.startsWith('?!')) { t = '(?!'; desc = 'Starts a negative lookahead: the text after this point must not match.'; }
      else if (rest.startsWith('?<=')) { t = '(?<='; desc = 'Starts a lookbehind: the text before this point must match.'; }
      else if (rest.startsWith('?<!')) { t = '(?<!'; desc = 'Starts a negative lookbehind: the text before this point must not match.'; }
      else { const m = /^\?<([A-Za-z_$][\w$]*)>/.exec(rest); if (m) { t = `(?<${m[1]}>`; desc = `Starts a capture group named "${m[1]}".`; } }
      stack.push(t); push(t, kind, desc); depth++; i += t.length; continue;
    }
    if (c === ')') {
      if (!stack.length) { push(')', 'error', 'A closing parenthesis with no matching opening one.'); i++; continue; }
      stack.pop(); depth--; push(')', 'group', 'Ends the group.'); i++; continue;
    }
    if (c === '|') { push('|', 'alt', 'Alternation: matches what is on the left or what is on the right.'); i++; continue; }
    if (c === '^') { push('^', 'anchor', 'Matches the start of the text (or of a line with the m flag).'); i++; continue; }
    if (c === '$') { push('$', 'anchor', 'Matches the end of the text (or of a line with the m flag).'); i++; continue; }
    if (c === '.') { push('.', 'class', 'Matches any single character except a line break (with the s flag, including line breaks).'); i++; continue; }
    if (c === '*' || c === '+' || c === '?' || c === '{') {
      const m = c === '{' ? /^\{\d+(,\d*)?\}\??/.exec(src.slice(i)) : /^[*+?]\??/.exec(src.slice(i));
      if (m) {
        const prev = out[out.length - 1];
        const d = describeQuantifier(m[0]);
        if (!prev || prev.type === 'alt' || (prev.type === 'group' && prev.desc.startsWith('Starts'))) push(m[0], 'error', 'A quantifier with nothing before it to repeat.');
        else push(m[0], 'quantifier', `Repeats the previous part ${d}.`);
        i += m[0].length; continue;
      }
    }
    push(c, 'literal', `Matches the character "${c}".`);
    i++;
  }
  if (stack.length) out.push({ text: '', type: 'error', desc: `${stack.length} group(s) are not closed: a closing ")" is missing.`, depth: 0 });
  return out;
}

export function explain(pattern, flags = '') {
  const tokens = tokenize(pattern);
  const lines = tokens.map((t) => ({ ...t, line: `${t.text}  ${t.desc}` }));
  const f = [...new Set(String(flags))].map((x) => FLAG_TEXT[x]).filter(Boolean);
  return { tokens: lines, flags: f, summary: summarize(tokens) };
}

export const FLAG_TEXT = {
  i: 'i: ignore upper and lower case', m: 'm: ^ and $ match at every line', s: 's: the dot also matches line breaks',
  u: 'u: full Unicode mode', g: 'g: find every match, not just the first', y: 'y: sticky, match only at the exact start position',
};

function summarize(tokens) {
  if (!tokens.length) return 'An empty pattern matches the empty string everywhere.';
  const bad = tokens.find((t) => t.type === 'error');
  if (bad) return `The pattern has a problem: ${bad.desc}`;
  const groups = tokens.filter((t) => t.type === 'group' && /^\((?!\?[:=!<]($|[=!]))/.test(t.text) && t.text !== ')').length;
  return `${tokens.length} parts, ${groups} capture group${groups === 1 ? '' : 's'}.`;
}

// Splits a pattern into its top-level pieces (each with its quantifier) for the trace.
// A pattern with a top-level "|" is returned whole, because prefixes of alternations are meaningless.
export function splitAtoms(pattern) {
  const toks = tokenize(pattern);
  if (toks.some((t) => t.type === 'error')) return [String(pattern)];
  const atoms = []; let cur = ''; let open = 0;
  for (const t of toks) {
    if (t.depth === 0 && t.type === 'alt') return [String(pattern)];
    if (t.type === 'quantifier' && open === 0) { cur += t.text; continue; }
    const isOpen = t.type === 'group' && t.text !== ')';
    const isClose = t.type === 'group' && t.text === ')';
    if (open === 0 && cur && !isClose) { atoms.push(cur); cur = ''; }
    cur += t.text;
    if (isOpen) open++;
    if (isClose) { open--; }
    if (open === 0 && isClose) { /* group complete; a following quantifier joins it */ }
  }
  if (cur) atoms.push(cur);
  return atoms;
}
