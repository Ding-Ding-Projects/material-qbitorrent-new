# Hosted web app and FTP
<!-- group: Hosting -->

The same interface can run in a browser, served by a container. This is useful for a home server or a seedbox.

## Start it

- Windows: `host.bat` checks Docker, pulls the image, starts it, waits for health and prints the links. Use `--detached` to run in the background, `--logs` for live logs, and `--vpn` to run behind NordVPN.
- Any system: `docker compose up -d`.

## Web interface

Open `http://<LAN address>:8080/`. On the first visit you create the owner account: **the first account created becomes the owner**. Sign in afterwards with that account. Sessions use a cookie, and all calls are refused without one.

## FTP harvest

FTP serves your finished downloads at `ftp://<LAN address>:2121/`.

- It uses the owner account.
- It is **read-only** by default.
- Passive ports are 30000 to 30009. Open them if you use a firewall.
- The address it shows is detected from the address you used for the web interface. Change it in Settings > FTP harvest if clients connect another way.

## Data

Data lives in the `mqb-data` volume. Downloads go to `./downloads` next to the compose file. Back up the volume to keep your account and settings.

## Environment

| Variable | Meaning |
| --- | --- |
| `MQB_PORT`, `MQB_HOST` | Web port and bind address |
| `MQB_DATA`, `MQB_DOWNLOADS` | Data and download folders |
| `MQB_FTP`, `MQB_FTP_PORT` | Turn FTP off with `0`, or change the port |
| `MQB_PUBLIC_HOST` | Address that FTP tells clients to use |

See [NordVPN and the kill switch](nordvpn-kill-switch.md), [the appliance](appliance.md) and [the deployer](deployer.md).
