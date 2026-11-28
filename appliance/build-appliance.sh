#!/usr/bin/env bash
# Builds the Material qBittorrent appliance image: a Debian 12 system that
# boots straight into the web app (with FTP harvest) running in Docker, with
# the NordVPN sidecar ready to switch on from the web UI. The console shows the
# web and FTP addresses after boot.
#
# Needs: Linux, libguestfs-tools (virt-customize), qemu-utils, docker.
# Usage: appliance/build-appliance.sh <web image ref> <vpn image ref> [out dir]
set -euo pipefail
WEB_IMAGE=${1:?web image, e.g. ghcr.io/ding-ding-projects/material-qbittorrent:0.1.0}
VPN_IMAGE=${2:?vpn image, e.g. ghcr.io/ding-ding-projects/material-qbittorrent-nordvpn:0.1.0}
OUT=${3:-dist-appliance}
HERE=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$HERE/.." && pwd)
# The "generic" image has Debian's standard kernel with drivers for real PCs (disks, network cards),
# so the .img.gz also boots from a USB stick or an internal disk; "genericcloud" only has VM drivers.
# It boots with BIOS and UEFI.
BASE_URL=https://cloud.debian.org/images/cloud/bookworm/latest/debian-12-generic-amd64.qcow2
mkdir -p "$OUT"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

echo "==> Base image"
curl -fsSL -o "$WORK/base.qcow2" "$BASE_URL"
curl -fsSL "${BASE_URL%/*}/SHA512SUMS" | grep " debian-12-generic-amd64.qcow2$" | sed "s#debian-12-generic-amd64.qcow2#$WORK/base.qcow2#" | sha512sum -c -
qemu-img resize "$WORK/base.qcow2" 16G

echo "==> Saving container images"
docker pull "$WEB_IMAGE"
docker pull "$VPN_IMAGE"
docker save "$WEB_IMAGE" "$VPN_IMAGE" | gzip > "$WORK/images.tar.gz"

echo "==> Docker packages (fetched on the build host; the image needs no network while customising)"
mkdir -p "$WORK/debs"
docker run --rm -v "$WORK/debs:/out" debian:bookworm-slim bash -euc '
  apt-get update -qq && apt-get install -y -qq ca-certificates curl gnupg >/dev/null
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
  echo "deb [signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian bookworm stable" > /etc/apt/sources.list.d/docker.list
  apt-get update -qq
  apt-get install -y -qq --download-only -o Dir::Cache::archives=/out docker-ce docker-ce-cli containerd.io docker-compose-plugin curl iptables >/dev/null
  rm -rf /out/partial /out/lock'
ls "$WORK/debs" | wc -l

echo "==> Compose files"
mkdir -p "$WORK/mqb"
sed "s#\${MQB_IMAGE:-[^}]*}#$WEB_IMAGE#" "$REPO/compose.yaml" > "$WORK/mqb/compose.yaml"
sed -e "s#\${MQB_IMAGE:-[^}]*}#$WEB_IMAGE#" -e "s#\${MQB_VPN_IMAGE:-[^}]*}#$VPN_IMAGE#" "$REPO/compose.vpn.yaml" > "$WORK/mqb/compose.vpn.yaml"

# apt resolves dependencies of the bundled packages from its archive cache by bare file name, so point
# that cache at the bundle; if apt still refuses, dpkg installs the complete downloaded set in one go.
echo "==> Customising"
virt-customize -a "$WORK/base.qcow2" \
  --no-network \
  --hostname material-qbittorrent \
  --run-command 'growpart /dev/sda 1 || true; resize2fs /dev/sda1 || true' \
  --mkdir /opt/debs \
  --copy-in "$WORK/debs:/opt" \
  --run-command 'cd /opt/debs && export DEBIAN_FRONTEND=noninteractive && { apt-get install -y --no-download -o Dir::Cache::archives=/opt/debs/ /opt/debs/*.deb || dpkg -i /opt/debs/*.deb; } && docker --version && rm -rf /opt/debs' \
  --mkdir /opt/material-qbittorrent/downloads \
  --copy-in "$WORK/mqb/compose.yaml:/opt/material-qbittorrent" \
  --copy-in "$WORK/mqb/compose.vpn.yaml:/opt/material-qbittorrent" \
  --copy-in "$WORK/images.tar.gz:/opt/material-qbittorrent" \
  --copy-in "$HERE/files/material-qbittorrent.service:/etc/systemd/system" \
  --copy-in "$HERE/files/mqb-start:/usr/local/bin" \
  --copy-in "$HERE/files/mqb-banner:/usr/local/bin" \
  --copy-in "$HERE/files/mqb-banner.service:/etc/systemd/system" \
  --copy-in "$HERE/files/mqb-grow:/usr/local/bin" \
  --copy-in "$HERE/files/mqb-grow.service:/etc/systemd/system" \
  --run-command 'chmod +x /usr/local/bin/mqb-start /usr/local/bin/mqb-banner /usr/local/bin/mqb-grow' \
  --run-command 'systemctl enable docker material-qbittorrent mqb-banner mqb-grow' \
  --run-command 'systemctl disable ssh.service ssh.socket 2>/dev/null || true' \
  --copy-in "$HERE/files/80-mqb-dhcp.network:/etc/systemd/network" \
  --run-command 'systemctl enable systemd-networkd systemd-resolved 2>/dev/null || true; touch /etc/cloud/cloud-init.disabled; mkdir -p /etc/systemd/system/systemd-networkd-wait-online.service.d && printf "[Service]\nExecStart=\nExecStart=/lib/systemd/systemd-networkd-wait-online --any --timeout=60\n" > /etc/systemd/system/systemd-networkd-wait-online.service.d/any.conf' \
  --run-command 'echo "Material qBittorrent appliance. Open the address shown on the console in a browser." > /etc/motd' \
  --root-password disabled

echo "==> Exporting"
qemu-img convert -O qcow2 -c "$WORK/base.qcow2" "$OUT/material-qbittorrent-appliance.qcow2"
qemu-img convert -O raw "$WORK/base.qcow2" "$OUT/material-qbittorrent-appliance.img"
gzip -f "$OUT/material-qbittorrent-appliance.img"
(cd "$OUT" && sha256sum material-qbittorrent-appliance.* > SHA256SUMS)
echo "Done: $OUT"
