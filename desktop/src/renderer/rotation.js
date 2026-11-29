import { morph } from './morph.js';
// "Change NordVPN server every N GB / N minutes" controls, shared by the
// hosted VPN card and the download machines NordVPN card.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const gb = (n) => `${(n / 1073741824).toFixed(2)} GB`;

export async function renderRotation(host, { api, notify, keys = ['local'], title = 'Change server automatically' }) {
  const r = await api.call('rotation:get');
  let box = document.createElement('div');
  box.className = 'rotation';
  const status = (r.status || []).filter((s) => keys.includes(s.key) || keys.includes('*'));
  box.innerHTML = `
    <div class="setting"><span class="lbl">${esc(title)}</span><p class="help">Gets a new NordVPN server and IP address after a set amount downloaded, after a set time, or both. Torrents pause for a moment while it switches.</p>
      <div class="ctl"><button class="switch" role="switch" id="rot-on" aria-checked="${!!r.enabled}" aria-label="${esc(title)}"></button></div></div>
    <div class="setting"><span class="lbl">Every</span><p class="help">Use 0 to switch off one of the two.</p>
      <div class="ctl"><label class="sr-only" for="rot-gb">Gigabytes</label><input class="field" id="rot-gb" type="number" min="0" step="0.5" value="${r.everyGb}" style="min-width:90px;width:100px"><span>GB</span><label class="sr-only" for="rot-min">Minutes</label><input class="field" id="rot-min" type="number" min="0" step="5" value="${r.everyMinutes}" style="min-width:90px;width:100px"><span>minutes</span></div></div>
    <div class="setting"><span class="lbl">Stay in the same country</span><p class="help">Pick the new server from the country you are connected to.</p>
      <div class="ctl"><button class="switch" role="switch" id="rot-country" aria-checked="${r.sameCountry !== false}" aria-label="Stay in the same country"></button></div></div>
    <div class="setting"><span class="lbl">Now</span><p class="help" id="rot-status">${status.length ? status.map((s) => `${s.key === 'local' ? 'This server' : esc(s.key)}: ${s.busy ? 'switching…' : `${s.nextInBytes != null ? `${gb(s.nextInBytes)} to the next switch` : ''}${s.nextInBytes != null && s.nextInSeconds != null ? ' or ' : ''}${s.nextInSeconds != null ? `${Math.ceil(s.nextInSeconds / 60)} min` : ''}`}`).join(' · ') : r.enabled ? 'Counting starts with the next download.' : 'Off.'}</p>
      <div class="ctl">${keys.filter((k) => k !== '*').map((k) => `<button class="btn" data-rotnow="${esc(k)}">Change server now</button>`).join('')}</div></div>`;
  // A page that redraws itself keeps the controls it already has.
  const shown = host.querySelector(':scope > .rotation');
  if (shown) { morph(shown, box.innerHTML); box = shown; } else host.appendChild(box);
  const save = async (patch) => { const res = await api.call('rotation:set', patch); if (res?.ok === false) notify('bad', 'Not saved', res.error); return res; };
  const sw = (id, key) => { const b = box.querySelector(`#${id}`); b.onclick = async () => { const v = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', v); const res = await save({ [key]: v, everyGb: +box.querySelector('#rot-gb').value, everyMinutes: +box.querySelector('#rot-min').value }); if (res?.ok === false) b.setAttribute('aria-checked', !v); else if (key === 'enabled') notify('ok', v ? 'Server rotation on' : 'Server rotation off', v ? `Every ${box.querySelector('#rot-gb').value} GB${+box.querySelector('#rot-min').value ? ` or ${box.querySelector('#rot-min').value} minutes` : ''}` : ''); }; };
  sw('rot-on', 'enabled');
  sw('rot-country', 'sameCountry');
  box.querySelector('#rot-gb').onchange = (e) => save({ everyGb: +e.target.value });
  box.querySelector('#rot-min').onchange = (e) => save({ everyMinutes: +e.target.value });
  box.querySelectorAll('[data-rotnow]').forEach((b) => (b.onclick = async () => {
    b.disabled = true; b.textContent = 'Switching…';
    const res = await api.call('rotation:now', { key: b.dataset.rotnow });
    notify(res?.ok ? 'ok' : 'bad', res?.ok ? 'New NordVPN server' : 'Could not change server', res?.ok ? `${res.server || ''}${res.ip ? ` · ${res.ip}` : ''}` : res?.error || '', { burst: !!res?.ok });
    b.disabled = false; b.textContent = 'Change server now';
  }));
}
