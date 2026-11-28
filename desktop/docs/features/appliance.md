# Appliance image
<!-- group: Hosting -->

The appliance is a ready-to-run machine image of the web app. It is for people who want a dedicated box or virtual machine without installing Docker themselves.

## What it is

`appliance/build-appliance.sh <web image> <vpn image>` builds a Debian 12 image in two forms, `.qcow2` and `.img.gz`. The image loads the bundled container images, starts the NordVPN variant, and shows the web and FTP addresses on the console.

## First start

1. Write the `.img.gz` to a disk, or import the `.qcow2` into your hypervisor.
2. Start it. The console prints the start report and the health report, then the addresses.
3. Open the web address and create the owner account. The first account created becomes the owner.
4. Sign in to NordVPN in Settings > VPN ([NordVPN](nordvpn-kill-switch.md)).

## Plain variant

A plain variant without the VPN sidecar is also tested. If a start problem happens, the console report tells you whether it is the VPN part or the appliance itself.

## Updating

Replace the image with a newer build, keeping the data disk. The data folder holds the account, settings and downloads, as in [the hosted web app](hosted-web-app-and-ftp.md).

## Checks

Each build is booted in a virtual machine in CI. It waits for the health report before the image is published.
