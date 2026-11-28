# Browser demo

The docs site has a "Try the demo" button. It opens the real Material qBittorrent window in the browser, with a simulated back end. Visitors can click through every page and feature without installing anything. Nothing is downloaded or uploaded.

## How it works

The desktop window (`desktop/src/renderer/`) talks to its back end only through `window.mqb`, which the desktop app's preload script (`desktop/src/main/preload.cjs`) provides. The demo loads the same window code unchanged, but first installs a simulated `window.mqb` from `demo-bridge.js`. Because `window.mqb` exists, `bridge.js` in the window uses it instead of the HTTP bridge of the hosted web app.

| File | Purpose |
| --- | --- |
| `demo-bridge.js` | The simulated `window.mqb`: every method and event in `preload.cjs`, plus the demo banner. |
| `demo-data.js` | Sample torrents, RSS feeds, search results, Ollama models and other sample content. All names are made up. |
| `app/` | Generated. A copy of `desktop/src/renderer/` with the banner and the two scripts added to `index.html`. |
| `shared/` | Generated. A copy of `desktop/src/shared/`, because `app.js` imports `../shared/magnet.js`. |
| `changelog.json`, `docs.json` | Generated. The changelog and the bundled feature articles, which the desktop app reads in its main process. |

`site/_layout.py` builds the generated files (`build_demo()`). The generated files are listed in `.gitignore`. The Pages workflow runs `_layout.py`, so the published demo always uses the current window code.

## What is simulated

- **Torrents.** Eight sample torrents in different states. A tick every second moves progress, speeds, peers and ratios and sends the same engine events as the desktop app. Adding a magnet link, a .torrent file or a link fetches "metadata" and then downloads. Pause, resume, remove, recheck, reannounce, sequential download, file priorities, categories, tags, per-torrent limits, download goals and .torrent export work on the simulated state.
- **Automation.** Every channel of `desktop/src/core/automation.mjs`: seeding on or off, goals, the download queue, share limits, alternative speed limits and their schedule, smart speed limits (the lowest cap wins), a simulated Home Assistant connection, RSS feeds and rules, search with sample results, NordVPN server rotation and the log.
- **Download machines.** The setup steps of `desktop/src/main/vm.mjs` with realistic timings, the system image cache with download progress and checks, NordVPN sign-in (no real sign-in happens), copying finished files out, and disposable machines that delete themselves.
- **Share links.** Both modes with their setup steps. Links point to `demo-only.example`, which does not exist.
- **Tools.** The authenticator computes real TOTP codes in the browser with WebCrypto from a sample secret. QR pairing, the support desk, Ollama (sample models, a simulated download and canned chat replies), virtual disks, a Minecraft server with a live console, updates (a simulated newer version and download) and the two sample extensions also work.

Things a browser cannot do, such as opening a folder or a window, show a short note in the banner instead.

## State

Demo changes are saved in `localStorage` under `mqb.demo.*`. "Reset demo" in the banner clears them, together with the window's own `mqb.*` preferences, and reloads the page.

## Try it locally

```sh
cd site && python3 _layout.py
python3 -m http.server 8000
```

Then open <http://127.0.0.1:8000/demo/app/index.html>.

## When the window changes

If the window starts to use a new `window.mqb` method, a new `mqb.call` channel or a new feature action, add it to `demo-bridge.js`. `build_demo()` stops with an error if the script tag that loads `app.js` or the `<body>` tag in `index.html` changes, so that the demo is never published without its bridge.
