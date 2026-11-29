# Material qBittorrent: desktop app, web app and VPN

## Desktop app

```bat
build.bat --run          :: build and launch (Windows)
build-installer.bat      :: Squirrel installer + portable .exe
```

On Linux or macOS: `cd desktop && npm ci && node scripts/vendor-fonts.mjs && npm start`.

- **Engines:** the built-in engine (WebTorrent: DHT, trackers, web seeds and magnet links) works out of the box. **Connect to qBittorrent** drives any qBittorrent or `qbittorrent-nox` through its Web API, including one built from this repository's C++ sources. You choose the engine in Settings > Engine.
- **Magnet links:** the app registers as the `magnet:` handler, so clicking a magnet link in a browser opens it here. If the app is already running, the link goes to the open window, which plays the "Magnet caught" animation and opens the prefilled Add sheet. You can turn this off in Settings > Magnet links.
- **Keyboard:**
  - `Ctrl+Shift+F` command palette
  - `Ctrl+N` add
  - `Ctrl+V` paste a magnet link
  - `Ctrl+P` / `Ctrl+R` pause / resume
  - `Del` remove (asks first; deleting files needs a second, deliberate tick)
  - `Ctrl+1/2/3` tabs
  - `Alt+R` regex search
- **Motion:** the Motion setting follows the system's reduced-motion preference by default. Choose Off to still every animation.

## Docker web app with FTP harvest

`host.bat` checks Docker, pulls the image, starts it, waits for health and prints the LAN links. It runs in the background with `--detached`, or shows live logs with `--logs`.

On any OS: `docker compose up -d`.

- Web UI: `http://<LAN IP>:8080/`. On the first visit you create the owner account.
- FTP: `ftp://<LAN IP>:2121/`. It uses the owner account, is read-only by default and uses passive ports 30000-30009. Its address is detected from the address you opened the web UI with, and you can change it in Settings > FTP harvest.
- Data lives in the `mqb-data` volume. Downloads go to `./downloads`.

## NordVPN with kill switch

`host.bat --vpn`, or `docker compose -f compose.vpn.yaml up -d`.

The web app shares the network of a NordVPN container, so all torrent traffic uses the tunnel. Everything is set up in **Settings > VPN**:

- **Sign-in:** sign in through the browser (open the NordVPN page, then paste the Continue link), or with an access token. The token is never shown again or logged.
- **Server choice:** country, city and server group (P2P by default), technology (NordLynx / OpenVPN) and protocol.
- **Kill switches:** **NordVPN kill switch** (on by default) and **App kill switch** (pauses every torrent while the VPN is down and resumes them afterwards).
- **Other options:** Threat Protection Lite, obfuscation, post-quantum, virtual locations, LAN discovery, Meshnet, firewall, routing, IPv6, custom DNS, allow-listed subnets and ports, and reset to defaults.

Your LAN (private ranges) is allow-listed, so the web UI and FTP stay reachable while the kill switch holds.

## Appliance image

`appliance/build-appliance.sh <web image> <vpn image>` builds a Debian 12 image (`.qcow2` and `.img.gz`). It loads the bundled container images, starts the NordVPN variant and shows the web and FTP addresses on the console.

## Deployer

`deployer/` is a desktop app that deploys the web app (optionally behind NordVPN) to this PC or to `user@host` over SSH. It pulls the published image. If the pull fails, it uses images already on the host, and otherwise it builds from its bundled source. It checks the bundle's checksum first and gives back the working web and FTP links.

## Tests

`cd desktop && npm test` runs the magnet parser tests. The CI workflow (`.github/workflows/material_desktop.yaml`) also builds the images, runs a Compose smoke test (pull, start, health and an FTP download), builds the desktop app, deployer and appliance, and publishes a pre-release.

## Download machines (flagship)

The **Download machines** tab runs each torrent inside its own Ubuntu or Windows 11 machine, or inside one shared machine you keep. Machines can run on Multipass, VirtualBox, VMware, Hyper-V or Windows Sandbox. Only finished files are copied into your download folder.

- **Automatic:** missing tools are installed with winget (Windows) or Homebrew (Mac).
- **System images:** images are downloaded once, checked and cached.
  - The Ubuntu cloud image is verified against `SHA256SUMS` and can resume an interrupted download.
  - Vagrant boxes are added ahead of time.
  - Progress shows bytes, speed, time left, elapsed time and the current step.
- **Install from an ISO (VirtualBox):** the app downloads the Ubuntu server installer by itself, or takes your own Ubuntu, Debian, Windows 10 or Windows 11 ISO, and installs the machine from it with no questions. See [download machines](docs/features/download-machines.md).
- **NordVPN inside a machine:** torrents wait until the VPN is connected.
  - Ubuntu machines sign in with your access token, or through your browser: press *Sign in with NordVPN*, and the `nordvpn://login` Continue link comes back to the app by itself, or you can paste it.
  - Windows machines get their OpenVPN service credentials from the access token automatically.

## Download part now, finish later

Every torrent can have a **download goal**: a percentage (for example 50%) or a size (for example 10 GB). When the torrent reaches it, it pauses and keeps everything it has downloaded. Press **Resume** to finish the rest. You can set the goal in the Add dialog or in the details panel. Settings › Automation has a default goal for new torrents.
