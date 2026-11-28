# Material qBittorrent

A modern take on qBittorrent with a Material Expressive interface.

**Flagship: download machines.** Every torrent can run inside its own throwaway Ubuntu or Windows 11 machine, or share one machine you keep. Machines can run on Multipass, VirtualBox, VMware, Hyper-V or Windows Sandbox. Your computer only ever receives the finished files, which are copied into the download folder you chose. Machines are created fully automatically: the tools they need are installed for you, and NordVPN with its kill switch is optional. Open the **Machines** tab in the desktop app.

It comes in four forms:

| Form | What it is | Get it |
| --- | --- | --- |
| **Desktop app** | Windows / Linux / macOS window with a built-in engine, or connected to a qBittorrent Web API | `build.bat`, `build-installer.bat`, or the release assets |
| **Docker web app** | The same interface in your browser over the LAN, with an **FTP server to harvest finished files** | `host.bat`, or `docker compose up -d` |
| **Behind NordVPN** | The Docker web app with an official NordVPN client, kill switch and full VPN settings in the web UI | `host.bat --vpn`, or `docker compose -f compose.vpn.yaml up -d` |
| **Appliance image** | A bootable image (VM or spare PC) that starts the web app, FTP and NordVPN by itself | release asset, or `appliance/build-appliance.sh` |

A **deployer app** (`deployer/`) deploys the web app in one click to this PC or a remote Docker host. It carries the exact source of the commit it was built from.

Magnet links work everywhere. The desktop app registers as your browser's `magnet:` handler. You can also paste a magnet link or info hash into any form, and the preview shows it as you type. You can drop `.torrent` files on the window.

Nothing needs an env file. Sign-in, FTP and VPN are all set up in the interface. The first account created on a hosted server becomes its owner.

More detail: [desktop/README.md](desktop/README.md) · design canvas: [design/](design/) · plan: [ROADMAP.md](ROADMAP.md)

---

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
