// Where the app keeps its Vagrant downloads. It uses folders of its own, so a download that
// another Vagrant left running cannot lock the app's files, and has spare folders for the
// case that one of its own is held too.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

/** The folder Vagrant uses when it is not told otherwise. */
export const usualHome = (env = process.env) => env.VAGRANT_HOME || path.join(os.homedir(), '.vagrant.d');
/** The app's own folder and two spare ones. */
export const appHomes = (base) => [base, `${base}-2`, `${base}-3`];
/** The environment for a Vagrant command; without a folder it runs as usual. */
export const vagrantEnv = (home, env = process.env) => (home ? { ...env, VAGRANT_HOME: home } : env);

const boxDir = (home, box) => path.join(home, 'boxes', box.replace('/', '-VAGRANTSLASH-'));
const entries = (dir) => fs.readdir(dir, { withFileTypes: true }).catch(() => []);

/** True when the box is completely there: boxes/<name>/<version>[/<arch>]/<provider>/metadata.json. */
export async function hasBox(home, box, provider) {
  const root = boxDir(home, box);
  for (const version of await entries(root)) {
    if (!version.isDirectory()) continue;
    const dir = path.join(root, version.name);
    for (const sub of await entries(dir)) {
      if (!sub.isDirectory()) continue;
      const found = sub.name === provider ? path.join(dir, sub.name) : path.join(dir, sub.name, provider);
      if (await fs.stat(path.join(found, 'metadata.json')).then(() => true, () => false)) return true;
    }
  }
  return false;
}

// Large disk images are linked, not copied, so they take no extra space on the same drive.
async function mirror(from, to, link) {
  await fs.mkdir(to, { recursive: true });
  for (const e of await entries(from)) {
    const a = path.join(from, e.name);
    const b = path.join(to, e.name);
    if (e.isDirectory()) await mirror(a, b, link);
    else if (!/\.(vmdk|vdi|vhdx?|img|qcow2)$/i.test(e.name)) await fs.copyFile(a, b);
    else await link(a, b).catch(() => fs.copyFile(a, b));
  }
}

/** Takes over a box that was already downloaded into another folder. */
export async function reuseBox(from, to, box, provider, { link = fs.link } = {}) {
  if (path.resolve(from) === path.resolve(to) || !(await hasBox(from, box, provider))) return false;
  const target = boxDir(to, box);
  const unfinished = `${target}.partial`;
  try {
    await fs.rm(unfinished, { recursive: true, force: true });
    await mirror(boxDir(from, box), unfinished, link);
    // Another provider's copy of the same box may already be here: move the versions in beside it.
    await mirrorInto(unfinished, target);
    return await hasBox(to, box, provider);
  } catch {
    return false; // the box is then downloaded as usual
  } finally {
    await fs.rm(unfinished, { recursive: true, force: true }).catch(() => {});
  }
}

async function mirrorInto(from, to) {
  if (await fs.rename(from, to).then(() => true, () => false)) return;
  for (const e of await entries(from)) {
    const a = path.join(from, e.name);
    const b = path.join(to, e.name);
    if (e.isDirectory()) await mirrorInto(a, b);
    else await fs.rename(a, b).catch(() => {});
  }
}
