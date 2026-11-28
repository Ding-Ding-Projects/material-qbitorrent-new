// "How download machines work": steps set .s1-.s4 on the diagram and aria-pressed on the step buttons.
// Play walks through the steps every 2.2 s (one jump per press when motion is off). While the section is in view
// and nobody has picked a step, the story advances by itself (motion on only).
(function () {
  var root = document.querySelector('[data-story]');
  if (!root) return;
  var stage = root.querySelector('.stage');
  var caps = JSON.parse(stage.getAttribute('data-caps'));
  var steps = root.querySelectorAll('[data-step]');
  var play = root.querySelector('[data-story-play]');
  var cur = 0, timer = null, touched = false;
  var motion = function () { return document.documentElement.classList.contains('motion'); };
  function show(i) {
    cur = i;
    stage.className = 'stage s' + (i + 1);
    stage.setAttribute('aria-label', 'Diagram, step ' + (i + 1) + ' of 4: ' + caps[i]);
    root.querySelector('[data-step-n]').textContent = String(i + 1);
    root.querySelector('[data-step-cap]').textContent = caps[i];
    steps.forEach(function (b, k) { b.classList.toggle('on', k === i); b.setAttribute('aria-pressed', String(k === i)); });
  }
  function stop() { clearTimeout(timer); timer = null; if (play) play.querySelector('span').textContent = 'Play the story'; }
  function run(k) { show(k); if (k < 3) timer = setTimeout(function () { run(k + 1); }, 2200); else stop(); }
  steps.forEach(function (b, k) { b.addEventListener('click', function () { touched = true; stop(); show(k); }); });
  if (play) play.addEventListener('click', function () {
    touched = true;
    if (!motion()) { stop(); show((cur + 1) % 4); return; }
    stop(); play.querySelector('span').textContent = 'Playing'; run(0);
  });
  if ('IntersectionObserver' in window) {
    var auto = null;
    new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        clearInterval(auto);
        if (e.isIntersecting && motion()) auto = setInterval(function () { if (!touched && !timer) show((cur + 1) % 4); }, 3200);
      });
    }, { threshold: 0.4 }).observe(stage);
  }
})();
