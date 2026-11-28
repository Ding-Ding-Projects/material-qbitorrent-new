# Material qBittorrent roadmap

## Done on `ai/feature/herng-ha-yern-geen`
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
- [x] CI: tests, images, Compose smoke test, desktop app, deployer, appliance, pre-release

## Not verified yet
- [ ] Windows installer, portable .exe and macOS build: built only by CI; this has not been run on Windows
- [ ] Real torrent downloads: the build sandbox had no peer-to-peer network. A magnet resolves to a torrent entry, but metadata and data were not downloaded here.
- [ ] NordVPN against the real service: the GUI and control agent were exercised with a stand-in for the NordVPN CLI
- [ ] Appliance image boot: built only by CI, not yet booted
- [ ] Rendered review of the design canvas boards

## Next
- [ ] Per-file priorities, RSS, search plugins, scheduler, IP filter (qBittorrent parity)
- [ ] macOS signing and notarisation
- [ ] Remote engine mode for the desktop app pointing at the hosted server
