// Article table of contents: aria-current="location" on the section being read, the reading progress bar,
// and the interactive expiry panel in the Share links article (it only explains; nothing is shared).
(function () {
  var toc = document.querySelector('.toc');
  var doc = document.querySelector('article.doc');
  if (toc && doc) {
    var links = toc.querySelectorAll('[data-toc]');
    var bar = toc.querySelector('.prog'), fill = bar && bar.querySelector('span');
    var secs = Array.prototype.map.call(links, function (a) { return document.getElementById(a.getAttribute('data-toc')); }).filter(Boolean);
    function mark(id) { links.forEach(function (a) { if (a.getAttribute('data-toc') === id) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current'); }); }
    function progress() {
      var r = doc.getBoundingClientRect();
      var total = Math.max(1, r.height - innerHeight * 0.6);
      var p = Math.max(0, Math.min(100, Math.round((-r.top + 140) / total * 100)));
      if (fill) fill.style.width = p + '%';
      if (bar) bar.setAttribute('aria-valuenow', String(p));
      var best = null;
      secs.forEach(function (s) { if (!s.hidden && s.getBoundingClientRect().top < 200) best = s; });
      mark(best ? best.id : (secs[0] && secs[0].id));
    }
    addEventListener('scroll', progress, { passive: true });
    addEventListener('resize', progress);
    progress();
  }
  var lim = document.querySelector('[data-limits]');
  if (lim) {
    var names = ['1 hour', '6 hours', '24 hours', '7 days', 'until you stop it'];
    var frac = [0.08, 0.25, 0.5, 0.85, 1];
    var exp = 2, max = 3;
    var arc = lim.querySelector('.arc'), out = lim.querySelector('[data-max-out]'), sum = lim.querySelector('[data-limit-summary]');
    function draw() {
      lim.querySelectorAll('[data-exp]').forEach(function (b) { b.setAttribute('aria-checked', String(+b.getAttribute('data-exp') === exp)); });
      arc.setAttribute('stroke-dashoffset', String(251.3 * (1 - frac[exp])));
      out.textContent = max ? max + (max === 1 ? ' download' : ' downloads') : 'No limit';
      var t = exp === 4 ? 'The link stays until you stop it' : 'The link stops after ' + names[exp];
      sum.textContent = max ? t + (exp === 4 ? ', or after ' : ' or ') + max + (max === 1 ? ' download' : ' downloads') + (exp === 4 ? '.' : ', whichever comes first.') : t + (exp === 4 ? '.' : '. There is no download limit.');
    }
    lim.addEventListener('click', function (e) {
      var b = e.target.closest('[data-exp]');
      if (b) { exp = +b.getAttribute('data-exp'); draw(); return; }
      var m = e.target.closest('[data-max]');
      if (m) { max = Math.max(0, Math.min(99, max + +m.getAttribute('data-max'))); draw(); }
    });
    lim.addEventListener('keydown', function (e) {
      var b = e.target.closest('[data-exp]');
      if (!b || !/Arrow(Left|Right|Up|Down)/.test(e.key)) return;
      e.preventDefault();
      exp = (exp + (/Right|Down/.test(e.key) ? 1 : 4)) % 5; draw();
      lim.querySelector('[data-exp="' + exp + '"]').focus();
    });
    draw();
  }
})();
