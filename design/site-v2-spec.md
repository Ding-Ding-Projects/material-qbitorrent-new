# Material qBittorrent site v2: implementation spec

For the developer who rebuilds the static site (`site/_layout.py`, `site/site.css`, `site/download.js`) to match the v2 design boards. The boards are in the design canvas, page "landing site: Material qBittorrent site", below the original two site boards:

| Board | Real page(s) |
| --- | --- |
| `SiteHome2.dc.html` | `index.html` |
| `SiteFeature2.dc.html` | every article: `share-links.html`, `nordvpn.html`, `smart-speed-limits.html`, `download-goals.html`, `tools.html` (text), `safety.html`, `startup-fail-safes.html`, and `machines.html` |
| `SiteDownloads.dc.html` | new `download.html` (the `#download` section on the home page links here) |
| `SiteDemoFrame.dc.html` | `demo/index.html` around the app at `demo/app/` |
| `SiteSettingsPanel.dc.html` | site-wide Settings overlay (every page) |
| `SiteChangelog.dc.html` | new `changelog.html` |
| `SiteTools.dc.html` | new `tools-online.html` (or the interactive half of `tools.html`) |

Every fact and every line of copy on the boards comes from `README.md`, `site/_layout.py`, `site/download.js`, `.github/workflows/material_desktop.yaml`, `compose.yaml`, `appliance/files/mqb-banner` and the renderer feature modules. **Placeholders that must come from live data, not from the boards:** every SHA-256 value, file sizes, the run number, release dates, workflow durations, line counts, the Docker digest, the example IP `192.168.1.20`, and the decorative QR pattern. These are not facts.

Keep the existing rules: no external network requests at page load other than the GitHub release lookup that `download.js` already makes; fonts stay vendored (`fonts.css`); everything works without JavaScript except the pieces marked "script" below; and `<html class="motion">` stays the single switch for motion.

---

## 1. Design tokens

Put these in `site.css` under `:root` (dark default) and `:root[data-theme="light"]`. They match `desktop/src/renderer/styles.css`, so the reused renderer modules look right with no changes.

### Colour

| Token | Dark | Light | Use |
| --- | --- | --- | --- |
| `--accent` | `#7C5CFF` | `#7C5CFF` | Primary. The user can change it in Settings. |
| `--accent-on` | computed: `#FFFFFF` or `#0E0F14` | same | Text on the accent. Pick the higher contrast (the `siteColor()` function on the boards; WCAG relative luminance). |
| `--atext` | `color-mix(in srgb, var(--accent) 58%, #FFF)` | `color-mix(in srgb, var(--accent) 72%, #000)` | Accent used **as text** (eyebrows, links, gradient words). Plain `#7C5CFF` on `#0E0F14` is only about 4:1, which is under 4.5:1. |
| `--up` | `#FF8A3D` | `#FF8A3D` | Orange, for fills only |
| `--uptext` | `#FF8A3D` | `#B4500F` | Orange as text (about 5.1:1 on white) |
| `--ok` / `--oktext` | `#2FD38F` / `#2FD38F` | `#2FD38F` / `#11774D` | Success |
| `--err` | `#FF5470` | `#FF5470` | Danger, fills and rings only |
| `--teal`, `--blue` | `#00B3A4`, `#3D7BFF` | same | Category tints (always with dark `#0E0F14` text on top) |
| `--bg` | `#0E0F14` | `#F6F6FA` | Page |
| `--surface` | `#16171E` | `#FFFFFF` | Cards |
| `--high` | `#1E2029` | `#EEEEF5` | Raised controls, chips |
| `--top` | `#262935` | `#E4E5EE` | Highest |
| `--outline` | `#2C2F3B` | `#D9DAE4` | 1 px rings (drawn as `inset 0 0 0 1px`, not borders) |
| `--text` | `#ECEDF3` | `#15161C` | Body |
| `--muted` | `#A3A7B7` | `#565A6B` | Secondary text. At least 7:1 on `--bg` in both themes. |
| `--glass` | `rgba(14,15,20,.72)` | `rgba(246,246,250,.78)` | Title bar and banners, with `backdrop-filter: blur(18px) saturate(1.4)` |

High contrast (`html.hc`): `--muted: var(--text)`, `--outline: color-mix(in srgb, var(--text) 55%, transparent)`, and `.accentword` turns into solid text with a 6 px accent underline. No gradient text in high contrast.

### Type

| Role | Font | Size / line height / tracking |
| --- | --- | --- |
| Display (hero `h1`) | Space Grotesk 700 | `clamp(44px, 6.6vw, 92px)` / .98 / -0.045em |
| Article `h1` | Space Grotesk 700 | `clamp(48px, 7vw, 104px)` / .95 / -0.05em |
| Section `h2` (`.h2`) | Space Grotesk 700 | `clamp(36px, 5vw, 60px)` / 1.02 / -0.035em |
| Article `h2` | Space Grotesk 700 | 36px (28px under 640px) / 1.1 / -0.025em |
| Card title | Space Grotesk 700 | 22–24px |
| Eyebrow | Inter 700 | 13px, uppercase, 0.08em, colour `--atext` |
| Lead | Inter 400 | 19px / 1.6 (17px under 560px), `--muted` |
| Body | Inter 400 | 16–17px / 1.65–1.75 |
| Mono | JetBrains Mono 500 | 11–13px |
| Cantonese | `'Space Grotesk', 'Noto Sans HK', 'PingFang HK', 'Microsoft JhengHei', sans-serif` | No vendored CJK font; system fallback only. |

### Shape, space and motion

- Radii: pills `999px`; big cards 28–32px; bento tiles 32px; demo band 44px; fields 16px; chips 999px.
- Container: `max-width: 1200px; padding: 0 clamp(16px, 4vw, 40px)`.
- Section rhythm: 120px between home sections (80px under 560px).
- Easing: `--spring: cubic-bezier(.34,1.56,.64,1)` (pop), `--rise: cubic-bezier(.2,.9,.3,1.15)` (entrances), linear for loops.
- Shadows: primary pill `0 12px 40px -10px color-mix(in srgb, var(--accent) 70%, transparent)`; floating cards `0 30px 70px -10px rgba(0,0,0,.7)`.
- Focus: `outline: 2px solid var(--accent); outline-offset: 3px` plus the house glow `0 0 0 6px color-mix(accent 28%), 0 0 22px 2px color-mix(accent 38%)`. It must never be removed.
- Targets: 44px minimum; 52px with "Larger touch targets" (`html.lt`).

---

## 2. Site shell (every page)

```html
<html lang="en" data-theme="dark" class="motion">   <!-- motion toggled by the existing inline script -->
<body>
  <a class="skip" href="#main">Skip to content</a>
  <div class="aurora" aria-hidden="true"><i></i><i></i><i></i><i></i><b></b></div>
  <header class="bar">
    <div class="wrap barrow">
      <a class="brand" href="index.html"><img src="icon.png" alt=""><span>Material qBittorrent</span></a>
      <nav class="mainnav" aria-label="Site">… links with aria-current="page" …</nav>
      <button class="search" aria-keyshortcuts="Control+Shift+F" aria-haspopup="dialog">Search everything <kbd>Ctrl Shift F</kbd></button>
      <div class="tools" role="group" aria-label="Page tools">
        <button id="btn-a11y" aria-label="Accessibility" aria-keyshortcuts="Alt+Shift+A" aria-expanded="false">…</button>
        <button id="btn-lang" aria-label="Language: English" aria-expanded="false">…</button>
        <button id="btn-notify" aria-label="Notifications, 2 new" aria-expanded="false">… <span class="badge" aria-hidden="true">2</span></button>
        <button id="btn-settings" aria-label="Settings" aria-haspopup="dialog">…</button>
      </div>
      <a class="pill sm" href="download.html">Download</a>
      <button class="menu-btn" aria-label="Menu" aria-expanded="false">…</button>  <!-- under 960px -->
    </div>
    <div class="wrap tabrow">
      <nav aria-label="Open pages"><div class="tabs" role="list">
        <div role="listitem" class="tabw on"><a class="tab" href="…" aria-current="page"><i></i>Home</a><button class="tabx" aria-label="Close tab Home">×-icon</button></div>
        …
      </div></nav>
      <button class="newtab" aria-label="New tab catalogue" aria-expanded="false">+</button>
    </div>
  </header>
  <main id="main">…</main>
  <footer class="foot">…</footer>
</body>
```

- Without JavaScript the tab row shows every page as plain links, and the four icon buttons are hidden (`html:not(.js) .tools, html:not(.js) .newtab { display: none }`).
- The menu button opens the same `nav` links as a sheet under 960px.
- Footer: brand + licence line; three link columns (Product, Docs, Project); the **not-code-signed** note (`role="note"`); a base row with the provenance stamp `Updated <date> · version <v> "<code name>"`, "Documents version <v>", "Print / PDF edition" and "License".

---

## 3. Sections and markup patterns

### Home (`index.html`)

1. **Hero** `section.hero` (2 columns, 1 under 960px). Left: `a.newchip` (version and code name, then "New · Download machines"), `h1.h1` made of `span.w` words with `--i` for the stagger, the accent words in `span.accentword`, `p.lead`, `.ctas` (`a.pill.xl` "Download for <platform>" with `data-asset="auto"` and `a.tonal` "Try the demo" pointing at `demo/`), `.trust` row. Right: `figure.shot role="img" aria-label="…"` with every child `aria-hidden`:
   - `.awin` app window: `.atb` title bar (logo, three tabs, VPN chip) and five `.arow` rows (icon, name, speed, `.bar2 > span.live` with `--p` final percent and `--t` loop time).
   - `.mcard` download machine card: header, `.mlbl` with six stacked `span`s (`--k` 0…5) and the `.still` one ("Copying files out"), `.mprog`, `.vpnchip`.
   - three `span.fc` file chips with `--d`, `--dx`, `--dy`.
   - `.folder` SVG labelled "Torrents".
   - `.sharecard` with the trycloudflare link.
2. **Marquee** `section.marq aria-label="Everything else it does"`: two `.track2` rows (`role="list"`), each holding its chips **twice**; the second copy has `class="dup" aria-hidden="true"`.
3. **Bento** `section#features`: `.bento` 12-column grid of `article.tile` (`span6 row2` for Download machines, `span3` ×4, `span4` ×6). Each tile: `.ill aria-hidden` mini illustration, `h3`, `p`, `a.more` (real link). The Download machines tile also lists the five machine makers as chips.
4. **Story** `section#story`: `.story` 2 columns; left `.stage.sN` (`role="img"`, `aria-label` updated per step) with `.dn-*` nodes; right `ol.steps` of `button.step aria-pressed`. The caption row has a "Play the story" button.
5. **Demo band** `section#demo`: `.demo` with copy plus `a.pill.xl` to `demo/`, and a `.frame` browser mock (bar, demo banner, three rows).
6. **Gallery** `section#gallery`: `.gal` of `button.shotbtn` holding `<img src="screens/machines.png" alt="…" loading="lazy" width height>` and a caption. A click opens a `<dialog>` lightbox.
7. **Downloads** `section#download`: `.dlgrid` = `.dlmain` (detected platform, big pill, SHA-256 row with a Copy button) plus `.plist` of the other platforms and "All downloads and checksums", then `p.relline[data-release-line] role="status"`.
8. **Comparison** `section#compare`: a real `<table>` with a `caption.sr`, `th scope`, and the "us" column tinted.
9. **Status** `section#status`: three `.stcard` (Verified / Logic tested / Not verified) with the README lists word for word.
10. **FAQ** `section#faq`: a filter `.field` with the regex button, `role="status"` count, then `.faq` items: `h3 > button.q aria-expanded` plus `div.a`. Without JS, use `<details><summary>` (the same styles apply to `details[open]`).

### Article template (`article()` in `_layout.py`)

`div.ahero` (breadcrumb `nav aria-label="Breadcrumb"`, eyebrow, `h1.ah1` with one `.accentword`, lede, `div.atool role="toolbar"` with stamp, Read aloud, Copy link, Print / PDF edition, Try it in the demo) and then `div.layout` = `nav.toc` (sticky, progress bar `role="progressbar"`, links with `aria-current="location"` on the current one, "Search docs" button) + `article.doc` of `section#id` blocks. Each `h2` has a hover `a.anchor` "Link to this section". Use these illustration slots per article: Share links = dialog steps, mode flows, limits panel; NordVPN = server flip plus two kill switches; Speed = rule chip plus cap drop; Goals = flag bar; Safety = typed phrase plus held button; Start-up = quit list. Then `aside.callout` "Try … in the demo", `.trouble` cards, `.related` cards and the `.og` link preview. `_layout.py` keeps building sections from the same `(id, heading, html)` tuples; add an optional `illo` HTML string per section.

### Downloads (`download.html`)

`.relcard role="status"` with three states (looking up with a spinner, found, failed with "Try again"), `.pgrid` of six `article.pc` (`.det` + `.detchip` on the detected one; Docker shows `.cmd` with Copy instead of a button), the `.warnbox` note, `#sha` (OS `role="tablist"` + `.cmd`, hash table), `#appliance` (`ol.ol` + `.con`), `#docker` (commands + ports card), `#deployer` (target `role="radiogroup"` + progress), build-from-source card.

### Demo (`demo/index.html`)

`div.dbanner role="region" aria-label="Demo"` (sticky): DEMO tag, message "Demo — runs in your browser. Sample torrents and pretend machines. Nothing is downloaded, uploaded or saved to your computer.", buttons **Take the tour**, **Show setup**, **Reset demo**, link **Back to the site**. Below it the app at `demo/app/` in an `<iframe title="Material qBittorrent demo">` or inline. The buttons talk to the app with `postMessage({type: 'tour' | 'setup' | 'reset'})`; Reset asks first (`role="alertdialog"`) and then shows a status toast.

### Changelog (`changelog.html`)

Built by `_layout.py` from the GitHub releases JSON fetched at build time (fallback: a link to the releases page). Sticky `.cbar role="search"` (filter, regex, kind chips, "Export as Markdown", live count), then `ol.tl` of `li.rel` (the latest gets `.latest`), each with title, chips (run, tag, built-from SHA, date), the not-code-signed line, bullets, timing chips and `<details class="assets">` table.

### Tools (`tools-online.html`)

`.tgrid` of four `section.tool`: Base64, Colour picker, JSON types, File converter, plus a find-a-tool field with an empty state.

---

## 4. Animation recipes (all keyed off `html.motion`)

Rule for every recipe: the animation only runs under `.motion` (which the existing inline script sets only when `prefers-reduced-motion` is not `reduce` and the user's Motion setting is not Off), and a global `@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important } }` stays as the backstop. The **static fallback** column is what you see with motion off. It must be a meaningful still frame, not an empty one.

| Piece | Cause | Recipe | Static fallback |
| --- | --- | --- | --- |
| Aurora | Ambient brand, slow | 4 blurred radial blobs (`filter: blur(70px)`), each `animation: auX 32–50s ease-in-out infinite alternate` translating 120–220px and scaling 0.9–1.2. Dot grid `b` is static and masked. | Blobs sit still |
| Headline words | Page arrives | `@keyframes wordIn {from {opacity:0; transform: translateY(.5em) rotate(4deg)}}`, `.7s var(--rise)`, delay `calc(var(--i) * 70ms)` | Words in place |
| Accent sheen | Draws the eye to the key idea once it has landed | gradient text `background-size: 200%`, `sheen 6s linear 1s infinite` moving `background-position` | Static gradient |
| Hero product shot | Tells the download machine story | One **12 s** timeline shared by every part. `.mlbl span`: `slot 12s infinite`, delay `calc(var(--k) * 2s - 12s)` (each label shows for 2 s). `.mprog span`: width 0 → 12 → 24 → 36 → 100% at 16/33/50/66%. `.vpnchip` greys until 33%. `.fc`: hidden until 66%, flies to `translate(var(--dx), var(--dy))` by 82%, fades by 86%, staggered 0/.35/.7 s. `.folder` bounces at 80%. `.sharecard` pops in at 88% with the spring. `.mcard` fades and greys at 94% ("Machine deleted"). | The "Copying files out" label (`.still`), full bar, VPN on, the file chips resting at the folder, the share card visible |
| Live transfer bars | Downloads progress | `.bar2 span.live { animation: grow var(--t) linear infinite alternate }` from `--p - 18%` to `--p`, plus a shimmer `::after` (`translateX(-100% → 100%)`, 1.6 s) | Bars at `--p` |
| Marquee | More features than fit | `.track2 { animation: marq 60s linear infinite }` to `translateX(-50%)`, second row reversed at 70 s; paused on `:hover` and `:focus-within`; plus a Pause button | `flex-wrap: wrap`, `.dup` hidden: a static chip cloud |
| Bento: machines | Machines float, files drip into the folder | `bob 6s` on `.mm` with a per-tile `--r` rotation; `.drip` `3s` translate to `--dx, 150px` and fade | Tiles placed, no drips |
| Bento: QR | Someone scans the link | `.qrscan` line `translateY(0 → 88px)` 3 s ease-in-out | Scan line hidden |
| Bento: VPN | Server rotation | Two faces with `backface-visibility: hidden`; `flipA` and `flipB` rotateX 0 → -180° at 42–50%, 8 s | Front face (Japan #712) |
| Bento: speed | Rule activates, the cap drops | 7 s: the rule chip glows at 48%, the number stack slides (`10 MB/s` up, `1 MB/s` in), the bar width goes from 92% green to 14% orange | Rule lit, `1 MB/s`, short bar |
| Bento: goal | Goal reached | The bar fills 0 → 60% by 55%, the flag wiggles at 56–68%, "Paused at 60%" pops at 60% | Bar at 60%, label shown |
| Bento: palette | Colours being tried | Swatches `swPop 4s` with a 0.15 s stagger | Static swatches |
| Bento: safety | Held button | `.hold span` width 0 → 100% (5 s, ease-in) | Empty track |
| Bento: console / deployer | Boot output, deploy steps | Lines `typeIn 1s steps(30)` (max-width 0 → 100%), delay `--i * .5s`; steps slide in with `--i * .25s` | Full text |
| Tile hover | Pointer interest | `transform: translateY(-6px)` with the spring transition | No lift (the ring still changes) |
| Story diagram | User picks or plays a step | Class `.s1…s4` on `.stage`; every node has `transition: all .7s var(--spring)`; peers animate only at `.s3` | Nodes jump straight to the step's state |
| Demo button | Invites a click | `ping 2.4s ease-out infinite` box-shadow ring on `.pill.xl` (not in the hero) | No ring |
| Article TOC progress | Reading position | `width` transition .5s | Instant |
| Share dialog steps | Dialog progress | `.sst` `stIn .5s`, delay `--i * .6s`; `.lrow` pops after 2.4 s; the "Ready" spinner rotates | All steps shown, links shown |
| Mode flows | Data path | `.pkt` `translateX(var(--run))` 2.4 s linear | Packets hidden; the dashed wire still shows the path |
| Expiry ring | User picks an expiry | `stroke-dashoffset` transition .6s spring | Instant |
| Jump highlight | Palette or TOC jump | `.highlight` ring plus `flash 1.2s ease-out 3` (expanding box-shadow), then the class is removed after 3.6 s | Static 3 px ring, then removed |
| Overlays | User opens one | `popIn .28s` (translateY -8 px, scale .96); palette `paletteIn .32s`; settings drawer `drawerIn .45s` from +60 px | Appear instantly |
| Ripple | Press feedback | The house `::after` radial scale ripple (already in `app.css`) | None |
| Detected download card | Points at the right file | `detGlow 3s` ×2 only | Static 2 px ring |
| Narrator equaliser | Speech is playing | Four bars `scaleY(.3 → 1)` .9 s, staggered | Static bars |

The **Calm** mode and **School mode** both remove `.motion` as well (same switch, no extra CSS).

---

## 5. Pure CSS vs script

**Pure CSS (no JS):** aurora; headline entrance; the whole hero product shot loop; live bars; marquee (and its static fallback); every bento mini illustration; tile hovers; console typing; FAQ via `<details>`; asset tables via `<details>`; TOC sticky layout; anchors; responsive tab overflow; not-code-signed notes; print stylesheet.

**Tiny scripts (each one small, deferred, progressive enhancement, under `site/js/`):**

| Script | What | Size goal |
| --- | --- | --- |
| `download.js` (exists) | Release lookup; add: detected-card class `.det`, code name and run into `[data-release-name]`, sizes, SHA-256 from the release body table into `[data-sha]`, the "Try again" button, and the footer stamp | +40 lines |
| `copy.js` | `[data-copy]` buttons: `navigator.clipboard.writeText`, label "Copied" for 1.8 s, `role="status"` announce | 20 lines |
| `story.js` | Steps set `.sN` and `aria-pressed`; Play steps through with 2.2 s timeouts (a single jump when motion is off); IntersectionObserver advances the step while the section is in view | 40 lines |
| `toc.js` | IntersectionObserver sets `aria-current="location"` and the progress width; TOC and palette jumps add `.highlight` for 3.6 s | 30 lines |
| `shell.js` (ES module) | Imports the reused renderer modules (section 6) and wires the title bar, tabs, palette, menus, overlays and settings | glue only |
| `tools-online.js` (module) | Imports `features/tools/*-core.js` for the four tools | glue only |
| Narrator | `speechSynthesis` reading `article.doc` section by section; uses `features/personal/narration.js` voice and rate settings | inside `shell.js` |
| FAQ, changelog and docs filters | `rank()` / `parseRegexQuery()` from `shell/fuzzy.js` plus `attachRegexBuilder` | inside `shell.js` |

`html.js` is added by the inline head script, so CSS can hide JS-only controls when scripts do not run.

---

## 6. Site-wide features and where each one lives

Plan: copy `desktop/src/renderer/shell/`, `desktop/src/renderer/regex/`, `desktop/src/renderer/regex-builder.js` and the needed `desktop/src/renderer/features/**` into `site/vendor/renderer/` at build time (a step in `_layout.py`: `shutil.copytree` with an allow-list; no bundler, native ES modules). Give the modules a site `ctx` shim: `store` = `localStorage` under the `mqb.site.` prefix; `api` = `null`; `call()` throws "Not available on the website"; `notify` = the site notifier; `t` = the language module; `switchView` = navigate. Any feature that needs `call()` (Ollama, disks, Minecraft, external editor, updates) is **not** offered on the site.

| Feature | Home in the design | Reused module(s) | Notes |
| --- | --- | --- | --- |
| Command palette, Ctrl+Shift+F | Title bar search pill; all boards (`palette-open` stages) | `shell/palette.js` (`createPalette`), `shell/fuzzy.js` | `getEntries` = a build-time `search-index.json` from `_layout.py`: pages, every `h2` section (`#id`), every setting (with a live control: theme segmented, motion switch, language segmented, high-contrast switch), every article. Enter navigates and adds `.highlight` to the target. |
| Jump to section with highlight | SiteHome2 `jump-highlight`, SiteFeature2 `toc-jump` | `shell/where.js` (`#where=` links) | Also used by "Copy link to section". |
| Browser-style tabs of open pages | Title bar second row (all boards) | `shell/tabs.js`, `shell/tabstate.js` | Every page is open by default; closing is stored; "New tab catalogue" (+) lists closed pages with Reopen and **Open every tab**; the empty text is "Every tab is open". Adaptation: `HOME_TAB` and `TAB_ORDER` are app constants, so pass the site page list in (small parameter change in the copy, or a wrapper). The home tab has no close button. Ctrl+W and Ctrl+T are browser shortcuts, so on the site only show them as hints inside the catalogue and do not bind them. |
| Accessibility menu | Title bar (all boards); `a11y-menu` stage | `shell/a11y.js` (`createA11yMenu`) | Text size 85–200%, high contrast, larger touch targets, Motion System/On/Off; Alt+Shift+A. Text size scales `html { font-size }`, so site CSS must use `rem` for type (convert the px sizes above with 16px = 1rem). |
| Language (English / Cantonese / Bilingual) | Title bar; hero headline switches (SiteHome2) | `features/personal/language.js`, `translate.js`, `dictionary.js` | Sets `lang` on changed elements. Code, commands and file names stay as they are. |
| Notifications centre | Title bar bell with an unread badge; `notifications` stage | `shell/notify.js` (`createNotifier`) | Site events: release found, link copied, settings restored, demo reset, dim sum surprise. Search with the regex builder; empty text "No notification matches your search." |
| Settings panel (overlay) | Gear button; SiteSettingsPanel board | `shell/settings-ui.js` pattern, plus the feature modules below | A right-hand drawer, `role="dialog" aria-modal`, focus trapped (`shell/dom.js trapFocus`), Esc closes and focus goes back to the gear. |
| Theme, accent, appearance editor, logo | Settings > Appearance | `features/look/theme.js`, `appearance-editor.js`, `logo-customization.js`, `logo.js` | The accent recolours the page live; `--accent-on` is recomputed. |
| Fun level, emoji switch | Settings > Fun level | `features/personal/funny-emoji.js`, `funny.js` | Off / Light / Playful / Silly |
| School mode | Settings > School mode | `features/personal/school-mode.js`, `pin.js` | Also removes `.motion` |
| Focus / Calm and timer | Settings > Focus modes | `features/personal/adhd-modes.js`, `timer.js` | Focus hides the marquee, gallery and decorative illustrations; Calm reduces colour and removes `.motion`. |
| Narrator, read this page aloud | Article toolbar "Read aloud", context menu "Read aloud from here", Settings > Narrator; SiteFeature2 `read-aloud` | `features/personal/narration.js` | A sticky narrator bar with Pause and Stop; the section being read gets `.reading`. |
| Dim sum surprise | Settings > Dim sum surprise; shown as a notification | `features/personal/dim-sum.js`, `dishes.js` | |
| Scheduled settings | Settings > Scheduled settings | `features/system/scheduled.js`, `schedule-core.js` | Only theme, motion and sounds on the site |
| Local version history of site settings | Settings > Version history | `features/safety/history.js` (`wrapSettings`, `recordChange`) | Restore buttons; secrets never involved |
| Export / import settings | Settings > Export and import | small glue: JSON of `mqb.site.*` keys | File name `material-qbittorrent-site-settings.json` |
| Element locks and the "clear locks" recovery | Settings > Locks; context menu "Lock this control (K)" | `features/safety/locks.js`, `super-confirmation.js`, `confirm.js` | Recovery line: "Locked out? Use Clear all locks and type clear locks, or clear this site's data in your browser settings. Locks are a convenience, not security." |
| Regex builder beside every search | Palette, docs search, changelog filter, FAQ filter, notifications, settings search, tools search | `regex-builder.js` (`attachRegexBuilder`), `regex/workbench.js` | Alt+R; kinds: Contains, Any of the words, All of the words, Starts with, Ends with, Whole word, Does not contain; an invalid pattern shows "That regular expression is not valid." |
| Context menu on every element | SiteHome2 and SiteFeature2 `context-menu` stages | `shell/menu.js` (`createMenu`), `shell/ctxmenu.js` (`genericItems`) | Items with working keys while the menu is open: Copy link to section **C**, Open in new tab **T**, Read aloud from here **R**, Lock this control **K**, Print / PDF edition **Ctrl+P**, Search everything **Ctrl+Shift+F**. Opens on right-click, Shift+F10 and the Menu key; has a Filter field. |
| Info buttons beside controls | Settings rows, downloads SHA, limits panel, tool cards | `shell/popover.js` (`openPopover`), `shell/explain.js` | Real `<button class="info" aria-label="About: …">` that open a popover (the `title` is only a fallback). |
| Truthful empty states | Palette, FAQ, changelog, notifications, settings search, tools, New tab catalogue | `shell/decorate.js` (`decorateEmptyStates`) | They say what was searched and how to get out (Clear button). |
| Collapsible filters | Settings "Filters", changelog asset tables | `shell/collapse.js` (`setupCollapsibles`) | State saved |
| Changelog page from release notes, with filter and export | SiteChangelog | `_layout.py` build step plus `fuzzy.js` | Parses the notes format written by `material_desktop.yaml` (title line, bullets, timing, source size, assets table). Export as Markdown. |
| "Updated" stamp with version and code name (front provenance) | Footer stamp, article toolbar, release card | `shell/provenance.js` (`formatUpdated`, `provenanceOf`, `statusLine`) | Build date from `_layout.py`; version from `desktop/package.json`; code name from the latest release tag, else omitted (never guessed). |
| Tools in the browser | SiteTools | `features/tools/base64-core.js`, `convert-core.js`, `typegen.js`, `color-core.js` | Image conversion uses canvas; nothing is uploaded. |
| Status card | Home `#status` | none (static from README) | Update it with every README "What is verified" change. |
| Screenshot gallery | Home `#gallery` | none | `screens/machines.png`, `magnet.png`, `rss.png` + a `<dialog>` lightbox |
| Download button that resolves the verified latest installer | Hero pill, home downloads, downloads page | `download.js` | Only points at a release that `download.js` found through `releases/latest` and whose tag matches `material-v…-r…`; otherwise the releases page. |
| Dim sum release code names | Hero chip, downloads, changelog, footer | `download.js` (from the tag) | List in `material_desktop.yaml` |
| Social link preview | Article end (`.og` card); existing `og:` meta | `og.png` | Per-article `og:title`/`og:description` already exist. |
| Print / PDF edition | Footer, article toolbar, context menu | `print.css` | `@media print`: hide the bar, tabs, aurora, marquee, overlays and illustrations; expand all `<details>`; show link URLs after links; black on white; page breaks before `h2` in articles. |
| Demo | Home demo band, article callouts, Demo tab | `demo/` | Banner on SiteDemoFrame |

---

## 7. Responsive breakpoints

The boards use container queries on `.page` (`container: site / inline-size`). On the real site use the same numbers as media queries:

| Width | Changes |
| --- | --- |
| ≥ 1200 | As the boards at 1440: container 1200, hero in 2 columns, bento 12 columns |
| ≤ 1000 | Downloads platform grid 3 → 2 columns |
| ≤ 960 | Main nav hidden, menu button shown; the search pill becomes a 44px icon; hero 1 column (the product shot goes under the copy, 580px tall); bento 6 columns (`span6`/`span4` → full, `span3` → half, no `row2`); story 1 column (diagram not sticky, 340px); demo band 1 column; gallery 2 columns; downloads and status 1 column; article TOC above the content (not sticky); related 1 column; footer 2 columns |
| ≤ 760 | Settings drawer full width with the rail as a horizontal scroller; demo rows drop the speed column |
| ≤ 640 | Article: modes and privacy grids 1 column, callout stacks, `h2` 28px, link rows wrap |
| ≤ 560 | Brand text and the Download pill in the bar hidden (the icon stays); Language button moves into the menu; hero shot 480px tall with the window flat (no 3D tilt), machine card 240px, folder 120px, file flights shortened (`--dx: 60px`); all bento tiles full width; sections 80px apart; gallery 1 column; CTAs and the demo pill full width; comparison cells 12px padding |
| **320 check** | Must pass at 320 CSS px with **no horizontal scroll** (test `document.documentElement.scrollWidth <= 320`): the bar holds the logo, search icon, accessibility, notifications, settings and menu (6 × 44 = 264px plus padding = OK; Language is in the menu); the tab row scrolls inside itself (`overflow-x: auto`, fade mask); `h1` clamps to 44px; long strings (`trycloudflare.com` links, SHA-256, `ghcr.io/…`, file names) use `overflow-wrap: anywhere` or ellipsis; `.cmd` rows wrap; the comparison table switches to stacked rows (`display: block` per row, `th` above two `td`s); palette `width: calc(100% - 24px)`; popovers become bottom sheets (`left: 8px; right: 8px; width: auto`). Also check at 200% text size and with Larger touch targets on. |

---

## 8. Accessibility checklist (must pass)

- Text contrast ≥ 4.5:1 everywhere (use `--atext`, `--uptext`, `--oktext` for coloured text; on accent fills use the computed `--accent-on`). Large display text is also ≥ 4.5:1, so the gradient words stay readable over the aurora.
- Every animated illustration is `aria-hidden`, with one text alternative on its `figure`/container (`role="img"` + `aria-label`). The story diagram's label changes with the step.
- Real `<a>` for navigation and `<button>` for actions; icon-only buttons have `aria-label`; toggles use `aria-pressed`, `aria-expanded` or `role="switch"`; radio sets use `role="radiogroup"` / `role="radio"` + `aria-checked`.
- Overlays: dialogs with a label, focus moves in, a focus trap for modal ones, Esc closes, focus goes back to the opener. Live counts use `role="status"`.
- Marquee: pauses on hover and focus, has a visible Pause button, and is static with motion off (WCAG 2.2.2).
- Keyboard: Ctrl+Shift+F palette, Alt+Shift+A accessibility, Alt+R regex builder in a focused search field, Shift+F10 context menu, Esc closes the top overlay.
- Skip link to `#main`.

---

## 9. Assets

- **No new external assets.** All icons are inline stroke SVG (24 × 24, `stroke-width` 2–2.6, round caps), copied from the boards or from `shell/dom.js svg()`.
- Existing: `icon.png`, `og.png`, `social-preview.png`, `screens/*.png`, `fonts/*.woff2` (Inter 400/500/600, Space Grotesk 500/700, JetBrains Mono 500).
- Optional: more `screens/` captures for the gallery (Share link dialog, settings drawer), taken from the real app. Do not use board mock-ups as screenshots.
- No CJK web font; Cantonese uses system fonts.
- Flags in the VPN tile are CSS gradients (Japan: a radial gradient; Netherlands: three stripes). No image files.
- The QR in the Share links tile is decorative markup generated at build time from a seeded pattern. Mark it `aria-hidden` and never call it scannable. (A real scannable QR can come from `features/safety/qr.js` if wanted.)
