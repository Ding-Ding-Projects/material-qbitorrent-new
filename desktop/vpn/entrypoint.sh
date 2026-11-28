#!/bin/sh
# NordVPN sidecar: starts the daemon, applies safe defaults (kill switch on,
# LAN allow-listed so the web UI and FTP stay reachable), signs in with a
# token if one is provided, connects, then runs the control agent.
set -eu

/etc/init.d/nordvpn start >/dev/null 2>&1 || (nordvpnd >/var/log/nordvpnd.log 2>&1 &)
i=0
until nordvpn status >/dev/null 2>&1; do
  i=$((i + 1)); [ "$i" -gt 30 ] && { echo "nordvpnd did not start"; exit 1; }
  sleep 1
done

nordvpn set analytics off >/dev/null 2>&1 || true
nordvpn set technology "${NORDVPN_TECHNOLOGY:-NORDLYNX}" >/dev/null 2>&1 || true
for net in ${NORDVPN_LAN_SUBNETS:-192.168.0.0/16 10.0.0.0/8 172.16.0.0/12}; do
  nordvpn allowlist add subnet "$net" >/dev/null 2>&1 || nordvpn whitelist add subnet "$net" >/dev/null 2>&1 || true
done
# Kill switch: on unless explicitly disabled.
nordvpn set killswitch "${NORDVPN_KILLSWITCH:-on}" >/dev/null 2>&1 || true

# Token from a Docker secret file or env var. It is never echoed.
TOKEN=""
[ -r "${VPN_TOKEN_FILE:-/run/secrets/nordvpn_token}" ] && TOKEN=$(cat "${VPN_TOKEN_FILE:-/run/secrets/nordvpn_token}")
[ -z "$TOKEN" ] && TOKEN="${NORDVPN_TOKEN:-}"
unset NORDVPN_TOKEN
if [ -n "$TOKEN" ]; then
  nordvpn login --token "$TOKEN" >/dev/null 2>&1 && echo "NordVPN: signed in with token" || echo "NordVPN: token sign-in failed (sign in from Settings > VPN)"
fi
TOKEN=""

if nordvpn account >/dev/null 2>&1; then
  nordvpn connect ${NORDVPN_GROUP:+--group "$NORDVPN_GROUP"} ${NORDVPN_COUNTRY:-} >/dev/null 2>&1 && echo "NordVPN: connected" || echo "NordVPN: connect failed, retry from Settings > VPN"
else
  echo "NordVPN: not signed in yet. Open the web UI, Settings > VPN, to sign in."
fi

exec python3 /opt/vpn-agent/agent.py
