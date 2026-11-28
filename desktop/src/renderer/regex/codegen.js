// Code generation: turns a pattern, flags and replacement into source for several languages.
// Every generator escapes for its own string syntax; the pattern itself is never altered
// except where a language spells a construct differently (named groups in Python).

export const LANGUAGES = [
  ['javascript', 'JavaScript'], ['python', 'Python'], ['csharp', 'C#'], ['powershell', 'PowerShell'], ['grep', 'grep'],
];

const uniq = (flags) => [...new Set(String(flags))].join('');

export function jsLiteral(pattern) {
  // Escape "/" outside classes and line breaks so the literal stays valid.
  let out = ''; let inClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '\\') { out += c + (pattern[i + 1] ?? ''); i++; continue; }
    if (c === '[') inClass = true; else if (c === ']') inClass = false;
    if (c === '/' && !inClass) out += '\\/';
    else if (c === '\n') out += '\\n';
    else if (c === '\r') out += '\\r';
    else out += c;
  }
  return out || '(?:)';
}
export function jsString(s) {
  return `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')}"`;
}
export function pythonRaw(s) {
  // Raw strings keep backslashes; a quote becomes \" which a regex reads as a plain quote.
  const body = String(s).replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r');
  return `r"${body}"`;
}
export function pythonString(s) {
  return `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r')}"`;
}
export function csharpVerbatim(s) { return `@"${String(s).replace(/"/g, '""')}"`; }
export function psSingle(s) { return `'${String(s).replace(/'/g, "''")}'`; }
export function shSingle(s) { return `'${String(s).replace(/'/g, "'\\''")}'`; }

const pyNamed = (p) => p.replace(/\(\?<([A-Za-z_]\w*)>/g, '(?P<$1>').replace(/\\k<([A-Za-z_]\w*)>/g, '(?P=$1)');
// JavaScript replacement syntax -> other languages.
const pyRepl = (r) => r.replace(/\$&/g, '\\g<0>').replace(/\$<([A-Za-z_]\w*)>/g, '\\g<$1>').replace(/\$(\d+)/g, '\\g<$1>').replace(/\$\$/g, '$');
const csRepl = (r) => r.replace(/\$&/g, '$0').replace(/\$<([A-Za-z_]\w*)>/g, '${$1}').replace(/\$(\d+)/g, '${$1}');

export function generate(lang, pattern, flags = '', replacement = '') {
  const fl = uniq(flags);
  const notes = [];
  const hasRepl = replacement !== '';
  let code = '';
  switch (lang) {
    case 'javascript': {
      code = `const re = /${jsLiteral(pattern)}/${fl};\nconst text = "...";\n`;
      code += fl.includes('g') ? 'const matches = [...text.matchAll(re)];\n' : 'const match = re.exec(text);\n';
      if (hasRepl) code += `const result = text.replace(re, ${jsString(replacement)});\n`;
      break;
    }
    case 'python': {
      const map = { i: 're.IGNORECASE', m: 're.MULTILINE', s: 're.DOTALL' };
      const opts = [...fl].map((f) => map[f]).filter(Boolean).join(' | ');
      if (fl.includes('y')) notes.push('The sticky flag has no flag in Python; use pattern.match(text, pos) instead.');
      if (fl.includes('u')) notes.push('Python 3 strings are Unicode already.');
      code = `import re\n\npattern = re.compile(${pythonRaw(pyNamed(pattern))}${opts ? `, ${opts}` : ''})\ntext = "..."\n`;
      code += fl.includes('g') ? 'matches = list(pattern.finditer(text))\n' : 'match = pattern.search(text)\n';
      if (hasRepl) code += `result = pattern.sub(${pythonString(pyRepl(replacement))}, text${fl.includes('g') ? '' : ', count=1'})\n`;
      break;
    }
    case 'csharp': {
      const map = { i: 'RegexOptions.IgnoreCase', m: 'RegexOptions.Multiline', s: 'RegexOptions.Singleline' };
      const opts = [...fl].map((f) => map[f]).filter(Boolean).join(' | ');
      if (fl.includes('y')) notes.push('The sticky flag has no option in .NET; anchor the pattern with \\G instead.');
      code = `using System.Text.RegularExpressions;\n\nvar re = new Regex(${csharpVerbatim(pattern)}${opts ? `, ${opts}` : ''});\nvar text = "...";\n`;
      code += fl.includes('g') ? 'var matches = re.Matches(text);\n' : 'var match = re.Match(text);\n';
      if (hasRepl) code += `var result = re.Replace(text, ${csharpVerbatim(csRepl(replacement))}${fl.includes('g') ? '' : ', 1'});\n`;
      break;
    }
    case 'powershell': {
      const map = { i: 'IgnoreCase', m: 'Multiline', s: 'Singleline' };
      const opts = [...fl].map((f) => map[f]).filter(Boolean).join(', ');
      if (fl.includes('y')) notes.push('The sticky flag has no option in .NET; anchor the pattern with \\G instead.');
      code = `$text = '...'\n$pattern = ${psSingle(pattern)}\n`;
      code += fl.includes('g') ? `$matches = [regex]::Matches($text, $pattern${opts ? `, '${opts}'` : ''})\n` : `$match = [regex]::Match($text, $pattern${opts ? `, '${opts}'` : ''})\n`;
      if (hasRepl) code += `$result = [regex]::Replace($text, $pattern, ${psSingle(csRepl(replacement))}${opts ? `, '${opts}'` : ''})\n`;
      break;
    }
    case 'grep': {
      notes.push('Uses grep -P (Perl-compatible); lookarounds and \\d work, but named groups are written (?P<name>...) or (?<name>...) depending on the version.');
      if (fl.includes('m')) notes.push('grep matches line by line already, so the m flag is not needed.');
      if (fl.includes('s')) notes.push('The s flag needs grep -Pz to match across lines.');
      const f = `-P${fl.includes('i') ? 'i' : ''}${fl.includes('g') ? 'o' : ''}${fl.includes('s') ? 'z' : ''}`;
      code = `grep ${f} -- ${shSingle(pattern)} file.txt\n`;
      if (hasRepl) { notes.push('Replacement uses perl.'); code += `perl -pe ${shSingle(`s/${jsLiteral(pattern)}/${replacement.replace(/\//g, '\\/')}/${fl.replace(/[^imsg]/g, '')}`)} file.txt\n`; }
      break;
    }
    default: throw new Error(`Unknown language: ${lang}`);
  }
  return { code, notes };
}
