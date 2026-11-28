const $ = (s) => document.querySelector(s);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
document.documentElement.classList.toggle('motion', !reduce);

const state = await fetch('api/auth/state').then((r) => r.json());
if (state.signedIn) location.href = './';
const setup = !state.hasOwner;
if (setup) {
  $('#title').textContent = 'Create the owner account';
  $('#lead').textContent = 'This is the first visit. The first account created becomes the owner of this server and signs in to FTP too.';
  $('#go').textContent = 'Create owner account';
  $('#confirm-wrap').hidden = false;
  $('#pass').autocomplete = 'new-password';
}
$('#form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = $('#err');
  err.hidden = true;
  if (setup && $('#pass').value !== $('#pass2').value) {
    err.textContent = 'The two passwords do not match.';
    err.hidden = false;
    return;
  }
  const res = await fetch(setup ? 'api/auth/setup' : 'api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: $('#user').value.trim(), password: $('#pass').value }),
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok) location.href = './';
  else {
    err.textContent = data.error || 'Sign-in failed.';
    err.hidden = false;
    $('#form').animate?.([{ transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], { duration: reduce ? 0 : 300 });
  }
});
