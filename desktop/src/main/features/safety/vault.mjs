// Encrypted account store. Secrets are encrypted with Electron safeStorage and never leave the main process.
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { normalizeAccount, base32Decode, totp, verifyTotp } from './totp.mjs';

export async function electronCrypto() {
  const { safeStorage } = await import('electron');
  return {
    available: () => safeStorage.isEncryptionAvailable(),
    encrypt: (s) => safeStorage.encryptString(s).toString('base64'),
    decrypt: (b) => safeStorage.decryptString(Buffer.from(b, 'base64')),
  };
}

export function createVault({ file, crypto, now = () => Date.now() / 1000 }) {
  async function read() {
    try { const d = JSON.parse(await fs.readFile(file, 'utf8')); return Array.isArray(d.accounts) ? d.accounts : []; } catch { return []; }
  }
  async function write(accounts) {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify({ version: 1, accounts }, null, 2), { mode: 0o600 });
  }
  const need = async () => { const c = await crypto(); if (!c.available()) throw new Error('Secure storage is not available on this computer, so secrets cannot be saved.'); return c; };
  return {
    async save(input, extra = {}) {
      const c = await need();
      const a = normalizeAccount(input);
      const accounts = await read();
      const id = extra.id || randomUUID();
      const rec = { id, issuer: a.issuer, label: a.label, digits: a.digits, period: a.period, algorithm: a.algorithm, internal: !!extra.internal, enc: c.encrypt(a.secret) };
      const i = accounts.findIndex((x) => x.id === id);
      if (i >= 0) accounts[i] = rec; else accounts.push(rec);
      await write(accounts);
      return { ok: true, id };
    },
    // Public view: codes only, never the secret.
    async list() {
      const c = await need().catch(() => null);
      if (!c) return { ok: false, error: 'Secure storage is not available on this computer.', accounts: [] };
      const t = now();
      const out = [];
      for (const r of await read()) {
        try {
          const secret = base32Decode(c.decrypt(r.enc));
          const o = { digits: r.digits, period: r.period, algorithm: r.algorithm };
          out.push({ id: r.id, issuer: r.issuer, label: r.label, internal: !!r.internal, digits: r.digits, period: r.period, code: totp(secret, t, o), next: totp(secret, t + r.period, o), remaining: r.period - (t % r.period) });
        } catch { out.push({ id: r.id, issuer: r.issuer, label: r.label, error: 'Could not be decrypted on this computer.' }); }
      }
      return { ok: true, accounts: out, serverTime: t };
    },
    async remove(id) {
      const accounts = await read();
      const next = accounts.filter((x) => x.id !== id);
      await write(next);
      return { ok: true, removed: accounts.length - next.length };
    },
    async has(id) { return (await read()).some((x) => x.id === id); },
    async verify(id, code) {
      const c = await need();
      const r = (await read()).find((x) => x.id === id);
      if (!r) return false;
      return verifyTotp(base32Decode(c.decrypt(r.enc)), code, now(), { digits: r.digits, period: r.period, algorithm: r.algorithm });
    },
  };
}
