// [data-copy] buttons copy their text; [data-copy-from] buttons copy what download.js put into [data-sha].
// The label says "Copied" for 1.8 s and a status line announces it. Works without the module scripts.
(function () {
  function announce(text) { var l = document.getElementById('site-live'); if (l) { l.textContent = ''; setTimeout(function () { l.textContent = text; }, 30); } }
  function done(btn, ok) {
    var span = btn.querySelector('span') || btn;
    if (!btn.dataset.label) btn.dataset.label = span.textContent;
    span.textContent = ok ? 'Copied' : 'Copy failed';
    announce(ok ? 'Copied to the clipboard.' : 'The clipboard is not available. Select the text and copy it by hand.');
    clearTimeout(btn._t); btn._t = setTimeout(function () { span.textContent = btn.dataset.label; }, 1800);
    if (ok) document.dispatchEvent(new CustomEvent('mqb:copied', { detail: { what: btn.getAttribute('aria-label') || btn.dataset.label } }));
  }
  function copy(text, btn) {
    if (!text) return;
    var p = navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(text) : Promise.reject(new Error('no clipboard'));
    p.then(function () { done(btn, true); }, function () { done(btn, false); });
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-copy], [data-copy-from]');
    if (!b || b.disabled) return;
    e.preventDefault();
    if (b.hasAttribute('data-copy')) return copy(b.getAttribute('data-copy'), b);
    var src = document.querySelector('[data-sha="' + b.getAttribute('data-copy-from') + '"]');
    copy(src && src.dataset.value, b);
  });
})();
