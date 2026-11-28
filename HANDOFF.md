# Handoff: Material qBittorrent desktop, web app, VPN and appliance

Branch: `ai/feature/herng-ha-yern-geen`. Nothing is merged into `main`.

## Layout
- `desktop/`: the Electron app.
  - `src/main` contains the main process and engines.
  - `src/renderer` contains the window.
  - `src/server` contains the hosted server and FTP.
  - `src/shared` holds the magnet parser.
  - `vpn/` holds the NordVPN sidecar.
- `deployer/`: the one-click deployer app.
- `appliance/`: the appliance image build.
- `design/`: the design canvas and its handoff.
- `compose.yaml`, `compose.vpn.yaml`, `host.bat`, `build.bat` and `build-installer.bat` are at the repository root.

## Verified in the build sandbox
- Magnet parser unit tests: 6 of 6 pass.
- Desktop app under Xvfb:
  - The first-run screen renders.
  - A magnet link handed in from outside opens the "Magnet caught" arrival and then the live-parsed Add sheet.
  - Screenshots are in `desktop/docs/screenshots/`.
- Hosted server, run in a container built from a stand-in local base image (Docker Hub is not reachable from the sandbox):
  - The health check reports the engine and FTP as up.
  - Owner setup works, and a second owner is refused.
  - Signing in, adding a magnet and listing torrents work.
  - Path traversal attempts return 404.
  - FTP login, listing and download work. An FTP upload and a wrong password are both refused.
- Deployer: deployed to the local Docker using the image already present. Health and the links came back.
- VPN GUI: tested against the real control agent with a stand-in NordVPN CLI. Sign-in, the configuration card and the kill-switch banner render.

## Not verified
- Windows binaries
- Real peer-to-peer downloads
- The real NordVPN service
- Appliance boot
- The CI run itself (check the Actions tab)
