# NordVPN and the kill switch
<!-- group: Privacy -->

The hosted web app can run behind NordVPN so that all torrent traffic uses the tunnel. Start it with `host.bat --vpn`, or with `docker compose -f compose.vpn.yaml up -d`. The web app shares the network of a NordVPN container.

## Set up in Settings > VPN

- **Sign-in.** Sign in through the browser (open the NordVPN page, then paste the Continue link) or with an access token. The token is never shown again or logged.
- **Server choice.** Country, city and server group (P2P by default), the technology (NordLynx or OpenVPN) and the protocol.
- **Other options.** Threat Protection Lite, obfuscation, post-quantum, virtual locations, LAN discovery, Meshnet, firewall, routing, IPv6, custom DNS, allow-listed subnets and ports, and a reset to defaults.

## Two kill switches

| Switch | What it does |
| --- | --- |
| NordVPN kill switch | On by default. Blocks traffic outside the tunnel at the network level. |
| App kill switch | Pauses every torrent while the VPN is down and resumes them afterwards. |

Your local network (private address ranges) is allow-listed, so the web interface and FTP stay reachable while the kill switch holds.

## Automatic server changes

In the automation settings, the VPN can change server after a set number of gigabytes or minutes, optionally in the same country. You can also change server by hand once. See [automation](automation.md).

## Smart speed rules

A smart speed rule can apply when the VPN is on or off, for example to keep traffic very low while the VPN is disconnected. See [smart speed limits](smart-speed-limits.md).

For a VPN inside a download machine, see [download machines](download-machines.md).
