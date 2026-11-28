# Material qBittorrent roadmap

## Done on the first feature branch
- [x] Desktop app shell: single instance, `magnet:` protocol handler, `.torrent` file association, frameless Material Expressive window
- [x] Built-in engine (WebTorrent) and qBittorrent Web API engine
- [x] Magnet parser (v1 hex/base32, v2, trackers, web seeds, peers) with tests
- [x] New interface: transfers, details, activity charts, settings, command palette, context menus, notifications, onboarding, drag and drop, motion with a full reduced-motion path
- [x] Hosted web app: owner account (first account wins), sessions, rate limit, encrypted secrets
- [x] FTP harvest (read-only by default, owner sign-in, GUI-editable address)
- [x] Docker image, `compose.yaml`, `host.bat` (detached and live-log modes)
- [x] NordVPN sidecar, kill switch, app kill switch, GUI sign-in and full GUI configuration
- [x] Appliance image build script
- [x] One-click deployer with the source bundled inside and checksum-verified
- [x] Design canvas (`design/`)
- [x] CI: tests, images, Compose smoke test, desktop app, deployer, appliance and a normal release on every push (written; the first full run on GitHub is not yet confirmed)
- [x] Share links (Cloudflare Quick Tunnel or a disposable Docker server), smart speed limits, download goals
- [x] Tools, personal, safety and system pages (Base64, converter, type generator, colour picker, authenticator, version history, recovery desk, Ollama, Minecraft, virtual disks, add-ons, updates)
- [x] Start-up modes and quit fail safes
- [x] Docs site with eight feature articles and a download button that finds the latest release

## Not verified yet
- [ ] Windows installer, portable .exe and macOS build: built only by CI; this has not been run on Windows
- [ ] Real torrent downloads: the build sandbox had no peer-to-peer network. A magnet resolves to a torrent entry, but metadata and data were not downloaded here.
- [ ] NordVPN against the real service: the GUI and control agent were exercised with a stand-in for the NordVPN CLI
- [ ] Appliance image boot: built only by CI, not yet booted
- [ ] Rendered review of the design canvas boards
- [ ] The new release workflow has not run on GitHub yet, and `build.bat`, `build-installer.bat` and `scripts/build.sh` have not been run on a clean machine
- [ ] The newer feature pages have unit tests for their logic but have not been driven through the built app

## Next
- [ ] Per-file priorities, RSS, search plugins, scheduler, IP filter (qBittorrent parity)
- [ ] macOS signing and notarisation
- [ ] Remote engine mode for the desktop app pointing at the hosted server
