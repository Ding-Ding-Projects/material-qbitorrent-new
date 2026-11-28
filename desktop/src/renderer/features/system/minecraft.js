// Minecraft servers page: create from the official version list, edit settings and world options, run and watch the console.
import { injectStyle, bytes } from './ui.js';

const EULA_URL = 'https://aka.ms/MinecraftEULA';
const randomSeed = () => String(Math.floor(Math.random() * 2 ** 31) * (Math.random() < 0.5 ? -1 : 1));

export default {
  id: 'minecraft-server-manager',
  title: 'Minecraft servers',
  icon: 'M4 4h16v16H4zM9 9h2v2H9zM13 9h2v2h-2zM10 14h4',
  category: 'system',
  description: 'Create and run Minecraft Java servers, with world options.',
  async render(host, ctx) {
    injectStyle();
    const { esc } = ctx;
    let lan = [];
    const logsBox = (name) => host.querySelector(`[data-log="${CSS.escape(name)}"]`);
    ctx.onEvent((e) => {
      if (!host.isConnected) return;
      if (e.type === 'minecraft-log') { const b = logsBox(e.name); if (b) { b.textContent += `${e.line}\n`; b.scrollTop = 1e9; } }
      if (e.type === 'minecraft-state') draw();
      if (e.type === 'minecraft-download') { const s = host.querySelector('#mc-dl'); if (s) s.textContent = e.done ? 'Download finished. Verifying…' : `Downloading server… ${bytes(e.got)} of ${bytes(e.total)}`; }
    });
    const card = (s) => {
      const p = s.properties || {};
      const sel = (k, list) => `<select class="field" data-p="${k}">${list.map((v) => `<option ${p[k] === v || (!p[k] && v === list[0]) ? 'selected' : ''}>${v}</option>`).join('')}</select>`;
      const chk = (k, def) => `<input type="checkbox" data-p="${k}" ${(p[k] ?? def) === 'true' ? 'checked' : ''}>`;
      return `<div class="sys-card" data-server="${esc(s.name)}"><h3>${esc(s.name)} <span class="sys-muted">Minecraft ${esc(s.version)}${s.javaMajor ? ` · needs Java ${esc(s.javaMajor)}` : ''}</span></h3>
        <div class="sys-row"><label><input type="checkbox" data-eula ${s.eula ? 'checked' : ''}> I accept the Minecraft EULA (<a href="${EULA_URL}" data-eula-link>read it</a>)</label></div>
        <div class="sys-row"><button class="btn primary" data-act="${s.running ? 'stop' : 'start'}">${s.running ? 'Stop server' : 'Start server'}</button><button class="btn" data-act="folder">Open folder</button><span class="sys-muted">${s.running ? `Running. Friends on your network join at ${esc(lan.map((a) => a.replace(/:\d+$/, '') + ':' + (p['server-port'] || 25565)).join(' or ') || 'your local address')}` : 'Stopped'}</span></div>
        <details><summary>Server settings</summary><div class="sys-row">
          <label>Game mode ${sel('gamemode', ['survival', 'creative', 'adventure', 'spectator'])}</label>
          <label>Difficulty ${sel('difficulty', ['easy', 'peaceful', 'normal', 'hard'])}</label>
          <label>Max players <input class="field" type="number" min="1" max="1000" data-p="max-players" value="${esc(p['max-players'] || 20)}" style="min-width:90px"></label>
          <label>Port <input class="field" type="number" min="1024" max="65535" data-p="server-port" value="${esc(p['server-port'] || 25565)}" style="min-width:90px"></label>
          <label>${chk('pvp', 'true')} Players can fight (PvP)</label></div>
          <div class="sys-row"><label style="flex:1">Message of the day <input class="field" data-p="motd" maxlength="120" value="${esc(p.motd || '')}" style="width:100%"></label></div></details>
        <details open><summary>World options</summary><p class="sys-muted">The world is made the first time the server starts. Changing these on a server that already has a world affects new worlds only.</p><div class="sys-row">
          <label>Seed <input class="field" data-p="level-seed" value="${esc(p['level-seed'] || '')}" placeholder="Empty for random"></label><button class="btn" data-act="seed">Random seed</button>
          <label>World type ${sel('level-type', ['minecraft:normal', 'minecraft:flat', 'minecraft:large_biomes', 'minecraft:amplified'])}</label>
          <label>${chk('generate-structures', 'true')} Generate structures</label></div>
          <div class="sys-row"><label>Spawn protection: <b data-sp>${esc(p['spawn-protection'] ?? 16)}</b> blocks <input type="range" min="0" max="64" data-p="spawn-protection" value="${esc(p['spawn-protection'] ?? 16)}"></label></div></details>
        <div class="sys-row"><button class="btn" data-act="save">Save settings</button><span class="sys-muted" data-saved role="status"></span></div>
        <div class="sys-log" data-log="${esc(s.name)}" tabindex="0" aria-label="Console">${esc((s.log || []).join('\n'))}</div>
        <div class="sys-row"><input class="field" data-cmd placeholder="Command, for example say hello" aria-label="Server command" ${s.running ? '' : 'disabled'}><button class="btn" data-act="send" ${s.running ? '' : 'disabled'}>Send</button></div></div>`;
    };
    const draw = async () => {
      const [r, j, versions] = await Promise.all([ctx.call('list', {}), ctx.call('java', {}), host.querySelector('#mc-ver') ? null : ctx.call('versions', {})]);
      const servers = r.servers || [];
      if (servers.some((s) => s.running)) { const l = await ctx.call('lan', { port: 25565 }); lan = l.addresses || []; }
      const keepVersions = host.querySelector('#mc-ver')?.outerHTML;
      host.innerHTML = `<div class="sys-stack">
        <div class="card"><h2>New server</h2><p>${j.found ? `Java ${esc(j.major ?? '')} found.` : 'Java was not found. Install a current Java runtime (Temurin or similar) to run servers.'}</p>
          <div class="sys-row"><input class="field" id="mc-name" placeholder="Server name" maxlength="40" aria-label="Server name">
            ${keepVersions || `<select class="field" id="mc-ver" aria-label="Version">${(versions?.versions || []).map((v) => `<option>${esc(v.id)}</option>`).join('') || '<option value="">Version list unavailable</option>'}</select>`}
            <label><input type="checkbox" id="mc-snap"> Show snapshots</label></div>
          <div class="sys-row"><label><input type="checkbox" id="mc-eula"> I accept the Minecraft EULA (<a href="${EULA_URL}" data-eula-link>read it</a>)</label></div>
          <div class="sys-row"><button class="btn primary" id="mc-create">Create server</button><span class="sys-muted" id="mc-dl" role="status"></span></div><p class="err-msg" id="mc-err" hidden></p>
          <p class="sys-muted">The server file comes from Mojang and is checked against its published SHA-1 before it is kept.</p></div>
        ${servers.map(card).join('') || '<p class="sys-muted">No servers yet.</p>'}</div>`;
      const q = (s) => host.querySelector(s);
      host.querySelectorAll('[data-eula-link]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); ctx.call('openEula', {}); }));
      q('#mc-snap').onchange = async (e) => { const v = await ctx.call('versions', { snapshots: e.target.checked }); q('#mc-ver').innerHTML = (v.versions || []).map((x) => `<option>${esc(x.id)}</option>`).join(''); };
      q('#mc-create').onclick = async () => {
        const err = q('#mc-err'); err.hidden = true;
        q('#mc-dl').textContent = 'Working…';
        const r2 = await ctx.call('create', { name: q('#mc-name').value.trim(), version: q('#mc-ver').value, eula: q('#mc-eula').checked });
        if (r2.ok) { ctx.notify('ok', 'Server created', r2.name); draw(); } else { err.hidden = false; err.textContent = r2.error; q('#mc-dl').textContent = ''; }
      };
      host.querySelectorAll('[data-server]').forEach((c) => {
        const name = c.dataset.server; const $ = (s) => c.querySelector(s);
        c.querySelectorAll('[data-p="spawn-protection"]').forEach((i) => (i.oninput = () => ($('[data-sp]').textContent = i.value)));
        $('[data-eula]').onchange = async (e) => { await ctx.call('setEula', { name, accepted: e.target.checked }); };
        const patch = () => { const o = {}; c.querySelectorAll('[data-p]').forEach((i) => { o[i.dataset.p] = i.type === 'checkbox' ? i.checked : i.value; }); return o; };
        c.querySelectorAll('[data-act]').forEach((b) => (b.onclick = async () => {
          const a = b.dataset.act;
          if (a === 'seed') $('[data-p="level-seed"]').value = randomSeed();
          else if (a === 'save') { const r3 = await ctx.call('setProperties', { name, patch: patch() }); $('[data-saved]').textContent = r3.ok ? (r3.restartNeeded ? 'Saved. Restart the server to apply.' : 'Saved.') : r3.error; }
          else if (a === 'start') { const r3 = await ctx.call('start', { name }); if (!r3.ok) ctx.notify('bad', 'Could not start', r3.error); else draw(); }
          else if (a === 'stop') await ctx.call('stop', { name });
          else if (a === 'folder') ctx.call('openFolder', { name });
          else if (a === 'send') { const i = $('[data-cmd]'); const r3 = await ctx.call('command', { name, text: i.value }); if (r3.ok) i.value = ''; else ctx.notify('bad', 'Command not sent', r3.error); }
        }));
        $('[data-cmd]').onkeydown = (e) => { if (e.key === 'Enter') c.querySelector('[data-act="send"]').click(); };
      });
    };
    await draw();
  },
  commands(ctx) { return [['Open Minecraft servers', '', () => ctx.switchView?.('tools')]]; },
};
