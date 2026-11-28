// Scheduled settings: rules that change appearance settings during a time window and restore them afterwards.
import { DAYS, SETTING_SPECS, desiredPatch, planChanges, toAppearance, describeRule, cleanPatch } from './schedule-core.js';
import { injectStyle } from './ui.js';

// Mirrors what the app does when appearance changes, so a scheduled change shows at once.
function applyLook(a) {
  const root = document.documentElement;
  const theme = a.theme === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : (a.theme || 'dark');
  root.dataset.theme = theme; root.dataset.motion = a.motion || 'system'; root.dataset.density = a.density || 'comfortable';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.classList.toggle('motion', a.motion === 'on' || (a.motion !== 'off' && !reduce));
  root.style.fontSize = `${Math.max(85, Math.min(150, a.textSize ?? 100)) / 100 * 14}px`;
}

async function tick(ctx) {
  const rules = ctx.store.get('rules', []);
  const desired = desiredPatch(rules, new Date());
  const saved = ctx.store.get('saved', {}); const applied = ctx.store.get('applied', {});
  if (!Object.keys(desired).length && !Object.keys(saved).length) return;
  const s = await ctx.api.settings.get();
  const current = {}; for (const k of Object.keys(SETTING_SPECS)) current[k] = s.appearance?.[k.split('.')[1]];
  const plan = planChanges({ desired, saved, applied, current });
  const patch = toAppearance({ ...plan.restore, ...plan.apply });
  if (patch) { const next = await ctx.api.settings.set(patch); applyLook(next.appearance || {}); ctx.rerenderSettings?.(); }
  ctx.store.set('saved', plan.saved); ctx.store.set('applied', plan.applied);
}

export default {
  id: 'scheduled-settings',
  title: 'Scheduled settings',
  icon: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  category: 'system',
  description: 'Change the theme, motion or sounds on a schedule.',
  async init(ctx) {
    const run = () => tick(ctx).catch((e) => console.error('scheduled settings', e));
    setTimeout(run, 2000);
    setInterval(run, 60000);
  },
  async render(host, ctx) {
    injectStyle();
    const { esc } = ctx;
    const draw = () => {
      const rules = ctx.store.get('rules', []);
      host.innerHTML = `<div class="card"><h2>Scheduled settings</h2><p>Rules are checked every minute using this computer's clock and time zone, so daylight-saving changes follow the clock. When a window ends, the earlier values come back. If two rules overlap, the lower one in the list wins.</p>
        ${rules.map((r, i) => `<div class="sys-row"><button class="switch" role="switch" aria-checked="${r.enabled !== false}" data-toggle="${i}" aria-label="Rule ${i + 1} on"></button><span style="flex:1">${esc(r.name || 'Rule')} <span class="sys-muted">${esc(describeRule(r))}</span></span><button class="btn" data-del="${i}">Remove</button></div>`).join('') || '<p class="sys-muted">No rules yet.</p>'}</div>
        <div class="card" style="margin-top:14px"><h2>Add a rule</h2>
          <div class="sys-row"><input class="field" id="sr-name" placeholder="Name, for example Night mode" aria-label="Rule name">
            <label>From <input type="time" class="field" id="sr-from" value="23:00" style="min-width:120px"></label><label>To <input type="time" class="field" id="sr-to" value="07:00" style="min-width:120px"></label>
            <label><input type="checkbox" id="sr-all"> All day</label></div>
          <fieldset class="sys-row"><legend class="sys-muted">Days (none selected means every day)</legend>${DAYS.map((d, i) => `<label><input type="checkbox" data-day="${i}"> ${d.slice(0, 3)}</label>`).join('')}</fieldset>
          <fieldset class="sys-row"><legend class="sys-muted">Settings to change</legend>
            <label>Theme <select class="field" data-set="appearance.theme" style="min-width:120px"><option value="">Leave</option>${SETTING_SPECS['appearance.theme'].values.map((v) => `<option>${v}</option>`).join('')}</select></label>
            <label>Motion <select class="field" data-set="appearance.motion" style="min-width:120px"><option value="">Leave</option>${SETTING_SPECS['appearance.motion'].values.map((v) => `<option>${v}</option>`).join('')}</select></label>
            <label>Density <select class="field" data-set="appearance.density" style="min-width:120px"><option value="">Leave</option>${SETTING_SPECS['appearance.density'].values.map((v) => `<option>${v}</option>`).join('')}</select></label>
            <label>Sounds <select class="field" data-set="appearance.sounds" style="min-width:120px"><option value="">Leave</option><option value="true">On</option><option value="false">Off</option></select></label></fieldset>
          <div class="sys-row"><button class="btn primary" id="sr-add">Add rule</button></div><p class="err-msg" id="sr-err" hidden></p></div>`;
      const q = (s) => host.querySelector(s);
      q('#sr-all').onchange = (e) => { q('#sr-from').disabled = q('#sr-to').disabled = e.target.checked; };
      q('#sr-add').onclick = () => {
        const patch = {};
        host.querySelectorAll('[data-set]').forEach((s) => { if (s.value) patch[s.dataset.set] = s.value === 'true' ? true : s.value === 'false' ? false : s.value; });
        const clean = cleanPatch(patch); const err = q('#sr-err');
        if (!Object.keys(clean).length) { err.hidden = false; err.textContent = 'Pick at least one setting to change.'; return; }
        const all = q('#sr-all').checked;
        const days = [...host.querySelectorAll('[data-day]:checked')].map((c) => +c.dataset.day);
        rules.push({ id: `r${Date.now()}`, name: q('#sr-name').value.trim() || 'Rule', enabled: true, days, from: all ? '' : q('#sr-from').value, to: all ? '' : q('#sr-to').value, patch: clean });
        ctx.store.set('rules', rules); tick(ctx).catch(() => {}); draw();
      };
      host.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => { rules.splice(+b.dataset.del, 1); ctx.store.set('rules', rules); tick(ctx).catch(() => {}); draw(); }));
      host.querySelectorAll('[data-toggle]').forEach((b) => (b.onclick = () => { const r = rules[+b.dataset.toggle]; r.enabled = r.enabled === false; ctx.store.set('rules', rules); tick(ctx).catch(() => {}); draw(); }));
    };
    draw();
  },
  commands(ctx) { return [['Run scheduled settings now', '', () => tick(ctx)]]; },
};
