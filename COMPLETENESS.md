# Feature completeness

This is the tracked inventory of the house feature catalogue for this project. "done" means it is built and was exercised. "partial" lists what is missing. "unbuilt" means it has not been started. Nothing here is complete until every applicable row is "done".

Counts: 36 done · 17 partial · 62 unbuilt · 11 not applicable (126 total).

| Feature | Title | Status | Notes |
| --- | --- | --- | --- |
| `job-experience-document-label` | Job Experience Document default product wording | n/a | no job workflows |
| `language` | Language modes | unbuilt |  |
| `funny-emoji` | Funny-level sliders and the dialog emoji switch | unbuilt |  |
| `personal-vocabulary` | Local personal-vocabulary JSON upload | done |  |
| `vocabulary-drop-apply` | Drop a personal-vocabulary JSON onto the app | done |  |
| `school-mode` | Universal School mode | unbuilt |  |
| `narration` | Spoken narrator and voice pickers | unbuilt |  |
| `action-sound-effects` | Polished action sounds with a Settings switch | done | synthesised sounds with switch and volume |
| `scheduled-settings` | Scheduled and external settings sources | unbuilt |  |
| `display-name` | Renaming the app | done |  |
| `adhd-modes` | ADHD modes | unbuilt |  |
| `dim-sum` | Dim sum surprise | unbuilt |  |
| `dim-sum-photo-source` | Public dim-sum photo source | unbuilt |  |
| `material-design` | Material Design conformance | done |  |
| `workflow-navigation` | Workflow navigation and window chrome | done |  |
| `motion` | Material Design motion with a complete reduced-motion path | done |  |
| `live-charts` | Live charts in the Liveline style | partial | sparkline + 5-minute chart, not full Liveline style |
| `update-coming-soon` | "Update coming soon" with detailed progress | unbuilt |  |
| `appearance-editor` | Per-element appearance editor | unbuilt |  |
| `color-picker` | Infinite colour picker and translator | unbuilt |  |
| `logo-customization` | app logo customization | unbuilt |  |
| `overlay-panels` | Overlays and panels | done |  |
| `collapse-filters` | Collapsible filters and statistics | partial | rail sections collapse; statistics cards do not yet |
| `accessibility-sizing` | Accessibility, sizing, and layout without shortcuts | done | text size 85-150%, keyboard, focus rings, contrast |
| `functional-ui` | Functional UI and truthful empty states | done |  |
| `onboarding-wizard` | Practical in-app onboarding | done |  |
| `extension-support` | app extension support | unbuilt |  |
| `tabs` | Browser-style tabbed navigation | done | close, middle-click close, reopen from +, Open every tab, persisted |
| `regex-search` | Regex builder on every search surface | done | builder beside the transfer search, log filter and RSS rule fields, with live match counts |
| `command-palette` | `Ctrl+Shift+F` command palette | done |  |
| `context-menus` | A context menu on every element | done |  |
| `menu-shortcuts` | Context menus show working shortcuts | done |  |
| `rich-controls` | Rich controls wherever a value is shown | partial | switches, segmented, swatches, number fields; not everywhere |
| `guided-forms` | Guided forms | partial | add dialog live validation, VPN sign-in steps; not every form |
| `info-icon-guidance` | Per-control info icon buttons | done |  |
| `settings-explanations` | Settings that explain themselves | done |  |
| `settings-quick-add` | Quick add beside every Settings pointer | unbuilt |  |
| `data-folder-choice` | Choose the profile folder and save folder; the profile folder is an repository | partial | save folder choice only |
| `blank-editors` | Presets for blank-slate editors | unbuilt |  |
| `super-confirmation` | Two-key super confirmation | partial | file deletion needs a second deliberate key, not the full two-key flow everywhere |
| `element-locks` | Toy locks on every element | unbuilt |  |
| `support-tickets` | Support Tickets recovery desk | unbuilt |  |
| `unlock-ladder` | The unlock ladder | unbuilt |  |
| `authenticator` | Built-in authenticator | unbuilt |  |
| `qr-pairing` | QR pairing for OTP registration | unbuilt |  |
| `honest-monetization` | Free by default, honest when paid, never nagging | done |  |
| `first-account-owner` | The first account created becomes the owner | done |  |
| `local-history` | Local version history | unbuilt |  |
| `exports` | Export everything, in every format | done |  |
| `bulk-actions` | Bulk actions everywhere | done |  |
| `changelog` | Changelog viewer | done |  |
| `offline-docs` | Offline documentation browser in every app | partial | Help tab with docs, keyboard and changelog; no searchable docs browser yet |
| `rendered-provider-text` | Provider-authored text is rendered | unbuilt |  |
| `notifications` | Non-blocking notifications and their centre | done |  |
| `dockview-workspace` | Workspaces use dockview | unbuilt |  |
| `rich-text-editor` | Every rich text box uses TinyMCE | unbuilt |  |
| `file-converter` | Universal local file converter | unbuilt |  |
| `base64-tools` | Full local Base64 toolkit | unbuilt |  |
| `quicktype-studio` | Universal quicktype type generator and GUI JSON editor | unbuilt |  |
| `virtual-disk-manager` | Full Windows virtual disk manager | unbuilt |  |
| `minecraft-server-manager` | Full Minecraft server creator and manager | unbuilt |  |
| `minecraft-world-generator` | Minecraft world generator in every server tab | unbuilt |  |
| `ollama-suite` | Universal local Ollama suite manager | unbuilt |  |
| `external-editor` | External editor and VS Code hand-off | unbuilt |  |
| `download-handoff` | Browser-extension download hand-off surfaces | n/a | browser extension surface |
| `forge-publishing` | Publishing to a forge | unbuilt |  |
| `progress-recovery` | Progress where it started, recovery where it broke | partial | deployer shows the failing step with Retry; not every operation |
| `drawesome-drawing` | Drawing and annotation with Drawesome | unbuilt |  |
| `completeness-parity` | Per-surface completeness inventory and parity | done |  |
| `front-provenance` | Front-screen version and updated-at provenance | done | version and updated date in the status bar (CI build stamp) |
| `product-evidence` | Real screenshots wherever a surface is described | done |  |
| `screen-recording` | Pre-pushed screen recording | unbuilt |  |
| `design-reference-parity` | Checked-in design-reference parity | unbuilt |  |
| `design-folder` | Design surfaces live in the repository | done |  |
| `cheap-jor-matrix` | shortcuts matrix for every built surface | unbuilt |  |
| `public-huishot-gallery` | Public screenshot gallery at usage limit | unbuilt |  |
| `landing-site` | A Material Design docs site carrying every feature | partial | site/ with home, download machines, features and docs; Pages must be switched on in repository settings before it is live |
| `deen-wah-site` | A mobile-friendly docs site | done | responsive down to phone width (checked at 390 px) |
| `installer-download-button` | Verified installer download on Home | partial | Download buttons point at the latest release; not verified until a release exists |
| `feature-articles` | One detailed article per feature on the docs site | partial | download machines has its own article; other features share one page |
| `vendored-fonts` | Complete, scripted font vendoring | done |  |
| `shared-link-embed` | A real picture when a link is pasted into Discord | partial | Open Graph image and tags; not checked in Discord until the site is live |
| `homepage-link` | The docs site linked from the repository | unbuilt | blocked: the About homepage cannot be set from this session |
| `vocabulary-unlock-boundary` | Private wording only after authentication | n/a | applies to the hosted form; private words appear only after the user drops their own file |
| `private-day-teet-hui-app` | Private docs site delivered as a packaged desktop app | n/a | public repository |
| `day-teet-hui-pdf-edition` | mobile PDF edition of every docs site | unbuilt |  |
| `status-hub` | Status Hub registration and status surface | unbuilt |  |
| `discord-status-bridge` | Discord status bridge | unbuilt |  |
| `panic-webhooks` | Verified panic dispatch | unbuilt |  |
| `tidbyt-displays` | Tidbyt status frames | unbuilt |  |
| `build-entrypoints` | Root `build.bat` and `build-installer.bat` | done |  |
| `fresh-build-run-command` | One fresh Windows build-and-run command | partial | build.bat --run |
| `interactive-setup` | One-command setup with an interactive TUI for every value | partial | host.bat menu, not a full TUI for every value |
| `dependency-fetcher` | One-click dependency fetcher | partial | build.bat needs Node preinstalled |
| `bundled-dependencies` | Every app bundles its dependencies | done |  |
| `squirrel-installer` | Genuine Squirrel.Windows installers | done |  |
| `self-signing` | Required-format self-signing only | n/a | code signing not used |
| `auto-updates` | Chrome-style automatic updates | unbuilt |  |
| `app-icon` | Original logo and packaged icon | done |  |
| `release-workflow` | A real release on every dew | partial | pre-release on every dew once CI is green |
| `release-timing` | End-to-end workflow timing in release notes | unbuilt |  |
| `release-line-counts` | Line counts counted by GitHub Actions | unbuilt |  |
| `release-dim-sum-photo` | Public dim-sum photo references in releases | unbuilt |  |
| `dim-sum-code-names` | Dim sum release code names | unbuilt |  |
| `ci-bootstrap` | GitHub Actions dependency bootstrap and safe outputs | unbuilt |  |
| `runner-selection` | Live runner selection | unbuilt |  |
| `encrypted-public-builder` | Encrypted public builder for private repositorys | n/a | public repository |
| `tabbed-readme` | A tabbed README, not a scroll | unbuilt |  |
| `human-time-estimate` | How long a human would have taken | unbuilt |  |
| `sanitized-instruction-copy` | Sanitized instruction mirror | unbuilt |  |
| `agents-md-vocabulary-block` | Sanitized vocabulary-discipline block in `AGENTS.md` | unbuilt |  |
| `vocabulary-hash-lock` | Vocabulary hash lock | unbuilt |  |
| `roadmap-checklist` | `ROADMAP.md` checklist | done |  |
| `feature-docs` | One Markdown file per feature | partial | desktop/README.md sections, not one file per feature |
| `postman-collections` | Postman collections for HTTP APIs | unbuilt |  |
| `wiki-day-teet-hui-sync` | Wiki and docs site source kept current | unbuilt |  |
| `handoff-record` | `HANDOFF.md` and the GitHub handoff section | done |  |
| `closeout-prompt` | Dewed `CLOSEOUT_PROMPT.md` | unbuilt |  |
| `discussion-records` | Discussions as the running record | unbuilt |  |
| `project-board` | GitHub Project linked to the repository | unbuilt |  |
| `operational-skill` | repository operational skill | unbuilt |  |
| `readme-prompt-banner` | README opens with the prompt banner | n/a | shared-instructions repository only |
| `uh-single-file-editions` | Single-file editions of the shared instructions | n/a | shared-instructions repository only |
| `project-profile` | Project memory folders | n/a | shared-instructions repository only |
| `roblox-model-catalogue` | Every shared Roblox model, meaningfully used | n/a | Yow Hay only |
| `roblox-visual-realism` | Roblox visual realism | n/a | Yow Hay only |
