---
name: material-qbittorrent-ops
description: Build, test, run (headless), drive, release and verify Material qBittorrent (Electron desktop app, hosted Docker web app, appliance image, landing site), and keep the design canvas in sync. Use when working in this repository on builds, CI, releases, the appliance boot test or design/ updates.
---

# Material qBittorrent operations

Paths are relative to the repository root. Everything here was written from the repository as it stands; anything marked "unverified" has not been run on the real target.

## Build, test, run

- Fresh machine: `.\build.bat --run` (Windows) or `./scripts/build.sh --run` (Linux, macOS). If Node.js 22+ is missing, a pinned portable copy is fetched into `.tools` and checked against nodejs.org checksums. `/s`, `--silent` or `SILENT=1` silences prompts.
- Installers: `build-installer.bat` or `./scripts/build.sh --installer`. They print SHA-256 values. Installers are not code-signed.
- Unit tests: `cd desktop && npm ci && npm test` (`node --test test/*.test.js`). Repository script tests: `node --test desktop/test/repo-*.test.js`.
- Check what is installed: `node scripts/fetch-deps.mjs --check`.
- Hosted web app locally: `node scripts/setup.mjs` (menus) or `node scripts/setup.mjs --defaults`, then `docker compose -f compose.yaml -f compose.override.yaml up -d`. VPN variant uses `compose.vpn.yaml`. Health: `curl http://localhost:8080/healthz`. First visitor creates the owner account in the browser.

## Run the desktop app headless and drive it

1. Install a virtual display (`xvfb`) on Linux and run `xvfb-run -a npx electron . --remote-debugging-port=9222` from `desktop/`. Use a throwaway profile: `MQB_USER_DATA=$(mktemp -d)`.
2. Smoke mode: `MQB_SMOKE=1` renders and quits; `MQB_SMOKE_SHOT=<file.png>` writes a screenshot; `MQB_SMOKE_HOLD=1` keeps it open; `MQB_SMOKE_MAGNET=<magnet uri>` simulates a magnet hand-off.
3. DevTools protocol: `curl http://127.0.0.1:9222/json` lists pages; connect a WebSocket to the page's `webSocketDebuggerUrl` and use `Runtime.evaluate` (click, read the DOM), `Page.captureScreenshot` (PNG for evidence) and `Input.dispatchKeyEvent` (try `Ctrl+Shift+F` for the command palette). Node 22 has a built-in `WebSocket` client.
4. Hosted web app instead of Electron: drive it in any browser at `http://localhost:8080/` the same way, or call `/api/call/<channel>` directly (see `postman/`).

## Release and read CI

- Every push to `main` runs `.github/workflows/material_desktop.yaml` and publishes its own normal (non-prerelease) release with a unique tag. Feature branches are fast-forwarded into `main`; do not push to `main` without the owner's approval.
- Read results with `gh run list --workflow material_desktop.yaml -L 5`, `gh run view <id> --log-failed`, and `gh release view <tag> --json isDraft,isPrerelease,tagName,assets`. The workflow's last step reads the release back and fails on a draft or prerelease.
- Do not claim a check passed without having read its real result.

## Verify the appliance boot test

- Jobs: `appliance` builds the qcow2 image; `appliance-boot` boots it in QEMU/KVM for each of BIOS/UEFI and VPN/plain, waits up to 25 minutes for `http://127.0.0.1:8080/healthz` and an FTP `220` greeting. It runs beside the release and does not block it.
- Read it: `gh run view <id> --job <job id> --log`. The step "Console log" prints lines starting `mqb:` from the serial console; the serial log is uploaded as the artifact `appliance-boot-<firmware>-<variant>`.
- Status at the time of writing: the boot test is still being investigated and has not been shown to pass. Treat "appliance boots" as unverified until all four matrix jobs are green.

## Update the design canvas

- Boards are `design/canvas/*.dc.html`, indexed by `design/canvas/canvas.json`; `design/HANDOFF.md` lists pages and boards.
- When a screen changes, change its board in the same commit, keep titles and notes in plain language, and update the board count in `design/HANDOFF.md` if you add or remove one.

## Rules to keep

- Public text uses plain English (see `AGENTS.md`). Edits to `docs/agents/instructions.md` need `node scripts/check-instructions-lock.mjs --update`.
- No env files for users; no secrets in commits or logs; no code signing claims.
