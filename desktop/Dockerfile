# Material qBittorrent - hosted web app with FTP harvest.
# Build from the repository root:  docker build -f desktop/Dockerfile -t material-qbittorrent desktop
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim
ARG VERSION=dev
ARG COMMIT=unknown
ARG BUILT_AT=unknown
LABEL org.opencontainers.image.title="Material qBittorrent" \
      org.opencontainers.image.source="https://github.com/Ding-Ding-Projects/material-qbitorrent-new" \
      org.opencontainers.image.version="$VERSION" \
      org.opencontainers.image.revision="$COMMIT" \
      org.opencontainers.image.licenses="GPL-2.0-or-later"
ENV NODE_ENV=production \
    MQB_DATA=/data \
    MQB_DOWNLOADS=/downloads \
    MQB_PORT=8080 \
    MQB_FTP_PORT=2121 \
    MQB_FTP_PASV_MIN=30000 \
    MQB_FTP_PASV_MAX=30009 \
    MQB_TORRENT_PORT=6881 \
    MQB_COMMIT=$COMMIT \
    MQB_BUILT_AT=$BUILT_AT
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
RUN mkdir -p /data /downloads && chown -R node:node /data /downloads
USER node
VOLUME ["/data", "/downloads"]
# Web UI, FTP control, FTP passive data, BitTorrent
EXPOSE 8080 2121 30000-30009 6881 6881/udp
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=4 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.MQB_PORT||8080)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "src/server/server.mjs"]
