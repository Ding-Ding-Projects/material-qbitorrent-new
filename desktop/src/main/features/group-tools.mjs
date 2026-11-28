// Main-process handlers for the tools group: { featureId: { actionName: async (args, ctx) => result } }.
import fs from 'node:fs';
import path from 'node:path';
import { detectVsCode, launchVsCode } from './tools/editor.mjs';

async function openWith(target, ctx, useCode) {
  if (typeof target !== 'string' || !target || !path.isAbsolute(target)) return { ok: false, error: 'Choose a file or folder first.' };
  if (!fs.existsSync(target)) return { ok: false, error: 'That path does not exist.' };
  if (useCode) {
    const vs = detectVsCode();
    if (!vs.found) return { ok: false, error: 'VS Code was not found. Install it, or add "code" to PATH.' };
    try { await launchVsCode(vs.path, target); } catch (e) { return { ok: false, error: `Could not start VS Code: ${e.message}` }; }
    return { ok: true };
  }
  const err = await ctx.shell.openPath(target);
  return err ? { ok: false, error: err } : { ok: true };
}

export default {
  'external-editor': {
    async detect() { return { ok: true, ...detectVsCode() }; },
    async pick(args, ctx) {
      const folder = !!(args && args.folder);
      const r = await ctx.dialog.showOpenDialog(ctx.win, {
        title: folder ? 'Choose a folder' : 'Choose a file',
        defaultPath: ctx.settings?.savePath || ctx.app.getPath('downloads'),
        properties: [folder ? 'openDirectory' : 'openFile'],
      });
      if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
      return { ok: true, path: r.filePaths[0] };
    },
    async open(args, ctx) { return openWith(args?.path, ctx, args?.with !== 'system'); },
    async openDownloadFolder(args, ctx) {
      const dir = (typeof args?.path === 'string' && args.path) || ctx.settings?.savePath || ctx.app.getPath('downloads');
      return openWith(dir, ctx, true);
    },
  },
};
