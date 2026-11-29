// Updates part of the page to match new markup, changing only what differs. Rewriting a
// whole section replaces every element, which replays its entrance animation (the screen
// flashes when that happens often) and throws away what the user was typing or had open.
//
// Elements marked data-keep are filled by other code and are left as they are.
export function morph(target, html) {
  const next = target.cloneNode(false);
  next.innerHTML = html;
  children(target, next);
}

const keyOf = (n) => (n.nodeType === 1 ? n.getAttribute('data-key') || n.id || '' : '');
const same = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName && keyOf(a) === keyOf(b);

function children(from, to) {
  const wanted = [...to.childNodes];
  wanted.forEach((node, i) => {
    let here = from.childNodes[i];
    if (!here || !same(here, node)) {
      // The same element may only have moved, for example when one before it went away.
      const later = keyOf(node) ? [...from.childNodes].slice(i + 1).find((n) => same(n, node)) : null;
      if (!later) { from.insertBefore(node, here || null); return; }
      from.insertBefore(later, here);
      here = later;
    }
    patch(here, node);
  });
  while (from.childNodes.length > wanted.length) from.lastChild.remove();
}

function patch(here, node) {
  if (here.nodeType !== 1) { if (here.nodeValue !== node.nodeValue) here.nodeValue = node.nodeValue; return; }
  const open = here.nodeName === 'DETAILS'; // the user decides what stays open
  for (const { name } of [...here.attributes]) if (!node.hasAttribute(name) && !(open && name === 'open')) here.removeAttribute(name);
  for (const { name, value } of [...node.attributes]) {
    if (open && name === 'open') continue;
    if (here.getAttribute(name) !== value) here.setAttribute(name, value);
  }
  if (here.hasAttribute('data-keep') || here.nodeName === 'TEXTAREA') return;
  children(here, node);
  // A list follows the markup unless the user is using it.
  if (here.nodeName === 'SELECT' && here !== document.activeElement) {
    const chosen = [...here.options].find((o) => o.hasAttribute('selected'));
    if (chosen) here.value = chosen.value;
  }
}

/** Runs fn soon, at most once per `gap` milliseconds however often it is asked, and never twice at once. */
export function throttled(fn, gap = 700) {
  let timer = null;
  let running = false;
  let again = false;
  let last = 0;
  const run = async () => {
    timer = null;
    running = true;
    last = Date.now();
    try { await fn(); } finally {
      running = false;
      if (again) { again = false; ask(); }
    }
  };
  function ask() {
    if (running) { again = true; return; }
    if (!timer) timer = setTimeout(run, Math.max(0, last + gap - Date.now()));
  }
  return ask;
}
