const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const D = window.deployer;
document.documentElement.classList.toggle('motion', !matchMedia('(prefers-reduced-motion: reduce)').matches);

const STEPS = [['docker', 'Check Docker'], ['source', 'Bundled source'], ['image', 'Image'], ['start', 'Start'], ['health', 'Health and link']];
let target = 'local';
const drawPipe = (states = {}) => {
  $('#pipe').innerHTML = STEPS.map(([id, label]) => `<div class="st ${states[id]?.state || ''}" id="st-${id}"><b>${label}</b><small>${esc(states[id]?.detail || (states[id]?.state === 'active' ? 'Working…' : 'Waiting'))}</small></div>`).join('');
};
const states = {};
drawPipe();

D.source().then((s) => {
  $('#src').innerHTML = s.commit
    ? `Carries the source of commit <span class="mono">${esc(s.commit.slice(0, 12))}</span> · checksum ${s.verified ? '<b style="color:var(--ok)">verified</b>' : '<b style="color:var(--err)">does not match</b>'}`
    : esc(s.error || 'No bundled source.');
});
document.querySelectorAll('.target').forEach((b) => (b.onclick = () => {
  target = b.dataset.t;
  document.querySelectorAll('.target').forEach((x) => x.setAttribute('aria-pressed', x === b));
  $('#ssh-row').hidden = target !== 'ssh';
  $('#go').textContent = target === 'appliance' ? 'Get the appliance image' : 'Deploy';
}));
document.querySelectorAll('[data-w]').forEach((b) => (b.onclick = () => D.window(b.dataset.w)));
D.onStep((s) => { states[s.id] = s; drawPipe(states); });
D.onLog((l) => { const pre = $('#log'); pre.textContent += `\n${l}`; pre.scrollTop = pre.scrollHeight; });

$('#go').onclick = async () => {
  if (target === 'appliance') return D.appliance();
  $('#go').disabled = true;
  $('#log').textContent = 'Starting deployment…';
  $('#result').innerHTML = '';
  for (const k of Object.keys(states)) delete states[k];
  drawPipe();
  const r = await D.deploy({ target, sshHost: $('#ssh').value.trim(), vpn: $('#vpn').checked, preferLocalBuild: $('#local').checked });
  $('#go').disabled = false;
  $('#result').innerHTML = r.ok
    ? `<div class="result ok"><h2>It is running</h2><p>Open the web UI and create the owner account. Harvest files over FTP with the same account.</p>
       <p>Web UI: <a href="#" data-open="${esc(r.web)}">${esc(r.web)}</a></p><p>FTP: <a href="#" data-open="${esc(r.ftp)}">${esc(r.ftp)}</a></p>${r.vpn ? '<p>NordVPN: sign in from Settings &gt; VPN in the web UI. The kill switch is on.</p>' : ''}</div>`
    : `<div class="result bad"><h2>Deployment stopped</h2><p>${esc(r.error || `The "${STEPS.find((s) => s[0] === r.step)?.[1] || r.step}" step failed. The log above has the details.`)}</p><button class="btn" id="retry">Retry</button></div>`;
  document.querySelectorAll('[data-open]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); D.open(a.dataset.open); }));
  $('#retry') && ($('#retry').onclick = () => $('#go').click());
};
