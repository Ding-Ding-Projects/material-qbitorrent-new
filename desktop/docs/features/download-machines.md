# Download machines
<!-- group: Downloads -->

The **Download machines** tab runs each torrent inside its own Ubuntu or Windows 11 machine, or inside one shared machine that you keep. Only finished files are copied into your download folder, so nothing a torrent does can reach the rest of your computer while it runs.

## Supported hosts

Machines can run on Multipass, VirtualBox, VMware, Hyper-V or Windows Sandbox. If a needed tool is missing, the app installs it with winget on Windows or Homebrew on a Mac.

## System images

Images are downloaded once, checked and cached.

- The Ubuntu cloud image is verified against `SHA256SUMS`. An interrupted download can resume.
- Vagrant boxes are added ahead of time.
- Progress shows bytes, speed, time left, elapsed time and the current step.

## NordVPN inside a machine

A machine can hold its own VPN connection, and its torrents wait until the VPN is connected.

- **Ubuntu machines** sign in with your access token, or through your browser. Press *Sign in with NordVPN*. The `nordvpn://login` Continue link comes back to the app by itself, or you can paste it.
- **Windows machines** get their OpenVPN service credentials from the access token automatically.

The token is never shown again or written to the log. See [NordVPN and the kill switch](nordvpn-kill-switch.md) for the web app version.

## Changing the VPN server

The automation settings can change the server after a set amount of data or time, optionally staying in the same country. See [automation](automation.md).

## If something fails

Each step reports its own state. A failed step shows the reason beside it, with a way to retry. Closing the app while a machine is being set up or copying files asks before it quits ([start-up and fail safes](start-up-and-fail-safes.md)).
