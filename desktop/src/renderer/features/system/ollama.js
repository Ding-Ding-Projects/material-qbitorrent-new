// Ollama page: installed models, running models, pulling, deleting and a small chat box.
import { bytes, injectStyle } from './ui.js';

export default {
  id: 'ollama-suite',
  title: 'Ollama',
  icon: 'M12 3a5 5 0 0 1 5 5v2a5 5 0 0 1-10 0V8a5 5 0 0 1 5-5zM7 21v-3a5 5 0 0 1 10 0v3',
  category: 'system',
  description: 'Run local AI models: install, pull, chat and manage them.',
  async render(host, ctx) {
    injectStyle();
    const { esc } = ctx; const chat = [];
    const draw = async () => {
      const st = await ctx.call('status', {});
      if (!st.running) {
        host.innerHTML = `<div class="card"><h2>Ollama</h2><p>Ollama is not running on this computer (http://127.0.0.1:11434). Install it, start it, then check again.</p><div class="sys-row"><button class="btn primary" id="ol-dl">Open the Ollama download page</button><button class="btn" id="ol-again">Check again</button></div><p class="sys-muted">The download comes from ollama.com. If Ollama is already installed, open it once so its background service starts.</p></div>`;
        host.querySelector('#ol-dl').onclick = () => ctx.call('openDownload', {});
        host.querySelector('#ol-again').onclick = draw;
        return;
      }
      const [tags, ps] = await Promise.all([ctx.call('list', {}), ctx.call('ps', {})]);
      const models = tags.models || [];
      host.innerHTML = `<div class="sys-stack">
        <div class="card"><h2>Ollama ${esc(st.version || '')}</h2><p>Running on this computer.</p>
          <div class="sys-row"><input class="field" id="ol-name" placeholder="Model to download, for example llama3.2" aria-label="Model name"><button class="btn primary" id="ol-pull">Download model</button></div>
          <div class="sys-bar" hidden id="ol-bar"><i></i></div><p class="sys-muted" id="ol-status" role="status"></p></div>
        <div class="card"><h2>Installed models</h2>${models.length ? models.map((m) => `<div class="sys-row"><b>${esc(m.name)}</b><span class="sys-muted">${esc(bytes(m.size))} ${esc(m.params)} ${esc(m.quant)}</span><button class="btn danger" data-del="${esc(m.name)}">Delete</button></div>`).join('') : '<p class="sys-muted">No models yet. Download one above.</p>'}</div>
        <div class="card"><h2>Running now</h2>${(ps.models || []).length ? ps.models.map((m) => `<div class="sys-row"><b>${esc(m.name)}</b><span class="sys-muted">${esc(bytes(m.size))} in memory</span></div>`).join('') : '<p class="sys-muted">No model is loaded.</p>'}</div>
        <div class="card"><h2>Chat</h2><div class="sys-row"><select class="field" id="ol-model" aria-label="Model">${models.map((m) => `<option>${esc(m.name)}</option>`).join('')}</select></div><div class="sys-log" id="ol-chat" aria-live="polite"></div>
          <div class="sys-row"><input class="field" id="ol-msg" placeholder="Say something" aria-label="Message"><button class="btn primary" id="ol-send">Send</button></div></div></div>`;
      const q = (s) => host.querySelector(s);
      q('#ol-pull').onclick = async () => {
        const name = q('#ol-name').value.trim(); if (!name) return;
        q('#ol-bar').hidden = false; q('#ol-status').textContent = 'Starting…';
        const r = await ctx.call('pull', { name });
        if (r.ok) { ctx.notify('ok', 'Model ready', name); draw(); } else q('#ol-status').textContent = r.error;
      };
      host.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => { if (!ctx.confirmTwice(b)) return; const r = await ctx.call('remove', { name: b.dataset.del }); if (r.ok) draw(); else ctx.notify('bad', 'Could not delete', r.error); }));
      const show = () => { q('#ol-chat').innerHTML = chat.map((m) => `<div><b>${m.role === 'user' ? 'You' : 'Model'}:</b> ${esc(m.content)}</div>`).join(''); q('#ol-chat').scrollTop = 1e9; };
      show();
      const send = async () => {
        const text = q('#ol-msg').value.trim(); const model = q('#ol-model').value; if (!text || !model) return;
        q('#ol-msg').value = ''; chat.push({ role: 'user', content: text }); show(); q('#ol-send').disabled = true;
        const r = await ctx.call('chat', { model, messages: chat });
        chat.push({ role: 'assistant', content: r.ok ? r.reply : `Error: ${r.error}` }); show(); q('#ol-send').disabled = false;
      };
      q('#ol-send').onclick = send; q('#ol-msg').onkeydown = (e) => { if (e.key === 'Enter') send(); };
    };
    ctx.onEvent((e) => {
      if (e.type !== 'ollama-pull' || !host.isConnected) return;
      const bar = host.querySelector('#ol-bar'); const s = host.querySelector('#ol-status'); if (!bar || !s) return;
      bar.hidden = false; if (e.percent != null) bar.firstElementChild.style.width = `${e.percent}%`;
      s.textContent = e.error ? `Error: ${e.error}` : `${e.name}: ${e.status}${e.percent != null ? ` ${e.percent}%` : ''}`;
    });
    await draw();
  },
  commands(ctx) { return [['Open Ollama', '', () => ctx.switchView?.('tools')]]; },
};
