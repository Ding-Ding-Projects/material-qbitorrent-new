// VS Code detection and launching for the "Open in editor" feature.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

// Candidate executables for the current platform. `env` and `platform` are injectable for tests.
export function candidatePaths(platform = process.platform, env = process.env) {
  if (platform === 'win32') {
    const local = env.LOCALAPPDATA || '', pf = env.ProgramFiles || 'C:\\Program Files', pf86 = env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    return [
      path.win32.join(local, 'Programs', 'Microsoft VS Code', 'bin', 'code.cmd'),
      path.win32.join(pf, 'Microsoft VS Code', 'bin', 'code.cmd'),
      path.win32.join(pf86, 'Microsoft VS Code', 'bin', 'code.cmd'),
    ].filter((p) => !p.startsWith('Programs'));
  }
  if (platform === 'darwin') {
    return ['/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code', path.join(env.HOME || '', 'Applications/Visual Studio Code.app/Contents/Resources/app/bin/code'), '/usr/local/bin/code', '/opt/homebrew/bin/code'];
  }
  return ['/usr/bin/code', '/usr/local/bin/code', '/snap/bin/code', '/var/lib/flatpak/exports/bin/com.visualstudio.code'];
}

export function findOnPath(name = 'code', platform = process.platform, env = process.env, exists = fs.existsSync) {
  const exts = platform === 'win32' ? ['.cmd', '.exe', '.bat', ''] : [''];
  const sep = platform === 'win32' ? ';' : ':';
  for (const dir of String(env.PATH || env.Path || '').split(sep).filter(Boolean)) {
    for (const e of exts) { const p = (platform === 'win32' ? path.win32 : path).join(dir, name + e); if (exists(p)) return p; }
  }
  return null;
}

export function detectVsCode(platform = process.platform, env = process.env, exists = fs.existsSync) {
  const onPath = findOnPath('code', platform, env, exists);
  if (onPath) return { found: true, path: onPath, via: 'PATH' };
  const hit = candidatePaths(platform, env).find((p) => exists(p));
  return hit ? { found: true, path: hit, via: 'install folder' } : { found: false, path: null, via: null };
}

export function launchVsCode(exe, target, platform = process.platform) {
  return new Promise((resolve, reject) => {
    const isCmd = platform === 'win32' && /\.(cmd|bat)$/i.test(exe);
    // .cmd files need a shell on Windows; the target is passed as a quoted argument.
    const child = isCmd
      ? spawn(`"${exe}"`, [`"${target}"`], { shell: true, detached: true, stdio: 'ignore', windowsHide: true })
      : spawn(exe, [target], { detached: true, stdio: 'ignore' });
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}
