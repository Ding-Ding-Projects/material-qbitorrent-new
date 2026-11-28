import test from 'node:test';
import assert from 'node:assert/strict';
import { bytesToBase64, parseBase64, encodeText, decodeText } from '../src/renderer/features/tools/base64-core.js';
import { toYaml, parseYaml, csvToRecords, recordsToCsv, convertText, utf8ToUtf16le, utf16leToUtf8, parseDelimited } from '../src/renderer/features/tools/convert-core.js';
import { infer, toTypeScript, toJsonSchema, toPython, jsonError } from '../src/renderer/features/tools/typegen.js';
import * as C from '../src/renderer/features/tools/color-core.js';

test('base64 standard and URL-safe round trip', () => {
  const bytes = new Uint8Array([251, 255, 254, 0, 63, 62, 1]);
  const std = bytesToBase64(bytes);
  const url = bytesToBase64(bytes, true, false);
  assert.match(std, /[+/]/);
  assert.doesNotMatch(url, /[+/=]/);
  assert.deepEqual([...parseBase64(std).bytes], [...bytes]);
  assert.deepEqual([...parseBase64(url).bytes], [...bytes]);
});
test('base64 text with unicode, data URLs, whitespace', () => {
  const { output } = encodeText('héllo ✓ 你好');
  assert.equal(decodeText(output).output, 'héllo ✓ 你好');
  const d = decodeText('data:text/plain;base64,aGVs\n bG8=');
  assert.equal(d.output, 'hello');
  assert.equal(d.mime, 'text/plain');
  assert.equal(encodeText('hello').outBytes, 8);
});
test('base64 invalid input gives clear errors', () => {
  assert.throws(() => parseBase64('ab$c'), /Invalid character "\$" at position 3/);
  assert.throws(() => parseBase64('a'), /Invalid length/);
  assert.throws(() => parseBase64('ab=c'), /Padding/);
  assert.throws(() => parseBase64('a+b-'), /Mixes/);
  assert.throws(() => decodeText('/w=='), /not valid UTF-8/);
});

test('yaml emit and parse round trip', () => {
  const v = { name: 'x: y', n: 3, ok: true, none: null, list: [1, 'two', { a: 1, b: [2, 3] }, [4, 5]], empty: [], obj: { deep: { k: 'v' } }, str: '123', 'odd key': 'yes' };
  const y = toYaml(v);
  assert.deepEqual(parseYaml(y), v);
});
test('yaml parser handles comments, quotes and top-level lists', () => {
  assert.deepEqual(parseYaml('# c\n- a: 1 # tail\n  b: "x # y"\n- \'it\'\'s\'\n'), [{ a: 1, b: 'x # y' }, "it's"]);
  assert.deepEqual(parseYaml('k:\n- 1\n- 2\n'), { k: [1, 2] });
  assert.equal(parseYaml('hello'), 'hello');
  assert.throws(() => parseYaml('a: 1\na: 2'), /duplicate key/);
  assert.throws(() => parseYaml('a: 1\n  b: 2'), /indentation/);
});
test('csv parse and write with quoting', () => {
  const csv = 'name,note\n"Smith, J","said ""hi"""\nBob,\n';
  assert.deepEqual(parseDelimited(csv), [['name', 'note'], ['Smith, J', 'said "hi"'], ['Bob', '']]);
  const recs = csvToRecords('a,b\n1,x\n2.5,true\n');
  assert.deepEqual(recs, [{ a: 1, b: 'x' }, { a: 2.5, b: true }]);
  assert.equal(recordsToCsv([{ a: 'x,y', b: 1 }, { b: 2, c: 'z' }]), 'a,b,c\n"x,y",1,\n,2,z\n');
});
test('format conversion JSON/YAML/CSV/TSV', () => {
  assert.equal(convertText('json', 'csv', '[{"a":1,"b":"x"},{"a":2,"b":"y"}]'), 'a,b\n1,x\n2,y\n');
  assert.equal(convertText('csv', 'tsv', 'a,b\n1,x\n'), 'a\tb\n1\tx\n');
  assert.deepEqual(JSON.parse(convertText('yaml', 'json', 'a: 1\nb:\n  - x\n  - y\n')), { a: 1, b: ['x', 'y'] });
  assert.throws(() => convertText('json', 'csv', '{"a":'), /Invalid JSON/);
  assert.throws(() => convertText('json', 'csv', '[1,2]'), /list of objects/);
});
test('utf-8 and utf-16le round trip', () => {
  const src = new TextEncoder().encode('añ✓😀');
  const u16 = utf8ToUtf16le(src);
  assert.deepEqual([...u16.subarray(0, 2)], [0xFF, 0xFE]);
  assert.deepEqual([...utf16leToUtf8(u16)], [...src]);
  assert.equal(utf8ToUtf16le(src, false).length, 'añ✓😀'.length * 2);
});

test('type inference merges arrays of objects into optional fields', () => {
  const data = { users: [{ id: 1, name: 'a', tags: ['x'] }, { id: 2, email: null, score: 1.5 }], ok: true };
  const ts = toTypeScript(data);
  assert.match(ts, /export interface Root \{[^}]*users: User\[\];/);
  assert.match(ts, /name\?: string;/);
  assert.match(ts, /email\?: null;/);
  assert.match(ts, /id: number;/);
  const schema = JSON.parse(toJsonSchema(data));
  assert.deepEqual(schema.required.sort(), ['ok', 'users']);
  assert.deepEqual(schema.properties.users.items.required, ['id']);
  assert.equal(schema.properties.users.items.properties.id.type, 'integer');
  assert.deepEqual(schema.properties.users.items.properties.score, { type: 'number' });
  const py = toPython(data);
  assert.match(py, /@dataclass\nclass User:\n    id: int\n/);
  assert.match(py, /name: Optional\[str\] = None/);
  assert.match(py, /users: List\[User\]/);
});
test('type inference unions and primitives', () => {
  assert.deepEqual(infer([1, 'a']), { k: 'array', of: { k: 'union', of: [{ k: 'integer' }, { k: 'string' }] } });
  assert.match(toTypeScript([1, 'a']), /\(number \| string\)\[\]/);
  assert.equal(infer([1, 2.5]).of.k, 'number');
});
test('json error reports line and column', () => {
  assert.equal(jsonError('{"a":1}'), null);
  const e = jsonError('{\n  "a": 1,\n  "b": }');
  assert.equal(e.line, 3);
  assert.ok(e.column >= 8 && e.column <= 9, `col ${e.column}`);
  assert.equal(jsonError('').line, 1);
});

test('colour conversions round trip', () => {
  assert.deepEqual(C.parseHex('#fff'), { r: 255, g: 255, b: 255 });
  assert.equal(C.rgbToHex({ r: 255, g: 87, b: 51 }), '#ff5733');
  assert.deepEqual(C.rgbToHsl({ r: 255, g: 0, b: 0 }), { h: 0, s: 100, l: 50 });
  assert.deepEqual(C.hslToRgb({ h: 120, s: 100, l: 50 }), { r: 0, g: 255, b: 0 });
  for (const rgb of [{ r: 12, g: 200, b: 99 }, { r: 255, g: 87, b: 51 }, { r: 10, g: 10, b: 10 }]) {
    assert.deepEqual(C.hslToRgb(C.rgbToHsl(rgb)), rgb);
    assert.deepEqual(C.hsvToRgb(C.rgbToHsv(rgb)), rgb);
    const back = C.oklchToRgb(C.rgbToOklch(rgb));
    for (const k of 'rgb') assert.ok(Math.abs(back[k] - rgb[k]) <= 1, `${k} ${back[k]} vs ${rgb[k]}`);
  }
  const white = C.rgbToOklch({ r: 255, g: 255, b: 255 });
  assert.ok(Math.abs(white.l - 1) < 0.001 && white.c < 0.001);
  const red = C.rgbToOklch({ r: 255, g: 0, b: 0 });
  assert.ok(Math.abs(red.l - 0.628) < 0.002 && Math.abs(red.c - 0.2577) < 0.002 && Math.abs(red.h - 29.23) < 0.2);
});
test('colour text parsing', () => {
  assert.deepEqual(C.parseRgbText('rgb(10, 20, 30)'), { r: 10, g: 20, b: 30 });
  assert.equal(C.parseRgbText('300 0 0'), null);
  assert.deepEqual(C.parseHslText('hsl(0 100% 50%)'), { r: 255, g: 0, b: 0 });
  assert.deepEqual(C.parseOklchText('oklch(62.8% 0.2577 29.23)'), { r: 255, g: 0, b: 0 });
  assert.equal(C.parseHex('#12'), null);
});
test('WCAG contrast', () => {
  const k = { r: 0, g: 0, b: 0 }, w = { r: 255, g: 255, b: 255 };
  assert.ok(Math.abs(C.contrastRatio(k, w) - 21) < 1e-9);
  assert.equal(C.contrastRatio(w, w), 1);
  const grey = C.contrastRatio({ r: 119, g: 119, b: 119 }, w);
  assert.ok(grey > 4.4 && grey < 4.5);
  assert.deepEqual(C.wcagLevels(grey), { aaNormal: false, aaLarge: true, aaaNormal: false, aaaLarge: false, ui: true });
});
