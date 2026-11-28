// Two-key confirmation module: exposes superConfirm and guards deleting downloaded files.
import { superConfirm } from './confirm.js';
import { injectStyles } from './ui.js';

let bypass = false;
let installed = false;

export function installRemoveGuard(doc = document) {
  if (installed) return; installed = true;
  doc.addEventListener('click', async (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('#rm-ok') : null;
    if (!btn || bypass) return;
    const files = doc.getElementById('rm-files');
    if (!files || !files.checked) return;
    e.stopImmediatePropagation(); e.preventDefault();
    const ok = await superConfirm({ title: 'Delete downloaded files?', detail: 'The torrent and its downloaded files will be deleted from disk. This cannot be undone.', phrase: 'delete files' });
    if (!ok) return;
    bypass = true;
    try { btn.click(); } finally { bypass = false; }
  }, true);
}

export default {
  id: 'super-confirmation',
  title: 'Two-key confirmation',
  icon: 'M12 3l8 4v5c0 4.5-3.2 7.6-8 9-4.8-1.4-8-4.5-8-9V7z',
  category: 'safety',
  description: 'Destructive actions need a typed phrase and a held button.',
  async init() { injectStyles(); window.__mqbSuperConfirm = superConfirm; installRemoveGuard(); },
  commands() { return []; },
};
export { superConfirm };
