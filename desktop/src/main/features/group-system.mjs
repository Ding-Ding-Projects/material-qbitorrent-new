// Main-process handlers for the system group: { featureId: { actionName: async (args, ctx) => result } }.
import { ollamaHandlers } from './system/ollama.mjs';
import { disksHandlers } from './system/disks.mjs';
import { minecraftHandlers } from './system/minecraft.mjs';
import { updatesHandlers } from './system/updates.mjs';
import { createExtensionHost } from './system/extensions.mjs';

let extHost;
const ext = (ctx) => (extHost ||= createExtensionHost({ dataDir: ctx.dataDir, send: ctx.send }));
const guard = (fn) => async (a, ctx) => { try { return await fn(ext(ctx), a || {}); } catch (e) { return { ok: false, error: e.message }; } };

export default {
  'ollama-suite': ollamaHandlers(),
  'virtual-disk-manager': disksHandlers(),
  'minecraft-server-manager': minecraftHandlers(),
  'auto-updates': updatesHandlers(),
  'extension-support': {
    list: guard(async (h) => ({ ok: true, extensions: await h.list(), permissions: h.describe })),
    start: guard((h) => h.startEnabled()),
    setEnabled: guard((h, a) => h.setEnabled(String(a.id), a.enabled === true, a.allow)),
    installSamples: guard((h) => h.installSamples()),
    event: guard(async (h, a) => ({ ok: true, sent: h.dispatch(a.event) })),
    openFolder: async (_a, ctx) => { await ctx.shell.openPath(ext(ctx).root); return { ok: true }; },
  },
};
