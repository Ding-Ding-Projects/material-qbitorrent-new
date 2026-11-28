// Read-only HTTP share server. It serves a small download page, the magnet
// link, the .torrent (with the web seed added) and the chosen files with
// Range support. Nothing is looked up on disk by user-supplied path: a request
// path must match one of the listed files exactly, so traversal is impossible.
// Also runs standalone inside the disposable-server container:
//   node share-server.mjs --config /share/host/config.json
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { addWebSeed, magnetWithWebSeed, webSeedUrl } from './torrent-webseed.mjs';

const MIME = {
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.mp3': 'audio/mpeg', '.flac': 'audio/flac',
  '.ogg': 'audio/ogg', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif',
  '.webp': 'image/webp', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8',
};

export function formatBytes(n) {
  if (!Number.isFinite(n) || n < 0) return '';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n >= 100 || i === 0 ? Math.round(n) : n.toFixed(1)} ${u[i]}`;
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');

/** Parse a single-range header. Returns null (no range), 'bad', or {start,end}. */
export function parseRange(header, size) {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim());
  if (!m || (m[1] === '' && m[2] === '')) return String(header).includes(',') ? null : 'bad';
  let start; let end;
  if (m[1] === '') { // suffix: last N bytes
    const n = Number(m[2]);
    if (n === 0) return 'bad';
    start = Math.max(0, size - n); end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start >= size || start > end) return 'bad';
  return { start, end };
}

function pageHtml({ name, files, size, origin, magnet, nonce, ended }) {
  const single = files.length === 1;
  const fileRows = single ? '' : `<ul class="files">${files.map((f) => `<li><a href="/f/${encPath(f.path)}?dl=1">${esc(f.path.split('/').slice(1).join('/') || f.path)}</a><span>${esc(formatBytes(f.size))}</span></li>`).join('')}</ul>`;
  const main = ended
    ? '<p class="note">This share has ended. Ask the sender for a new link.</p>'
    : `${single ? `<a class="btn primary" href="/f/${encPath(files[0].path)}?dl=1">Download directly</a>` : '<p class="hint">Pick a file below to download it directly.</p>'}
      ${fileRows}
      <h2>Magnet link</h2>
      <div class="box"><code id="m">${esc(magnet)}</code></div>
      <div class="row"><button class="btn" id="copy" type="button">Copy magnet</button><a class="btn" href="${esc(magnet)}">Open in torrent app</a><a class="btn" href="/torrent">.torrent file</a></div>
      <p class="hint">The magnet and the .torrent both list this page as a web seed, so a torrent app can fetch pieces from here and from other peers.</p>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${esc(name)}</title>
<style nonce="${nonce}">
:root{color-scheme:light dark;--bg:#fbf6ee;--card:#fff;--ink:#241f1a;--mut:#6c6358;--acc:#e8553d;--on:#fff;--line:#e7dccb}
@media(prefers-color-scheme:dark){:root{--bg:#171512;--card:#221f1b;--ink:#f3ece2;--mut:#a99f92;--acc:#ff7a62;--on:#1b0d09;--line:#363029}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
main{width:min(640px,100%);background:var(--card);border:1px solid var(--line);border-radius:28px;padding:32px;box-shadow:0 20px 60px rgba(0,0,0,.12)}
h1{margin:0 0 4px;font-size:26px;line-height:1.2;overflow-wrap:anywhere}h2{margin:28px 0 8px;font-size:15px;color:var(--mut);text-transform:uppercase;letter-spacing:.06em}
.meta{margin:0 0 22px;color:var(--mut)}.btn{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:0 20px;border-radius:999px;border:1px solid var(--line);background:transparent;color:var(--ink);font:600 15px inherit;text-decoration:none;cursor:pointer}
.btn:hover{border-color:var(--acc)}.btn.primary{background:var(--acc);color:var(--on);border-color:transparent;min-height:54px;font-size:17px;width:100%}
.btn:focus-visible{outline:3px solid var(--acc);outline-offset:2px}.row{display:flex;flex-wrap:wrap;gap:10px;margin-top:12px}
.box{background:var(--bg);border:1px solid var(--line);border-radius:14px;padding:12px;max-height:110px;overflow:auto}code{font:12.5px/1.45 ui-monospace,Consolas,monospace;overflow-wrap:anywhere}
.files{list-style:none;margin:16px 0 0;padding:0;border:1px solid var(--line);border-radius:14px;overflow:hidden}.files li{display:flex;justify-content:space-between;gap:12px;padding:10px 14px;border-top:1px solid var(--line)}.files li:first-child{border-top:0}
.files a{color:var(--acc);overflow-wrap:anywhere}.files span,.hint{color:var(--mut);font-size:14px}.note{padding:16px;border-radius:14px;background:var(--bg)}
@media(prefers-reduced-motion:no-preference){.btn{transition:transform .2s,border-color .2s}.btn:active{transform:scale(.97)}}
</style></head><body><main>
<h1>${esc(name)}</h1><p class="meta">${esc(formatBytes(size))}${single ? '' : ` &middot; ${files.length} files`}</p>
${main}
</main>
<script nonce="${nonce}">
var b=document.getElementById('copy');if(b){b.addEventListener('click',function(){var t=document.getElementById('m').textContent;
(navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).catch(function(){var r=document.createRange();r.selectNodeContents(document.getElementById('m'));var s=getSelection();s.removeAllRanges();s.addRange(r);document.execCommand('copy')}).then(function(){b.textContent='Copied'});});}
</script></body></html>`;
}

/**
 * files: [{ path: 'name/sub/file.ext' (torrent-relative, forward slashes), abs, size? }]
 * Returns { server, listen(), close(), stats(), isEnded() }.
 */
export function createShareServer({
  files, name, torrentBuf, magnet, port = 0, host = '127.0.0.1', onDownload,
  publicUrl = '', maxDownloads = 0, expiresAt = 0, token = '', initialDownloads = 0,
}) {
  const map = new Map();
  for (const f of files) {
    const size = f.size ?? fs.statSync(f.abs).size;
    map.set(f.path, { path: f.path, abs: f.abs, size });
  }
  const list = [...map.values()];
  const total = list.reduce((a, f) => a + f.size, 0);
  let downloads = initialDownloads;
  const stats = () => ({ downloads, maxDownloads, expiresAt, ended: isEnded() });
  function isEnded() {
    return (maxDownloads > 0 && downloads >= maxDownloads) || (expiresAt > 0 && Date.now() >= expiresAt);
  }

  const originOf = (req) => {
    if (publicUrl) return publicUrl.replace(/\/+$/, '');
    const h = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    if (!/^[a-z0-9.-]+(:\d{1,5})?$/i.test(h)) return '';
    const https = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https' || h.endsWith('.trycloudflare.com');
    return `${https ? 'https' : 'http'}://${h}`;
  };

  const send = (res, status, body, type = 'text/plain; charset=utf-8', extra = {}) => {
    res.writeHead(status, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra });
    res.end(body);
  };
  const notFound = (res) => send(res, 404, 'Not found');

  async function serveFile(req, res, entry, download) {
    let st;
    try { st = await fs.promises.stat(entry.abs); } catch { return notFound(res); }
    if (!st.isFile()) return notFound(res);
    const size = st.size;
    const range = parseRange(req.headers.range, size);
    const base = path.basename(entry.path);
    const headers = {
      'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      'Content-Type': download ? 'application/octet-stream' : (MIME[path.extname(base).toLowerCase()] || 'application/octet-stream'),
    };
    if (download) headers['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(base)}`;
    if (range === 'bad') {
      res.writeHead(416, { ...headers, 'Content-Range': `bytes */${size}`, 'Content-Length': 0 });
      return res.end();
    }
    const start = range ? range.start : 0;
    const end = range ? range.end : size - 1;
    if (range) headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
    headers['Content-Length'] = size === 0 ? 0 : end - start + 1;
    res.writeHead(range ? 206 : 200, headers);
    if (req.method === 'HEAD' || size === 0) return res.end();
    const stream = fs.createReadStream(entry.abs, { start, end });
    stream.on('error', () => res.destroy());
    res.on('close', () => {
      stream.destroy();
      if (res.writableFinished && start === 0 && end === size - 1) {
        downloads++;
        try { onDownload?.({ path: entry.path, downloads, ...stats() }); } catch { /* callback errors must not break serving */ }
      }
    });
    stream.pipe(res);
  }

  const server = http.createServer(async (req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', 'text/plain; charset=utf-8', { Allow: 'GET, HEAD' });
      const raw = req.url || '/';
      const qi = raw.indexOf('?');
      const pathname = qi < 0 ? raw : raw.slice(0, qi);
      const query = qi < 0 ? '' : raw.slice(qi + 1);

      if (token && pathname === `/_mqb/${token}/stats`) return send(res, 200, JSON.stringify(stats()), 'application/json');
      if (pathname === '/healthz') return send(res, 200, 'ok');
      if (isEnded()) return send(res, 410, pageHtml({ name, files: list, size: total, origin: '', magnet: '', nonce: 'x', ended: true }).replace(/<script[\s\S]*<\/script>/, ''), 'text/html; charset=utf-8', { 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" });

      const origin = originOf(req);
      if (!origin) return send(res, 400, 'Bad host');

      if (pathname.startsWith('/f/')) {
        const segs = pathname.slice(3).split('/');
        let decoded;
        try { decoded = segs.map(decodeURIComponent); } catch { return notFound(res); }
        if (decoded.some((s) => s === '' || s === '.' || s === '..' || /[\\\0/]/.test(s))) return notFound(res);
        const entry = map.get(decoded.join('/'));
        if (!entry) return notFound(res);
        return serveFile(req, res, entry, /(^|&)dl=1(&|$)/.test(query));
      }
      const ws = webSeedUrl(origin, list);
      const fullMagnet = magnetWithWebSeed(magnet, ws);
      if (pathname === '/magnet') return send(res, 200, fullMagnet);
      if (pathname === '/torrent' && torrentBuf) {
        const body = addWebSeed(torrentBuf, ws);
        res.writeHead(200, { 'Content-Type': 'application/x-bittorrent', 'Content-Length': body.length, 'Cache-Control': 'no-store', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`${name}.torrent`)}` });
        return res.end(req.method === 'HEAD' ? undefined : body);
      }
      if (pathname === '/') {
        const nonce = crypto.randomBytes(12).toString('base64');
        return send(res, 200, pageHtml({ name, files: list, size: total, origin, magnet: fullMagnet, nonce, ended: false }), 'text/html; charset=utf-8', {
          'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'`,
          'Referrer-Policy': 'no-referrer',
        });
      }
      return notFound(res);
    } catch {
      if (!res.headersSent) send(res, 500, 'Server error'); else res.destroy();
    }
  });

  return {
    server,
    stats,
    isEnded,
    listen: () => new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => { server.off('error', reject); resolve(server.address().port); });
    }),
    close: () => new Promise((resolve) => { server.closeAllConnections?.(); server.close(() => resolve()); }),
  };
}

// ---- standalone mode (inside the disposable-server container) ----
async function cli() {
  const args = process.argv.slice(2);
  const get = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
  const cfg = JSON.parse(fs.readFileSync(get('--config'), 'utf8'));
  const root = cfg.root || '/share/files';
  const statePath = path.join(os.tmpdir(), 'mqb-share-state.json');
  let initialDownloads = 0;
  try { initialDownloads = JSON.parse(fs.readFileSync(statePath, 'utf8')).downloads | 0; } catch { /* first start */ }
  const files = cfg.files.map((f) => ({ path: f.path, size: f.size, abs: path.join(root, ...f.path.split('/')) }));
  const s = createShareServer({
    files, name: cfg.name, magnet: cfg.magnet, token: cfg.token || '',
    torrentBuf: cfg.torrent ? Buffer.from(cfg.torrent, 'base64') : null,
    maxDownloads: cfg.maxDownloads || 0, expiresAt: cfg.expiresAt ? cfg.expiresAt * 1000 : 0,
    host: get('--host', '0.0.0.0'), port: Number(get('--port', 8080)), initialDownloads,
    onDownload: ({ downloads }) => { try { fs.writeFileSync(statePath, JSON.stringify({ downloads })); } catch { /* best effort */ } },
  });
  const p = await s.listen();
  console.log(`mqb share host listening on ${p}`);
  const stop = () => s.close().then(() => process.exit(0));
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  cli().catch((e) => { console.error(e); process.exit(1); });
}
