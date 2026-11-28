# Handoff: Material qBittorrent desktop, web app, VPN and appliance

Updated: 2026-11-28. Closing notes for the next agent are in [CLOSEOUT_PROMPT.md](CLOSEOUT_PROMPT.md).

## Layout
- `desktop/`: the Electron app.
  - `src/main` contains the main process, engines and feature modules (`features/`: tools, safety, system, docs, personal) and share links (`share/`).
  - `src/renderer` contains the window and the shell: tabs, command palette (Ctrl+Shift+F), onboarding and tour.
  - `src/server` contains the hosted server and FTP.
  - `src/shared` holds the magnet parser.
  - `vpn/` holds the NordVPN sidecar.
- `deployer/`: the one-click deployer app.
- `appliance/`: the appliance image build.
- `design/`: the design canvas and its handoff.
- `site/`: the landing site; published by `.github/workflows/pages.yaml` once Pages is enabled.
- `postman/`: Postman collection and environment for the hosted HTTP routes.
- `docs/agents/`: sanitized agent instruction mirror and its hash lock.
- `scripts/`: `setup.mjs` (interactive setup), `fetch-deps.mjs` (dependency check and cloudflared download), `check-instructions-lock.mjs`, build helpers.
- `compose.yaml`, `compose.vpn.yaml`, `host.bat`, `build.bat` and `build-installer.bat` are at the repository root.

## Current state
- Feature modules: download machines, share links, tools, personal, safety and system groups, smart speed rules, download goals, extension support. `COMPLETENESS.md` tracks every row (35 done, 52 partial, 34 unbuilt, 11 not applicable).
- Share links: a free Cloudflare Quick Tunnel (cloudflared is downloaded and checked against its published SHA-256) or a disposable two-container Docker share, with expiry and download limits.
- Shell: top tab strip with every tab open by default, command palette, onboarding wizard and guided tour.
- Setup: `node scripts/setup.mjs` writes `compose.override.yaml` (no env file). `node scripts/fetch-deps.mjs --check` reports missing tools.
- Release flow: every push to `main` runs `.github/workflows/material_desktop.yaml`, which builds images, installers and the appliance image and publishes a normal release with a unique tag, then reads it back. Releases are not code-signed.
- Appliance boot test: the `appliance-boot` jobs (BIOS and UEFI, with and without VPN) boot the image in QEMU and check `/healthz` and an FTP greeting. They run beside the release. The investigation is in progress and no passing run has been confirmed.

## Verified in the build sandbox
- Unit tests under `desktop/test` (run `cd desktop && npm test`; the count changes, so read the real output).
- Desktop app under Xvfb: the first-run screen renders, and a magnet link handed in from outside opens the arrival and the Add sheet. Screenshots are in `desktop/docs/screenshots/`.
- Hosted server in a container built from a local stand-in base image: health check, owner setup (a second owner is refused), sign-in, adding a magnet, listing, path traversal returns 404, FTP login, listing and download, FTP upload and wrong password refused.
- Deployer deployed to the local Docker using an image already present.
- VPN settings against the real control agent with a stand-in NordVPN command line.
- `scripts/setup.mjs`: default and VPN output parsed as YAML and accepted by `docker compose config`; the menus were driven through a pseudo-terminal once. `scripts/fetch-deps.mjs --check` runs. `scripts/check-instructions-lock.mjs` passes and fails on an edited file. The Postman JSON parses. `desktop/test/repo-scripts.test.js` passes.

## Not verified
- Windows and macOS binaries, and the build scripts on a clean machine
- Real peer-to-peer downloads
- The real NordVPN service
- A real Cloudflare Quick Tunnel and Docker share
- Appliance boot
- The release workflow on GitHub (check the Actions tab)
- The cloudflared download in `scripts/fetch-deps.mjs` (needs network access)
- The setup menus on Windows terminals

## Open decisions
- Enable GitHub Pages (source: GitHub Actions).
- Upload `social-preview.png` by hand in the repository settings.
- Finish the appliance boot test investigation.
- Decide whether `compose.override.yaml` should be git-ignored.
