# Closing notes for the next agent or maintainer

Copy the block below into a new session to continue the work.

```text
You are continuing work on Material qBittorrent (repository Ding-Ding-Projects/material-qbitorrent-new).
Read README.md, HANDOFF.md, COMPLETENESS.md, AGENTS.md, docs/agents/instructions.md and
.claude/skills/material-qbittorrent-ops/SKILL.md first. Use plain English in everything you write.

STATE
- Desktop app (desktop/, Electron), hosted web app (desktop/src/server, Docker, FTP, optional NordVPN),
  appliance OS image (appliance/), deployer app (deployer/), landing site (site/), design canvas (design/).
- The app has the download-machines, share-links, tools, personal, safety and system feature modules, a
  tabbed shell with command palette (Ctrl+Shift+F), onboarding and tour. COMPLETENESS.md counts
  35 done, 52 partial, 34 unbuilt, 11 not applicable (132 rows).
- Releases are made by .github/workflows/material_desktop.yaml on every push to main. Not code-signed.
- Setup helpers: node scripts/setup.mjs (interactive, writes compose.override.yaml),
  node scripts/fetch-deps.mjs (--check reports only), node scripts/check-instructions-lock.mjs.
  Postman collection in postman/.

VERIFIED (in a Linux sandbox only)
- Unit tests under desktop/test (npm test), hosted server behaviour (owner setup, sign-in, add magnet,
  FTP, path traversal refused), first-run screen and magnet hand-off under a virtual display,
  deployer against local Docker, VPN settings against a stand-in NordVPN command line.
- scripts/setup.mjs output validated as YAML and accepted by "docker compose config";
  scripts/fetch-deps.mjs --check runs; the instruction lock check passes.

NOT VERIFIED
- Windows and macOS binaries and the build scripts on a clean machine.
- Real peer-to-peer downloads, the real NordVPN service, a real Cloudflare Quick Tunnel.
- The appliance image booting. The appliance-boot jobs (BIOS/UEFI x VPN/plain) are being investigated and
  have not been shown to pass. Do not claim the appliance boots until all four jobs are green.
- The release workflow on GitHub: read the latest run before trusting it.
- cloudflared download through scripts/fetch-deps.mjs (needs network access to GitHub releases).

HOW TO BUILD, RELEASE, VERIFY
- Build and run: .\build.bat --run (Windows) or ./scripts/build.sh --run. Tests: cd desktop && npm test.
- Release: push to main. Then: gh run list --workflow material_desktop.yaml -L 5;
  gh run view <id> --log-failed; gh release view <tag> --json isDraft,isPrerelease,tagName,assets.
- Appliance: read the appliance-boot job logs and the uploaded serial.log artifacts (lines starting "mqb:").
- After editing docs/agents/instructions.md run node scripts/check-instructions-lock.mjs --update.

OPEN DECISIONS (ask the owner; do not decide silently)
1. GitHub Pages: .github/workflows/pages.yaml exists but Pages must be enabled in the repository
   settings (source: GitHub Actions) before the landing site is published.
2. Social preview: social-preview.png is in the repository root. GitHub has no API for the repository
   social preview, so it must be uploaded by hand under Settings, General.
3. Appliance boot test: finish the investigation (read the serial logs, decide whether the failure is
   the image or the CI environment) and record the result in HANDOFF.md.
4. Whether to keep compose.override.yaml out of version control (add it to .gitignore).

RULES
- Save coherent work early; verify before claiming; say which checks ran, failed or were skipped.
- Never force-push, never commit secrets, never claim code signing.
- Keep the design canvas in design/ in sync with the app.
- Run a wording scan on public text before pushing (see AGENTS.md).
```
