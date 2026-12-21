[Build](#build-and-run-from-source) · [Features](#features) · [Setup](#setup-in-one-command) · [Verified](#what-is-verified) · [Time saved](#time-saved) · [Maintainers](#for-agents-and-maintainers) · [License](#license)

# Material qBittorrent

A modern take on qBittorrent with a Material Expressive interface. Free and open source (GPL-2.0-or-later), no account needed.

Website and documentation: <https://ding-ding-projects.github.io/material-qbitorrent-new/> · [Releases](https://github.com/Ding-Ding-Projects/material-qbitorrent-new/releases) · [Roadmap](ROADMAP.md) · [Feature completeness](COMPLETENESS.md) · [Code of Conduct](CODE_OF_CONDUCT.md)

**Flagship: download machines.** Every torrent can run inside its own throwaway Ubuntu or Windows 11 machine, or share one machine you keep. Machines can run on Multipass, VirtualBox, VMware, Hyper-V or Windows Sandbox. Your computer only ever receives the finished files, which are copied into the download folder you chose. Machines are created automatically: the tools they need are installed for you, and NordVPN with its kill switch is optional.

## Build and run from source

One command on a fresh machine. If Node.js 22 or newer is missing, a pinned portable copy is downloaded into `.tools` and checked against the checksums published by nodejs.org. Nothing is installed system-wide.

| System | Command |
| --- | --- |
| Windows | `.\build.bat --run` |
| Linux | `./scripts/build.sh --run` |
| macOS | `./scripts/build.sh --run` |

Add `/s`, `--silent` or `SILENT=1` for quiet output with no prompts. `build-installer.bat` builds the Windows installer and portable `.exe` and prints the SHA-256 of each file. `./scripts/build.sh --installer` builds the AppImage and .deb on Linux or the .dmg on macOS and prints their SHA-256 values.

Installers are not code-signed. Windows SmartScreen may warn before you run one. Every release lists the SHA-256 of each file.

## Features

- **Download machines.** One throwaway Ubuntu or Windows 11 machine per torrent, or one shared machine. Only finished files come out.
- **Share links.** Share a finished torrent with a link. The app serves it through a free Cloudflare Quick Tunnel, or through a disposable Docker server made of two labelled containers that are removed when the share ends. Links can expire after 1 hour to 7 days, or after a set number of downloads.
- **NordVPN with a kill switch.** In the hosted web app and inside download machines. One kill switch blocks traffic outside the tunnel, and one pauses every torrent while the VPN is down. The server can change on a schedule.
- **Smart speed limits.** Rules cap speed on a schedule, while a big torrent runs, while a game or app is open, from Home Assistant, or depending on NordVPN. The lowest active cap wins.
- **Download goals.** Stop a torrent at a percentage or a size, keep what you have, and finish later.
- **Tools.** Base64, a file converter (JSON, YAML, CSV, TSV, images), a type generator, a colour picker with contrast checks, VS Code hand-off, local AI models with Ollama, Minecraft servers, virtual disks on Windows, add-ons and scheduled settings.
- **Personal.** English, playful Cantonese or both, friendlier wording, school mode, focus and calm modes, a narrator, and a dim sum surprise.
- **Safety.** Typed-phrase and held-button confirmation for destructive actions, a built-in authenticator with QR pairing, an unlock ladder, element locks (a convenience, not security), version history of settings, and a local recovery desk.
- **Start-up modes.** Start with your computer, normal or minimized to the tray.
- **Quit fail safes.** A warning that lists what a quit would interrupt, a limit on automatic window reloads after crashes, and a prompt when the window stops responding. Downloads keep running through window problems.
- **Everything you expect from a torrent client.** Magnet links everywhere, RSS feeds with rules, search plugins, queueing, share limits, a watched folder, and a command palette on Ctrl+Shift+F.
- **Self-hosting.** The same interface in Docker with an owner account, an FTP server to collect finished files, an appliance image, and a one-click deployer.

It comes in four forms:

| Form | What it is | Get it |
| --- | --- | --- |
| **Desktop app** | Windows / Linux / macOS window with a built-in engine, or connected to a qBittorrent Web API | `build.bat`, `build-installer.bat`, or the release assets |
| **Docker web app** | The same interface in your browser over the LAN, with an **FTP server to harvest finished files** | `host.bat`, or `docker compose up -d` |
| **Behind NordVPN** | The Docker web app with an official NordVPN client, kill switch and full VPN settings in the web UI | `host.bat --vpn`, or `docker compose -f compose.vpn.yaml up -d` |
| **Appliance image** | A bootable image (VM or spare PC) that starts the web app, FTP and NordVPN by itself | release asset, or `appliance/build-appliance.sh` |

A **deployer app** (`deployer/`) deploys the web app in one click to this PC or a remote Docker host. It carries the exact source of the commit it was built from. Nothing needs an env file: sign-in, FTP and VPN are set up in the interface, and the first account created on a hosted server becomes its owner.

More detail: [desktop/README.md](desktop/README.md) · design canvas: [design/](design/)

## What is verified

Honest status, so you know what to trust:

- **Verified in a Linux build sandbox:** the unit tests (`cd desktop && npm test`), the first-run screen and magnet hand-off in the desktop app under a virtual display, the hosted server (owner setup, sign-in, adding a magnet, FTP login and download, path traversal refused), the deployer against local Docker, and the VPN settings against a stand-in for the NordVPN command line.
- **Logic tested, but not driven through the real app:** the Tools, Personal, Safety and System pages, share links, start-up and quit fail safes, and smart speed rules. They have unit tests for their logic only.
- **Not verified:** Windows and macOS binaries and the build scripts on a clean machine, real peer-to-peer downloads, the real NordVPN service, a real Cloudflare Quick Tunnel and Docker share, booting the appliance image, and the new release workflow on GitHub.
- **Not code-signed:** none of the installers are signed.

See [COMPLETENESS.md](COMPLETENESS.md) for the row-by-row list and [HANDOFF.md](HANDOFF.md) for details.

## Setup in one command

```
node scripts/setup.mjs
```

An interactive terminal setup (arrow keys, Enter to accept, Esc to go back) walks through ports, downloads folder, FTP, VPN on or off, NordVPN technology, server group, country, kill switch, LAN subnets and image tags. It explains each value, checks your input, shows a summary and writes `compose.override.yaml`, so you never need an env file. It then offers to run `docker compose up -d`. Use `node scripts/setup.mjs --defaults` for no questions, `--dry-run` to print the file only, and `--help` for all options. To see which tools are missing (Docker, VirtualBox, Vagrant, Multipass, cloudflared), run `node scripts/fetch-deps.mjs --check`; without `--check` it asks before downloading cloudflared and never installs anything silently.

## Time saved

This is an estimate, not a measurement. Method: count the hand-written source lines, assume how many finished, tested lines one person produces per working day, and divide.

- Lines counted with `wc -l`: `desktop/src` code files (`.mjs`, `.js`, `.cjs`, `.html`, `.css`) 14,596; `desktop/test` 2,018; the NordVPN sidecar agent (`desktop/vpn/agent.py`) 625. Total 17,239. Excluded: `node_modules`, fonts, lockfiles, generated files, the upstream qBittorrent C++ tree, the deployer, the appliance scripts, the site and the design canvas.
- Feature count: 132 catalogue rows in COMPLETENESS.md, of which 87 are done or partial in code.
- Rate: 50 to 100 finished lines per person per working day (design, debugging and review included).
- Arithmetic: 17,239 / 100 = about 172 days; 17,239 / 50 = about 345 days. At about 21 working days a month that is roughly 8 to 16 person-months for one developer.

The real figure depends on the developer and on how much is reused, and much of this code is not yet driven on real targets (see What is verified).

## For agents and maintainers

- [CLOSEOUT_PROMPT.md](CLOSEOUT_PROMPT.md): state, verification status, how to build and release, and open decisions.
- [HANDOFF.md](HANDOFF.md): what changed, what is and is not verified.
- [docs/agents/](docs/agents/README.md): sanitized working rules for agents and their hash lock.
- [postman/](postman/README.md): Postman collection for every HTTP route of the hosted web app.

## License

Material qBittorrent is based on qBittorrent and, like it, is licensed under the GNU General Public License, version 2 or (at your option) any later version. The license texts are in [COPYING](COPYING), [COPYING.GPLv2](COPYING.GPLv2) and [COPYING.GPLv3](COPYING.GPLv3). Some qBittorrent components carry their own exceptions, described in COPYING.

<details>
<summary>Upstream qBittorrent README</summary>

# qBittorrent - A BitTorrent client in Qt

[![GitHub Actions CI Status](https://github.com/qbittorrent/qBittorrent/actions/workflows/ci_ubuntu.yaml/badge.svg)](https://github.com/qbittorrent/qBittorrent/actions)

qBittorrent is a [BitTorrent] client programmed in C++ / Qt that uses
[libtorrent] (sometimes called libtorrent-rasterbar) by Arvid Norberg.

It aims to be a good alternative to all other BitTorrent clients
out there. qBittorrent is fast, stable and provides Unicode
support as well as many features.

The free [IP to Country Lite database] by [DB-IP] is used for resolving the countries of peers.
The database is licensed under the [Creative Commons Attribution 4.0 International License].

[BitTorrent]: https://en.wikipedia.org/wiki/BitTorrent
[Creative Commons Attribution 4.0 International License]: https://creativecommons.org/licenses/by/4.0/
[DB-IP]: https://db-ip.com/
[IP to Country Lite database]: https://db-ip.com/db/download/ip-to-country-lite
[libtorrent]: https://libtorrent.org/

## Installation

Refer to the [INSTALL] file.

[INSTALL]: INSTALL

## License

Refer to the [COPYING] file.

[COPYING]: COPYING

## PGP Public Key

Starting from v3.3.4 all source tarballs and binaries are signed. \
The key currently used is 4096R/[5B7CC9A2](https://pgp.mit.edu/pks/lookup?op=get&search=0x6E4A2D025B7CC9A2) with fingerprint `D8F3DA77AAC6741053599C136E4A2D025B7CC9A2`. \
You can also [download it](https://github.com/qbittorrent/qBittorrent/raw/master/5B7CC9A2.asc). \
**PREVIOUSLY** the following key was used to sign the v3.3.4 source tarballs and v3.3.4 Windows installer **only**: 4096R/[520EC6F6](https://pgp.mit.edu/pks/lookup?op=get&search=0xA1ACCAE4520EC6F6) with fingerprint `F4A5FD201B117B1C2AB590E2A1ACCAE4520EC6F6`.

## Misc

For more information please visit:
<https://www.qbittorrent.org>

Check out our wiki at:
<https://wiki.qbittorrent.org>

Use the forum for troubleshooting before reporting bugs:
<https://forum.qbittorrent.org>

Please report any bug (or feature request) to:
<https://bugs.qbittorrent.org>

Official IRC channel:
[#qbittorrent on irc.libera.chat](ircs://irc.libera.chat:6697/qbittorrent)

-----------------------------------------------------

sledgehammer999 \<<sledgehammer999@qbittorrent.org>\>

</details>

## Dim Sum condition

The dim sum code (the dim sum surprise, its switch and the dim sum release code
names) can never be turned off and may not be modified, removed or bypassed
without written permission. See `ADDITIONAL-TERMS.md`.

## Feature conditions

Each feature the software ships is protected by its own condition in `ADDITIONAL-TERMS.md`. No one may modify,
remove, disable or bypass a protected feature without written permission.
