// Start-up and quit safety: pure helpers used by main.mjs (kept free of Electron so they can be tested).
import path from 'node:path';

export const START_MODES = ['normal', 'minimized'];

/** True when the app was launched by the system at sign-in with the "minimized" start mode. */
export function startHidden(argv = [], loginSettings = {}) {
  return argv.includes('--minimized') || !!loginSettings.wasOpenedAsHidden;
}

/** What is still running that a quit would interrupt. Empty list means quitting is harmless. */
export function busyReasons(torrents = [], machines = [], images = []) {
  const out = [];
  const dl = torrents.filter((t) => t.progress < 1 && !['paused', 'error', 'queued'].includes(t.state));
  if (dl.length) out.push(`${dl.length} download${dl.length === 1 ? '' : 's'} in progress`);
  const seeding = torrents.filter((t) => t.progress >= 1 && t.state === 'seeding');
  if (seeding.length) out.push(`${seeding.length} torrent${seeding.length === 1 ? '' : 's'} sharing`);
  const building = machines.filter((m) => m.state === 'working');
  if (building.length) out.push(`${building.length} download machine${building.length === 1 ? '' : 's'} being set up or copying files`);
  const imgs = images.filter((j) => j && (j.state === 'downloading' || j.state === 'verifying'));
  if (imgs.length) out.push(`${imgs.length} machine image${imgs.length === 1 ? '' : 's'} downloading`);
  return out;
}

/**
 * How the OS should launch the app at sign-in. Squirrel installs start through Update.exe so the
 * newest installed version runs; other installs start the executable directly.
 */
export function loginItem({ enabled, mode, execPath, platform, exists }) {
  const args = mode === 'minimized' ? ['--minimized'] : [];
  if (platform === 'win32') {
    const update = path.win32.resolve(path.win32.dirname(execPath), '..', 'Update.exe');
    if (exists(update)) {
      return { openAtLogin: !!enabled, path: update, args: ['--processStart', path.win32.basename(execPath), ...(args.length ? ['--process-start-args', args.join(' ')] : [])] };
    }
    return { openAtLogin: !!enabled, path: execPath, args };
  }
  return { openAtLogin: !!enabled, openAsHidden: mode === 'minimized', args };
}

/**
 * The Windows installer starts the app with a "--squirrel-…" argument and waits for it to end.
 * Returns what to do before ending ({ updateArgs }), or null for a normal start.
 */
export function squirrelEvent(argv = [], execPath = '', platform = 'win32') {
  const event = platform === 'win32' ? argv.find((a) => /^--squirrel-(install|updated|uninstall|obsolete)$/.test(a)) : null;
  if (!event) return null;
  const exe = path.win32.basename(execPath);
  const updateArgs = /-(install|updated)$/.test(event) ? ['--createShortcut', exe] : /-uninstall$/.test(event) ? ['--removeShortcut', exe] : null;
  return { event, updateArgs };
}

/** Linux has no login-item API, so the app writes an XDG autostart entry instead. */
export function autostartDesktopEntry({ execPath, mode, appImage }) {
  const exe = appImage || execPath;
  const quoted = /\s/.test(exe) ? `"${exe}"` : exe;
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Name=Material qBittorrent',
    `Exec=${quoted}${mode === 'minimized' ? ' --minimized' : ''}`,
    'X-GNOME-Autostart-enabled=true',
    'Terminal=false',
    '',
  ].join('\n');
}

/** Limits automatic window reloads after renderer crashes: at most `max` in `windowMs`. */
export class CrashBudget {
  constructor(max = 3, windowMs = 60_000) { this.max = max; this.windowMs = windowMs; this.times = []; }
  take(now = Date.now()) {
    this.times = this.times.filter((t) => now - t < this.windowMs);
    if (this.times.length >= this.max) return false;
    this.times.push(now);
    return true;
  }
}
