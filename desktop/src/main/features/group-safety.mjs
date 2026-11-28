// Main-process handlers for the safety group: { featureId: { actionName: async (args, ctx) => result } }.
import path from 'node:path';
import { createVault, electronCrypto } from './safety/vault.mjs';
import { parseOtpauth, generateSecret, buildOtpauth } from './safety/totp.mjs';

const PAIR_ID = 'app-second-factor';
const vaults = new Map();
const vaultFor = (ctx) => {
  const file = path.join(ctx.dataDir, 'authenticator.vault.json');
  if (!vaults.has(file)) vaults.set(file, createVault({ file, crypto: electronCrypto }));
  return vaults.get(file);
};
// A pairing in progress lives only in memory until a right code is typed back.
let pending = null;
// Failed code attempts for the ladder, so the code step cannot be brute-forced.
const fails = { n: 0, until: 0 };

export default {
  authenticator: {
    list: async (ctx) => vaultFor(ctx).list(),
    save: async (input, ctx) => {
      try {
        const a = input?.uri ? parseOtpauth(input.uri) : input;
        return await vaultFor(ctx).save(a);
      } catch (e) { return { ok: false, error: e.message }; }
    },
    delete: async (id, ctx) => vaultFor(ctx).remove(String(id)),
  },
  'qr-pairing': {
    begin: async (ctx) => {
      const secret = generateSecret(20);
      pending = { secret, at: Date.now() };
      const acct = { issuer: 'Material qBittorrent', label: 'This app', secret };
      return { ok: true, uri: buildOtpauth(acct), secret, issuer: acct.issuer, label: acct.label, algorithm: 'SHA1', digits: 6, period: 30 };
    },
    confirm: async (code, ctx) => {
      if (!pending || Date.now() - pending.at > 15 * 60 * 1000) return { ok: false, error: 'Start the setup again.' };
      const { verifyTotp, base32Decode } = await import('./safety/totp.mjs');
      if (!verifyTotp(base32Decode(pending.secret), code)) return { ok: false, error: 'That code did not match. Check the code on your phone and try again.' };
      await vaultFor(ctx).save({ issuer: 'Material qBittorrent', label: 'This app', secret: pending.secret }, { id: PAIR_ID, internal: true });
      pending = null;
      return { ok: true };
    },
    cancel: async () => { pending = null; return { ok: true }; },
    status: async (ctx) => ({ ok: true, paired: await vaultFor(ctx).has(PAIR_ID) }),
    disable: async (ctx) => vaultFor(ctx).remove(PAIR_ID),
  },
  'unlock-ladder': {
    status: async (ctx) => ({ ok: true, paired: await vaultFor(ctx).has(PAIR_ID) }),
    verify: async (code, ctx) => {
      if (Date.now() < fails.until) return { ok: false, error: `Too many wrong codes. Try again in ${Math.ceil((fails.until - Date.now()) / 1000)} s.` };
      let good = false;
      try { good = await vaultFor(ctx).verify(PAIR_ID, code); } catch { good = false; }
      if (good) { fails.n = 0; return { ok: true }; }
      fails.n += 1;
      if (fails.n >= 5) { fails.until = Date.now() + 30000; fails.n = 0; }
      return { ok: false, error: 'That code did not match.' };
    },
  },
  'support-tickets': {
    diagnostics: async (ctx) => ({ ok: true, version: ctx.app.getVersion(), platform: `${process.platform} ${process.arch}`, electron: process.versions.electron, node: process.versions.node }),
    openDataFolder: async (ctx) => { await ctx.shell.openPath(ctx.dataDir); return { ok: true, path: ctx.dataDir }; },
  },
};
