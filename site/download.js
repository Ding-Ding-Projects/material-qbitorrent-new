// Finds the latest published release through the GitHub API and points the download buttons at its real files.
// Without JavaScript, or if the lookup fails, every button keeps its link to the releases page.
(function () {
  var REPO = 'Ding-Ding-Projects/material-qbitorrent-new';
  var TAG = /^material-v(\d+\.\d+\.\d+)-(.+)-r(\d+)$/; // material-v<version>-<code name>-r<run number>
  var ua = navigator.userAgent || '';
  var platform = /Windows/i.test(ua) ? 'Windows' : /Mac/i.test(ua) ? 'macOS' : /Android|iPhone|iPad/i.test(ua) ? 'your device' : /Linux|X11/i.test(ua) ? 'Linux' : 'your computer';
  var notDeployer = function (n) { return !/deployer/i.test(n); };
  var KINDS = {
    'windows-installer': function (n) { return /setup.*\.exe$/i.test(n) && notDeployer(n); },
    'windows-portable': function (n) { return /\.exe$/i.test(n) && !/setup/i.test(n) && notDeployer(n); },
    'linux': function (n) { return /\.AppImage$/i.test(n) && notDeployer(n); },
    'linux-deb': function (n) { return /\.deb$/i.test(n); },
    'appliance': function (n) { return /\.(qcow2|img\.gz)$/i.test(n); },
    'deployer': function (n) { return /deployer/i.test(n) && /\.(exe|AppImage)$/i.test(n); }
  };
  function find(assets, kind) {
    var test = KINDS[kind];
    for (var i = 0; i < assets.length; i++) if (test(assets[i].name)) return assets[i];
    return null;
  }
  function say(text) {
    var nodes = document.querySelectorAll('[data-release-line]');
    for (var i = 0; i < nodes.length; i++) nodes[i].textContent = text;
  }
  say('Looking up the latest release for ' + platform + '…');
  fetch('https://api.github.com/repos/' + REPO + '/releases/latest', { headers: { Accept: 'application/vnd.github+json' } })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function (rel) {
      var m = TAG.exec(rel.tag_name || '');
      var version = m ? m[1] : (rel.tag_name || 'unknown');
      var name = m ? m[2].replace(/-/g, ' ') : '';
      var assets = rel.assets || [];
      if (!assets.length) throw new Error('release has no files');
      var buttons = document.querySelectorAll('[data-asset]');
      var found = 0;
      for (var i = 0; i < buttons.length; i++) {
        var b = buttons[i], kind = b.getAttribute('data-asset');
        if (kind === 'auto') kind = platform === 'Windows' ? 'windows-installer' : platform === 'Linux' ? 'linux' : '';
        var a = kind ? find(assets, kind) : null;
        if (!a) continue;
        b.href = a.browser_download_url;
        var small = b.querySelector('small');
        if (small) small.textContent = a.name + ' · ' + (a.size / 1048576).toFixed(0) + ' MB';
        found++;
      }
      var when = rel.published_at ? new Date(rel.published_at).toISOString().slice(0, 10) : '';
      say('Latest release: version ' + version + (name ? ' "' + name + '"' : '') + (when ? ', published ' + when : '') + '. Showing downloads for ' + platform + (found ? '.' : '; no matching file was found, so the buttons open the releases page.'));
    })
    .catch(function () {
      say('Could not look up the latest release just now, so the buttons open the releases page.');
    });
})();
