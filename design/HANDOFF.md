# Design handoff: Material qBittorrent

The design canvas for the new interface lives in `design/canvas/`. `canvas.json` is the index, and each screen is a `.dc.html` artboard. In this copy, titles and notes are in plain language.

## Pages and boards

| Page | Boards |
| --- | --- |
| Download machines (flagship, opens first) | `Machines` (off / on-idle / creating / running / copying-out / failed, 0–6 machines), `MachinePerDownload` (one torrent's journey from added to machine deleted), `MachineOnboarding` (first-run picker with Download machines recommended), `MachineImages` (downloading / verifying / cached / failed, with detailed progress), `MachineVpnSignIn` (needs sign-in / waiting for browser / connected) |
| Front door: desktop app launch | `Main` (splash and first run), `Onboarding` (folder, magnet handler, speed) |
| Transfers workspace | `Transfers` (busy window, interactive), `TransfersEmpty` (empty / loading / offline / engine-error), `SeedingToggle` (seeding off by default, quick toggle), `DownloadGoal` (download part now, finish later) |
| Adding: magnet links and .torrent files | `AddMagnet` (live parse, valid / invalid / empty), `MagnetCaught` (browser arrival), `DropTorrent` (dragging / dropped / rejected) |
| Settings and engine connection | `Settings` (idle / testing / connected / failed) |
| Moments: success and error | `Toasts` (finished burst, error shake, notification centre) |
| Docker web app and appliance image | `WebLogin` (first-run owner / sign-in / wrong password), `FtpHarvest` (running / stopped / port-in-use), `Appliance` (ready / degraded boot) |
| Deployment desktop app | `Deployer`, `DeployerProgress` (running / success / failed-pull / failed-health) |
| NordVPN | `VpnSignIn` (browser-assisted and token sign-in), `VpnConfig` (connected / connecting / disconnected / kill switch holding), `VpnKillSwitch` (holding / reconnected), `VpnRotation` (waiting / switching / switched) |
| RSS | `Rss` (populated / empty / feed-error) |
| Search | `Search` (results / searching / needs-qbittorrent-engine / no-plugins) |
| Tools | `CreateTorrent`, `AddUrl`, `Log` |
| Automation | `Automation` (normal / alt-active / queue-full), `SmartSpeed` (schedule, big torrent, game open, Home Assistant presence, NordVPN on/off; lowest cap wins) |
| Torrent details | `DetailsFiles` (built-in / qBittorrent engine) |
| Help and tour | `Help`, `Tour` (step1 / step4 / last) |
| Personal wording drop | `VocabDrop` (celebrating / invalid-file / settings-fallback) |
| Docs site | `SiteHome`, `SiteFeature` |

78 boards on 24 pages. Every board has the Material 3 Expressive layer: tonal surfaces, a glass title bar and status strip, an ambient backdrop, ripple, gradient primary buttons, glowing focus, staggered entrances, large page headers and progress rings, all stilled by the motion Tweak or reduced motion. The canvas opens on the download machines page.

## Tweaks

These Tweaks are on every board, with the same names and defaults:

- `accent`: `#7C5CFF`
- `motion`: `true`
- `dark`: `true`

Boards that have stages also carry `stage`. List boards also carry `items`. Turning `motion` off stills every animation and transition, and `prefers-reduced-motion` does the same.

## Motion

Dramatic motion is used where it means something:

- the logo reveal on the splash
- the magnet-caught ripple and sheet
- flowing progress on active downloads
- the completion burst
- the error shake
- the drop glow
- the deployer pipeline
- the VPN shield and the kill-switch alarm

Everything else gets normal motion: staggered entrances, animated state changes, and hover, press and focus transitions.

The desktop app (`desktop/src/renderer/styles.css`) uses the same motion language. All of its motion sits under the `.motion` class, and the Motion setting and reduced motion still it.

## Review

The boards were reviewed from their source but not rendered. Board heights are estimates, and some boards can still change once they are rendered.

The Stageshow craft rules that fit app screens were applied: restraint, one accent plus status colours, stroke icons, and motion that always has a cause. The framing and filming steps do not apply to 1:1 app screens.

## Still open

- `Transfers` and `Settings` have more markup than the target size.
- `MagnetCaught` has no stage for a bad link.
- The NordVPN sign-in URL shown on the boards is illustrative. The real app uses the URL the NordVPN client returns.

## Product features (added 2026-11-28)

| Page | Boards |
| --- | --- |
| Tools page | `ToolsHome`, `ToolBase64`, `ToolConverter`, `ToolJsonTypes`, `ToolColour`, `ToolEditor` |
| Personal: language, comfort, look | `LanguageModes`, `FunLevel`, `SchoolMode`, `FocusModes`, `Narrator`, `DimSumSurprise`, `AppearanceEditor`, `LogoPicker` |
| Safety: confirmations, locks, two-step | `TwoKeyConfirm`, `LocksLadder`, `Authenticator`, `QrPairing`, `SupportDesk`, `VersionHistory` |
| System: Ollama, disks, Minecraft, updates, extensions | `Ollama`, `VirtualDisks`, `Minecraft`, `Updates`, `Extensions`, `ScheduledSettings` |
| App shell | `CommandPalette`, `TabStrip`, `ContextMenus`, `NotificationCentre`, `BulkSelection`, `AccessibilityMenu`, `RegexWorkbench` |
| Share a torrent as a link | `ShareDialog`, `SharePage` |
| Start-up, setup and fail safes | `QuitGuard`, `StartupSettings`, `CrashRecovery`, `SetupWizard`, `PageTours` |

Each board uses the real labels and states from the code, with a `stage` Tweak for its states. Where a board shows something the app doesn't do yet (for example a School mode PIN dialog or palette group headings), its sticky says so: treat those as proposals.
