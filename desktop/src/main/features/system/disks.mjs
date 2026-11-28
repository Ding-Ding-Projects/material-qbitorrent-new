// Virtual disk (VHD and VHDX) management on Windows through PowerShell and diskpart.
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';

const FS = ['ntfs', 'exfat', 'fat32'];
const MAX_MB = 64 * 1024 * 1024; // 64 TB

export function psQuote(s) { return `'${String(s).replace(/'/g, "''")}'`; }

export function validateCreate({ path: p, sizeMB, fileSystem, label }) {
  const errors = [];
  if (typeof p !== 'string' || !/^[A-Za-z]:\\[^"<>|*?\r\n\0]+\.vhdx?$/i.test(p)) errors.push('Choose a full Windows path ending in .vhdx or .vhd, for example C:\\Disks\\data.vhdx.');
  const mb = Number(sizeMB);
  if (!Number.isInteger(mb) || mb < 3 || mb > MAX_MB) errors.push('Size must be between 3 MB and 64 TB.');
  if (!FS.includes(fileSystem)) errors.push('File system must be NTFS, exFAT or FAT32.');
  else if (fileSystem === 'fat32' && mb > 32768) errors.push('FAT32 disks can be at most 32 GB. Pick NTFS or exFAT for a larger disk.');
  if (label !== undefined && !/^[A-Za-z0-9 _-]{0,32}$/.test(label)) errors.push('The label can use letters, digits, spaces, dash and underscore (up to 32).');
  if (p && /\.vhd$/i.test(p) && mb > 2040 * 1024) errors.push('The older .vhd format is limited to 2040 GB. Use .vhdx.');
  return errors;
}

/** The diskpart script that creates, attaches, partitions and formats a new expandable disk. */
export function buildDiskpartScript({ path: p, sizeMB, fileSystem, label = '' }) {
  const type = /\.vhd$/i.test(p) ? 'vhd' : 'vhdx';
  return [
    `create vdisk file="${p}" maximum=${sizeMB} type=expandable`,
    'attach vdisk',
    'create partition primary',
    `format fs=${fileSystem} quick${label ? ` label="${label}"` : ''}`,
    'assign',
    `rem format ${type}`,
  ].join('\r\n') + '\r\n';
}

export const LIST_SCRIPT = [
  "$ErrorActionPreference='Stop'",
  "$r = @(Get-Disk | Where-Object Location -like '*.vhd*' | ForEach-Object { [pscustomobject]@{ number=$_.Number; name=$_.FriendlyName; path=$_.Location; size=[int64]$_.Size; style=[string]$_.PartitionStyle; offline=[bool]$_.IsOffline } })",
  'ConvertTo-Json -InputObject $r -Compress',
].join('; ');

const run = (script, ms = 60000) => new Promise((resolve) => {
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], { timeout: ms, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => resolve({ err, stdout: String(stdout || ''), stderr: String(stderr || err?.message || '') }));
});

/** Runs a script file in an elevated PowerShell. Windows shows its own permission prompt. */
async function runElevated(dataDir, body, ms = 120000) {
  const dir = path.join(dataDir, 'disk-jobs'); await fs.mkdir(dir, { recursive: true });
  const stamp = Date.now();
  const script = path.join(dir, `job-${stamp}.ps1`); const out = path.join(dir, `job-${stamp}.out`);
  await fs.writeFile(script, `try {\r\n${body}\r\n"OK" | Out-File -Encoding utf8 ${psQuote(out)}\r\n} catch { "ERROR: $($_.Exception.Message)" | Out-File -Encoding utf8 ${psQuote(out)} }\r\n`);
  const launch = `Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',${psQuote(script)}`;
  const r = await run(launch, ms);
  let result = '';
  try { result = (await fs.readFile(out, 'utf8')).trim(); } catch { /* not written */ }
  fs.rm(script, { force: true }).catch(() => {}); fs.rm(out, { force: true }).catch(() => {});
  if (r.err && !result) return { ok: false, error: /canceled|cancelled|operation was canceled/i.test(r.stderr) ? 'Permission was declined, so nothing changed.' : r.stderr.trim() || 'Could not ask Windows for permission.' };
  if (!result) return { ok: false, error: 'Windows did not run the step. If you declined the prompt, nothing changed.' };
  return result.startsWith('ERROR:') ? { ok: false, error: result.slice(6).trim() } : { ok: true };
}

const needWindows = () => ({ ok: false, unsupported: true, error: 'Virtual disks need Windows. This computer runs another system.' });
const isWin = (ctx) => (ctx.platform || process.platform) === 'win32';

export function disksHandlers() {
  return {
    info: async (_a, ctx) => ({ ok: true, windows: isWin(ctx) }),
    list: async (_a, ctx) => {
      if (!isWin(ctx)) return needWindows();
      let r = await run(LIST_SCRIPT);
      if (r.err) {
        const v = await run("$ErrorActionPreference='Stop'; Get-Command Get-VHD | Out-Null; ConvertTo-Json -InputObject @(Get-Disk | Where-Object Location -like '*.vhd*' | Select-Object Number,FriendlyName,Location,Size) -Compress");
        if (v.err) return { ok: false, error: `Could not list disks. Try again from a terminal with administrator rights. ${r.stderr.trim().slice(0, 300)}` };
        r = v;
      }
      let rows = []; try { const p = JSON.parse(r.stdout.trim() || '[]'); rows = Array.isArray(p) ? p : [p]; } catch { /* empty */ }
      return { ok: true, disks: rows.filter(Boolean).map((d) => ({ number: d.number ?? d.Number, name: d.name ?? d.FriendlyName ?? '', path: d.path ?? d.Location ?? '', size: d.size ?? d.Size ?? 0, style: d.style || '', offline: !!d.offline })) };
    },
    pickPath: async (_a, ctx) => {
      const r = await ctx.dialog.showSaveDialog(ctx.win, { title: 'New virtual disk', defaultPath: 'disk.vhdx', filters: [{ name: 'Virtual disk', extensions: ['vhdx', 'vhd'] }] });
      return r.canceled || !r.filePath ? { ok: false, canceled: true } : { ok: true, path: r.filePath };
    },
    pickExisting: async (_a, ctx) => {
      const r = await ctx.dialog.showOpenDialog(ctx.win, { title: 'Choose a virtual disk', properties: ['openFile'], filters: [{ name: 'Virtual disk', extensions: ['vhdx', 'vhd'] }] });
      return r.canceled || !r.filePaths?.length ? { ok: false, canceled: true } : { ok: true, path: r.filePaths[0] };
    },
    create: async (a, ctx) => {
      if (!isWin(ctx)) return needWindows();
      const errors = validateCreate(a || {});
      if (errors.length) return { ok: false, error: errors.join(' ') };
      const exists = await fs.stat(a.path).then(() => true, () => false);
      if (exists) return { ok: false, error: 'A file already exists at that path. Pick a new name; existing files are never overwritten.' };
      await fs.mkdir(path.dirname(a.path), { recursive: true }).catch(() => {});
      const dp = path.join(ctx.dataDir, 'disk-jobs'); await fs.mkdir(dp, { recursive: true });
      const file = path.join(dp, `create-${Date.now()}.txt`);
      await fs.writeFile(file, buildDiskpartScript(a));
      const r = await runElevated(ctx.dataDir, `& diskpart.exe /s ${psQuote(file)} | Out-Null\r\nif ($LASTEXITCODE -ne 0) { throw 'diskpart failed' }`);
      fs.rm(file, { force: true }).catch(() => {});
      return r.ok ? { ok: true, path: a.path } : r;
    },
    mount: async (a, ctx) => {
      if (!isWin(ctx)) return needWindows();
      if (typeof a?.path !== 'string' || !/\.(vhdx?|iso)$/i.test(a.path)) return { ok: false, error: 'Choose a .vhd, .vhdx or .iso file.' };
      const cmd = `Mount-DiskImage -ImagePath ${psQuote(a.path)} -ErrorAction Stop | Out-Null`;
      const direct = await run(`$ErrorActionPreference='Stop'; ${cmd}`);
      return direct.err ? runElevated(ctx.dataDir, cmd) : { ok: true };
    },
    unmount: async (a, ctx) => {
      if (!isWin(ctx)) return needWindows();
      if (typeof a?.path !== 'string' || !/\.(vhdx?|iso)$/i.test(a.path)) return { ok: false, error: 'Choose a .vhd, .vhdx or .iso file.' };
      const cmd = `Dismount-DiskImage -ImagePath ${psQuote(a.path)} -ErrorAction Stop | Out-Null`;
      const direct = await run(`$ErrorActionPreference='Stop'; ${cmd}`);
      return direct.err ? runElevated(ctx.dataDir, cmd) : { ok: true };
    },
  };
}
