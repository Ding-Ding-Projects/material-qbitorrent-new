# Working rules for agents (sanitized mirror)

This is a plain-English mirror of the project-specific working rules that agents follow in this repository. It is not the full set of private working notes, and it carries no machine, account, address or credential details. Change it on purpose: after editing, run `node scripts/check-instructions-lock.mjs --update` and commit the new hash in `docs/agents/instructions.sha256` together with the edit.

## Saving work
- Preserve coherent work early. Commit and push milestones instead of leaving useful work on one machine.
- Verify before claiming. Say exactly which checks ran, which failed and which were skipped. A successful push is not proof that the code works.
- Never force-push, never include secrets, and keep unrelated changes out of the same commit.

## Releases
- Every push to `main` produces its own release. Releases are not code-signed, and the release notes say so.
- Read the workflow run after pushing. Do not call a release good until the assets are listed and the run is green or its failures are explained.

## Design canvas
- The design canvas lives in `design/` (boards in `design/canvas/`, indexed by `canvas.json`). Keep it in sync with the app: when a screen changes, update its board in the same change.

## Every surface
Each user-facing surface (desktop app, hosted web app, deployer, documentation site) provides:
- the command palette on `Ctrl+Shift+F`, with settings and appearance controls in the results;
- browser-style tabs, with every tab open by default and closed tabs staying closed;
- a regex builder next to every search box;
- an onboarding wizard and a guided "Take a tour";
- accessibility: keyboard use, screen-reader labels, visible focus and a reduced-motion path;
- English, Cantonese and bilingual language modes.

## Setup and secrets
- Users never need to create an env file. Settings live in the interface; the setup script generates `compose.override.yaml` instead.
- Sign-in, FTP and VPN credentials are entered in the app, never committed, and never printed in logs.

## Wording
- Public text uses plain English product terms. See the wording section in `AGENTS.md`.
