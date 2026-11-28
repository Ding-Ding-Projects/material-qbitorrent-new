// Finds the latest published release through the GitHub API and points the download buttons at its real files.
// Without JavaScript, or if the lookup fails, every button keeps its link to the releases page.
// It also fills in the version, the dim sum code name, file sizes and the SHA-256 of each file (from the
// "Assets and SHA-256" table in the release notes), the footer stamp, and the detected-platform card.
(function () {
  var REPO = 'Ding-Ding-Projects/material-qbitorrent-new';
  var RELEASES = 'https://github.com/' + REPO + '/releases';
  var TAG = /^material-v(\d+\.\d+\.\d+)-(.+)-r(\d+)$/; // material-v<version>-<code name>-r<run number>
  var CACHE = 'mqb.site.release';
  var TTL = 15 * 60 * 1000; // keep one lookup for 15 minutes so moving between pages does not ask GitHub again
  var ua = navigator.userAgent || '';
  var platform = /Windows/i.test(ua) ? 'Windows' : /Android|iPhone|iPad/i.test(ua) ? 'your device' : /Mac/i.test(ua) ? 'macOS' : /Linux|X11/i.test(ua) ? 'Linux' : 'your computer';
  var notDeployer = function (n) { return !/deployer/i.test(n); };
  var KINDS = {
    'windows-installer': function (n) { return /setup.*\.exe$/i.test(n) && notDeployer(n); },
    'windows-portable': function (n) { return /\.exe$/i.test(n) && !/setup/i.test(n) && notDeployer(n); },
    'linux': function (n) { return /\.AppImage$/i.test(n) && notDeployer(n); },
    'linux-deb': function (n) { return /\.deb$/i.test(n); },
    'appliance': function (n) { return /\.(qcow2|img\.gz)$/i.test(n); },
    'deployer': function (n) { return /deployer/i.test(n) && /\.(exe|AppImage)$/i.test(n); }
  };
  var MAIN = platform === 'Windows' ? 'windows-installer' : platform === 'Linux' ? 'linux' : '';
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var set = function (sel, text) { $$(sel).forEach(function (n) { n.textContent = text; }); };
  function find(assets, kind) {
    var test = KINDS[kind];
    for (var i = 0; i < assets.length; i++) if (test && test(assets[i].name)) return assets[i];
    return null;
  }
  function mb(n) { return (n / 1048576).toFixed(0) + ' MB'; }
  function day(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); }
  function state(s) { $$('[data-relcard]').forEach(function (n) { n.setAttribute('data-state', s); }); }

  // Detected platform: works before (and without) the lookup.
  (function detect() {
    $$('.pc[data-platform]').forEach(function (c) {
      var det = c.getAttribute('data-platform') === platform;
      c.classList.toggle('det', det);
      var chip = c.querySelector('.detchip'); if (chip) chip.hidden = !det;
    });
    set('[data-detected-text]', 'Detected: ' + platform);
    var main = document.querySelector('[data-detected-card]');
    if (main) {
      if (MAIN === 'linux') { set('[data-main-title]', 'Linux AppImage'); set('[data-main-sub]', 'Also a .deb for Ubuntu and Debian'); }
      if (!MAIN) {
        set('[data-main-title]', platform === 'macOS' ? 'No macOS build yet' : 'Pick a download');
        set('[data-main-sub]', 'Use the Docker web app or the appliance image, or build from source.');
        $$('[data-main-btn]').forEach(function (b) { b.href = 'download.html'; b.removeAttribute('data-asset'); });
        set('[data-file-name]', 'See all downloads');
        set('[data-sha="auto"]', 'Each file on the downloads page has its own SHA-256.');
      }
    }
    $$('[data-plat-row]').forEach(function (r) { r.hidden = !!MAIN && r.getAttribute('data-plat-row') === MAIN; });
    set('[data-platform-label]', MAIN ? 'Download for ' + platform : 'See all downloads');
    $$('[data-auto-label]').forEach(function (a) { if (!MAIN) { a.href = 'download.html'; a.removeAttribute('data-asset'); } });
  })();

  // The notes end with "| File | Size (bytes) | SHA-256 |" rows (written by .github/workflows/material_desktop.yaml).
  function shaTable(body) {
    var out = {};
    String(body || '').split(/\r?\n/).forEach(function (line) {
      var m = /^\|\s*([^|]+?)\s*\|\s*(\d+)\s*\|\s*([0-9a-f]{64})\s*\|\s*$/i.exec(line);
      if (m) out[m[1]] = { size: +m[2], sha: m[3].toLowerCase() };
    });
    return out;
  }
  function putSha(key, sha) {
    $$('[data-sha="' + key + '"]').forEach(function (n) { n.textContent = sha; n.dataset.value = sha; });
    $$('[data-copy-from="' + key + '"]').forEach(function (b) { b.disabled = false; });
  }
  function hashTable(table) {
    var host = document.querySelector('[data-hash-table]');
    var names = Object.keys(table);
    if (!host || !names.length) return;
    host.innerHTML = '';
    names.forEach(function (n) {
      var row = document.createElement('div'); row.className = 'hashrow'; row.setAttribute('role', 'group'); row.setAttribute('aria-label', n);
      var b = document.createElement('b'); b.textContent = n;
      var c = document.createElement('code'); c.textContent = table[n].sha;
      var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'small'; btn.setAttribute('data-copy', table[n].sha); btn.setAttribute('aria-label', 'Copy SHA-256 of ' + n);
      var s = document.createElement('span'); s.textContent = 'Copy'; btn.appendChild(s);
      row.appendChild(b); row.appendChild(c); row.appendChild(btn); host.appendChild(row);
    });
  }

  function apply(rel) {
    var m = TAG.exec(rel.tag_name || '');
    if (!m) throw new Error('The latest release is not a Material qBittorrent desktop release.');
    var version = m[1], name = m[2].replace(/-/g, ' '), run = m[3];
    var assets = rel.assets || [];
    if (!assets.length) throw new Error('The latest release has no files yet.');
    var table = shaTable(rel.body);
    var found = 0;
    $$('[data-asset]').forEach(function (b) {
      var kind = b.getAttribute('data-asset');
      if (kind === 'auto') kind = MAIN;
      var a = kind ? find(assets, kind) : null;
      if (!a) return;
      b.href = a.browser_download_url;
      var small = b.querySelector('small');
      if (small) small.textContent = a.name + ' · ' + mb(a.size);
      found++;
    });
    Object.keys(KINDS).forEach(function (k) {
      var a = find(assets, k);
      if (!a) return;
      set('[data-file-for="' + k + '"]', a.name + ' · ' + mb(a.size));
      set('[data-btn-for="' + k + '"]', 'Download');
      var t = table[a.name];
      if (t) putSha(k, t.sha);
      if (k === MAIN) { set('[data-file-name]', a.name + ' · ' + mb(a.size)); if (t) putSha('auto', t.sha); }
    });
    hashTable(table);
    var when = day(rel.published_at);
    var title = 'Version ' + version + ' "' + name + '"';
    set('[data-release-name]', title);
    set('[data-release-chip]', title);
    set('[data-release-version]', version);
    set('[data-release-name-quoted]', '"' + name + '"');
    set('[data-release-run]', 'run ' + run);
    set('[data-release-when]', (when ? 'Published ' + when + ' · ' : '') + 'showing downloads for ' + platform);
    set('[data-stamp-text]', 'Updated ' + (when || day(document.querySelector('[data-built]') && document.querySelector('[data-built]').getAttribute('data-built'))) + ' · version ' + version + ' "' + name + '"');
    set('[data-release-text]', 'Latest release: ' + title + ' (run ' + run + ')' + (when ? ', published ' + when : '') + '. Showing downloads for ' + platform + (found ? '.' : '; no matching file was found, so the buttons open the releases page.'));
    state('found');
    var detail = { version: version, name: name, run: run, tag: rel.tag_name, published: rel.published_at || '' };
    if (window.mqbRelease) window.mqbRelease.last = detail;
    document.dispatchEvent(new CustomEvent('mqb:release', { detail: detail }));
  }
  function fail(err) {
    var why = err && /not a Material|no files/.test(err.message) ? err.message + ' ' : 'Could not look up the latest release just now. ';
    set('[data-release-text]', why + 'The buttons open the releases page.');
    set('[data-release-fail]', why + 'The buttons open the releases page.');
    state('failed');
  }
  function lookup(fresh) {
    state('looking');
    set('[data-release-text]', 'Looking up the latest release for ' + platform + '…');
    var cached = null;
    try { cached = JSON.parse(localStorage.getItem(CACHE) || 'null'); } catch (e) { cached = null; }
    if (!fresh && cached && cached.rel && Date.now() - cached.at < TTL) {
      try { apply(cached.rel); } catch (e) { fail(e); }
      return;
    }
    fetch('https://api.github.com/repos/' + REPO + '/releases/latest', { headers: { Accept: 'application/vnd.github+json' } })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (rel) {
        var keep = { tag_name: rel.tag_name, published_at: rel.published_at, body: rel.body, html_url: rel.html_url, assets: (rel.assets || []).map(function (a) { return { name: a.name, size: a.size, browser_download_url: a.browser_download_url }; }) };
        try { localStorage.setItem(CACHE, JSON.stringify({ at: Date.now(), rel: keep })); } catch (e) { /* storage off */ }
        apply(keep);
      })
      .catch(fail);
  }
  document.addEventListener('click', function (e) { if (e.target.closest('[data-release-retry]')) lookup(true); });
  window.mqbRelease = { platform: platform, retry: function () { lookup(true); }, releases: RELEASES };
  lookup(false);
})();
