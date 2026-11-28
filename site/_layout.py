# Builds the static site pages from small bodies so every page shares one shell.
import pathlib, html, json, shutil, datetime
HERE=pathlib.Path(__file__).resolve().parent
VERSION=json.loads((HERE.parent/'desktop'/'package.json').read_text())['version']
BASE='https://ding-ding-projects.github.io/material-qbitorrent-new/'
REPO='https://github.com/Ding-Ding-Projects/material-qbitorrent-new'
OG_ALT='Material qBittorrent: download inside a throwaway machine and keep only the files'
NAV=[('index.html','Home'),('machines.html','Download machines'),('features.html','Features'),('docs.html','Docs'),('index.html#download','Download')]
def page(fname,title,desc,body,script=False):
    nav=''.join(f'<a href="{h}"{" aria-current=\"page\"" if h==fname else ""}>{l}</a>' for h,l in NAV)
    return f'''<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)}</title>
<meta name="description" content="{html.escape(desc)}">
<meta property="og:title" content="{html.escape(title)}">
<meta property="og:description" content="{html.escape(desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Material qBittorrent">
<meta property="og:url" content="{BASE}{'' if fname=='index.html' else fname}">
<meta property="og:image" content="{BASE}og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{html.escape(OG_ALT)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{html.escape(title)}">
<meta name="twitter:description" content="{html.escape(desc)}">
<meta name="twitter:image" content="{BASE}og.png">
<meta name="theme-color" content="#0E0F14">
<link rel="canonical" href="{BASE}{'' if fname=='index.html' else fname}">
<link rel="icon" href="icon.png">
<link rel="stylesheet" href="fonts.css">
<link rel="stylesheet" href="app.css">
<link rel="stylesheet" href="site.css">
<style>.nav .nav-demo{{height:38px;padding:0 18px;color:var(--accent-on);text-decoration:none}}.nav .nav-demo:hover{{color:var(--accent-on)}}.hero .btn.demo{{border-color:var(--accent)}}.feature.demo-card{{border-color:var(--accent);background:color-mix(in oklab,var(--accent) 12%,var(--surface))}}</style>
<script>document.documentElement.classList.toggle('motion', !matchMedia('(prefers-reduced-motion: reduce)').matches)</script>
</head>
<body>
<div class="backdrop" aria-hidden="true"></div>
<nav class="nav" aria-label="Site"><a class="brand" href="index.html"><img src="icon.png" alt="">Material qBittorrent</a>{nav}<a class="btn primary nav-demo" href="{DEMO}">Try the demo</a></nav>
<main>
{body}
</main>
<footer class="site">Material qBittorrent is free and open source (GPL-2.0-or-later), based on qBittorrent. No account needed. · <a href="{REPO}" style="color:inherit">Source</a> · <span class="docver">Documents version {VERSION}</span></footer>
{'<script src="download.js" defer></script>' if script else ''}
</body>
</html>
'''
FEATURES=[
 ('Download machines','Every torrent runs inside its own throwaway Ubuntu or Windows 11 machine. Only finished files reach your computer.','machines.html'),
 ('Share links','Send a finished torrent to a friend with a link that works from anywhere, through a free Cloudflare Quick Tunnel or a disposable Docker server.','share-links.html'),
 ('Smart speed limits','Slow down on a schedule, while a game is open, while a big torrent runs, or from Home Assistant. The lowest cap wins.','smart-speed-limits.html'),
 ('Download goals','Stop a torrent at a percentage or a size and keep what you have.','download-goals.html'),
 ('Tools','Base64, file converter, type generator, colour picker, editor hand-off and more, all on your computer.','tools.html'),
 ('Safety features','Typed-phrase confirmations, an authenticator, an unlock ladder, version history and a recovery desk.','safety.html'),
 ('Start-up and fail safes','Start with your computer, start minimized, and get a warning before quitting while work is running.','startup-fail-safes.html'),
 ('Magnet links everywhere','Click a magnet link in your browser and it opens here with a live preview. Paste hashes, links to .torrent files, or drop files.','features.html#magnets'),
 ('RSS and search','Follow feeds, let rules download new items, and search with qBittorrent plugins.','features.html#rss'),
 ('Automation','Share limits, a download queue, slower speeds on a schedule, and a watched folder.','features.html#automation'),
 ('Self-hosted web app','Run it in Docker on your network with an owner account, and harvest finished files over FTP.','features.html#hosted'),
 ('NordVPN with a kill switch','Torrent traffic goes through NordVPN. If the tunnel drops, the kill switch holds and torrents pause.','nordvpn.html'),
 ('Appliance image','A bootable image for a spare PC or a VM that starts everything by itself.','features.html#appliance'),
 ('One-click deployer','Deploys to this PC or a Docker host over SSH, with the source of its release bundled inside.','features.html#deployer'),
]
DEMO='demo/app/index.html'  # built by build_demo() below
DEMO_CARD=f'<a class="feature demo-card" href="{DEMO}"><span class="state seeding">Demo</span><h3>Try every feature in your browser</h3><p>The real app window with simulated torrents, download machines, share links and tools. Nothing is installed, downloaded or uploaded.</p></a>'
REL=REPO+'/releases'  # fallback target; download.js swaps in the real file of the latest release
index=f'''<section class="hero">
<div><span class="state seeding">New · Download machines</span>
<h1>Download inside a throwaway machine. Keep only the files.</h1>
<p>Material qBittorrent can run every torrent inside its own Ubuntu or Windows 11 machine on Multipass, VirtualBox, VMware, Hyper-V or Windows Sandbox. When a download finishes, its files are copied into your folder and the machine deletes itself. Machines are set up for you, NordVPN included if you want it.</p>
<div class="acts"><a class="btn primary" href="{REL}" data-asset="auto">Download the app</a><a class="btn demo" href="{DEMO}">Try the demo</a><a class="btn" href="machines.html">How download machines work</a></div></div>
<div class="stage" aria-hidden="true"><span class="vm a">Ubuntu</span><span class="vm b">Windows 11</span><span class="vm c">Ubuntu</span><span class="drop"></span><span class="folder">Your folder</span></div>
</section>
<section><h2>Everything you expect, redesigned</h2><p style="color:var(--muted)">A Material Expressive interface with motion that respects reduced motion, and no account needed.</p>
<div class="features">{''.join(f'<a class="feature" href="{h}"><span class="state downloading">{t.split()[0]}</span><h3>{t}</h3><p>{d}</p></a>' for t,d,h in FEATURES)}</div></section>
<section id="download"><h2>Download</h2>
<div class="downloads">
<a href="{REL}" data-asset="windows-installer">Windows installer<small>Installs with automatic updates</small></a>
<a href="{REL}" data-asset="windows-portable">Windows portable<small>A single .exe, nothing to install</small></a>
<a href="{REL}" data-asset="linux">Linux AppImage<small>Also a .deb on the releases page</small></a>
<a href="https://github.com/Ding-Ding-Projects/material-qbitorrent-new/pkgs/container/material-qbittorrent">Docker image<small>ghcr.io/ding-ding-projects/material-qbittorrent</small></a>
<a href="{REL}" data-asset="appliance">Appliance image<small>.qcow2 for VMs, .img.gz for disks</small></a>
<a href="{REL}" data-asset="deployer">Deployer<small>One-click deployment app</small></a>
</div>
<p class="release-line" data-release-line role="status">Every button opens the releases page until the latest release has been looked up.</p>
<p class="release-line">The installers are not code-signed, so Windows SmartScreen may warn before you run one. Each release lists the SHA-256 of every file.</p></section>
<section><h2>No account needed</h2><p style="color:var(--muted);max-width:760px">The desktop app never asks you to sign up. Only the self-hosted web app has an owner account, created by whoever sets it up.</p></section>'''
machines=f'''<article class="doc">
<span class="state seeding">Flagship</span>
<h1>Download machines</h1>
<p>Download machines keep torrents away from your computer. Each torrent can run inside its own throwaway machine, or several can share one machine you keep. Your computer only ever receives the finished files.</p>
<img src="screens/machines.png" alt="The Machines tab in Material qBittorrent">
<h2>How it works</h2>
<ol><li>You add a torrent: a magnet link, a .torrent file, or a link from your browser.</li>
<li>Material qBittorrent creates a machine for it (or uses your shared machine). Ubuntu machines get qbittorrent-nox; Windows 11 machines get qBittorrent. Both have the Web UI turned on and a strong random password.</li>
<li>If you turned on NordVPN, the machine installs it, connects to a P2P server and turns on a kill switch before any torrent starts.</li>
<li>The torrent downloads inside the machine. When it finishes, qBittorrent copies it into a shared outbox, and the app moves it into the download folder you chose.</li>
<li>A disposable machine deletes itself once its files are out. A kept machine stays for your next downloads.</li></ol>
<h2>Choose how</h2>
<ul><li><b>One per download</b> keeps every torrent apart. <b>One shared machine</b> is quicker for many small downloads.</li>
<li><b>Ubuntu</b> or <b>Windows 11</b>.</li>
<li><b>Delete it</b> after the download, or <b>keep it</b>.</li>
<li><b>Provider</b>: Multipass (Ubuntu), VirtualBox, VMware Workstation or Fusion, Hyper-V, or Windows Sandbox (always wiped when it closes).</li></ul>
<h2>Fully automatic</h2>
<p>Missing tools are installed for you: Multipass, Vagrant and VirtualBox with winget on Windows or Homebrew on a Mac, plus the Vagrant VMware plugin. Your system shows its own permission prompt when it needs one. VMware Workstation or Fusion, Hyper-V and Windows Sandbox are part of your system or a separate VMware install, so the app tells you exactly what to turn on.</p>
<h2>NordVPN</h2>
<p>Ubuntu machines use the NordVPN app with your access token and turn on its kill switch. Windows machines use OpenVPN with your NordVPN service credentials and a firewall kill switch that only allows the tunnel and your local network. Your details are stored encrypted on your computer and only sent into your own machines.</p>
<h2>Good to know</h2>
<ul><li>The first machine downloads an Ubuntu or Windows image. That takes a while; later machines start faster.</li>
<li>Windows 11 machines need more memory: 4 GB is the default.</li>
<li>Finished files never overwrite yours: if a name already exists, the machine name is added to the copy.</li></ul>
</article>'''
features='''<article class="doc"><h1>Features</h1>
<h2 id="magnets">Magnet links</h2><p>The desktop app can be your browser's handler for magnet links: click one and Material qBittorrent comes forward with a short "Magnet caught" animation and the Add sheet filled in. Paste a magnet link, a 40-character info hash or a link to a .torrent file; the preview shows the name, hash, trackers and web seeds as you type. Drop .torrent files anywhere on the window.</p>
<h2 id="rss">RSS and search</h2><p>Follow RSS and Atom feeds, download items by hand, or let rules do it: each rule has "must contain" and "must not contain" patterns, a category and a save folder, with a live count of matching items. Search uses qBittorrent's search plugins when the engine is set to qBittorrent.</p>
<h2 id="automation">Automation</h2><p>Stop seeding at a share ratio or after a time, keep only a few downloads active at once, switch to slower speeds by hand or on a weekly schedule, and add every .torrent saved into a watched folder.</p>
<h2 id="details">Torrent details</h2><p>File priorities, categories and tags, download in order, force recheck, reannounce, add trackers and export the .torrent file. A torrent creator shares your own files and gives you a magnet link.</p>
<h2 id="hosted">Self-hosted web app</h2><p>Run the same interface in Docker on your network. The first account created becomes the owner. Finished files can be harvested over FTP with the owner account; FTP is read-only by default.</p>
<h2 id="vpn">NordVPN with a kill switch</h2><p>The web app can run behind an official NordVPN container. Sign in from the web interface, pick a country and server group, and choose the kill switches: NordVPN's own, and one that pauses every torrent while the VPN is down.</p>
<h2 id="appliance">Appliance image</h2><p>A Debian image that boots straight into the web app, FTP and NordVPN, and shows its addresses on the console.</p>
<h2 id="deployer">One-click deployer</h2><p>Deploy the web app to this PC or a Docker host over SSH. The deployer carries the source of its release, checks it, and gives back the working links.</p>
<h2 id="more">And more</h2><p>Command palette (Ctrl+Shift+F), context menus everywhere, closable tabs, a regex builder on every search, notifications, activity charts, sounds, text size, a guided tour, tray icon, keep-awake while downloading, settings and torrent list export.</p></article>'''
docs='''<article class="doc"><h1>Documentation</h1>
<h2>Install</h2><p>Windows: run the installer or the portable .exe from the latest release. Linux: the AppImage or the .deb. From source: <code>build.bat --run</code> on Windows, <code>scripts/build.sh --run</code> on Linux or macOS (both fetch a checked portable Node.js if needed), or <code>cd desktop &amp;&amp; npm ci &amp;&amp; node scripts/vendor-fonts.mjs &amp;&amp; npm start</code>.</p>
<h2>First run</h2><p>Pick Download machines (recommended), the built-in engine, or a connection to a qBittorrent you already run. Choose a download folder, and whether magnet links open here.</p>
<h2>Keyboard</h2><p>Ctrl+Shift+F command palette · Ctrl+N add · Ctrl+V paste magnet · Ctrl+P / Ctrl+R pause / resume · Del remove · Ctrl+1…8 tabs · Alt+R regex search.</p>
<h2>Self-hosting</h2><pre>docker compose up -d            # web app + FTP
docker compose -f compose.vpn.yaml up -d   # behind NordVPN</pre><p>On Windows, <code>host.bat</code> does the same with a menu, waits for the health check and prints the links. Open the web UI, create the owner account, and use the same account for FTP.</p>
<h2>Engines</h2><p><b>Download machines</b> run torrents in separate machines. <b>Built-in</b> runs torrents inside the app. <b>qBittorrent Web API</b> drives a qBittorrent or qbittorrent-nox you already run, and enables search plugins, recheck and adding trackers.</p>
<h2>Troubleshooting</h2><p>The Log tab records what the app did and why. Download machine problems show the exact step that failed with a Retry.</p></article>'''

def article(title, lede, sections, related):
    """One feature article: what it does, how to use it, limits and errors, privacy, and links to related articles."""
    body=''.join(f'<h2 id="{i}">{h}</h2>{t}' for i,h,t in sections)
    rel=''.join(f'<li><a href="{u}">{l}</a></li>' for u,l in related)
    return f'<article class="doc"><span class="state seeding">Feature</span><h1>{title}</h1><p class="lede">{lede}</p>{body}<h2>Suggested articles</h2><ul class="related">{rel}</ul></article>'
ART_VPN=('nordvpn.html','NordVPN with a kill switch')
ART_SHARE=('share-links.html','Share links')
ART_SPEED=('smart-speed-limits.html','Smart speed limits')
ART_GOALS=('download-goals.html','Download goals')
ART_TOOLS=('tools.html','The Tools page')
ART_SAFE=('safety.html','Safety features')
ART_START=('startup-fail-safes.html','Start-up and fail safes')
ART_MACH=('machines.html','Download machines')
ARTICLES=[
('share-links.html','Share links','Send a finished torrent to someone else with a link, without opening a port on your router.',article('Share links',
 'Share a finished torrent with one link. The other person can open a download page, fetch the .torrent file, or use a magnet link that also lists your link as a web seed.',[
 ('how','How it works','<p>Open a finished torrent and choose <b>Share link</b>. The dialog shows four steps: preparing the files, starting a small read-only file server, opening a tunnel, and ready. Then it gives you the page link, the .torrent link and the magnet link.</p><p>The server only serves the files of that one torrent. A request must match a listed file path exactly, so asking for other files on your computer fails. Large files can be resumed because the server supports range requests.</p>'),
 ('modes','Two ways to host it','<ul><li><b>Cloudflare Quick Tunnel.</b> The app runs a small server on your computer and uses Cloudflare\'s free Quick Tunnel to give it a random <code>trycloudflare.com</code> address. The app finds <code>cloudflared</code> if you have it, or downloads it for you and checks the download. No account is needed. The link works only while the app and the tunnel are running.</li><li><b>Disposable Docker server.</b> The app starts two containers on their own Docker network, one that hosts the files and one that runs the tunnel. Your own computer is not the host, and the containers are labelled so the app can list them and remove them when the share ends. This needs Docker Desktop or Docker Engine.</li></ul>'),
 ('limits','Expiry and download limits','<p>Choose how long the link lives: 1 hour, 6 hours, 24 hours, 7 days, or until you stop it. You can also set a maximum number of downloads. When either limit is reached the share ends, and Docker shares are swept away.</p>'),
 ('privacy','Privacy and safety','<ul><li>Anyone who has the link can download the files. Treat it like a password and stop the share when you are done.</li><li>The link is a random address, not your IP address.</li><li>The .torrent keeps its info hash. The app only adds the web seed to the file and to the magnet link.</li><li>Only finished torrents can be shared.</li></ul>'),
 ('trouble','If something goes wrong','<ul><li><b>Docker not found.</b> The dialog links to the Docker download. The Quick Tunnel mode does not need Docker.</li><li><b>The tunnel does not open.</b> Quick Tunnels need an internet connection that allows outgoing connections to Cloudflare. Try again, or switch mode.</li><li><b>A file is missing.</b> If a file was moved or deleted after the download, the app says which file and does not share a partial torrent.</li></ul>')],
 [ART_MACH,ART_START,ART_SAFE])),
('nordvpn.html','NordVPN with a kill switch','Route torrent traffic through NordVPN, and make sure nothing leaks if the tunnel drops.',article('NordVPN with a kill switch',
 'Material qBittorrent can send torrent traffic through NordVPN in two places: the hosted web app, and your download machines.',[
 ('hosted','Hosted web app','<p>Run the web app with <code>docker compose -f compose.vpn.yaml up -d</code> (or <code>host.bat --vpn</code> on Windows). The torrent engine then runs behind an official NordVPN client. Sign in from the web interface, pick a country and a server group, and choose your kill switches.</p>'),
 ('killswitch','Two kill switches','<ul><li><b>NordVPN\'s own kill switch</b> blocks traffic outside the tunnel.</li><li><b>The app kill switch</b> pauses every torrent while the VPN is down and shows a banner, so nothing is trying to reconnect over your normal connection.</li></ul>'),
 ('rotation','Change server on a schedule','<p>You can switch to a new server every N gigabytes or every N minutes. The same controls appear on the hosted VPN card and on the download machines NordVPN card.</p>'),
 ('machines','In download machines','<p>Ubuntu machines install the NordVPN app, sign in with your access token and turn on its kill switch. Windows machines use OpenVPN with your NordVPN service credentials and a firewall kill switch that only allows the tunnel and your local network. The credentials are stored encrypted on your computer and sent only into your own machines.</p>'),
 ('verified','What has and has not been checked','<p>The VPN settings pages and the control agent were exercised against a stand-in for the NordVPN command line. The real NordVPN service has not been tested by the project yet. Treat the kill switch as a safety net, and check your address on a test torrent before relying on it.</p>')],
 [ART_MACH,ART_SPEED,ART_START])),
('smart-speed-limits.html','Smart speed limits','Cap download and upload speed automatically, based on the time, what you are doing, or your smart home.',article('Smart speed limits',
 'Smart speed limits are rules in Settings. Each rule has a download cap and an upload cap, and a condition that decides when it applies.',[
 ('rules','Kinds of rule','<ul><li><b>On a schedule</b>: between two times on the days you choose.</li><li><b>While a big torrent downloads</b>: when a download of a size you set or more is running.</li><li><b>While a game or app is open</b>: any Steam game, or apps you list by name.</li><li><b>From Home Assistant</b>: when an entity, such as a person or a helper, is or is not a value you choose.</li><li><b>When NordVPN is on or off.</b></li></ul>'),
 ('lowest','Several rules at once','<p>Every active rule caps speed and the lowest cap wins. The rule list marks the rules that are active right now, and a line above it names them. A cap of 0 means no cap for that direction. The plain alternative speed limits and weekly scheduler still work next to these rules.</p>'),
 ('ha','Connecting Home Assistant','<p>Enter your Home Assistant address and a long-lived access token from your Home Assistant profile. The token is stored encrypted. Without a connection, the other rule types keep working.</p>'),
 ('trouble','If a rule does not apply','<ul><li>Check the days and times of a schedule rule. Times use your computer\'s clock.</li><li>For app rules, the name must match the running program.</li><li>If Home Assistant is unreachable the rule is treated as not active, so your speed is not capped by a stale reading.</li></ul>')],
 [ART_GOALS,ART_VPN,ART_START])),
('download-goals.html','Download goals','Stop a torrent part-way and finish later, keeping everything downloaded so far.',article('Download goals',
 'A download goal pauses a torrent when it reaches a percentage or a size. It is useful for big torrents, previews, and tight disk space.',[
 ('set','Setting a goal','<p>Choose a goal when you add a torrent, or later in the torrent details. Pick <b>All</b> to download everything, <b>%</b> to stop at a percentage, or <b>GB</b> to stop after that many gigabytes. You can set the same goal on several selected torrents at once.</p>'),
 ('reached','When the goal is reached','<p>The torrent pauses, keeps everything it has, and shows "Paused at" with the goal in the list and in the details. Press <b>Resume</b> to finish the rest. Remove the goal to download the whole torrent.</p>'),
 ('notes','Good to know','<ul><li>A goal counts downloaded data. Torrents pieces arrive in any order unless you turn on download in order, so the partial files may not be playable.</li><li>Goals belong to this app. They are not part of the .torrent file.</li></ul>')],
 [ART_SPEED,ART_SHARE,ART_START])),
('tools.html','The Tools page','A drawer of small utilities that run on your computer, plus personal, safety and system pages.',article('The Tools page',
 'Open the <b>Tools</b> tab to find extra pages. Everything runs locally. Nothing is uploaded to a service.',[
 ('tools','Tools','<ul><li><b>Base64</b>: encode and decode text or files, standard or URL-safe.</li><li><b>File converter</b>: JSON, YAML, CSV and TSV, UTF-8 and UTF-16LE text, and PNG, JPEG and WebP images.</li><li><b>Type generator</b>: paste JSON and get TypeScript interfaces, a JSON Schema or Python dataclasses.</li><li><b>Colour picker</b>: convert HEX, RGB, HSL and OKLCH and check WCAG contrast.</li><li><b>External editor</b>: open a downloaded file or folder in VS Code or the default app.</li></ul>'),
 ('personal','Personal','<ul><li>Language: English, playful Cantonese, or both.</li><li>Friendlier wording and emoji on dialog titles.</li><li>School mode, with a calm, simple look that can be locked with a PIN.</li><li>Focus and Calm modes with a focus timer.</li><li>A narrator that reads notifications aloud.</li><li>A dim sum dish that pops up now and then.</li></ul>'),
 ('system','System','<ul><li>Local AI models with Ollama.</li><li>Virtual disks (VHDX) on Windows.</li><li>Minecraft Java servers with world options.</li><li>Update checks, add-ons with permissions you control, and scheduled theme, motion and sound changes.</li></ul>'),
 ('palette','Finding things','<p>Press Ctrl+Shift+F to open the command palette. Every feature page has a command there.</p>'),
 ('verified','What has been checked','<p>The conversion, Base64, colour, type generation, schedule and update logic have unit tests. The pages themselves have not been driven by an automated run in a real window yet. Some pages need tools on your computer, such as Docker, VS Code or Ollama, and say so when they are missing.</p>')],
 [ART_SAFE,ART_START,ART_SPEED])),
('safety.html','Safety features','Guards against accidents, and a recovery desk for when something does go wrong.',article('Safety features',
 'These features make risky actions harder to do by accident. They run entirely on your computer.',[
 ('confirm','Super confirmation','<p>Destructive actions, such as deleting files, need a typed phrase and a held button. A second deliberate step is the point: you cannot do it with a stray click.</p>'),
 ('auth','Authenticator and pairing','<p>The built-in authenticator shows live two-step codes (TOTP) and keeps its secrets encrypted on this computer. You can also pair a phone authenticator by QR code and use it as a second factor for this app.</p>'),
 ('ladder','Unlock ladder','<p>Unlocking something important climbs three rungs: confirm, wait five seconds, then enter an authenticator code if you have set one up.</p>'),
 ('locks','Element locks','<p>Lock buttons and switches so they cannot be changed by accident. These locks are a convenience and are not a security feature: anyone who can use the app can unlock them.</p>'),
 ('history','Local history and the recovery desk','<p>Version history lists every settings change and lets you restore an earlier value. The recovery desk lets you describe a problem, collect diagnostics and export a text file. Secrets are redacted from what it collects. It stays on your computer unless you send the file yourself.</p>'),
 ('verified','What has been checked','<p>The authenticator codes, the encrypted vault, QR encoding and redaction have unit tests. The dialogs and flows have not been recorded in a real window run yet.</p>')],
 [ART_TOOLS,ART_START,ART_SHARE])),
('startup-fail-safes.html','Start-up and fail safes','Start with your computer, start out of the way, and get a warning before work is interrupted.',article('Start-up and fail safes',
 'Material qBittorrent can open at sign-in, and it checks before it quits or if its window misbehaves, so downloads are not stopped by accident.',[
 ('startup','Start with your computer','<p>Turn on <b>Start with system</b> in Settings. Choose a start mode: <b>Normal</b> opens the window, <b>Minimized</b> starts in the tray, or on the taskbar if there is no tray, so downloads resume quietly. Windows installs start through the updater so the newest installed version runs. Linux uses a standard autostart entry.</p>'),
 ('quit','Quit warning','<p>If you close the window or choose Quit while something is running, the app lists what would be interrupted: downloads in progress, torrents that are sharing, download machines being set up or copying files, and machine images downloading. You can keep it running in the tray, quit anyway, or cancel. "Don\'t ask again" is in the dialog, and you can turn the warning back on in Settings. The warning is skipped when the system is shutting down.</p>'),
 ('crash','Crash and freeze protection','<ul><li>If the window crashes, the app reloads it, but at most three times a minute. After that it asks you, and downloads keep running in the background.</li><li>If the window stops responding, you can wait or reload it. Downloads keep running.</li><li>The app allows only one copy at a time, so a second launch brings the first one forward.</li></ul>'),
 ('resume','After a restart','<p>Everything resumes the next time you open the app.</p>'),
 ('verified','What has been checked','<p>The logic that decides what is busy, how login items are built, the Linux autostart entry and the crash budget has unit tests. Real sign-in starts, the quit dialog and a forced crash have not been tried on Windows or macOS by the project.</p>')],
 [ART_SHARE,ART_SAFE,ART_TOOLS])),
]
LIST='<ul class="related">'+''.join(f'<li><a href="{u}">{t}</a>: {d}</li>' for u,t,d,_ in [('machines.html','Download machines','Throwaway machines for every torrent.',0)]+ARTICLES)+'</ul>'

for f,t,d,b,sc in [('index.html','Material qBittorrent: download inside a throwaway machine','Run every torrent inside its own disposable Ubuntu or Windows machine and keep only the files.',index,True),('machines.html','Download machines · Material qBittorrent','How download machines keep torrents away from your computer.',machines,False),('features.html','Features · Material qBittorrent','Every feature of Material qBittorrent.',features.replace('<h1>Features</h1>','<h1>Features</h1>'+DEMO_CARD+'<h2>Articles</h2>'+LIST+'<h2>Quick tour</h2>',1),False),('docs.html','Docs · Material qBittorrent','Install, first run, keyboard, self-hosting and troubleshooting.',docs,True)]+[(u,t+' · Material qBittorrent',d,b,False) for u,t,d,b in ARTICLES]:
    pathlib.Path(HERE/f).write_text(page(f,t,d,b,sc))
def write_demo_docs(src,out):
    """The offline documentation page reads bundled articles through the main process; the demo gets them as one JSON file."""
    import re
    arts=[]
    for f in sorted(src.glob('*.md')) if src.is_dir() else []:
        if f.name.lower()=='readme.md': continue
        md=f.read_text(encoding='utf-8')
        m=re.search(r'^#\s+(.+?)\s*#*\s*$',md,re.M)
        body=re.sub(r'^#.*\n+','',md,count=1)
        para=next((p for p in re.split(r'\n\s*\n',body) if p.strip() and not re.match(r'[#>|`-]',p.strip())),'')
        g=re.search(r'^<!--\s*group:\s*(.+?)\s*-->',md,re.M)
        arts.append({'slug':f.stem,'title':m.group(1) if m else f.stem,'summary':re.sub(r'\s+',' ',para).strip()[:220],'group':g.group(1) if g else 'General','bytes':len(md.encode('utf-8')),'markdown':md})
    out.write_text(json.dumps({'articles':arts},ensure_ascii=False))

def build_demo():
    """Copies the real window code into demo/app/ and loads the simulated back end (demo/demo-bridge.js) before it."""
    src=HERE.parent/'desktop'/'src'
    if not (src/'renderer'/'index.html').is_file():
        print('demo skipped: desktop/src/renderer not found'); return
    demo=HERE/'demo'
    for name,sub in (('app','renderer'),('shared','shared')):  # app.js imports ../shared/magnet.js
        out=demo/name
        if out.exists(): shutil.rmtree(out)
        shutil.copytree(src/sub,out,ignore=shutil.ignore_patterns('login.html','login.js'))
    if (src/'changelog.json').is_file(): shutil.copy(src/'changelog.json',demo/'changelog.json')  # the Changelog page reads ../changelog.json
    write_demo_docs(HERE.parent/'desktop'/'docs'/'features',demo/'docs.json')
    idx=demo/'app'/'index.html'
    text=idx.read_text()
    built=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    bar=('<div class="mqb-demo-bar" id="mqb-demo-bar" role="region" aria-label="Demo">'
         '<p><b>Demo</b> — runs in your browser, nothing is downloaded or uploaded. <a href="../../index.html#download">Download the app</a></p>'
         '<span class="mqb-demo-note" id="mqb-demo-note" role="status" aria-live="polite"></span>'
         '<div class="mqb-demo-acts"><button type="button" data-demo="tour">Take the tour</button><button type="button" data-demo="setup">Show setup</button>'
         '<button type="button" data-demo="reset">Reset demo</button><a href="../../index.html">Back to the site</a>'
         '<button type="button" data-demo="hide" aria-label="Hide the demo bar" title="Hide the demo bar">×</button></div></div>\n')
    scripts=f'<script src="../demo-data.js"></script>\n<script src="../demo-bridge.js" data-version="{html.escape(VERSION)}" data-built="{built}"></script>\n'
    marker='<script type="module" src="app.js"></script>'
    if marker not in text or '<body>' not in text: raise SystemExit('demo: the window index.html changed; update build_demo() in site/_layout.py')
    text=text.replace('<body>\n','<body>\n'+bar,1).replace(marker,scripts+marker,1)
    text=text.replace('<title>Material qBittorrent</title>','<title>Material qBittorrent demo</title>\n<meta name="robots" content="noindex">\n<link rel="icon" href="../../icon.png">',1)
    idx.write_text(text)
    print('demo ok')
build_demo()
print('ok')
