# Postman collection

Import `material-qbittorrent-hosted.postman_collection.json` and `material-qbittorrent-local.postman_environment.json`. Set `baseUrl` (default `http://localhost:8080`), fill in `username` and `password` in your own copy of the environment (they are empty here), run **Login**, then use the calls. It covers `/healthz`, owner setup, login, logout, the `/api/call/<channel>` calls, uploads and the `/api/events` stream. The FTP server is described in the collection notes. The HTTP routes are defined in `desktop/src/server/server.mjs`.
