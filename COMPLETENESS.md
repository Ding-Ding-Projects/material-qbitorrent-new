# Feature completeness

This is the tracked inventory of the feature catalogue for this project, re-derived from three code audits of the repository plus a file-by-file check of what exists. "done" means the code is built and its files exist, with the proof noted beside it. It does not mean it has been exercised on real Windows, macOS or hardware. "partial" lists what is missing. "unbuilt" means it has not been started. "n/a" means the feature does not apply to this project.

Nothing here is complete until every applicable row is "done".

Counts: 35 done · 52 partial · 34 unbuilt · 11 not applicable (132 total).

Every row marked done for the Tools, Personal, Safety and System groups and for share links was checked for its source files. Most have unit tests for their logic but have not been driven through the built app by an automated run. The first six rows after the catalogue ("download-machines" to "download-goals") are features specific to this project.

| Feature | Title | Status | Notes |
| --- | --- | --- | --- |
| `job-experience-document-label` | Job Experience Document default product wording | n/a | no job workflows |
| `language` | Language modes | done | English, Cantonese and bilingual modes; built in renderer/features/personal/language.js; unit tests: features-personal-pure.test.js; not yet driven in a built app |
| `funny-emoji` | Funny-level sliders and the dialog emoji switch | done | built in renderer/features/personal/funny-emoji.js, renderer/features/personal/funny.js; unit tests: features-personal-pure.test.js; not yet driven in a built app |
| `personal-vocabulary` | Local personal-vocabulary JSON upload | partial | upload and apply work; bounds differ from the spec, no tests |
| `vocabulary-drop-apply` | Drop a personal-vocabulary JSON onto the app | partial | drop applies the file; no success sound, no tests |
| `school-mode` | Universal School mode | done | built in renderer/features/personal/school-mode.js; unit tests: features-personal-pure.test.js; not yet driven in a built app |
| `narration` | Spoken narrator and voice pickers | done | built in renderer/features/personal/narration.js; no unit tests yet; not yet driven in a built app |
| `action-sound-effects` | Polished action sounds with a Settings switch | partial | synthesised sounds with switch and volume; no quiet hours |
| `scheduled-settings` | Scheduled and external settings sources | done | built in renderer/features/system/scheduled.js, renderer/features/system/schedule-core.js; unit tests: features-system-logic.test.js; not yet driven in a built app |
| `display-name` | Renaming the app | partial | title bar and document title follow it; tray, notifications and window title do not |
| `adhd-modes` | ADHD modes | done | built in renderer/features/personal/adhd-modes.js, renderer/features/personal/timer.js; unit tests: features-personal-pure.test.js; not yet driven in a built app |
| `dim-sum` | Dim sum surprise | done | text only; no photos; built in renderer/features/personal/dim-sum.js, renderer/features/personal/dishes.js; unit tests: features-personal-pure.test.js; not yet driven in a built app |
| `dim-sum-photo-source` | Public dim-sum photo source | unbuilt |  |
| `material-design` | Material Design conformance | partial | hand-built Material-style CSS, no registered component inventory |
| `workflow-navigation` | Workflow navigation and window chrome | done | frameless window with working title-bar controls and separate tabs |
| `motion` | Material Design motion with a complete reduced-motion path | partial | reduced-motion path exists; no per-surface test |
| `live-charts` | Live charts in the Liveline style | partial | sparkline + 5-minute chart, not full Liveline style |
| `update-coming-soon` | "Update coming soon" with detailed progress | unbuilt |  |
| `appearance-editor` | Per-element appearance editor | unbuilt |  |
| `color-picker` | Infinite colour picker and translator | done | built in renderer/features/tools/color-picker.js, renderer/features/tools/color-core.js; unit tests: features-tools-core.test.js; not yet driven in a built app |
| `logo-customization` | app logo customization | unbuilt |  |
| `overlay-panels` | Overlays and panels | partial | menus clamp to the viewport; panels are not resizable or movable |
| `collapse-filters` | Collapsible filters and statistics | partial | rail sections collapse; statistics cards do not yet |
| `accessibility-sizing` | Accessibility, sizing, and layout without shortcuts | partial | text size 85-150%, focus ring, motion setting; no contrast mode or accessibility menu |
| `functional-ui` | Functional UI and truthful empty states | partial | controls are real; no per-control interaction tests |
| `onboarding-wizard` | Practical in-app onboarding | partial | 3 steps with Back, Next and Skip; no save and resume, not localized |
| `extension-support` | app extension support | done | built in renderer/features/system/extensions.js, main/features/system/extension-core.mjs; unit tests: features-system-logic.test.js; not yet driven in a built app |
| `tabs` | Browser-style tabbed navigation | partial | close, middle-click close, reopen, Open every tab; no reorder, groups or tab search |
| `regex-search` | Regex builder on every search surface | partial | builder beside transfer search, log filter and RSS rules; not on every search surface |
| `command-palette` | `Ctrl+Shift+F` command palette | partial | Ctrl+Shift+F lists commands; no settings or live controls in results |
| `context-menus` | A context menu on every element | partial | global and torrent-row menus only |
| `menu-shortcuts` | Context menus show working shortcuts | partial | shortcut labels are hard-coded and some are wrong |
| `rich-controls` | Rich controls wherever a value is shown | partial | switches, segmented, swatches, number fields; not everywhere |
| `guided-forms` | Guided forms | partial | add dialog live validation, VPN sign-in steps; not every form |
| `info-icon-guidance` | Per-control info icon buttons | partial | about 12 settings have an info button that raises a toast |
| `settings-explanations` | Settings that explain themselves | partial | one-line help on every row; no full explanations |
| `settings-quick-add` | Quick add beside every Settings pointer | unbuilt |  |
| `data-folder-choice` | Choose the profile folder and save folder; the profile folder is a Git repository | partial | save folder choice only |
| `blank-editors` | Presets for blank-slate editors | unbuilt |  |
| `super-confirmation` | Two-key super confirmation | done | built in renderer/features/safety/super-confirmation.js, renderer/features/safety/confirm.js; no unit tests yet; not yet driven in a built app |
| `element-locks` | Toy locks on every element | done | built in renderer/features/safety/locks.js; no unit tests yet; not yet driven in a built app |
| `support-tickets` | Support Tickets recovery desk | done | built in renderer/features/safety/tickets.js, renderer/features/safety/redact.js; unit tests: features-safety-redact.test.js; not yet driven in a built app |
| `unlock-ladder` | The unlock ladder | done | built in renderer/features/safety/unlock-ladder.js, renderer/features/safety/ladder.js; no unit tests yet; not yet driven in a built app |
| `authenticator` | Built-in authenticator | done | built in renderer/features/safety/authenticator.js, main/features/safety/totp.mjs; unit tests: features-safety-totp.test.js, features-safety-vault.test.js; not yet driven in a built app |
| `qr-pairing` | QR pairing for OTP registration | done | built in renderer/features/safety/pairing.js, renderer/features/safety/qr.js; unit tests: features-safety-qr.test.js; not yet driven in a built app |
| `honest-monetization` | Free by default, honest when paid, never nagging | done | no paywall, donate or review prompts; no automated check yet |
| `first-account-owner` | The first account created becomes the owner | partial | first account becomes owner; setup check is not atomic and has no test |
| `local-history` | Local version history | done | built in renderer/features/safety/history.js; no unit tests yet; not yet driven in a built app |
| `exports` | Export everything, in every format | partial | settings JSON and torrent list as JSON, CSV and magnets only |
| `bulk-actions` | Bulk actions everywhere | partial | multi-select, pause, resume and remove on the transfer list only |
| `changelog` | Changelog viewer | partial | one hard-coded list in Help; no dates, commit links or filters |
| `offline-docs` | Offline documentation browser in every app | partial | Help tab text only; the 8 feature articles exist on the site but are not bundled in the app |
| `rendered-provider-text` | Provider-authored text is rendered | unbuilt | no Markdown renderer |
| `notifications` | Non-blocking notifications and their centre | partial | toasts and a centre; errors auto-dismiss, centre has no search |
| `dockview-workspace` | Workspaces use dockview | unbuilt |  |
| `rich-text-editor` | Every rich text box uses TinyMCE | unbuilt |  |
| `file-converter` | Universal local file converter | done | built in renderer/features/tools/file-converter.js, renderer/features/tools/convert-core.js; unit tests: features-tools-core.test.js; not yet driven in a built app |
| `base64-tools` | Full local Base64 toolkit | done | built in renderer/features/tools/base64-tools.js, renderer/features/tools/base64-core.js; unit tests: features-tools-core.test.js; not yet driven in a built app |
| `quicktype-studio` | Universal quicktype type generator and GUI JSON editor | done | built in renderer/features/tools/quicktype-studio.js, renderer/features/tools/typegen.js; unit tests: features-tools-core.test.js; not yet driven in a built app |
| `virtual-disk-manager` | Full Windows virtual disk manager | done | Windows only; built in renderer/features/system/disks.js, main/features/system/disks.mjs; unit tests: features-system-logic.test.js; not yet driven in a built app |
| `minecraft-server-manager` | Full Minecraft server creator and manager | done | built in renderer/features/system/minecraft.js, main/features/system/minecraft.mjs; unit tests: features-system-logic.test.js; not yet driven in a built app |
| `minecraft-world-generator` | Minecraft world generator in every server tab | done | world options on the server page; built in renderer/features/system/minecraft.js; unit tests: features-system-logic.test.js; not yet driven in a built app |
| `ollama-suite` | Universal local Ollama suite manager | done | built in renderer/features/system/ollama.js, main/features/system/ollama.mjs; unit tests: features-system-runtime.test.js; not yet driven in a built app |
| `external-editor` | External editor and VS Code hand-off | done | built in renderer/features/tools/external-editor.js, main/features/tools/editor.mjs; unit tests: features-tools-editor.test.js; not yet driven in a built app |
| `download-handoff` | Browser-extension download hand-off surfaces | n/a | browser extension surface |
| `forge-publishing` | Publishing to a forge | unbuilt |  |
| `progress-recovery` | Progress where it started, recovery where it broke | partial | deployer shows the failing step with Retry; not every operation |
| `drawesome-drawing` | Drawing and annotation with Drawesome | unbuilt |  |
| `completeness-parity` | Per-surface completeness inventory and parity | partial | this file exists and is hand-checked; no automated check yet |
| `front-provenance` | Front-screen version and updated-at provenance | partial | version and updated date in the status bar; date only, local builds say development build |
| `product-evidence` | Real screenshots wherever a surface is described | partial | 19 screenshots under desktop/docs and 3 on the site; none in the README yet |
| `screen-recording` | Pre-pushed screen recording | unbuilt |  |
| `design-reference-parity` | Checked-in design-reference parity | unbuilt |  |
| `design-folder` | Design surfaces live in the repository | done | design/ is tracked; no leak scan yet |
| `layout-matrix` | Layout matrix for every built surface | unbuilt |  |
| `public-screenshot-gallery` | Public screenshot gallery | unbuilt |  |
| `landing-site` | A Material Design docs site carrying every feature | partial | home, 8 articles, features and docs, documents version shown; no per-feature enumeration check; Pages must be on |
| `mobile-site` | A mobile-friendly docs site | partial | checked at 320 px with a script; no tablet or landscape captures |
| `installer-download-button` | Verified installer download on Home | partial | site/download.js resolves the latest release through the GitHub API with a fallback link; not tested against a real release yet |
| `feature-articles` | One detailed article per feature on the docs site | partial | 8 article pages generated by site/_layout.py (machines, share links, NordVPN, speed limits, goals, Tools, safety, start-up); other features have no article |
| `vendored-fonts` | Complete, scripted font vendoring | partial | Latin subsets only; no checksum manifest |
| `shared-link-embed` | A real picture when a link is pasted into Discord | partial | og:url, image size and alt, theme-color, social-preview.png generated; not checked in Discord |
| `homepage-link` | The docs site linked from the repository | unbuilt | blocked: the About homepage cannot be set from this session |
| `vocabulary-unlock-boundary` | Private wording only after authentication | n/a | applies to the hosted form; private words appear only after the user drops their own file |
| `private-docs-app` | Private docs site delivered as a packaged desktop app | n/a | public repository |
| `docs-pdf-edition` | mobile PDF edition of every docs site | unbuilt |  |
| `status-hub` | Status Hub registration and status surface | unbuilt |  |
| `discord-status-bridge` | Discord status bridge | unbuilt |  |
| `panic-webhooks` | Verified panic dispatch | unbuilt |  |
| `tidbyt-displays` | Tidbyt status frames | unbuilt |  |
| `build-entrypoints` | Root `build.bat` and `build-installer.bat` | partial | portable Node fallback, /s, --silent, SILENT=1, SHA-256 of outputs, scripts/build.sh; never run on a real Windows machine |
| `fresh-build-run-command` | One fresh Windows build-and-run command | partial | one command per OS in the README; not run on a clean machine |
| `interactive-setup` | One-command setup with an interactive TUI for every value | partial | host.bat menu, not a full TUI for every value |
| `dependency-fetcher` | One-click dependency fetcher | partial | only Node is fetched and verified; other dependencies come from npm |
| `bundled-dependencies` | Every app bundles its dependencies | partial | engine, FTP server and fonts ship in the package; hypervisors and Docker must be installed by the user |
| `squirrel-installer` | Genuine Squirrel.Windows installers | partial | Squirrel target exists and CI publishes it; no delta packages |
| `self-signing` | Required-format self-signing only | n/a | code signing not used |
| `auto-updates` | Chrome-style automatic updates | done | built in renderer/features/system/updates.js, main/features/system/updates.mjs; unit tests: features-system-logic.test.js; not yet driven in a built app |
| `app-icon` | Original logo and packaged icon | partial | icon.png and a 4-size icon.ico; no generator script |
| `release-workflow` | A real release on every push | partial | rewritten: normal release on every push, tests do not gate it, read-back step; not yet run on GitHub |
| `release-timing` | End-to-end workflow timing in release notes | partial | start, completion and duration lines are written to release notes; not yet run on GitHub |
| `release-line-counts` | Line counts counted by GitHub Actions | partial | line count of desktop/src is written to release notes; not yet run on GitHub |
| `release-dim-sum-photo` | Public dim-sum photo references in releases | unbuilt |  |
| `dim-sum-code-names` | Dim sum release code names | partial | tag and notes carry a dim-sum code name chosen from the run number; not yet run on GitHub |
| `ci-bootstrap` | GitHub Actions dependency bootstrap and safe outputs | unbuilt |  |
| `runner-selection` | Live runner selection | unbuilt |  |
| `encrypted-public-builder` | Encrypted public builder for private repositories | n/a | public repository |
| `tabbed-readme` | A tabbed README, not a scroll | partial | project summary first, upstream README folded into a details block; no tabs |
| `human-time-estimate` | How long a human would have taken | unbuilt |  |
| `sanitized-instruction-copy` | Sanitized instruction mirror | unbuilt |  |
| `agents-md-vocabulary-block` | Sanitized vocabulary-discipline block in `AGENTS.md` | unbuilt |  |
| `vocabulary-hash-lock` | Vocabulary hash lock | unbuilt |  |
| `roadmap-checklist` | `ROADMAP.md` checklist | done | real checkboxes; one item annotated as unverified |
| `feature-docs` | One Markdown file per feature | partial | desktop/README.md sections, not one file per feature |
| `postman-collections` | Postman collections for HTTP APIs | unbuilt |  |
| `wiki-docs-sync` | Wiki and docs site source kept current | unbuilt |  |
| `handoff-record` | `HANDOFF.md` and the GitHub handoff section | partial | HANDOFF.md lists what is and is not verified; GitHub-side record not checked |
| `closeout-prompt` | Closing-notes prompt file (`CLOSEOUT_PROMPT.md`) | unbuilt |  |
| `discussion-records` | Discussions as the running record | unbuilt |  |
| `project-board` | GitHub Project linked to the repository | unbuilt |  |
| `operational-skill` | repository operational skill | unbuilt |  |
| `readme-prompt-banner` | README opens with the prompt banner | n/a | shared-instructions repository only |
| `uh-single-file-editions` | Single-file editions of the shared instructions | n/a | shared-instructions repository only |
| `project-profile` | Project memory folders | n/a | shared-instructions repository only |
| `roblox-model-catalogue` | Every shared Roblox model, meaningfully used | n/a | Roblox game projects only |
| `roblox-visual-realism` | Roblox visual realism | n/a | Roblox game projects only |
| `download-machines` | Download machines (Ubuntu and Windows 11, five providers) | done | unit tests for the machine logic; never run against real hypervisors in the build sandbox |
| `share-links` | Share links (Cloudflare Quick Tunnel and disposable Docker server) | done | unit tests: share-server, share-cloudflared, share-docker, share-webseed; no real tunnel or Docker run |
| `startup-fail-safes` | Start-up modes and quit fail safes | done | normal and minimized start, quit warning, crash budget; unit tests only |
| `nordvpn-kill-switch` | NordVPN with a kill switch | done | tested against a stand-in for the NordVPN command line only |
| `smart-speed-limits` | Smart speed limits | done | schedule, size, app, Home Assistant and VPN rules; unit tests for the rule logic |
| `download-goals` | Download goals | done | set per torrent as a percentage or size; no dedicated test |
