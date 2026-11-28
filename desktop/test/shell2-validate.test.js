import test from 'node:test';
import assert from 'node:assert/strict';
import { checkNumber, checkPath, checkUrl, checkRegex, checkTime, checkName, checkDnsList, checkCidr, checkPort, checkTrackers, checkHost, checkSecret, validate, firstProblem, RANGES } from '../src/renderer/shell/validate.js';
import { sliderToKb, kbToSlider, describeKb } from '../src/renderer/shell/scale.js';

test('numbers: ranges, integers, empty values and messages', () => {
  assert.equal(checkNumber('', { min: 0 }).ok, true);
  assert.equal(checkNumber('', { required: true, label: 'Limit' }).message, 'Limit is required.');
  assert.deepEqual(checkNumber('42', { min: 0, max: 100 }), { ok: true, message: '', value: 42 });
  assert.match(checkNumber('101', { min: 0, max: 100, unit: 'KB/s' }).message, /from 0 to 100 KB\/s/);
  assert.match(checkNumber('-1', { min: 0 }).message, /0 or more/);
  assert.match(checkNumber('1.5', { integer: true }).message, /whole number/);
  assert.match(checkNumber('abc').message, /must be a number/);
  assert.match(checkNumber('1e3').message, /must be a number/);
  assert.equal(checkNumber('0', RANGES.limitKb).ok, true);
  assert.equal(checkNumber('0', RANGES.altKb).ok, false);
  assert.equal(checkNumber('84', RANGES.textSize).ok, false);
  assert.equal(checkNumber('200', RANGES.textSize).ok, true);
});

test('paths: absolute, control characters, illegal characters and parent steps', () => {
  assert.equal(checkPath('/home/me/Downloads').ok, true);
  assert.equal(checkPath('C:\\Users\\me\\Downloads').ok, true);
  assert.equal(checkPath('C:/Users/me').ok, true);
  assert.equal(checkPath('\\\\nas\\share').ok, true);
  assert.equal(checkPath('~/Downloads').ok, true);
  assert.match(checkPath('Downloads').message, /full path/);
  assert.equal(checkPath('Downloads', { absolute: false }).ok, true);
  assert.match(checkPath('/a/b\u0000c').message, /control character/);
  assert.match(checkPath('/a/b?c').message, /cannot hold/);
  assert.match(checkPath('/a/../b').message, /\.\./);
  assert.equal(checkPath('', { required: true }).ok, false);
  assert.equal(checkPath('').ok, true);
});

test('urls: protocol, host, spaces and tracker schemes', () => {
  assert.equal(checkUrl('https://example.org/feed.xml').ok, true);
  assert.match(checkUrl('ftp://example.org').message, /must start with/);
  assert.match(checkUrl('example.org').message, /not a web address/);
  assert.match(checkUrl('http://a b.com').message, /spaces/);
  assert.equal(checkUrl('', { required: true }).ok, false);
  assert.equal(checkTrackers('udp://t.example:1337/announce https://t2.example/a').ok, true);
  assert.equal(checkTrackers('magnet:?x').ok, false);
  assert.equal(checkTrackers('', { required: true }).ok, false);
});

test('regex, time, name', () => {
  assert.equal(checkRegex('ubuntu.*desktop').ok, true);
  assert.match(checkRegex('(').message, /not a valid regular expression/);
  assert.equal(checkTime('08:30').ok, true);
  assert.equal(checkTime('24:00').ok, false);
  assert.equal(checkTime('8:30').ok, false);
  assert.equal(checkName('  ').ok, false);
  assert.equal(checkName('a'.repeat(61)).ok, false);
  assert.equal(checkName('\u{1F600}'.repeat(60)).ok, true, 'length is counted in characters, not code units');
});

test('network fields: DNS list, subnet and port', () => {
  assert.equal(checkDnsList('').ok, true);
  assert.deepEqual(checkDnsList('1.1.1.1 8.8.8.8').value, ['1.1.1.1', '8.8.8.8']);
  assert.match(checkDnsList('1.1.1.1 2.2.2.2 3.3.3.3 4.4.4.4').message, /at most three/);
  assert.match(checkDnsList('999.1.1.1').message, /not an IP/);
  assert.equal(checkCidr('192.168.1.0/24').ok, true);
  assert.equal(checkCidr('192.168.1.0/33').ok, false);
  assert.equal(checkCidr('fe80::/64').ok, true);
  assert.equal(checkCidr('nope').ok, false);
  assert.equal(checkPort('2121').ok, true);
  assert.equal(checkPort('0').ok, false);
  assert.equal(checkPort('65536').ok, false);
});

test('validate() dispatches and firstProblem names the reason a button is disabled', () => {
  assert.equal(validate('time', '99:99').ok, false);
  assert.equal(validate('unknown-kind', 'x').ok, true);
  const rs = [validate('number', '5', { min: 0, max: 9 }), validate('url', 'nope', { label: 'Feed address' }), validate('time', '25:00')];
  assert.match(firstProblem(rs), /Feed address/);
  assert.equal(firstProblem([validate('number', '5')]), '');
});

test('limit slider: position 0 is unlimited, scale is monotonic and round-trips', () => {
  assert.equal(sliderToKb(0), 0);
  assert.equal(sliderToKb(1), 1);
  assert.equal(sliderToKb(100), 1_000_000);
  let prev = 0;
  for (let p = 1; p <= 100; p++) { const kb = sliderToKb(p); assert.ok(kb >= prev); prev = kb; }
  for (const p of [25, 33, 50, 77, 100]) assert.equal(kbToSlider(sliderToKb(p)), p);
  assert.equal(kbToSlider(''), 0);
  assert.equal(kbToSlider(-1), 0);
  assert.equal(describeKb(0), 'Unlimited');
  assert.equal(describeKb(512), '512 KB/s');
  assert.equal(describeKb(2048), '2.0 MB/s');
});

test('host and secret fields', () => {
  assert.equal(checkHost('nas.local').ok, true);
  assert.equal(checkHost('192.168.1.20').ok, true);
  assert.equal(checkHost('bad host!').ok, false);
  assert.equal(checkHost('').ok, true);
  assert.equal(checkSecret('').ok, true);
  assert.equal(checkSecret('abc').ok, false);
  assert.equal(checkSecret('abcdefgh').ok, true);
  assert.equal(checkSecret('abc defgh1').ok, false);
});
