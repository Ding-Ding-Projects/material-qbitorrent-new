import test from 'node:test';
import assert from 'node:assert/strict';
import { base32Encode, base32Decode, hotp, totp, verifyTotp, parseOtpauth, buildOtpauth } from '../src/main/features/safety/totp.mjs';

const K1 = Buffer.from('12345678901234567890');
const K256 = Buffer.from('12345678901234567890123456789012');
const K512 = Buffer.from('1234567890123456789012345678901234567890123456789012345678901234');

test('RFC 6238 vectors (8 digits, all three hashes)', () => {
  const rows = [
    [59, '94287082', '46119246', '90693936'],
    [1111111109, '07081804', '68084774', '25091201'],
    [1111111111, '14050471', '67062674', '99943326'],
    [1234567890, '89005924', '91819424', '93441116'],
    [2000000000, '69279037', '90698825', '38618901'],
    [20000000000, '65353130', '77737706', '47863826'],
  ];
  for (const [t, a, b, c] of rows) {
    assert.equal(totp(K1, t, { digits: 8, algorithm: 'SHA1' }), a, `sha1 ${t}`);
    assert.equal(totp(K256, t, { digits: 8, algorithm: 'SHA256' }), b, `sha256 ${t}`);
    assert.equal(totp(K512, t, { digits: 8, algorithm: 'SHA512' }), c, `sha512 ${t}`);
  }
});

test('6-digit codes are the last six digits of the 8-digit code', () => {
  assert.equal(totp(K1, 59), '287082');
});

test('RFC 4226 HOTP vectors', () => {
  const want = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489'];
  want.forEach((w, i) => assert.equal(hotp(K1, i), w));
});

test('base32 round trips and RFC 4648 vectors', () => {
  const v = [['', ''], ['f', 'MY'], ['fo', 'MZXQ'], ['foo', 'MZXW6'], ['foob', 'MZXW6YQ'], ['fooba', 'MZXW6YTB'], ['foobar', 'MZXW6YTBOI']];
  for (const [plain, enc] of v) { assert.equal(base32Encode(Buffer.from(plain)), enc); if (enc) assert.equal(base32Decode(enc).toString(), plain); }
  assert.equal(base32Decode('mzxw 6ytb-oi====').toString(), 'foobar');
  assert.equal(base32Encode(K1), 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  assert.throws(() => base32Decode('abc1'));
  assert.throws(() => base32Decode(''));
});

test('verifyTotp accepts one step of skew and rejects others', () => {
  const t = 1111111109;
  assert.equal(verifyTotp(K1, totp(K1, t), t), true);
  assert.equal(verifyTotp(K1, totp(K1, t - 30), t), true);
  assert.equal(verifyTotp(K1, totp(K1, t - 90), t), false);
  assert.equal(verifyTotp(K1, 'abc', t), false);
});

test('otpauth parse and build agree', () => {
  const a = parseOtpauth('otpauth://totp/Example:alice%40example.com?secret=GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ&issuer=Example&digits=8&algorithm=SHA256&period=60');
  assert.deepEqual([a.issuer, a.label, a.digits, a.period, a.algorithm], ['Example', 'alice@example.com', 8, 60, 'SHA256']);
  const b = parseOtpauth(buildOtpauth(a));
  assert.deepEqual(b, a);
  assert.throws(() => parseOtpauth('https://example.com'));
  assert.throws(() => parseOtpauth('otpauth://totp/x'));
});
