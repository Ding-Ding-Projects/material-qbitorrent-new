// Gives empty states from other modules a next action: the notification centre and the machines page.
export function decorateEmptyStates({ $, go, clearNotifySearch }) {
  const addActs = (host, buttons) => {
    if (host.querySelector('.acts')) return;
    const d = document.createElement('div'); d.className = 'acts'; d.innerHTML = buttons; host.appendChild(d);
  };
  const run = () => {
    const dl = $('#drawer-list');
    if (dl) {
      const p = dl.querySelector(':scope > p'); // the only child when the list is empty
      if (p && !p.dataset.acts) {
        p.dataset.acts = '1';
        const searching = /No notification matches/.test(p.textContent);
        const box = document.createElement('div'); box.className = 'acts'; box.style.marginTop = '10px';
        box.innerHTML = searching ? '<button class="btn" type="button" data-d="clear">Clear the search</button>' : '<button class="btn" type="button" data-d="settings">Notification settings</button><button class="btn" type="button" data-d="transfers">Go to Transfers</button>';
        p.after(box);
      }
    }
    const m = $('#machines');
    const e = m?.querySelector('.empty > div');
    if (e) addActs(e, '<button class="btn primary" type="button" data-d="mc-new">Create a download machine now</button><button class="btn" type="button" data-d="mc-settings">Download machine settings</button>');
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-d]'); if (!b) return;
    const a = b.dataset.d;
    if (a === 'clear') clearNotifySearch();
    else if (a === 'settings') go('settings:downloads:Notifications');
    else if (a === 'transfers') go('transfers');
    else if (a === 'mc-new') $('#mc-new')?.click();
    else if (a === 'mc-settings') go('settings:machines');
  });
  const mo = new MutationObserver(run);
  mo.observe(document.body, { childList: true, subtree: true });
  run();
}
