// Ollama over its local HTTP API. Only loopback is contacted.
export const OLLAMA_BASE = 'http://127.0.0.1:11434';
export const OLLAMA_DOWNLOAD = 'https://ollama.com/download';
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._\-/:]{0,127}$/;

export function validModelName(n) { return typeof n === 'string' && NAME_RE.test(n); }

export function createOllama({ base = OLLAMA_BASE, fetchImpl = fetch, send = () => {} } = {}) {
  const j = async (p, init = {}, ms = 8000) => {
    const res = await fetchImpl(base + p, { ...init, signal: AbortSignal.timeout(ms) });
    if (!res.ok) { let msg = `Ollama answered ${res.status}`; try { const b = await res.json(); if (b?.error) msg = b.error; } catch { /* no body */ } throw new Error(msg); }
    return res.json();
  };
  const post = (p, body, ms) => j(p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, ms);
  return {
    async status() {
      try { const v = await j('/api/version', {}, 2000); return { ok: true, running: true, version: v.version || '' }; }
      catch { return { ok: true, running: false }; }
    },
    async list() { const r = await j('/api/tags'); return { ok: true, models: (r.models || []).map((m) => ({ name: m.name, size: m.size || 0, modified: m.modified_at || '', family: m.details?.family || '', params: m.details?.parameter_size || '', quant: m.details?.quantization_level || '' })) }; },
    async ps() { const r = await j('/api/ps'); return { ok: true, models: (r.models || []).map((m) => ({ name: m.name, size: m.size || 0, vram: m.size_vram || 0, expires: m.expires_at || '' })) }; },
    async pull(name) {
      if (!validModelName(name)) return { ok: false, error: 'That is not a valid model name.' };
      const res = await fetchImpl(`${base}/api/pull`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: name, stream: true }) });
      if (!res.ok || !res.body) return { ok: false, error: `Ollama answered ${res.status}` };
      const dec = new TextDecoder(); let buf = ''; let failure = '';
      const handle = (line) => {
        if (!line.trim()) return;
        let o; try { o = JSON.parse(line); } catch { return; }
        if (o.error) failure = o.error;
        const percent = o.total ? Math.min(100, Math.round((o.completed || 0) / o.total * 100)) : null;
        send('engine:event', { type: 'ollama-pull', name, status: o.error ? 'error' : o.status || '', total: o.total || 0, completed: o.completed || 0, percent, done: o.status === 'success', error: o.error || '' });
      };
      for await (const chunk of res.body) { buf += dec.decode(chunk, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { handle(buf.slice(0, i)); buf = buf.slice(i + 1); } }
      handle(buf);
      return failure ? { ok: false, error: failure } : { ok: true };
    },
    async remove(name) {
      if (!validModelName(name)) return { ok: false, error: 'That is not a valid model name.' };
      const res = await fetchImpl(`${base}/api/delete`, { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: name }), signal: AbortSignal.timeout(8000) });
      return res.ok ? { ok: true } : { ok: false, error: `Ollama answered ${res.status}` };
    },
    async chat(model, messages) {
      if (!validModelName(model)) return { ok: false, error: 'Pick a model first.' };
      const msgs = (Array.isArray(messages) ? messages : []).slice(-40).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content ?? '').slice(0, 8000) }));
      const r = await post('/api/chat', { model, messages: msgs, stream: false }, 300000);
      return { ok: true, reply: r.message?.content || '' };
    },
  };
}

export function ollamaHandlers() {
  const o = (ctx) => createOllama({ send: ctx.send });
  return {
    status: async (_a, ctx) => o(ctx).status(),
    list: async (_a, ctx) => o(ctx).list().catch((e) => ({ ok: false, error: e.message })),
    ps: async (_a, ctx) => o(ctx).ps().catch((e) => ({ ok: false, error: e.message })),
    pull: async (a, ctx) => o(ctx).pull(a?.name).catch((e) => ({ ok: false, error: e.message })),
    remove: async (a, ctx) => o(ctx).remove(a?.name).catch((e) => ({ ok: false, error: e.message })),
    chat: async (a, ctx) => o(ctx).chat(a?.model, a?.messages).catch((e) => ({ ok: false, error: e.message })),
    openDownload: async (_a, ctx) => { await ctx.shell.openExternal(OLLAMA_DOWNLOAD); return { ok: true }; },
  };
}
