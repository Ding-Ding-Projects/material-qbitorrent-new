# NordVPN sidecar for Material qBittorrent (official NordVPN Linux client).
FROM debian:bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl gnupg iproute2 iptables python3 procps \
 && curl -fsSL https://repo.nordvpn.com/gpg/nordvpn_public.asc | gpg --dearmor -o /usr/share/keyrings/nordvpn.gpg \
 && echo "deb [signed-by=/usr/share/keyrings/nordvpn.gpg] https://repo.nordvpn.com/deb/nordvpn/debian stable main" > /etc/apt/sources.list.d/nordvpn.list \
 && apt-get update \
 && apt-get install -y --no-install-recommends nordvpn \
 && apt-get purge -y gnupg && apt-get autoremove -y && rm -rf /var/lib/apt/lists/*
COPY agent.py /opt/vpn-agent/agent.py
COPY entrypoint.sh /opt/vpn-agent/entrypoint.sh
RUN chmod +x /opt/vpn-agent/entrypoint.sh
HEALTHCHECK --interval=20s --timeout=10s --start-period=30s --retries=5 \
  CMD ["python3", "-c", "import urllib.request,json,sys; s=json.load(urllib.request.urlopen('http://127.0.0.1:8090/status',timeout=8)); sys.exit(0 if s.get('ok') else 1)"]
ENTRYPOINT ["/opt/vpn-agent/entrypoint.sh"]
