# Download machines
<!-- group: Downloads -->

The **Download machines** tab runs each torrent inside its own Ubuntu or Windows 11 machine, or inside one shared machine that you keep. Only finished files are copied into your download folder, so nothing a torrent does can reach the rest of your computer while it runs.

## Moving a download into a machine

Right-click a download that is on this computer and choose **Move to a download machine…**. Pick a new machine or one you already have. Several selected downloads go to the same machine.

- The download pauses here and starts again from the beginning inside the machine.
- It is removed from this computer only after the machine lists it. What was already downloaded here is kept unless you tick the box to delete it.
- Until then it shows as queued with the reason, for example waiting for the machine or for NordVPN. Press *Resume* to cancel the move and keep it here.
- If the machine fails or is deleted, the download stays here and carries on as before.
- This works with the built-in engine and a connected qBittorrent. Moved downloads stay in the same list.

## Supported hosts

Machines can run on Multipass, VirtualBox, VMware, Hyper-V or Windows Sandbox. If a needed tool is missing, the app installs it with winget on Windows or Homebrew on a Mac. A tool that is already installed is used as it is, even if it was installed while the app was open. If the app still cannot run it, restart your computer and create the machine again.

## Signing in to a machine

Every new machine gets the account `mqb`.

- Save a password for Ubuntu and one for Windows under **Sign-in to your download machines**. They are kept encrypted on this computer and used by new machines. Without one, each machine gets its own random password.
- **Sign-in details** on a machine card shows the user name, the password and, for Ubuntu, the SSH command.
- Ubuntu machines have SSH switched on with password sign-in. With VirtualBox, VMware or Hyper-V the SSH port is reachable from this computer only.
- Ready-made Vagrant images come with a built-in account (`vagrant`, password `vagrant`). New Ubuntu machines switch that password off. New Windows machines keep it, because the app needs it to manage them.
- Machines made earlier keep the sign-in their image came with, and the card shows it.
- Windows Sandbox opens already signed in and has no password.

## System images

Images are downloaded once, checked and cached.

- The Ubuntu cloud image is verified against `SHA256SUMS`. An interrupted download can resume.
- Vagrant boxes are added ahead of time, into the app's own folder (`.mqb-vagrant` in your user folder), so a download that another Vagrant left running cannot lock them. If that folder is held, a spare one is used.
- A box already in Vagrant's usual folder is taken over without downloading it again. Large disk files are shared, so they take no extra space on the same drive.
- Progress shows bytes, speed, time left, elapsed time and the current step.

## Installing from an ISO

With VirtualBox chosen, **Install from** offers a ready-made image or an installer ISO. VirtualBox installs the system from the ISO with no questions, then the app sets up qBittorrent in it.

- The **Ubuntu 24.04 server installer** is in the list from the start. The app downloads it by itself from `releases.ubuntu.com`, checks it against `SHA256SUMS`, and keeps it. It is about 4 GB.
- **Add your own ISO…** takes an Ubuntu, Debian, Windows 10 or Windows 11 installer. You can also drop the `.iso` file on the window. The app keeps its own copy, so the original can be moved or deleted.
- An ISO that VirtualBox cannot install unattended is refused with the reason.
- Each new machine runs a full installation, which takes 10 to 40 minutes. A ready-made image is much faster.
- On some Windows computers VirtualBox runs on top of the Windows hypervisor, where a Linux kernel speed test for RAID 6 can stall a cold start for minutes. Machines installed from an ISO switch that unused driver off.
- Windows ISOs have not been tested with a real installation yet. Machines installed from a Windows ISO cannot change the VPN server while running.

## NordVPN inside a machine

A machine can hold its own VPN connection, and its torrents wait until the VPN is connected.

*How download machines sign in* offers two choices.

- **Access token:** the NordVPN app (Ubuntu) or NordVPN's recommended server (Windows).
- **OpenVPN file and login:** your own `.ovpn` file from your Nord Account (*NordVPN*, *Manual setup*) with your service username and password. Add the file or drop it on the window. It is kept encrypted on this computer. A file that would run programs, or that points to other files, is refused. New Ubuntu and Windows machines connect with it, with a kill switch that blocks other traffic. They stay on the server named in the file.

- **One sign-in for every machine:** save a NordVPN access token once, in *NordVPN details* or on a machine card that waits for sign-in. It is kept encrypted on this computer. New machines sign in with it, and Ubuntu machines that are already waiting use it right away. Create the token in your Nord Account, and choose one that does not expire.
- **Browser sign-in (Ubuntu machines):** press *Sign in with NordVPN*. The `nordvpn://login` Continue link comes back to the app by itself, or you can paste it. This signs in that one machine only.
- **Windows machines** get their OpenVPN service credentials from the access token automatically.

The token is never shown again or written to the log. See [NordVPN and the kill switch](nordvpn-kill-switch.md) for the web app version.

## Changing the VPN server

The automation settings can change the server after a set amount of data or time, optionally staying in the same country. See [automation](automation.md).

## Deleting

*Delete* works at any time, also while a machine is still being set up: the setup is stopped first and the virtual machine is removed.

## If something fails

Each step reports its own state. A failed step shows the reason beside it, with a way to retry. Closing the app while a machine is being set up or copying files asks before it quits ([start-up and fail safes](start-up-and-fail-safes.md)).
