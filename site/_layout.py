# Builds the static site pages from small bodies so every page shares one shell.
import pathlib, html
NAV=[('index.html','Home'),('machines.html','Download machines'),('features.html','Features'),('docs.html','Docs'),('https://github.com/Ding-Ding-Projects/material-qbitorrent-new/releases','Download')]
def page(fname,title,desc,body):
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
<meta property="og:image" content="https://ding-ding-projects.github.io/material-qbitorrent-new/og.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="icon.png">
<link rel="stylesheet" href="fonts.css">
<link rel="stylesheet" href="app.css">
<link rel="stylesheet" href="site.css">
<script>document.documentElement.classList.toggle('motion', !matchMedia('(prefers-reduced-motion: reduce)').matches)</script>
</head>
<body>
<div class="backdrop" aria-hidden="true"></div>
<nav class="nav" aria-label="Site"><a class="brand" href="index.html"><img src="icon.png" alt="">Material qBittorrent</a>{nav}</nav>
<main>
{body}
</main>
<footer class="site">Material qBittorrent is free and open source (GPL-2.0-or-later), based on qBittorrent. No account needed. · <a href="https://github.com/Ding-Ding-Projects/material-qbitorrent-new" style="color:inherit">Source</a></footer>
</body>
</html>
'''
FEATURES=[
 ('Download machines','Every torrent runs inside its own throwaway Ubuntu or Windows 11 machine. Only finished files reach your computer.','machines.html'),
 ('Magnet links everywhere','Click a magnet link in your browser and it opens here with a live preview. Paste hashes, links to .torrent files, or drop files.','features.html#magnets'),
 ('RSS and search','Follow feeds, let rules download new items, and search with qBittorrent plugins.','features.html#rss'),
 ('Automation','Share limits, a download queue, slower speeds on a schedule, and a watched folder.','features.html#automation'),
 ('Self-hosted web app','Run it in Docker on your network with an owner account, and harvest finished files over FTP.','features.html#hosted'),
 ('NordVPN with a kill switch','Torrent traffic goes through NordVPN. If the tunnel drops, the kill switch holds and torrents pause.','features.html#vpn'),
 ('Appliance image','A bootable image for a spare PC or a VM that starts everything by itself.','features.html#appliance'),
 ('One-click deployer','Deploys to this PC or a Docker host over SSH, with the source of its release bundled inside.','features.html#deployer'),
]
REL='https://github.com/Ding-Ding-Projects/material-qbitorrent-new/releases/latest'
index=f'''<section class="hero">
<div><span class="state seeding">New · Download machines</span>
<h1>Download inside a throwaway machine. Keep only the files.</h1>
<p>Material qBittorrent can run every torrent inside its own Ubuntu or Windows 11 machine on Multipass, VirtualBox, VMware, Hyper-V or Windows Sandbox. When a download finishes, its files are copied into your folder and the machine deletes itself. Machines are set up for you, NordVPN included if you want it.</p>
<div class="acts"><a class="btn primary" href="{REL}">Download for Windows</a><a class="btn" href="machines.html">How download machines work</a></div></div>
<div class="stage" aria-hidden="true"><span class="vm a">Ubuntu</span><span class="vm b">Windows 11</span><span class="vm c">Ubuntu</span><span class="drop"></span><span class="folder">Your folder</span></div>
</section>
<section><h2>Everything you expect, redesigned</h2><p style="color:var(--muted)">A Material Expressive interface with motion that respects reduced motion, and no account needed.</p>
<div class="features">{''.join(f'<a class="feature" href="{h}"><span class="state downloading">{t.split()[0]}</span><h3>{t}</h3><p>{d}</p></a>' for t,d,h in FEATURES)}</div></section>
<section id="download"><h2>Download</h2>
<div class="downloads">
<a href="{REL}">Windows installer<small>Installs with automatic updates</small></a>
<a href="{REL}">Windows portable<small>A single .exe, nothing to install</small></a>
<a href="{REL}">Linux<small>AppImage and .deb</small></a>
<a href="https://github.com/Ding-Ding-Projects/material-qbitorrent-new/pkgs/container/material-qbittorrent">Docker image<small>ghcr.io/ding-ding-projects/material-qbittorrent</small></a>
<a href="{REL}">Appliance image<small>.qcow2 for VMs, .img.gz for disks</small></a>
<a href="{REL}">Deployer<small>One-click deployment app</small></a>
</div></section>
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
<h2>Install</h2><p>Windows: run the installer or the portable .exe from the latest release. Linux: the AppImage or the .deb. From source: <code>build.bat --run</code> on Windows, or <code>cd desktop &amp;&amp; npm ci &amp;&amp; node scripts/vendor-fonts.mjs &amp;&amp; npm start</code>.</p>
<h2>First run</h2><p>Pick Download machines (recommended), the built-in engine, or a connection to a qBittorrent you already run. Choose a download folder, and whether magnet links open here.</p>
<h2>Keyboard</h2><p>Ctrl+Shift+F command palette · Ctrl+N add · Ctrl+V paste magnet · Ctrl+P / Ctrl+R pause / resume · Del remove · Ctrl+1…8 tabs · Alt+R regex search.</p>
<h2>Self-hosting</h2><pre>docker compose up -d            # web app + FTP
docker compose -f compose.vpn.yaml up -d   # behind NordVPN</pre><p>On Windows, <code>host.bat</code> does the same with a menu, waits for the health check and prints the links. Open the web UI, create the owner account, and use the same account for FTP.</p>
<h2>Engines</h2><p><b>Download machines</b> run torrents in separate machines. <b>Built-in</b> runs torrents inside the app. <b>qBittorrent Web API</b> drives a qBittorrent or qbittorrent-nox you already run, and enables search plugins, recheck and adding trackers.</p>
<h2>Troubleshooting</h2><p>The Log tab records what the app did and why. Download machine problems show the exact step that failed with a Retry.</p></article>'''
for f,t,d,b in [('index.html','Material qBittorrent: download inside a throwaway machine','Run every torrent inside its own disposable Ubuntu or Windows machine and keep only the files.',index),('machines.html','Download machines · Material qBittorrent','How download machines keep torrents away from your computer.',machines),('features.html','Features · Material qBittorrent','Every feature of Material qBittorrent.',features),('docs.html','Docs · Material qBittorrent','Install, first run, keyboard, self-hosting and troubleshooting.',docs)]:
    pathlib.Path(f).write_text(page(f,t,d,b))
print('ok')
