// Large downloads over connections that drop: keep what arrived, ask for the rest, and
// try again until the file is complete. The caller checks the finished file's checksum.
import fs from 'node:fs';

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
/** Waits 1, 2, 4, 8, 15 and then 30 seconds between tries. */
export const backoff = (failures) => [1, 2, 4, 8, 15, 30][Math.min(failures, 6) - 1] * 1000;
const sizeOf = (file) => { try { return fs.statSync(file).size; } catch { return 0; } };

class Refused extends Error {} // trying again would not help

/**
 * Downloads url into the file "part", resuming whatever it already holds.
 * Gives up after "failures" tries in a row that brought nothing new, or "tries" in all.
 * Returns { bytes, total, resumedFrom }.
 */
export async function downloadResumable({ url, part, headers = {}, fetchImpl = fetch, expected = 0, failures = 6, tries = 100, silence = 90_000, wait = pause, onStart = () => {}, onData = () => {}, onRetry = () => {} }) {
  const first = sizeOf(part);
  let total = expected;
  let stuck = 0;
  for (let attempt = 1; ; attempt++) {
    const had = sizeOf(part);
    let reason;
    // A connection that goes quiet without closing counts as dropped too.
    const stop = new AbortController();
    let quiet;
    const heard = () => { clearTimeout(quiet); quiet = setTimeout(() => stop.abort(new Error('Nothing arrived for a long time.')), silence); };
    try {
      heard();
      const res = await fetchImpl(url, { headers: had ? { ...headers, Range: `bytes=${had}-` } : headers, signal: stop.signal });
      if (res.status === 416) { // the kept part does not fit the file on the server
        await res.body?.cancel?.();
        if (total && had === total) return { bytes: had, total, resumedFrom: first, attempts: attempt };
        fs.rmSync(part, { force: true });
        throw new Error('The server could not continue the download.');
      }
      if (!res.ok) {
        const message = `The server answered ${res.status}.`;
        throw res.status >= 500 || res.status === 408 || res.status === 429 ? new Error(message) : new Refused(message);
      }
      const resumed = res.status === 206;
      const length = +res.headers.get('content-length') || 0;
      total = expected || (length ? length + (resumed ? had : 0) : total);
      let got = resumed ? had : 0;
      onStart({ bytes: got, total, attempt });
      const file = await fs.promises.open(part, resumed ? 'a' : 'w');
      try {
        for await (const chunk of res.body) {
          heard();
          await file.write(chunk);
          got += chunk.length;
          onData({ bytes: got, total, attempt });
        }
      } finally { await file.close(); }
      if (!total || got === total) return { bytes: got, total: total || got, resumedFrom: first, attempts: attempt };
      if (got > total) { fs.rmSync(part, { force: true }); throw new Error('More arrived than the file holds.'); }
      throw new Error(`The connection ended with ${total - got} bytes still to come.`);
    } catch (error) {
      if (error instanceof Refused) throw error;
      // A full disk or a file that cannot be written does not heal by itself.
      if (['ENOSPC', 'EACCES', 'EPERM', 'EROFS'].includes(error.code)) throw error;
      reason = stop.signal.reason?.message || error.cause?.message || error.message;
    } finally { clearTimeout(quiet); }
    stuck = sizeOf(part) > had ? 1 : stuck + 1;
    if (stuck > failures || attempt >= tries) throw new Error(`The download kept stopping: ${reason} Try again to continue from where it stopped.`);
    onRetry({ attempt: attempt + 1, reason, bytes: sizeOf(part), total });
    await wait(backoff(stuck));
  }
}

// ---------- "vagrant box add" ----------
// Vagrant resumes its own partial download unless it is told to clean it first.
const BUSY = /other\s+Vagrant processes|Lock file path/i;
const CANNOT_RESUME = /byte ranges|curl: \((33|36)\)|checksum[^.]*(did not match|mismatch)|requested range/i;
const DROPPED = /bytes?\s+(remaining|missing)|end of response|transfer closed|partial file|timed? ?out|Could ?n.t (resolve|connect)|Failed to connect|Connection (was )?(reset|refused|closed|aborted)|Recv failure|Send failure|SSL|TLS|HTTP\/2|curl: \((5|6|7|18|28|35|52|55|56|92)\)|returned error: (408|429|5\d\d)|network/i;

/** Why "vagrant box add" stopped: "busy", "restart" (the partial file is unusable), "dropped" or "fatal". */
export function vagrantFailure(output) {
  const text = String(output).replace(/\s+/g, ' ');
  if (BUSY.test(text)) return 'busy';
  if (CANNOT_RESUME.test(text)) return 'restart';
  return DROPPED.test(text) ? 'dropped' : 'fatal';
}

/**
 * Runs "vagrant box add" until the box is there. run({ clean }) resolves to
 * { ok, out, pct }. A dropped download is resumed; another Vagrant using the same
 * file is waited for.
 */
export async function addBoxWithRetry(run, { failures = 6, tries = 60, busyTries = 120, wait = pause, onRetry = () => {} } = {}) {
  let clean = false;
  let cleaned = false;
  let stuck = 0;
  let furthest = 0;
  let busy = 0;
  for (let attempt = 1; ; ) {
    const r = await run({ clean });
    if (r.ok) return r;
    clean = false;
    const why = vagrantFailure(r.out);
    if (why === 'busy' && ++busy <= busyTries) { onRetry({ why, attempt }); await wait(30_000); continue; }
    if (why === 'restart' && !cleaned) { clean = cleaned = true; onRetry({ why, attempt: ++attempt }); continue; }
    if (why !== 'dropped') return r;
    stuck = (r.pct || 0) > furthest ? 1 : stuck + 1;
    furthest = Math.max(furthest, r.pct || 0);
    if (stuck > failures || attempt >= tries) return r;
    onRetry({ why, attempt: ++attempt });
    await wait(backoff(stuck));
  }
}
