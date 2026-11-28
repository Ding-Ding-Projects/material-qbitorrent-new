# Builds the static site pages from small bodies so every page shares one shell.
# Run from this folder: python3 _layout.py. It also copies the app's window code into demo/ (the browser demo)
# and the shared interface modules into shared-ui/ (palette, tabs, menus, settings helpers and tool cores).
import pathlib, html, json, shutil, datetime, re, struct
HERE = pathlib.Path(__file__).resolve().parent
DESKTOP = HERE.parent / 'desktop'
VERSION = json.loads((DESKTOP / 'package.json').read_text())['version']
BASE = 'https://ding-ding-projects.github.io/material-qbitorrent-new/'
REPO = 'https://github.com/Ding-Ding-Projects/material-qbitorrent-new'
REL = REPO + '/releases'  # fallback target; download.js swaps in the real file of the latest release
GHCR = 'https://github.com/Ding-Ding-Projects/material-qbitorrent-new/pkgs/container/material-qbittorrent'
OG_ALT = 'Material qBittorrent: download inside a throwaway machine and keep only the files'
BUILT = datetime.datetime.now(datetime.timezone.utc)
BUILT_ISO = BUILT.strftime('%Y-%m-%dT%H:%M:%SZ')
BUILT_DAY = BUILT.strftime('%d %b %Y').lstrip('0')
DEMO = 'demo/app/index.html'  # built by build_demo() below
esc = html.escape


def build_info():
    """The code name only comes from a real build record; it is never guessed."""
    f = DESKTOP / 'src' / 'build-info.json'
    try:
        d = json.loads(f.read_text())
        return d.get('codeName') or ''
    except Exception:
        return ''
CODENAME = build_info()

# ---------------------------------------------------------------- icons (inline stroke SVG, 24 x 24)
P = {
    'download': 'M12 4v12m-5-5 5 5 5-5M5 20h14', 'play': 'M8 5v14l11-7z', 'search': 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
    'a11y': 'M12 3.5a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zM5 8.5l7 1.8 7-1.8M12 10.3v4.2l-3 5.5M12 14.5l3 5.5',
    'lang': 'M4 5h9M8.5 3v2M6 5c1 4 4 7 7 8M11 5c-1 4-4 7-7 8M13 21l4-9 4 9M14.5 18h5', 'bell': 'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0',
    'gear': 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1',
    'menu': 'M4 7h16M4 12h16M4 17h16', 'x': 'M6 6l12 12M18 6 6 18', 'plus': 'M12 5v14M5 12h14', 'check': 'M5 12l5 5 9-10', 'arrow': 'M5 12h14M13 6l6 6-6 6',
    'shield': 'M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z', 'link': 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
    'monitor': 'M3 4h18v12H3zM8 20h8M12 16v4', 'info': 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 8h.01', 'speaker': 'M4 10v4h4l5 4V6L8 10zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
    'print': 'M7 9V4h10v5M6 18H4v-7h16v7h-2M7 14h10v6H7z', 'copy': 'M9 9h11v11H9zM5 15H4V4h11v1', 'rx': 'M4 7h10M4 12h6M4 17h8M17 4v8M13.5 6l7 4M13.5 10l7-4',
    'filter': 'M4 6h16M7 12h10M10 18h4', 'sparkle': 'M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z', 'chev': 'm6 9 6 6 6-6', 'chevr': 'm9 6 6 6-6 6',
    'flag': 'M5 21V4M5 4h11l-2 4 2 4H5', 'gauge': 'M12 20a8 8 0 1 1 8-8M12 12l4-3', 'lock': 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3', 'power': 'M12 3v8M6.3 6.3a8 8 0 1 0 11.4 0',
    'history': 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 8v4l3 2', 'tool': 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-2.5z',
    'home': 'M3 11 12 4l9 7M5 10v10h14V10', 'book': 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM8 7h7', 'grid': 'M3 4h8v7H3zM13 4h8v7h-8zM3 13h8v7H3zM13 13h8v7h-8z',
    'docker': 'M4 10h16v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM7 7h3v3H7zM11 7h3v3h-3z', 'linux': 'M3 4h18v12H3zM7 9l2 2-2 2M12 13h4', 'portable': 'M7 3h10v18H7zM10 6h4',
    'appliance': 'M7 3h10v6l2 2v10H5V11l2-2z', 'magnet': 'M6 3v8a6 6 0 0 0 12 0V3M6 7h4M14 7h4', 'newtab': 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
    'rss': 'M5 11a8 8 0 0 1 8 8M5 5a14 14 0 0 1 14 14M6 18h.01', 'cmd': 'M4 6h16M4 12h10M4 18h6', 'queue': 'M4 6h16M4 12h16M4 18h10',
    'folder': 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'up': 'M12 20V8m-5 5 5-5 5 5', 'school': 'M3 9l9-5 9 5-9 5zM7 11v5c3 2 7 2 10 0v-5',
    'circle': 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'text': 'M4 18 9 6l5 12M6 14h6M16 18l3-7 3 7', 'half': 'M12 3a9 9 0 1 0 0 18z', 'moon': 'M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z',
    'pulse': 'M4 12h4l3-7 4 14 3-7h2', 'eye': 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', 'puzzle': 'M9 3h6v4a2 2 0 1 0 4 0h2v6h-4a2 2 0 1 0 0 4h4v4H3V3h6',
    'warn': 'M12 8v5m0 3h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0', 'server': 'M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01',
    'clock': 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2', 'eraser': 'M4 16l9-9 6 6-6 6H8zM12 19h8', 'user': 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
}


def ic(name, size=20, sw=2, cls='ic'):
    return f'<svg class="{cls}" width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="{P[name]}"/></svg>'


def logo_svg(size=32):
    return (f'<svg class="logo-mark" width="{size}" height="{size}" viewBox="0 0 32 32" aria-hidden="true"><rect x="5" y="5" width="22" height="22" rx="7" fill="var(--accent)"/>'
            '<rect x="5" y="5" width="22" height="22" rx="7" fill="var(--accent)" transform="rotate(45 16 16)"/>'
            '<path d="M16 9v11m-5-5 5 5 5-5M10 23h12" fill="none" stroke="var(--accent-on)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>')


def info_btn(title, text):
    """A real button that opens an explanation popover; the title is only a fallback for no script."""
    return f'<button type="button" class="info" data-info-title="{esc(title)}" data-info="{esc(text)}" aria-label="About: {esc(title)}" title="{esc(text)}">{ic("info", 16)}</button>'


def copy_btn(text, label='Copy', aria=''):
    return f'<button type="button" class="small" data-copy="{esc(text)}"{f" aria-label={chr(34)}{esc(aria)}{chr(34)}" if aria else ""}>{ic("copy", 14)}<span>{label}</span></button>'


def search_field(fid, label, placeholder, extra=''):
    return (f'<div class="sfield"{extra}>{ic("search", 18)}<label class="sr" for="{fid}">{esc(label)}</label>'
            f'<input id="{fid}" type="search" placeholder="{esc(placeholder)}" autocomplete="off" spellcheck="false" data-rx-search></div>')

# ---------------------------------------------------------------- pages and navigation
# (id, file, tab label, dot colour)
PAGES = [
    ('home', 'index.html', 'Home', '#7C5CFF'), ('machines', 'machines.html', 'Download machines', '#2FD38F'),
    ('features', 'features.html', 'Features', '#3D7BFF'), ('share', 'share-links.html', 'Share links', '#00B3A4'),
    ('vpn', 'nordvpn.html', 'NordVPN', '#FF5470'), ('speed', 'smart-speed-limits.html', 'Smart speed limits', '#FF8A3D'),
    ('goals', 'download-goals.html', 'Download goals', '#2FD38F'), ('tools', 'tools.html', 'The Tools page', '#3D7BFF'),
    ('safety', 'safety.html', 'Safety', '#FF5470'), ('startup', 'startup-fail-safes.html', 'Start-up and fail safes', '#A3A7B7'),
    ('docs', 'docs.html', 'Docs', '#7C5CFF'), ('changelog', 'changelog.html', 'Changelog', '#FF8A3D'),
    ('download', 'download.html', 'Download', '#2FD38F'), ('online', 'tools-online.html', 'Tools in your browser', '#00B3A4'),
    ('demo', DEMO, 'Demo', '#00B3A4'),
]
FILE_OF = {p[0]: p[1] for p in PAGES}
NAV = [('machines', 'Download machines'), ('features', 'Features'), ('docs', 'Docs'), ('changelog', 'Changelog'), ('online', 'Tools'), ('demo', 'Demo')]
SEARCH_INDEX = []  # filled while pages are written; becomes shared-ui/search-index.js


def header(pid):
    nav = ''.join(f'<a class="navlink{" on" if k == pid else ""}" href="{FILE_OF[k]}"{" aria-current=" + chr(34) + "page" + chr(34) if k == pid else ""}>{esc(l)}</a>' for k, l in NAV)
    tabs = ''.join(
        f'<div role="listitem" class="tabw{" on" if k == pid else ""}" data-tab="{k}" style="--dot:{dot}"><a class="ptab" href="{f}"{" aria-current=" + chr(34) + "page" + chr(34) if k == pid else ""}><i></i>{esc(l)}</a>'
        + ('' if k == 'home' else f'<button type="button" class="tabx" data-close-tab="{k}" aria-label="Close tab {esc(l)}" title="Close tab">{ic("x", 14, 2.4)}</button>') + '</div>'
        for k, f, l, dot in PAGES)
    return f'''<a class="skip" href="#main">Skip to content</a>
<div class="aurora" aria-hidden="true"><i></i><i></i><i></i><i></i><b></b></div>
<header class="bar">
  <div class="wrap barrow">
    <a class="brand" href="index.html" aria-label="Material qBittorrent home"><span class="logo-slot">{logo_svg()}</span><span class="brand-name">Material qBittorrent</span></a>
    <nav class="mainnav" aria-label="Site">{nav}</nav>
    <span class="grow"></span>
    <button type="button" class="search-pill js-only" id="btn-search" aria-keyshortcuts="Control+Shift+F" aria-haspopup="dialog" aria-label="Search everything">{ic("search", 18)}<span class="slabel">Search everything</span><kbd>Ctrl Shift F</kbd></button>
    <div class="tools js-only" role="group" aria-label="Page tools">
      <button type="button" class="icon-btn" id="btn-a11y" aria-label="Accessibility" aria-keyshortcuts="Alt+Shift+A" aria-expanded="false" title="Accessibility (Alt+Shift+A)">{ic("a11y")}</button>
      <button type="button" class="icon-btn hide-sm" id="btn-lang" aria-label="Language: English" aria-expanded="false" aria-haspopup="dialog" title="Language">{ic("lang")}</button>
      <button type="button" class="icon-btn" id="btn-bell" aria-label="Notifications" aria-expanded="false" title="Notifications">{ic("bell")}</button>
      <button type="button" class="icon-btn" id="btn-settings" aria-label="Settings" aria-haspopup="dialog" aria-expanded="false" title="Settings">{ic("gear")}</button>
    </div>
    <a class="pill sm bar-dl" href="download.html">{ic("download", 18, 2.4)}Download</a>
    <button type="button" class="icon-btn menu-btn" id="btn-menu" aria-label="Menu" aria-expanded="false" aria-controls="menu-sheet">{ic("menu")}</button>
  </div>
  <div class="menu-sheet" id="menu-sheet" hidden><nav aria-label="Site menu">{nav}</nav><button type="button" class="small js-only" id="btn-lang2" aria-haspopup="dialog">{ic("lang", 16)}Language</button></div>
  <div class="wrap tabrow">
    <nav aria-label="Open pages" class="tabnav"><div class="ptabs" role="list">{tabs}</div></nav>
    <button type="button" class="newtab js-only" id="btn-newtab" aria-label="New tab catalogue" aria-expanded="false" aria-haspopup="dialog" title="New tab catalogue">{ic("plus", 18, 2.4)}</button>
  </div>
</header>'''


def footer():
    return f'''<footer class="foot">
  <div class="wrap">
    <div class="fcols">
      <div class="fbrand"><a class="brand" href="index.html"><span class="logo-slot">{logo_svg()}</span><span class="brand-name">Material qBittorrent</span></a>
        <p>Free and open source (GPL-2.0-or-later), based on qBittorrent. No account needed. An independent project, not affiliated with the qBittorrent team.</p></div>
      <nav aria-label="Product"><h2>Product</h2><ul><li><a href="machines.html">Download machines</a></li><li><a href="index.html#features">Features</a></li><li><a href="{DEMO}">Try the demo</a></li><li><a href="download.html">Download</a></li><li><a href="tools-online.html">Tools in your browser</a></li></ul></nav>
      <nav aria-label="Docs"><h2>Docs</h2><ul><li><a href="docs.html">Documentation</a></li><li><a href="changelog.html">Changelog</a></li><li><a href="share-links.html">Share links</a></li><li><a href="#" data-print>Print / PDF edition</a></li><li><a href="docs.html#keyboard">Keyboard shortcuts</a></li></ul></nav>
      <nav aria-label="Project"><h2>Project</h2><ul><li><a href="{REPO}">Source on GitHub</a></li><li><a href="{REL}">Releases</a></li><li><a href="{REPO}/blob/main/ROADMAP.md">Roadmap</a></li><li><a href="{REPO}/blob/main/COMPLETENESS.md">Feature completeness</a></li><li><a href="{REPO}/blob/main/CODE_OF_CONDUCT.md">Code of Conduct</a></li></ul></nav>
    </div>
    <div class="honest" role="note">{ic("info", 22)}<span><b>Not code-signed.</b> None of the installers are signed, so Windows SmartScreen may warn before you run one. Every release lists the SHA-256 of each file: compare it before you install.</span></div>
    <div class="fbase"><span class="stamp" data-stamp data-built="{BUILT_ISO}"><span class="dot ok" aria-hidden="true"></span><span data-stamp-text>Updated {BUILT_DAY} · version {VERSION}{f" {chr(34)}{esc(CODENAME)}{chr(34)}" if CODENAME else ""}</span></span><span class="docver">Documents version {VERSION}</span><span class="grow"></span><a href="#" data-print>Print / PDF edition</a><a href="{REPO}/blob/main/COPYING">License</a></div>
  </div>
</footer>'''


OVERLAYS = '''<div class="scrim pal-scrim" id="pal-scrim" hidden>
  <div class="palette" role="dialog" aria-modal="true" aria-label="Command palette">
    <div class="pal-head"><label class="sr" for="pal-input">Search pages, sections, settings and articles</label><input id="pal-input" placeholder="Search pages, sections, settings and articles" role="combobox" aria-expanded="true" aria-controls="pal-list" aria-autocomplete="list" autocomplete="off" spellcheck="false"></div>
    <div class="pal-msg" id="pal-msg" role="status" aria-live="polite"></div>
    <ul id="pal-list" role="listbox" aria-label="Results"></ul>
    <div class="pal-hint"><span><kbd>Enter</kbd> jump and highlight</span><span><kbd>Up</kbd> <kbd>Down</kbd> move</span><span><kbd>Alt R</kbd> regex builder</span><span><kbd>Space</kbd> changes a live control</span><span><kbd>Esc</kbd> close</span></div>
  </div>
</div>
<div class="menu" id="menu" role="menu" hidden></div>
<aside class="drawer" id="drawer" hidden aria-label="Notification centre"></aside>
<div class="toasts" id="toasts" aria-live="polite"></div>
<div class="narr" id="narr" role="region" aria-label="Narrator" hidden><span class="eq" aria-hidden="true"><span style="--i:0"></span><span style="--i:1"></span><span style="--i:2"></span><span style="--i:3"></span></span><span class="narr-t" id="narr-t" role="status">Reading</span><button type="button" class="small" id="narr-pause">Pause</button><button type="button" class="small" id="narr-stop">Stop</button></div>
<div class="sr" id="site-live" aria-live="polite"></div>'''

HEAD_SCRIPT = '''<script>(function(){var d=document.documentElement,s={};try{s=JSON.parse(localStorage.getItem('mqb.site.settings')||'{}')||{}}catch(e){}
d.classList.add('js');var th=s.theme||'dark';if(th==='system')th=matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';d.setAttribute('data-theme',th);
var rm=matchMedia('(prefers-reduced-motion: reduce)').matches,m=s.motion||'system';d.dataset.motion=m;
d.classList.toggle('motion',!(m==='off'||(m==='system'&&rm)||s.calm||s.school));d.classList.toggle('hc',!!s.highContrast);d.classList.toggle('lt',!!s.largeTargets);
d.classList.toggle('adhd-calm',!!s.calm);d.classList.toggle('adhd-focus',!!s.focus);d.classList.toggle('school-mode',!!s.school);
if(s.textSize&&s.textSize!==100)d.style.fontSize=Math.max(85,Math.min(200,+s.textSize))+'%';d.classList.toggle('big-text',+s.textSize>=130);
if(s.density)d.dataset.density=s.density;if(s.radius!=null)d.style.setProperty('--rs',(+s.radius/28).toFixed(3));
if(/^#[0-9a-f]{6}$/i.test(s.accent||'')&&s.accent.toLowerCase()!=='#7c5cff'){var h=s.accent.slice(1),g=[0,2,4].map(function(i){return parseInt(h.substr(i,2),16)}),lu=function(a){var c=a.map(function(v){v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)});return .2126*c[0]+.7152*c[1]+.0722*c[2]},L=lu(g),w=1.05/(L+.05)>=(L+.05)/.0553,f=g,r=function(a){var l=lu(a);return w?1.05/(l+.05):(l+.05)/.0553};
for(var t=0;t<=.6&&r(f)<4.6;t+=.02)f=g.map(function(v){return Math.round(w?v*(1-t):v+(255-v)*t)});
d.style.setProperty('--accent',s.accent);d.style.setProperty('--accent-on',w?'#FFFFFF':'#0E0F14');d.style.setProperty('--accent-fill','#'+f.map(function(v){return(v<16?'0':'')+v.toString(16)}).join(''))}})()</script>'''


def page(pid, title, desc, body, scripts=(), modules=()):
    fname = FILE_OF[pid]
    url = BASE + ('' if fname == 'index.html' else fname)
    sc = ''.join(f'<script src="{s}" defer></script>\n' for s in ('js/copy.js',) + tuple(scripts))
    mods = ''.join(f'<script type="module" src="{m}"></script>\n' for m in ('js/shell.js',) + tuple(modules))
    return f'''<!doctype html>
<html lang="en" data-theme="dark" class="motion" data-page="{pid}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)}</title>
<meta name="description" content="{esc(desc)}">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Material qBittorrent">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{BASE}og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{esc(OG_ALT)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{esc(title)}">
<meta name="twitter:description" content="{esc(desc)}">
<meta name="twitter:image" content="{BASE}og.png">
<meta name="theme-color" content="#0E0F14">
<link rel="canonical" href="{url}">
<link rel="icon" href="icon.png">
<link rel="stylesheet" href="fonts.css">
<link rel="stylesheet" href="site.css">
<link rel="stylesheet" href="print.css" media="print">
{HEAD_SCRIPT}
</head>
<body>
{header(pid)}
<main id="main" tabindex="-1">
{body}
</main>
{footer()}
{OVERLAYS}
<script src="download.js" defer></script>
{sc}{mods}</body>
</html>
'''


def index_sections(pid, title, body, kind='section'):
    """Every section with an id and a heading becomes a palette entry: jump to it and highlight it."""
    f = FILE_OF[pid]
    for m in re.finditer(r'<(section|aside)\b[^>]*\bid="([^"]+)"[^>]*>(.*?)</\1>', body, re.S):
        h = re.search(r'<h2\b[^>]*>(.*?)</h2>', m.group(3), re.S)
        if not h:
            continue
        label = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', h.group(1))).strip()
        text = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', m.group(3))).strip()
        SEARCH_INDEX.append({'kind': 'section', 'label': label, 'path': title, 'href': f'{f}#{m.group(2)}', 'hay': html.unescape(text)[:300]})


def write(pid, title, desc, body, scripts=(), modules=(), short=None):
    SEARCH_INDEX.append({'kind': 'article' if pid in ARTICLE_IDS else 'page', 'label': short or title.split(' · ')[0], 'path': desc, 'href': FILE_OF[pid], 'hay': desc})
    index_sections(pid, short or title.split(' · ')[0], body)
    (HERE / FILE_OF[pid]).write_text(page(pid, title, desc, body, scripts, modules), encoding='utf-8')

# ---------------------------------------------------------------- shared bits of content
def sechead(eyebrow, h2_html, hid, lead='', extra=''):
    return f'<div class="sechead"><span class="eyebrow">{eyebrow}</span><h2 id="{hid}" class="h2"{extra}>{h2_html}</h2>{f"<p class={chr(34)}lead{chr(34)}>{lead}</p>" if lead else ""}</div>'


def qr_path(seed):
    """Decorative, seeded pattern in the shape of a QR code. It is not a real code and cannot be scanned."""
    n, cells, h = 25, [], 2166136261
    for ch in seed:
        h ^= ord(ch); h = (h * 16777619) & 0xFFFFFFFF
    def rnd():
        nonlocal h
        h ^= (h << 13) & 0xFFFFFFFF; h ^= h >> 17; h ^= (h << 5) & 0xFFFFFFFF
        return (h % 100) / 100
    def finder(x, y):
        for a in range(7):
            for b in range(7):
                if a in (0, 6) or b in (0, 6) or (2 <= a <= 4 and 2 <= b <= 4):
                    cells.append((x + a, y + b))
    in_f = lambda x, y: (x < 8 and y < 8) or (x > n - 9 and y < 8) or (x < 8 and y > n - 9)
    finder(0, 0); finder(n - 7, 0); finder(0, n - 7)
    for x in range(n):
        for y in range(n):
            if not in_f(x, y) and rnd() < 0.48:
                cells.append((x, y))
    return ''.join(f'M{x} {y}h1v1h-1z' for x, y in cells)


FOLDER_SVG = '<svg width="100%" height="100%" viewBox="0 0 180 120" preserveAspectRatio="none" aria-hidden="true"><path d="M8 30a12 12 0 0 1 12-12h46l14 14h80a12 12 0 0 1 12 12v56a12 12 0 0 1-12 12H20A12 12 0 0 1 8 100z" fill="#2FD38F"/><path d="M8 50h164v50a12 12 0 0 1-12 12H20A12 12 0 0 1 8 100z" fill="#29B97C"/></svg>'
CHECK = ic('check', 16, 2.6)
FLIP = (f'<div class="flip"><div class="fa"><span class="flag2 jp"></span>Japan #712</div><div class="fb"><span class="flag2 nl"></span>Netherlands #988</div></div>'
        f'<span class="vpnchip">{ic("shield", 14, 2.4)}Kill switch on</span>')
SPEED_ILL = f'<span class="rulechip">{ic("gauge", 16, 2.2)}Gaming · Steam game open</span><div class="capnum"><span class="ca">10 MB/s</span><span class="cb">1 MB/s</span></div><div class="capbar"><span></span></div>'
GOAL_ILL = f'<div class="goal"><span></span><svg class="goalflag" width="26" height="30" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M5 22V3"/><path d="M5 3h12l-3 4 3 4H5z"/></svg></div><div class="goalrow"><span class="mono">Sintel (2010) 4K</span><span class="pausedat">Paused at 60%</span></div>'
SAFE_ILL = '<div class="typed">Type <b>delete files</b> to continue</div><div class="hold"><span></span><b>Hold to delete</b></div>'
QUIT_ILL = '<b class="hd">Quit while work is running?</b><span class="qline"><span class="dot ok"></span>2 downloads in progress</span><span class="qline"><span class="dot up"></span>1 machine copying files</span><span class="qbtns"><span class="chip on">Keep running in the tray</span><span class="chip">Quit anyway</span></span>'

# ---------------------------------------------------------------- home
FEATURES = [
    ('Download machines', 'Every torrent runs inside its own throwaway Ubuntu or Windows 11 machine. Only finished files reach your computer.', 'machines.html'),
    ('Share links', 'Send a finished torrent to a friend with a link that works from anywhere, through a free Cloudflare Quick Tunnel or a disposable Docker server.', 'share-links.html'),
    ('Smart speed limits', 'Slow down on a schedule, while a game is open, while a big torrent runs, or from Home Assistant. The lowest cap wins.', 'smart-speed-limits.html'),
    ('Download goals', 'Stop a torrent at a percentage or a size and keep what you have.', 'download-goals.html'),
    ('Tools', 'Base64, file converter, type generator, colour picker, editor hand-off and more, all on your computer.', 'tools.html'),
    ('Safety features', 'Typed-phrase confirmations, an authenticator, an unlock ladder, version history and a recovery desk.', 'safety.html'),
    ('Start-up and fail safes', 'Start with your computer, start minimized, and get a warning before quitting while work is running.', 'startup-fail-safes.html'),
    ('Magnet links everywhere', 'Click a magnet link in your browser and it opens here with a live preview. Paste hashes, links to .torrent files, or drop files.', 'features.html#magnets'),
    ('RSS and search', 'Follow feeds, let rules download new items, and search with qBittorrent plugins.', 'features.html#rss'),
    ('Automation', 'Share limits, a download queue, slower speeds on a schedule, and a watched folder.', 'features.html#automation'),
    ('Self-hosted web app', 'Run it in Docker on your network with an owner account, and harvest finished files over FTP.', 'features.html#hosted'),
    ('NordVPN with a kill switch', 'Torrent traffic goes through NordVPN. If the tunnel drops, the kill switch holds and torrents pause.', 'nordvpn.html'),
    ('Appliance image', 'A bootable image for a spare PC or a VM that starts everything by itself.', 'features.html#appliance'),
    ('One-click deployer', 'Deploys to this PC or a Docker host over SSH, with the source of its release bundled inside.', 'features.html#deployer'),
]
ROWS = [('ubuntu-24.04.1-desktop-amd64.iso', '12.4 MB/s', '72%', '9s', '#7C5CFF', 'download'), ('Sintel (2010) 4K', 'In machine', '48%', '12s', '#FF8A3D', 'monitor'),
        ('Tears of Steel (2012) 4K', 'Seeding', '100%', '0s', '#2FD38F', 'up'), ('debian-12.8.0-amd64-netinst.iso', '3.1 MB/s', '31%', '14s', '#3D7BFF', 'download'),
        ('Big Buck Bunny (2008) 1080p', 'Paused at 60%', '60%', '0s', '#A3A7B7', 'flag')]


def arow(r):
    name, speed, p, t, tint, icon = r
    live = '' if t == '0s' else ' live'
    return f'<div class="arow"><span class="aic" style="background:{tint}">{ic(icon, 16, 2.4)}</span><span class="nm">{esc(name)}</span><span class="sp">{esc(speed)}</span><span class="bar2"><span class="fill{live}" style="--p:{p};--t:{t};background:{tint}"></span></span></div>'

CHIPS_A = [('Magnet links everywhere', 'magnet', '#7C5CFF'), ('RSS rules', 'rss', '#FF8A3D'), ('Search plugins', 'search', '#3D7BFF'), ('Command palette', 'cmd', '#00B3A4'),
           ('Regex builder on every search', 'rx', '#2FD38F'), ('Share limits', 'gauge', '#FF5470'), ('Download queue', 'queue', '#7C5CFF'), ('Watched folder', 'folder', '#FF8A3D'),
           ('Torrent creator', 'plus', '#3D7BFF'), ('Tray icon', 'monitor', '#00B3A4'), ('Keep awake while downloading', 'clock', '#2FD38F'), ('Guided tour', 'play', '#FF5470')]
CHIPS_B = [('English, Cantonese or both', 'lang', '#FF8A3D'), ('School mode', 'school', '#3D7BFF'), ('Focus and Calm modes', 'circle', '#7C5CFF'), ('Narrator', 'speaker', '#00B3A4'),
           ('Dim sum surprise', 'sparkle', '#FF5470'), ('Text size up to 200%', 'text', '#2FD38F'), ('High contrast', 'half', '#FF8A3D'), ('Authenticator', 'lock', '#3D7BFF'),
           ('Version history', 'history', '#7C5CFF'), ('Ollama, Minecraft, virtual disks', 'server', '#00B3A4'), ('Add-ons with permissions', 'puzzle', '#2FD38F'), ('No account needed', 'user', '#FF5470')]


def track(chips, rev=False):
    one = lambda dup: ''.join(f'<span role="listitem" class="mchip{" dup" if dup else ""}"{" aria-hidden=" + chr(34) + "true" + chr(34) if dup else ""}><i style="background:{t}">{ic(i, 16, 2.4)}</i>{esc(l)}</span>' for l, i, t in chips)
    return f'<div class="track2{" rev" if rev else ""}" role="list">{one(False)}{one(True)}</div>'


def more(href, label):
    return f'<a class="more" href="{href}">{label}{ic("arrow", 18, 2.2)}</a>'

STEPS = [('You add a torrent', 'A magnet link, a .torrent file, or a link from your browser. Nothing starts on your computer.'),
         ('A machine is made for it', 'A fresh Ubuntu or Windows 11 machine, or your shared one. Ubuntu gets qbittorrent-nox, Windows 11 gets qBittorrent. With NordVPN on, it connects and turns on a kill switch before any torrent starts.'),
         ('The torrent downloads inside', 'Progress, speed and peers show in Transfers like any other download. When it finishes, qBittorrent copies it into a shared outbox.'),
         ('Only the files come out', 'The app moves them into the folder you chose. Names never overwrite yours. A disposable machine deletes itself; a kept machine waits for the next one.')]
CAPS = ['A magnet link arrives', 'An Ubuntu machine starts, NordVPN connects', 'Peers send pieces into the machine', 'Files land in your folder, the machine is deleted']
FAQ = [('Is it free?', 'Yes. Material qBittorrent is free and open source under GPL-2.0-or-later, and it is based on qBittorrent.'),
       ('Do I need an account?', 'No. The desktop app never asks you to sign up. Only the self-hosted web app has an owner account, created by whoever sets it up.'),
       ('Why does Windows warn me before installing?', 'The installers are not code-signed, so Windows SmartScreen may warn before you run one. Every release lists the SHA-256 of each file; compare it before you install.'),
       ('Do I need NordVPN?', 'No. It is optional in download machines and in the hosted web app. Without it, torrents use your normal connection.'),
       ('Can I keep using the qBittorrent I already run?', 'Yes. Choose the qBittorrent Web API engine and the app drives your qBittorrent or qbittorrent-nox. That also turns on search plugins, recheck and adding trackers.'),
       ('What has actually been tested?', 'Unit tests, the first-run screen, magnet hand-off, the hosted server, FTP and the deployer were checked in a Linux build sandbox. Windows and macOS binaries, real peer-to-peer downloads and the real NordVPN service have not been verified yet.'),
       ('Does the demo download anything?', 'No. The demo runs in your browser with sample torrents and simulated machines. Nothing is downloaded or uploaded.')]
COMPARE = [('Each torrent in its own throwaway machine', 'Ubuntu or Windows 11, deleted after', 'No'),
           ('Share a finished torrent as a link', 'Quick Tunnel or disposable Docker server', 'No'),
           ('NordVPN sign-in and kill switch in the interface', 'Two kill switches, server rotation', 'Bind to a network interface by hand'),
           ('Speed limits that react', 'Schedule, games, big torrents, Home Assistant, VPN', 'Alternative speed schedule'),
           ('Stop at a percentage or a size', 'Download goals', 'No'),
           ('Self-hosting', 'Web app, FTP harvest, appliance image, deployer', 'Web UI'),
           ('RSS rules, search plugins, queueing, share limits', 'Yes', 'Yes')]


def readme_status():
    """The Status cards repeat the README "What is verified" lists word for word."""
    text = (HERE.parent / 'README.md').read_text(encoding='utf-8')
    sec = text.split('## What is verified', 1)[1].split('\n## ', 1)[0]
    out = {}
    for key, label in (('verified', 'Verified in a Linux build sandbox:'), ('logic', 'Logic tested, but not driven through the real app:'), ('not', 'Not verified:')):
        m = re.search(r'\*\*' + re.escape(label) + r'\*\*\s*(.+)', sec)
        if not m:
            raise SystemExit(f'README "What is verified" changed: "{label}" not found; update readme_status() in site/_layout.py')
        out[key] = m.group(1).strip()
    return out


def split_list(s):
    """Splits "a, b (x, y), and c." into items, keeping commas inside brackets."""
    s = s.rstrip('.').strip()
    parts, depth, cur = [], 0, ''
    for ch in s:
        depth += ch == '('
        depth -= ch == ')'
        if ch == ',' and depth == 0 and re.match(r'\s+(and\s+)?[a-z]', s[len(''.join(parts)) + len(parts) + len(cur) + 1:] or ''):
            parts.append(cur); cur = ''
        else:
            cur += ch
    parts.append(cur)
    items = [re.sub(r'^\s*and\s+', '', p).strip() for p in parts if p.strip()]
    return [i[0].upper() + i[1:] for i in items]


def md_inline(s):
    s = esc(s)
    return re.sub(r'`([^`]+)`', r'<code>\1</code>', s)


def screens():
    """Gallery images: site/screens plus selected app screenshots copied at build time."""
    out = []
    pick = [('screens/machines.png', HERE / 'screens' / 'machines.png', 'The Machines tab', 'Every machine, its state and its downloads'),
            ('screens/magnet.png', HERE / 'screens' / 'magnet.png', 'Magnet caught', 'A magnet link from your browser, ready to add'),
            ('screens/rss.png', HERE / 'screens' / 'rss.png', 'RSS rules', 'Must contain, must not contain, live match count'),
            ('shared-ui/screenshots/first-run.png', DESKTOP / 'docs' / 'screenshots' / 'first-run.png', 'First run', 'Pick how torrents should run'),
            ('shared-ui/screenshots/download-goal.png', DESKTOP / 'docs' / 'screenshots' / 'download-goal.png', 'Download goals', 'A torrent that stops at 10 GB'),
            ('shared-ui/screenshots/appearance.png', DESKTOP / 'docs' / 'screenshots' / 'appearance.png', 'Appearance', 'Theme, colours and corners')]
    for rel, src, t, c in pick:
        if not src.is_file():
            continue
        if rel.startswith('shared-ui/'):
            dst = HERE / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(src, dst)
        w, h = struct.unpack('>II', src.read_bytes()[16:24])
        out.append((rel, t, c, w, h))
    return out


def home():
    st = readme_status()
    mstages = [('Creating machine', '#A3A7B7'), ('Installing qBittorrent', '#3D7BFF'), ('Connecting NordVPN', '#00B3A4'), ('Downloading', '#7C5CFF'), ('Copying files out', '#2FD38F'), ('Machine deleted', '#FF8A3D')]
    words = [('Download', ''), ('inside', ''), ('a', ''), ('throwaway', 'accentword'), ('machine.', 'accentword'), ('Keep', ''), ('only', ''), ('the', ''), ('files.', '')]
    h1 = ''.join(f'<span class="w {c}" style="--i:{i}">{w}</span> ' for i, (w, c) in enumerate(words)).strip()
    yue_words = '喺|即棄機器:accentword|入面下載，|淨係留低啲檔案。'
    qr = qr_path('https://rapid-otter-plains-lamp.trycloudflare.com')
    gal = ''.join(f'<div role="listitem"><a class="shotbtn" href="{r}" data-lightbox data-cap="{esc(t)}: {esc(c)}" aria-label="Open screenshot: {esc(t)}"><img src="{r}" alt="{esc(t)}: {esc(c)}" loading="lazy" width="{w}" height="{h}"><b>{esc(t)}</b><span class="c">{esc(c)}</span></a></div>' for r, t, c, w, h in screens())
    status = [('Verified', 'Checked in a Linux build sandbox', '#2FD38F', split_list(st['verified'])),
              ('Logic tested', 'Unit tests only, not driven in the real app', '#FF8A3D', split_list(st['logic'].split('. They have')[0])),
              ('Not verified', 'Not tried by the project yet', '#FF5470', split_list(st['not']))]
    stcards = ''.join(f'<article class="stcard" style="--tint:{tint}"><span class="chip tinted"><span class="dot" style="background:{tint}"></span>{tag}</span><h3>{t}</h3><ul>{"".join(f"<li>{md_inline(i)}</li>" for i in items)}</ul></article>' for tag, t, tint, items in status)
    others = [('windows-portable', 'Windows portable', 'A single .exe, nothing to install', 'portable', '#3D7BFF'), ('linux', 'Linux AppImage', 'Also a .deb on the releases page', 'linux', '#FF8A3D'),
              ('', 'Docker image', 'ghcr.io/ding-ding-projects/material-qbittorrent', 'docker', '#00B3A4'), ('appliance', 'Appliance image', '.qcow2 for VMs, .img.gz for disks', 'appliance', '#A3A7B7'),
              ('deployer', 'Deployer', 'One-click deployment app', 'arrow', '#FF5470'), ('windows-installer', 'Windows installer', 'Installs with automatic updates', 'grid', '#7C5CFF')]
    plist = ''.join(f'<a role="listitem" class="prow" href="{GHCR if not k else REL}"{f" data-asset={chr(34)}{k}{chr(34)}" if k else ""} data-plat-row="{k}"><span class="pi2" style="background:{tint}">{ic(i, 22)}</span><span class="pt2"><b class="hd">{t}</b><small>{s}</small></span>{ic("arrow", 18, 2.2)}</a>' for k, t, s, i, tint in others)
    faq = ''.join(f'<details class="faq" data-filter-item><summary><h3>{esc(q)}</h3>{ic("chev", 20, 2.4, "chev")}</summary><div class="a">{esc(a)}</div></details>' for q, a in FAQ)
    cmp = ''.join(f'<tr><th scope="row">{esc(f)}</th><td class="us"><span class="yes">{ic("check", 18, 2.6)}{esc(u)}</span></td><td class="{"yes2" if t == "Yes" else "no"}">{esc(t)}</td></tr>' for f, u, t in COMPARE)
    return f'''<section class="wrap hero" aria-labelledby="hero-h">
  <div class="herocopy">
    <a class="newchip" href="changelog.html"><span data-release-chip>Version {VERSION}{f" {chr(34)}{esc(CODENAME)}{chr(34)}" if CODENAME else ""}</span><b>New · Download machines</b></a>
    <h1 id="hero-h" class="h1" data-no-translate data-yue="{yue_words}">{h1}</h1>
    <p class="yue" lang="zh-HK" data-both-only hidden>喺即棄機器入面下載，淨係留低啲檔案。</p>
    <p class="lead herolead">Material qBittorrent can run every torrent inside its own Ubuntu or Windows 11 machine on Multipass, VirtualBox, VMware, Hyper-V or Windows Sandbox. When a download finishes, its files are copied into your folder and the machine deletes itself.</p>
    <div class="ctas"><a class="pill xl still" href="download.html" data-asset="auto" data-auto-label>{ic("download", 22, 2.4)}<span data-platform-label>Download the app</span></a><a class="tonal" href="{DEMO}">{ic("play", 18)}Try the demo</a></div>
    <div class="trust"><span>{CHECK}Free and open source</span><span>{CHECK}No account needed</span><span>{CHECK}Windows, Linux, Docker, appliance</span></div>
  </div>
  <figure class="shot decor" role="img" aria-label="Animated preview: a torrent starts inside a download machine with NordVPN, its files are copied into your folder, the machine is deleted and a share link appears.">
    <div class="awin" aria-hidden="true">
      <div class="atb"><span class="lg"></span><span class="atab on">Transfers</span><span class="atab">Download machines</span><span class="atab hide-xs">RSS</span><span class="grow"></span><span class="chip okchip">{ic("shield", 12, 2.4)}VPN</span></div>
      {"".join(arow(r) for r in ROWS)}
    </div>
    <div class="mcard" aria-hidden="true">
      <div class="mhead"><span class="mtile">{ic("monitor", 22)}</span><span class="mt"><b class="hd">Download machine</b><small>Ubuntu · VirtualBox · delete after</small></span></div>
      <div class="mlbl">{"".join(f'<span class="{"still" if i == 4 else ""}" style="--k:{i}"><span class="dot" style="background:{t}"></span>{l}</span>' for i, (l, t) in enumerate(mstages))}</div>
      <div class="mprog"><span></span></div>
      <span class="vpnchip">{ic("shield", 14, 2.4)}NordVPN · kill switch on</span>
    </div>
    <span class="fc" aria-hidden="true" style="--d:0s;--dx:190px;--dy:70px">Sintel.2010.4K.mkv</span>
    <span class="fc" aria-hidden="true" style="--d:.35s;--dx:170px;--dy:80px">sintel-en.srt</span>
    <span class="fc" aria-hidden="true" style="--d:.7s;--dx:200px;--dy:74px">poster.jpg</span>
    <div class="folder" aria-hidden="true">{FOLDER_SVG}<b>Torrents</b></div>
    <div class="sharecard" aria-hidden="true"><span class="sct"><span class="nic" style="background:#00B3A4">{ic("link", 16, 2.4)}</span>Share link ready</span><span class="slink"><span>https://rapid-otter-plains-lamp.trycloudflare.com</span><span class="chip on">Copy</span></span><small>Expires in 24 hours · Quick Tunnel</small></div>
  </figure>
</section>

<section class="marq decor-extra" id="more-features" aria-label="Everything else it does">
  <button type="button" class="small marqctl js-only" id="marq-btn" aria-pressed="false">Pause</button>
  {track(CHIPS_A)}{track(CHIPS_B, True)}
</section>

<section id="features" class="wrap sec" aria-labelledby="feat-h">
  {sechead('Features', 'Everything qBittorrent does, <span class="accentword">and a lot more</span>.', 'feat-h', 'A Material Expressive interface over a proven engine, with motion that respects reduced motion.')}
  <div class="bento">
    <article class="tile span6 row2 flagtile">
      <span class="eyebrow">{ic("sparkle", 16)}Flagship</span>
      <h3 class="big">Download machines</h3>
      <p class="bigp">Every torrent can run inside its own throwaway Ubuntu or Windows 11 machine, or share one machine you keep. Your computer only ever receives the finished files, copied into the folder you chose.</p>
      <div class="ill tall" aria-hidden="true">
        <div class="mm" style="--r:-7deg;--d:0s;left:8%;top:28px;background:#FF8A3D">Ubuntu</div>
        <div class="mm acc" style="--r:5deg;--d:-2s;left:38%;top:12px">Windows 11</div>
        <div class="mm" style="--r:-3deg;--d:-4s;left:68%;top:40px;background:#3D7BFF">Ubuntu</div>
        <div class="drip" style="--d:.2s;--dx:80px;left:14%;top:110px"></div><div class="drip" style="--d:1.2s;--dx:0px;left:47%;top:100px"></div><div class="drip" style="--d:2.1s;--dx:-90px;left:76%;top:126px"></div>
        <div class="mmfolder">{FOLDER_SVG}</div>
      </div>
      <div class="provs" role="list" aria-label="Machine makers"><span role="listitem" class="chip">Multipass</span><span role="listitem" class="chip">VirtualBox</span><span role="listitem" class="chip">VMware Workstation or Fusion</span><span role="listitem" class="chip">Hyper-V</span><span role="listitem" class="chip">Windows Sandbox</span></div>
      {more('machines.html', 'How download machines work')}
    </article>
    <article class="tile span3"><div class="ill" aria-hidden="true"><div class="qrwrap"><div class="qrbox"><svg class="qr" viewBox="0 0 25 25" shape-rendering="crispEdges" aria-hidden="true"><path d="{qr}" fill="#0E0F14"/></svg><span class="qrscan"></span></div><div class="qrchips"><span class="chip tealchip">Expires in 24 hours</span><span class="chip">3 downloads left</span></div></div></div>
      <h3>Share links</h3><p>Send a finished torrent with one link, through a free Cloudflare Quick Tunnel or a disposable Docker server.</p>{more('share-links.html', 'Read about share links')}</article>
    <article class="tile span3"><div class="ill" aria-hidden="true"><div class="illin">{FLIP}</div></div>
      <h3>NordVPN with a kill switch</h3><p>In the web app and inside machines. If the tunnel drops, traffic is blocked and every torrent pauses. The server can change on a schedule.</p>{more('nordvpn.html', 'NordVPN article')}</article>
    <article class="tile span3"><div class="ill" aria-hidden="true"><div class="illin">{SPEED_ILL}</div></div>
      <h3>Smart speed limits</h3><p>Slow down on a schedule, while a game is open, while a big torrent runs, or from Home Assistant. The lowest cap wins.</p>{more('smart-speed-limits.html', 'Speed limit rules')}</article>
    <article class="tile span3"><div class="ill" aria-hidden="true"><div class="illin">{GOAL_ILL}</div></div>
      <h3>Download goals</h3><p>Stop a torrent at a percentage or a size, keep what you have, and finish later.</p>{more('download-goals.html', 'Goals article')}</article>
    <article class="tile span4"><div class="ill" aria-hidden="true"><div class="illin"><div class="sw5"><span style="--i:0;background:var(--accent)"></span><span style="--i:1;background:#FF8A3D"></span><span style="--i:2;background:#2FD38F"></span><span style="--i:3;background:#3D7BFF"></span><span style="--i:4;background:#FF5470"></span></div><div class="b64row"><span class="chip okchip">AA 7.4:1</span><span class="b64">TWF0ZXJpYWwgcUJpdHRvcnJlbnQ=</span></div></div></div>
      <h3>Tools, right in your browser</h3><p>Base64, a file converter, a JSON type generator and a colour picker with contrast checks. Nothing is uploaded.</p>{more('tools-online.html', 'Open the Tools')}</article>
    <article class="tile span4"><div class="ill" aria-hidden="true"><div class="illin">{SAFE_ILL}</div></div>
      <h3>Safety features</h3><p>Typed-phrase and held-button confirmation, an authenticator with QR pairing, an unlock ladder and a local recovery desk.</p>{more('safety.html', 'Safety article')}</article>
    <article class="tile span4"><div class="ill" aria-hidden="true"><div class="illin quit">{QUIT_ILL}</div></div>
      <h3>Start-up and fail safes</h3><p>Start with your computer, minimized to the tray, and get a warning that lists what a quit would interrupt.</p>{more('startup-fail-safes.html', 'Fail safes article')}</article>
    <article class="tile span4"><div class="ill" aria-hidden="true"><div class="illin"><div class="cmdline"><span>http://your-server:8080</span><span class="chip okchip">Healthy</span></div><div class="cmdline"><span>ftp://your-server:2121 · read-only</span></div><div class="mono small-mono">docker compose up -d</div></div></div>
      <h3>Self-hosted web app with FTP</h3><p>The same interface in Docker on your network, with an owner account. Harvest finished files over FTP, read-only by default.</p>{more('features.html#hosted', 'Hosting guide')}</article>
    <article class="tile span4"><div class="ill" aria-hidden="true"><div class="con"><div style="--i:0">Material qBittorrent appliance</div><div style="--i:1">  Web UI:  http://192.168.1.20:8080/</div><div style="--i:2">  FTP:     ftp://192.168.1.20:2121/</div><div style="--i:3" class="okline">  Health:  healthy</div></div></div>
      <h3>Appliance image</h3><p>A bootable image for a spare PC or a VM. It starts the web app, FTP and NordVPN by itself and shows its addresses on the console.</p>{more('download.html#appliance', 'Appliance details')}</article>
    <article class="tile span4"><div class="ill" aria-hidden="true"><div class="illin dsteps"><span class="dstep" style="--i:0"><i>{ic("check", 14, 3)}</i>Source checked</span><span class="dstep" style="--i:1"><i>{ic("check", 14, 3)}</i>Started on home-server over SSH</span><span class="dstep" style="--i:2"><i>{ic("check", 14, 3)}</i>Health check passed</span><span class="dstep" style="--i:3"><i class="acc">{ic("link", 14, 2.4)}</i>Links ready</span></div></div>
      <h3>One-click deployer</h3><p>Deploy the web app to this PC or a Docker host over SSH. It carries the source of its release, checks it, and gives back the working links.</p>{more('download.html#deployer', 'Get the deployer')}</article>
  </div>
</section>

<section id="story" class="wrap sec" aria-labelledby="story-h">
  {sechead('How it works', 'How download machines <span class="accentword">work</span>', 'story-h', 'Four steps, all automatic. Missing tools are installed for you, and your system shows its own permission prompt when it needs one.')}
  <div class="story" data-story>
    <div class="stage s1" role="img" aria-label="Diagram, step 1 of 4: {CAPS[0]}" data-caps="{esc(json.dumps(CAPS))}">
      <span class="dn-line"></span>
      <div class="dnode dn-mag">{ic("magnet", 34, 2.2)}</div>
      <div class="dnode dn-vm"><span>Ubuntu<small>qbittorrent-nox</small></span></div>
      <span class="dn-shield">{ic("shield", 20, 2.4)}</span>
      <span class="dn-peer" style="left:30%;top:12%;--px:110px;--py:80px;--d:0s"></span><span class="dn-peer" style="left:62%;top:10%;--px:-40px;--py:90px;--d:.4s"></span><span class="dn-peer" style="left:70%;top:78%;--px:-80px;--py:-70px;--d:.8s"></span><span class="dn-peer" style="left:28%;top:80%;--px:100px;--py:-80px;--d:1.2s"></span>
      <span class="dn-file" style="--fx:210"></span><span class="dn-file f2" style="--fx:230"></span>
      <div class="dnode dn-dir">Your folder</div>
      <div class="dcap"><b data-step-n>1</b><span data-step-cap>{CAPS[0]}</span><span class="grow"></span><button type="button" class="small js-only" data-story-play>{ic("play", 14)}<span>Play the story</span></button></div>
    </div>
    <ol class="steps">{"".join(f'<li><button type="button" class="step{" on" if i == 0 else ""}" data-step="{i}" aria-pressed="{"true" if i == 0 else "false"}"><span class="n">{i + 1}</span><span class="t">{esc(t)}</span><span class="x">{esc(x)}</span></button></li>' for i, (t, x) in enumerate(STEPS))}</ol>
  </div>
</section>

<section id="demo" class="wrap sec" aria-labelledby="demo-h">
  <div class="demo">
    <div class="democopy">
      <span class="eyebrow">{ic("play", 16)}No install</span>
      <h2 id="demo-h" class="h2">Try it in your <span class="accentword">browser</span></h2>
      <p class="lead">The real interface with sample torrents. Take the tour, open the setup, reset whenever you like. Nothing is downloaded.</p>
      <a class="pill xl ping" href="{DEMO}">{ic("play", 22)}Try the demo</a>
      <span class="muted small-t">Opens demo/app/ in this tab</span>
    </div>
    <div class="frame" aria-hidden="true">
      <div class="fbar"><i></i><i></i><i></i><span>material-qbittorrent / demo / app</span></div>
      <div class="dban"><span class="dot acc"></span>Demo, runs in your browser<span class="grow"></span><span class="chip">Take the tour</span><span class="chip hide-xs">Reset demo</span></div>
      <div class="atb"><span class="lg"></span><span class="atab on">Transfers</span><span class="atab">Download machines</span><span class="atab hide-xs">Settings</span></div>
      {"".join(arow(r) for r in ROWS[:3])}
    </div>
  </div>
</section>

<section id="gallery" class="wrap sec decor-extra" aria-labelledby="gal-h">
  {sechead('Screens', 'See it up close', 'gal-h', 'Real captures from the app. Select one to see it larger.')}
  <div class="gal" role="list">{gal}</div>
</section>

<section id="download" class="wrap sec" aria-labelledby="dl-h">
  {sechead('Download', f'Get version <span data-release-version>{VERSION}</span> <span class="accentword" data-release-name-quoted>{f"{chr(34)}{esc(CODENAME)}{chr(34)}" if CODENAME else ""}</span>', 'dl-h', 'Every release is named after a dim sum dish. Pick the one that fits.')}
  <div class="dlgrid">
    <div class="dlmain" data-detected-card>
      <span class="detected">{ic("check", 14, 3)}<span data-detected-text>Detected: your computer</span></span>
      <div class="dlhead"><span class="pi2 big acc">{ic("download", 30)}</span><span><b class="hd" data-main-title>Windows installer</b><small data-main-sub>Windows 10 and 11 · installs with automatic updates</small></span></div>
      <a class="pill" href="{REL}" data-asset="auto" data-main-btn>{ic("download", 20, 2.4)}<span data-file-name>Open the releases page</span></a>
      <div><div class="shalabel">SHA-256 from the release notes{info_btn("Checksums", "Compare this with the value your computer computes before you run the file. Download.html shows the command for your system.")}</div>
        <div class="sha"><span data-sha="auto">Shown when the latest release has been looked up.</span><button type="button" class="small" data-copy-from="auto" aria-label="Copy SHA-256" disabled>{ic("copy", 14)}<span>Copy</span></button></div></div>
    </div>
    <div class="plist" role="list" aria-label="Other downloads">{plist}
      <a class="small allbtn" href="download.html">All downloads and checksums{ic("arrow", 16, 2.2)}</a>
    </div>
  </div>
  <p class="relline" data-release-line role="status"><span class="dot ok" aria-hidden="true"></span><span data-release-text>Every button opens the releases page until the latest release has been looked up.</span></p>
</section>

<section id="compare" class="wrap sec" aria-labelledby="cmp-h">
  {sechead('Compared', 'Plain qBittorrent, <span class="accentword">plus</span>', 'cmp-h', 'Material qBittorrent is based on qBittorrent and keeps what makes it good. This is what it adds.')}
  <div class="cmp"><table><caption class="sr">Material qBittorrent compared with plain qBittorrent</caption>
    <thead><tr><th scope="col">Feature</th><th scope="col" class="us">Material qBittorrent</th><th scope="col">qBittorrent</th></tr></thead><tbody>{cmp}</tbody></table></div>
  <p class="fineprint">An independent project, not affiliated with the qBittorrent team.</p>
</section>

<section id="status" class="wrap sec" aria-labelledby="st-h">
  {sechead('Status', 'What is <span class="accentword">verified</span>', 'st-h', 'Honest status, so you know what to trust. Word for word from the README.')}
  <div class="status">{stcards}</div>
  <p class="fineprint"><b>Not code-signed:</b> none of the installers are signed.</p>
</section>

<section id="faq" class="wrap sec lastsec" aria-labelledby="faq-h">
  {sechead('FAQ', 'Questions', 'faq-h')}
  <div class="faqbar js-only">{search_field('faq-q', 'Filter questions', 'Filter questions (plain words, or /pattern/ for a regular expression)', ' data-filter="faq"')}<span role="status" class="count" data-filter-count="faq">{len(FAQ)} of {len(FAQ)} questions</span></div>
  <div class="faqs" data-filter-list="faq">{faq}</div>
  <div class="empty card" role="status" data-filter-empty="faq" hidden><b>No question matches</b><span>Try another word, or search everything with Ctrl+Shift+F.</span><button type="button" class="small" data-filter-clear="faq">Clear the filter</button></div>
</section>
<dialog class="lightbox" id="lightbox" aria-label="Screenshot"><img alt="" id="lightbox-img"><p id="lightbox-cap"></p><button type="button" class="small" id="lightbox-close">{ic("x", 14)}Close</button></dialog>'''

# ---------------------------------------------------------------- articles
ARTICLE_IDS = {'machines', 'share', 'vpn', 'speed', 'goals', 'tools', 'safety', 'startup', 'features', 'docs'}
ART_META = {  # file -> (title, short text, icon, tint)
    'machines.html': ('Download machines', 'Throwaway machines for every torrent.', 'monitor', '#2FD38F'),
    'share-links.html': ('Share links', 'Send a finished torrent with one link.', 'link', '#00B3A4'),
    'nordvpn.html': ('NordVPN with a kill switch', 'Nothing gets out if the tunnel drops.', 'shield', '#FF5470'),
    'smart-speed-limits.html': ('Smart speed limits', 'The lowest cap wins.', 'gauge', '#FF8A3D'),
    'download-goals.html': ('Download goals', 'Stop at a percentage or a size.', 'flag', '#2FD38F'),
    'tools.html': ('The Tools page', 'Base64, converter, types, colours and more.', 'tool', '#3D7BFF'),
    'safety.html': ('Safety features', 'Typed phrases, authenticator, unlock ladder.', 'lock', '#FF5470'),
    'startup-fail-safes.html': ('Start-up and fail safes', 'Start with your computer, warn before quitting.', 'power', '#A3A7B7'),
}
ART_VPN = ('nordvpn.html', 'NordVPN with a kill switch')
ART_SHARE = ('share-links.html', 'Share links')
ART_SPEED = ('smart-speed-limits.html', 'Smart speed limits')
ART_GOALS = ('download-goals.html', 'Download goals')
ART_TOOLS = ('tools.html', 'The Tools page')
ART_SAFE = ('safety.html', 'Safety features')
ART_START = ('startup-fail-safes.html', 'Start-up and fail safes')
ART_MACH = ('machines.html', 'Download machines')

SST = [('Preparing the files', 'done', 'check'), ('Starting a read-only file server', 'done', 'check'), ('Opening a tunnel', 'done', 'check'), ('Ready', 'run', 'clock')]
SHARE_HOW = ('<figure class="illo" role="img" aria-label="The Share link dialog walks through four steps, then shows the page link, the .torrent link and the magnet link."><div class="sdlg" aria-hidden="true">'
             '<div class="sdh"><b class="hd">Share link</b><span class="chip">Sintel (2010) 4K</span></div>'
             + ''.join(f'<div class="sst {c}" style="--i:{i}"><i>{ic(k, 14, 3)}</i><span>{t}</span></div>' for i, (t, c, k) in enumerate(SST))
             + '<div class="links3">' + ''.join(f'<div class="lrow" style="--i:{i}"><span>{k}</span><code>{v}</code><span class="chip on">Copy</span></div>' for i, (k, v) in enumerate([('Page link', 'https://rapid-otter-plains-lamp.trycloudflare.com/'), ('.torrent link', '…/Sintel.torrent'), ('Magnet link', 'magnet:?xt=urn:btih:…&ws=…')]))
             + '</div></div></figure>')
SHARE_MODES = ('<div class="modes" aria-hidden="true"><div class="mode"><div class="flow"><span class="node acc" style="left:14px">' + ic('monitor', 20) + '<small>Your PC</small></span><span class="wire" style="left:70px;right:70px"></span>'
               '<span class="node" style="left:50%;margin-left:-28px;background:#FF8A3D">' + ic('shield', 20) + '<small>Quick Tunnel</small></span><span class="node" style="right:14px;background:#2FD38F">' + ic('download', 20) + '<small>Friend</small></span>'
               '<span class="pkt" style="left:70px;--run:220px;--d:0s"></span><span class="pkt" style="left:70px;--run:220px;--d:1.2s"></span></div><b class="hd">Cloudflare Quick Tunnel</b></div>'
               '<div class="mode"><div class="flow"><span class="box2"><span>Own Docker network</span></span><span class="node" style="left:34%;background:#3D7BFF">files<small>Files</small></span><span class="node" style="left:calc(76% - 62px);background:#00B3A4">tunnel<small>Tunnel</small></span>'
               '<span class="node" style="right:10px;background:#2FD38F">' + ic('download', 20) + '<small>Friend</small></span><span class="pkt" style="left:calc(34% + 56px);--run:200px;--d:.4s"></span></div><b class="hd">Disposable Docker server</b></div></div>')
EXPIRY = ['1 hour', '6 hours', '24 hours', '7 days', 'Until you stop it']
SHARE_LIMITS = ('<div class="limits js-only" data-limits><p class="muted small-t">Try it: pick an expiry and a download limit. This panel only explains the choice; it does not share anything.</p>'
                '<div class="limrow"><svg class="ring" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="40" class="trk"/><circle class="arc" cx="50" cy="50" r="40" stroke-dasharray="251.3" stroke-dashoffset="125" transform="rotate(-90 50 50)"/></svg>'
                '<div class="limctl"><span class="limlbl" id="exp-l">Link expires' + info_btn('Expiry', 'The share ends when the time runs out or the download limit is reached, whichever comes first.') + '</span>'
                '<div class="lchips" role="radiogroup" aria-labelledby="exp-l">' + ''.join(f'<button type="button" role="radio" aria-checked="{"true" if e == "24 hours" else "false"}" data-exp="{i}">{e}</button>' for i, e in enumerate(EXPIRY)) + '</div></div></div>'
                '<div class="limrow"><span class="limlbl grow" id="max-l">Maximum downloads</span><span class="stepper" role="group" aria-labelledby="max-l"><button type="button" data-max="-1" aria-label="Fewer downloads">&minus;</button><output aria-live="polite" data-max-out>3 downloads</output><button type="button" data-max="1" aria-label="More downloads">+</button></span></div>'
                '<p role="status" class="muted small-t" data-limit-summary>The link stops after 24 hours or 3 downloads, whichever comes first.</p></div>')
VPN_ILLO = f'<figure class="illo" role="img" aria-label="The server changes from Japan to the Netherlands while both kill switches stay on."><div class="illrow" aria-hidden="true"><div class="illcol">{FLIP}</div><div class="illcol"><span class="vpnchip">{ic("shield", 14, 2.4)}NordVPN kill switch</span><span class="vpnchip up">{ic("power", 14, 2.4)}App kill switch: torrents pause</span></div></div></figure>'
SPEED_ILLO = f'<figure class="illo" role="img" aria-label="A gaming rule turns on and the download cap drops from 10 MB/s to 1 MB/s."><div class="illcol wide" aria-hidden="true">{SPEED_ILL}</div></figure>'
GOAL_ILLO = f'<figure class="illo" role="img" aria-label="A torrent fills to 60 percent and pauses there."><div class="illcol wide" aria-hidden="true">{GOAL_ILL}</div></figure>'
SAFE_ILLO = f'<figure class="illo" role="img" aria-label="A typed phrase and a held button both have to match before files are deleted."><div class="illcol wide" aria-hidden="true">{SAFE_ILL}</div></figure>'
QUIT_ILLO = f'<figure class="illo" role="img" aria-label="The quit warning lists two downloads in progress and one machine copying files."><div class="illcol wide quit" aria-hidden="true">{QUIT_ILL}</div></figure>'
TOOLS_ILLO = '<figure class="illo" role="img" aria-label="Five colour swatches and a Base64 string."><div class="illcol wide" aria-hidden="true"><div class="sw5"><span style="--i:0;background:var(--accent)"></span><span style="--i:1;background:#FF8A3D"></span><span style="--i:2;background:#2FD38F"></span><span style="--i:3;background:#3D7BFF"></span><span style="--i:4;background:#FF5470"></span></div><div class="b64row"><span class="chip okchip">AA 7.4:1</span><span class="b64">TWF0ZXJpYWwgcUJpdHRvcnJlbnQ=</span></div></div></figure>'
MACH_ILLO = f'<figure class="illo" role="img" aria-label="Three machines float above your folder; files drip into it."><div class="ill tall inillo" aria-hidden="true"><div class="mm" style="--r:-7deg;--d:0s;left:8%;top:28px;background:#FF8A3D">Ubuntu</div><div class="mm acc" style="--r:5deg;--d:-2s;left:38%;top:12px">Windows 11</div><div class="mm" style="--r:-3deg;--d:-4s;left:68%;top:40px;background:#3D7BFF">Ubuntu</div><div class="drip" style="--d:.2s;--dx:80px;left:14%;top:110px"></div><div class="drip" style="--d:1.2s;--dx:0px;left:47%;top:100px"></div><div class="mmfolder">{FOLDER_SVG}</div></div></figure>'
DEMO_CALLOUT = {
    'share-links.html': ('Try a share link in the demo', 'Pick a finished sample torrent, choose Share link and watch the four steps. The demo makes a pretend link; nothing leaves your browser.'),
    'machines.html': ('Make a download machine in the demo', 'Open Download machines in the demo and create one. The setup steps run with realistic timings; no machine is made.'),
    'nordvpn.html': ('See the VPN settings in the demo', 'The demo shows the NordVPN card, server rotation and both kill switches. No real sign-in happens.'),
    'smart-speed-limits.html': ('Add a speed rule in the demo', 'Add a rule in Settings and watch the cap in the status bar. The demo simulates Home Assistant.'),
    'download-goals.html': ('Set a goal in the demo', 'Open a downloading sample torrent and set a goal in its details.'),
    'tools.html': ('Open the Tools page in the demo', 'Every tool page opens in the demo. The ones that need your computer say so.'),
    'safety.html': ('Try the safety features in the demo', 'The authenticator shows real codes from a sample secret. Locks and confirmations work as in the app.'),
    'startup-fail-safes.html': ('Look around the demo', 'The start-up settings are in Settings. The quit warning needs the desktop app.'),
}


def trouble_cards(body):
    items = re.findall(r'<li>(.*?)</li>', body, re.S)
    return '<div class="trouble">' + ''.join(f'<div class="tcard"><i>{ic("info", 18)}</i><span>{i}</span></div>' for i in items) + '</div>'


def article(fname, title, lede, sections, related, illos=None, head_extra='', after_lede='', crumb='Features'):
    """One feature article: what it does, how to use it, limits and errors, privacy, and links to related articles.
    sections: (id, heading, html) or (id, heading, html, illo). illos: optional {id: html} added after the section text."""
    illos = illos or {}
    words = title.split(' ')
    accent = ' '.join(words[:-1]) + (' ' if len(words) > 1 else '') + f'<span class="accentword">{words[-1]}</span>'
    toc = ''.join(f'<a href="#{s[0]}" data-toc="{s[0]}">{s[1]}</a>' for s in sections) + '<a href="#related" data-toc="related">Suggested articles</a>'
    secs = ''
    for s in sections:
        sid, h, body = s[0], s[1], s[2]
        illo = (s[3] if len(s) > 3 else '') or illos.get(sid, '')
        content = trouble_cards(body) if sid == 'trouble' and '<li>' in body else body
        secs += f'<section id="{sid}"><h2>{h}<a class="anchor" href="#{sid}" aria-label="Link to this section: {esc(re.sub("<[^>]+>", "", h))}">{ic("link", 18)}</a></h2>{content}{illo}</section>'
    call = DEMO_CALLOUT.get(fname)
    callout = (f'<aside class="callout" id="try" aria-labelledby="demo-c"><div><span class="eyebrow">{ic("play", 16)}In your browser</span><h2 id="demo-c">{call[0]}</h2><p>{call[1]}</p></div>'
               f'<a class="pill" href="{DEMO}">{ic("play", 20)}Open the demo</a></aside>') if call else ''
    rel = ''.join(f'<a role="listitem" class="rcard" href="{u}"><i style="background:{ART_META[u][3]}">{ic(ART_META[u][2], 22)}</i><b>{esc(ART_META[u][0])}</b><span>{esc(ART_META[u][1])}</span></a>' for u, l in related)
    og = (f'<h3 class="ogh">When you share this page</h3><p class="muted small-t">Chat apps and social sites show this preview.</p>'
          f'<div class="og" role="img" aria-label="Link preview: {esc(title)}, Material qBittorrent"><div class="ogimg" aria-hidden="true"><span>Material qBittorrent</span></div>'
          f'<div class="ogtext" aria-hidden="true"><small>ding-ding-projects.github.io</small><b>{esc(title)} · Material qBittorrent</b><span>{lede}</span></div></div>')
    return f'''<div class="wrap ahero">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="index.html">Home</a>{ic("chevr", 14)}<a href="{"index.html#features" if crumb == "Features" else "docs.html"}">{crumb}</a>{ic("chevr", 14)}<span aria-current="page">{esc(title)}</span></nav>
  <span class="eyebrow">{ic("sparkle", 16)}{"Feature" if crumb == "Features" else crumb}</span>
  <h1 class="ah1">{accent}</h1>
  <p class="lead alede">{lede}</p>{after_lede}
  <div class="atool" role="toolbar" aria-label="Article tools">
    <span class="stamp" data-stamp><span class="dot ok" aria-hidden="true"></span><span data-stamp-text>Updated {BUILT_DAY} · version {VERSION}{f" {chr(34)}{esc(CODENAME)}{chr(34)}" if CODENAME else ""}</span></span>
    <button type="button" class="small js-only" data-read-page aria-pressed="false">{ic("speaker", 16)}<span>Read aloud</span></button>
    <button type="button" class="small js-only" data-copy-page>{ic("link", 16)}<span>Copy link</span></button>
    <a class="small" href="#" data-print>{ic("print", 16)}Print / PDF edition</a>
    <a class="small on" href="{DEMO}">{ic("play", 16)}Try it in the demo</a>
  </div>{head_extra}
</div>
<div class="wrap layout">
  <nav class="toc" aria-label="On this page"><span class="lbl">On this page</span>
    <div class="prog js-only" role="progressbar" aria-label="Reading progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span></span></div>
    {toc}
    <div class="tocfoot js-only"><button type="button" class="small" data-open-palette>{ic("search", 16)}Search docs<kbd>Ctrl Shift F</kbd></button></div>
  </nav>
  <article class="doc">
    {secs}{callout}
    <section id="related"><h2>Suggested articles<a class="anchor" href="#related" aria-label="Link to this section: Suggested articles">{ic("link", 18)}</a></h2><div class="related" role="list">{rel}</div>{og}</section>
  </article>
</div>'''


ARTICLES = [
('share-links.html','Share links','Send a finished torrent to someone else with a link, without opening a port on your router.',article('share-links.html','Share links',
 'Share a finished torrent with one link. The other person can open a download page, fetch the .torrent file, or use a magnet link that also lists your link as a web seed.',[
 ('how','How it works','<p>Open a finished torrent and choose <b>Share link</b>. The dialog shows four steps: preparing the files, starting a small read-only file server, opening a tunnel, and ready. Then it gives you the page link, the .torrent link and the magnet link.</p><p>The server only serves the files of that one torrent. A request must match a listed file path exactly, so asking for other files on your computer fails. Large files can be resumed because the server supports range requests.</p>', SHARE_HOW),
 ('modes','Two ways to host it','<ul><li><b>Cloudflare Quick Tunnel.</b> The app runs a small server on your computer and uses Cloudflare\'s free Quick Tunnel to give it a random <code>trycloudflare.com</code> address. The app finds <code>cloudflared</code> if you have it, or downloads it for you and checks the download. No account is needed. The link works only while the app and the tunnel are running.</li><li><b>Disposable Docker server.</b> The app starts two containers on their own Docker network, one that hosts the files and one that runs the tunnel. Your own computer is not the host, and the containers are labelled so the app can list them and remove them when the share ends. This needs Docker Desktop or Docker Engine.</li></ul>', SHARE_MODES),
 ('limits','Expiry and download limits','<p>Choose how long the link lives: 1 hour, 6 hours, 24 hours, 7 days, or until you stop it. You can also set a maximum number of downloads. When either limit is reached the share ends, and Docker shares are swept away.</p>', SHARE_LIMITS),
 ('privacy','Privacy and safety','<ul><li>Anyone who has the link can download the files. Treat it like a password and stop the share when you are done.</li><li>The link is a random address, not your IP address.</li><li>The .torrent keeps its info hash. The app only adds the web seed to the file and to the magnet link.</li><li>Only finished torrents can be shared.</li></ul>'),
 ('trouble','If something goes wrong','<ul><li><b>Docker not found.</b> The dialog links to the Docker download. The Quick Tunnel mode does not need Docker.</li><li><b>The tunnel does not open.</b> Quick Tunnels need an internet connection that allows outgoing connections to Cloudflare. Try again, or switch mode.</li><li><b>A file is missing.</b> If a file was moved or deleted after the download, the app says which file and does not share a partial torrent.</li></ul>')],
 [ART_MACH,ART_START,ART_SAFE])),
('nordvpn.html','NordVPN with a kill switch','Route torrent traffic through NordVPN, and make sure nothing leaks if the tunnel drops.',article('nordvpn.html','NordVPN with a kill switch',
 'Material qBittorrent can send torrent traffic through NordVPN in two places: the hosted web app, and your download machines.',[
 ('hosted','Hosted web app','<p>Run the web app with <code>docker compose -f compose.vpn.yaml up -d</code> (or <code>host.bat --vpn</code> on Windows). The torrent engine then runs behind an official NordVPN client. Sign in from the web interface, pick a country and a server group, and choose your kill switches.</p>'),
 ('killswitch','Two kill switches','<ul><li><b>NordVPN\'s own kill switch</b> blocks traffic outside the tunnel.</li><li><b>The app kill switch</b> pauses every torrent while the VPN is down and shows a banner, so nothing is trying to reconnect over your normal connection.</li></ul>', VPN_ILLO),
 ('rotation','Change server on a schedule','<p>You can switch to a new server every N gigabytes or every N minutes. The same controls appear on the hosted VPN card and on the download machines NordVPN card.</p>'),
 ('machines','In download machines','<p>Ubuntu machines install the NordVPN app, sign in with your access token and turn on its kill switch. Windows machines use OpenVPN with your NordVPN service credentials and a firewall kill switch that only allows the tunnel and your local network. The credentials are stored encrypted on your computer and sent only into your own machines.</p>'),
 ('verified','What has and has not been checked','<p>The VPN settings pages and the control agent were exercised against a stand-in for the NordVPN command line. The real NordVPN service has not been tested by the project yet. Treat the kill switch as a safety net, and check your address on a test torrent before relying on it.</p>')],
 [ART_MACH,ART_SPEED,ART_START])),
('smart-speed-limits.html','Smart speed limits','Cap download and upload speed automatically, based on the time, what you are doing, or your smart home.',article('smart-speed-limits.html','Smart speed limits',
 'Smart speed limits are rules in Settings. Each rule has a download cap and an upload cap, and a condition that decides when it applies.',[
 ('rules','Kinds of rule','<ul><li><b>On a schedule</b>: between two times on the days you choose.</li><li><b>While a big torrent downloads</b>: when a download of a size you set or more is running.</li><li><b>While a game or app is open</b>: any Steam game, or apps you list by name.</li><li><b>From Home Assistant</b>: when an entity, such as a person or a helper, is or is not a value you choose.</li><li><b>When NordVPN is on or off.</b></li></ul>', SPEED_ILLO),
 ('lowest','Several rules at once','<p>Every active rule caps speed and the lowest cap wins. The rule list marks the rules that are active right now, and a line above it names them. A cap of 0 means no cap for that direction. The plain alternative speed limits and weekly scheduler still work next to these rules.</p>'),
 ('ha','Connecting Home Assistant','<p>Enter your Home Assistant address and a long-lived access token from your Home Assistant profile. The token is stored encrypted. Without a connection, the other rule types keep working.</p>'),
 ('trouble','If a rule does not apply','<ul><li>Check the days and times of a schedule rule. Times use your computer\'s clock.</li><li>For app rules, the name must match the running program.</li><li>If Home Assistant is unreachable the rule is treated as not active, so your speed is not capped by a stale reading.</li></ul>')],
 [ART_GOALS,ART_VPN,ART_START])),
('download-goals.html','Download goals','Stop a torrent part-way and finish later, keeping everything downloaded so far.',article('download-goals.html','Download goals',
 'A download goal pauses a torrent when it reaches a percentage or a size. It is useful for big torrents, previews, and tight disk space.',[
 ('set','Setting a goal','<p>Choose a goal when you add a torrent, or later in the torrent details. Pick <b>All</b> to download everything, <b>%</b> to stop at a percentage, or <b>GB</b> to stop after that many gigabytes. You can set the same goal on several selected torrents at once.</p>', GOAL_ILLO),
 ('reached','When the goal is reached','<p>The torrent pauses, keeps everything it has, and shows "Paused at" with the goal in the list and in the details. Press <b>Resume</b> to finish the rest. Remove the goal to download the whole torrent.</p>'),
 ('notes','Good to know','<ul><li>A goal counts downloaded data. Torrents pieces arrive in any order unless you turn on download in order, so the partial files may not be playable.</li><li>Goals belong to this app. They are not part of the .torrent file.</li></ul>')],
 [ART_SPEED,ART_SHARE,ART_START])),
('tools.html','The Tools page','A drawer of small utilities that run on your computer, plus personal, safety and system pages.',article('tools.html','The Tools page',
 'Open the <b>Tools</b> tab to find extra pages. Everything runs locally. Nothing is uploaded to a service.',[
 ('tools','Tools','<ul><li><b>Base64</b>: encode and decode text or files, standard or URL-safe.</li><li><b>File converter</b>: JSON, YAML, CSV and TSV, UTF-8 and UTF-16LE text, and PNG, JPEG and WebP images.</li><li><b>Type generator</b>: paste JSON and get TypeScript interfaces, a JSON Schema or Python dataclasses.</li><li><b>Colour picker</b>: convert HEX, RGB, HSL and OKLCH and check WCAG contrast.</li><li><b>External editor</b>: open a downloaded file or folder in VS Code or the default app.</li></ul><p>Four of these also run on this website: <a href="tools-online.html">open the Tools in your browser</a>.</p>', TOOLS_ILLO),
 ('personal','Personal','<ul><li>Language: English, playful Cantonese, or both.</li><li>Friendlier wording and emoji on dialog titles.</li><li>School mode, with a calm, simple look that can be locked with a PIN.</li><li>Focus and Calm modes with a focus timer.</li><li>A narrator that reads notifications aloud.</li><li>A dim sum dish that pops up now and then.</li></ul>'),
 ('system','System','<ul><li>Local AI models with Ollama.</li><li>Virtual disks (VHDX) on Windows.</li><li>Minecraft Java servers with world options.</li><li>Update checks, add-ons with permissions you control, and scheduled theme, motion and sound changes.</li></ul>'),
 ('palette','Finding things','<p>Press Ctrl+Shift+F to open the command palette. Every feature page has a command there.</p>'),
 ('verified','What has been checked','<p>The conversion, Base64, colour, type generation, schedule and update logic have unit tests. The pages themselves have not been driven by an automated run in a real window yet. Some pages need tools on your computer, such as Docker, VS Code or Ollama, and say so when they are missing.</p>')],
 [ART_SAFE,ART_START,ART_SPEED])),
('safety.html','Safety features','Guards against accidents, and a recovery desk for when something does go wrong.',article('safety.html','Safety features',
 'These features make risky actions harder to do by accident. They run entirely on your computer.',[
 ('confirm','Super confirmation','<p>Destructive actions, such as deleting files, need a typed phrase and a held button. A second deliberate step is the point: you cannot do it with a stray click.</p>', SAFE_ILLO),
 ('auth','Authenticator and pairing','<p>The built-in authenticator shows live two-step codes (TOTP) and keeps its secrets encrypted on this computer. You can also pair a phone authenticator by QR code and use it as a second factor for this app.</p>'),
 ('ladder','Unlock ladder','<p>Unlocking something important climbs three rungs: confirm, wait five seconds, then enter an authenticator code if you have set one up.</p>'),
 ('locks','Element locks','<p>Lock buttons and switches so they cannot be changed by accident. These locks are a convenience and are not a security feature: anyone who can use the app can unlock them.</p>'),
 ('history','Local history and the recovery desk','<p>Version history lists every settings change and lets you restore an earlier value. The recovery desk lets you describe a problem, collect diagnostics and export a text file. Secrets are redacted from what it collects. It stays on your computer unless you send the file yourself.</p>'),
 ('verified','What has been checked','<p>The authenticator codes, the encrypted vault, QR encoding and redaction have unit tests. The dialogs and flows have not been recorded in a real window run yet.</p>')],
 [ART_TOOLS,ART_START,ART_SHARE])),
('startup-fail-safes.html','Start-up and fail safes','Start with your computer, start out of the way, and get a warning before work is interrupted.',article('startup-fail-safes.html','Start-up and fail safes',
 'Material qBittorrent can open at sign-in, and it checks before it quits or if its window misbehaves, so downloads are not stopped by accident.',[
 ('startup','Start with your computer','<p>Turn on <b>Start with system</b> in Settings. Choose a start mode: <b>Normal</b> opens the window, <b>Minimized</b> starts in the tray, or on the taskbar if there is no tray, so downloads resume quietly. Windows installs start through the updater so the newest installed version runs. Linux uses a standard autostart entry.</p>'),
 ('quit','Quit warning','<p>If you close the window or choose Quit while something is running, the app lists what would be interrupted: downloads in progress, torrents that are sharing, download machines being set up or copying files, and machine images downloading. You can keep it running in the tray, quit anyway, or cancel. "Don\'t ask again" is in the dialog, and you can turn the warning back on in Settings. The warning is skipped when the system is shutting down.</p>', QUIT_ILLO),
 ('crash','Crash and freeze protection','<ul><li>If the window crashes, the app reloads it, but at most three times a minute. After that it asks you, and downloads keep running in the background.</li><li>If the window stops responding, you can wait or reload it. Downloads keep running.</li><li>The app allows only one copy at a time, so a second launch brings the first one forward.</li></ul>'),
 ('resume','After a restart','<p>Everything resumes the next time you open the app.</p>'),
 ('verified','What has been checked','<p>The logic that decides what is busy, how login items are built, the Linux autostart entry and the crash budget has unit tests. Real sign-in starts, the quit dialog and a forced crash have not been tried on Windows or macOS by the project.</p>')],
 [ART_SHARE,ART_SAFE,ART_TOOLS])),
]
ART_PID = {'share-links.html': 'share', 'nordvpn.html': 'vpn', 'smart-speed-limits.html': 'speed', 'download-goals.html': 'goals', 'tools.html': 'tools', 'safety.html': 'safety', 'startup-fail-safes.html': 'startup'}

machines = article('machines.html', 'Download machines',
 'Download machines keep torrents away from your computer. Each torrent can run inside its own throwaway machine, or several can share one machine you keep. Your computer only ever receives the finished files.', [
 ('how', 'How it works', '<img src="screens/machines.png" alt="The Machines tab in Material qBittorrent" width="1439" height="899" loading="lazy"><ol><li>You add a torrent: a magnet link, a .torrent file, or a link from your browser.</li>'
  '<li>Material qBittorrent creates a machine for it (or uses your shared machine). Ubuntu machines get qbittorrent-nox; Windows 11 machines get qBittorrent. Both have the Web UI turned on and a strong random password.</li>'
  '<li>If you turned on NordVPN, the machine installs it, connects to a P2P server and turns on a kill switch before any torrent starts.</li>'
  '<li>The torrent downloads inside the machine. When it finishes, qBittorrent copies it into a shared outbox, and the app moves it into the download folder you chose.</li>'
  '<li>A disposable machine deletes itself once its files are out. A kept machine stays for your next downloads.</li></ol>', MACH_ILLO),
 ('choose', 'Choose how', '<ul><li><b>One per download</b> keeps every torrent apart. <b>One shared machine</b> is quicker for many small downloads.</li><li><b>Ubuntu</b> or <b>Windows 11</b>.</li><li><b>Delete it</b> after the download, or <b>keep it</b>.</li>'
  '<li><b>Provider</b>: Multipass (Ubuntu), VirtualBox, VMware Workstation or Fusion, Hyper-V, or Windows Sandbox (always wiped when it closes).</li></ul>'),
 ('automatic', 'Fully automatic', '<p>Missing tools are installed for you: Multipass, Vagrant and VirtualBox with winget on Windows or Homebrew on a Mac, plus the Vagrant VMware plugin. Your system shows its own permission prompt when it needs one. VMware Workstation or Fusion, Hyper-V and Windows Sandbox are part of your system or a separate VMware install, so the app tells you exactly what to turn on.</p>'),
 ('nordvpn', 'NordVPN', '<p>Ubuntu machines use the NordVPN app with your access token and turn on its kill switch. Windows machines use OpenVPN with your NordVPN service credentials and a firewall kill switch that only allows the tunnel and your local network. Your details are stored encrypted on your computer and only sent into your own machines.</p>'),
 ('notes', 'Good to know', '<ul><li>The first machine downloads an Ubuntu or Windows image. That takes a while; later machines start faster.</li><li>Windows 11 machines need more memory: 4 GB is the default.</li><li>Finished files never overwrite yours: if a name already exists, the machine name is added to the copy.</li></ul>')],
 [ART_SHARE, ART_VPN, ART_START], crumb='Features')

DEMO_CARD = f'<a class="democard" href="{DEMO}"><span class="chip on">Demo</span><b class="hd">Try every feature in your browser</b><span>The real app window with simulated torrents, download machines, share links and tools. Nothing is installed, downloaded or uploaded.</span></a>'
LIST = '<div class="related" role="list">' + ''.join(f'<a role="listitem" class="rcard" href="{u}"><i style="background:{ART_META[u][3]}">{ic(ART_META[u][2], 22)}</i><b>{esc(t)}</b><span>{d}</span></a>' for u, t, d in [('machines.html', 'Download machines', 'Throwaway machines for every torrent.')] + [(a[0], a[1], a[2]) for a in ARTICLES]) + '</div>'
features = article('features.html', 'Every feature', 'Every feature of Material qBittorrent: the articles first, then a quick tour of everything else.', [
 ('articles', 'Articles', DEMO_CARD + LIST),
 ('magnets', 'Magnet links', '<p>The desktop app can be your browser\'s handler for magnet links: click one and Material qBittorrent comes forward with a short "Magnet caught" animation and the Add sheet filled in. Paste a magnet link, a 40-character info hash or a link to a .torrent file; the preview shows the name, hash, trackers and web seeds as you type. Drop .torrent files anywhere on the window.</p>'),
 ('rss', 'RSS and search', '<p>Follow RSS and Atom feeds, download items by hand, or let rules do it: each rule has "must contain" and "must not contain" patterns, a category and a save folder, with a live count of matching items. Search uses qBittorrent\'s search plugins when the engine is set to qBittorrent.</p>'),
 ('automation', 'Automation', '<p>Stop seeding at a share ratio or after a time, keep only a few downloads active at once, switch to slower speeds by hand or on a weekly schedule, and add every .torrent saved into a watched folder.</p>'),
 ('details', 'Torrent details', '<p>File priorities, categories and tags, download in order, force recheck, reannounce, add trackers and export the .torrent file. A torrent creator shares your own files and gives you a magnet link.</p>'),
 ('hosted', 'Self-hosted web app', '<p>Run the same interface in Docker on your network. The first account created becomes the owner. Finished files can be harvested over FTP with the owner account; FTP is read-only by default.</p>'),
 ('vpn', 'NordVPN with a kill switch', '<p>The web app can run behind an official NordVPN container. Sign in from the web interface, pick a country and server group, and choose the kill switches: NordVPN\'s own, and one that pauses every torrent while the VPN is down.</p>'),
 ('appliance', 'Appliance image', '<p>A Debian image that boots straight into the web app, FTP and NordVPN, and shows its addresses on the console.</p>'),
 ('deployer', 'One-click deployer', '<p>Deploy the web app to this PC or a Docker host over SSH. The deployer carries the source of its release, checks it, and gives back the working links.</p>'),
 ('more', 'And more', '<p>Command palette (Ctrl+Shift+F), context menus everywhere, closable tabs, a regex builder on every search, notifications, activity charts, sounds, text size, a guided tour, tray icon, keep-awake while downloading, settings and torrent list export.</p>')],
 [ART_MACH, ART_SHARE, ART_TOOLS], crumb='Home')

DOCS_SEARCH = f'<div class="docsearch js-only">{search_field("docs-q", "Search the docs", "Search the docs (plain words, or /pattern/ for a regular expression)", " data-filter=" + chr(34) + "docs" + chr(34))}<span role="status" class="count" data-filter-count="docs"></span></div><div class="empty card" role="status" data-filter-empty="docs" hidden><b>No section matches</b><span>The search looks at every heading and paragraph on this page. Try another word, or search everything with Ctrl+Shift+F.</span><button type="button" class="small" data-filter-clear="docs">Clear the search</button></div>'
docs = article('docs.html', 'Documentation', 'Install, first run, keyboard, self-hosting, engines and troubleshooting.', [
 ('install', 'Install', '<p>Windows: run the installer or the portable .exe from the latest release. Linux: the AppImage or the .deb. From source: <code>build.bat --run</code> on Windows, <code>scripts/build.sh --run</code> on Linux or macOS (both fetch a checked portable Node.js if needed), or <code>cd desktop &amp;&amp; npm ci &amp;&amp; node scripts/vendor-fonts.mjs &amp;&amp; npm start</code>.</p>'),
 ('first-run', 'First run', '<p>Pick Download machines (recommended), the built-in engine, or a connection to a qBittorrent you already run. Choose a download folder, and whether magnet links open here.</p>'),
 ('keyboard', 'Keyboard', '<p>Ctrl+Shift+F command palette · Ctrl+N add · Ctrl+V paste magnet · Ctrl+P / Ctrl+R pause / resume · Del remove · Ctrl+1…8 tabs · Alt+R regex search.</p><p>On this website: Ctrl+Shift+F searches every page, section, article and setting; Alt+Shift+A opens the accessibility menu; Alt+R opens the regex builder in a focused search field; Shift+F10 or the Menu key opens the context menu; Esc closes the top overlay.</p>'),
 ('self-hosting', 'Self-hosting', '<pre>docker compose up -d            # web app + FTP\ndocker compose -f compose.vpn.yaml up -d   # behind NordVPN</pre><p>On Windows, <code>host.bat</code> does the same with a menu, waits for the health check and prints the links. Open the web UI, create the owner account, and use the same account for FTP.</p>'),
 ('engines', 'Engines', '<p><b>Download machines</b> run torrents in separate machines. <b>Built-in</b> runs torrents inside the app. <b>qBittorrent Web API</b> drives a qBittorrent or qbittorrent-nox you already run, and enables search plugins, recheck and adding trackers.</p>'),
 ('troubleshooting', 'Troubleshooting', '<p>The Log tab records what the app did and why. Download machine problems show the exact step that failed with a Retry.</p>')],
 [ART_MACH, ART_SHARE, ART_START], head_extra=DOCS_SEARCH, crumb='Home')

# ---------------------------------------------------------------- downloads page
PLATS = [('windows-installer', 'Windows installer', 'Windows 10 and 11 · installs with automatic updates', 'grid', 'var(--accent)', 'Windows'),
         ('windows-portable', 'Windows portable', 'A single .exe, nothing to install', 'portable', '#3D7BFF', ''),
         ('linux', 'Linux AppImage', 'Also a .deb for Ubuntu and Debian', 'linux', '#FF8A3D', 'Linux'),
         ('appliance', 'Appliance image', '.qcow2 for VMs, .img.gz for disks', 'appliance', '#A3A7B7', ''),
         ('docker', 'Docker image', 'Web app with FTP, for a home server', 'docker', '#00B3A4', ''),
         ('deployer', 'Deployer', 'One-click deployment to this PC or a Docker host', 'arrow', '#FF5470', '')]


def download_page():
    cards = ''
    for k, t, s, i, tint, plat in PLATS:
        if k == 'docker':
            act = f'<span class="fname">ghcr.io/ding-ding-projects/material-qbittorrent</span><div class="cmd"><span class="p" aria-hidden="true">$</span><span>docker pull ghcr.io/ding-ding-projects/material-qbittorrent</span>{copy_btn("docker pull ghcr.io/ding-ding-projects/material-qbittorrent", "Copy", "Copy the docker pull command")}</div><a class="tonal" href="{GHCR}">{ic("newtab", 18)}Image page on GitHub</a>'
            sha = '<p class="muted small-t">Images are checked by their digest on ghcr.io; the release notes list both image tags.</p>'
        else:
            act = f'<span class="fname" data-file-for="{k}">Looked up from the latest release</span><a class="{"pill" if plat else "tonal"} dlbtn" href="{REL}" data-asset="{k}">{ic("download", 20, 2.4)}<span data-btn-for="{k}">Open the releases page</span></a>'
            sha = f'<div class="sha"><span data-sha="{k}">SHA-256 appears after the lookup</span><button type="button" class="small" data-copy-from="{k}" aria-label="Copy the SHA-256 of {t}" disabled>{ic("copy", 14)}<span>Copy</span></button></div>'
        cards += f'<article role="listitem" class="pc" id="dl-{k}" data-platform="{plat}"><span class="detchip" hidden>{ic("check", 14, 3)}Your platform</span><div class="pchead"><span class="pcic" style="background:{tint}">{ic(i, 26)}</span><span><h2>{t}</h2><span class="sub">{s}</span></span></div>{act}{sha}</article>'
    oscmd = [('win', 'Windows', 'PS>', r'Get-FileHash .\Material-qBittorrent-Setup.exe -Algorithm SHA256'), ('linux', 'Linux', '$', 'sha256sum Material-qBittorrent.AppImage'), ('mac', 'macOS', '$', 'shasum -a 256 <file name>')]
    tabs = ''.join(f'<button type="button" role="tab" id="os-{k}" aria-selected="{"true" if k == "win" else "false"}" aria-controls="os-panel-{k}" tabindex="{0 if k == "win" else -1}">{l}</button>' for k, l, _, _ in oscmd)
    panels = ''.join(f'<div role="tabpanel" id="os-panel-{k}" aria-labelledby="os-{k}"{"" if k == "win" else " hidden"}><div class="cmd"><span class="p" aria-hidden="true">{esc(p)}</span><span>{esc(c)}</span>{copy_btn(c, "Copy", "Copy the command")}</div></div>' for k, l, p, c in oscmd)
    dk = [('Web app and FTP', '$', 'docker compose up -d'), ('Behind NordVPN', '$', 'docker compose -f compose.vpn.yaml up -d'), ('On Windows, with a menu', '>', 'host.bat'), ('On Windows, behind NordVPN', '>', 'host.bat --vpn')]
    dkc = ''.join(f'<div class="dkrow"><b>{k}</b><div class="cmd"><span class="p" aria-hidden="true">{esc(p)}</span><span>{esc(v)}</span>{copy_btn(v, "Copy", "Copy: " + v)}</div></div>' for k, p, v in dk)
    return f'''<div class="wrap dhero">
  <span class="eyebrow">{ic("download", 16)}Download</span>
  <h1 class="h1 dh1">Get <span class="accentword">Material qBittorrent</span></h1>
  <p class="lead">Free and open source, no account needed. Pick the one that fits your computer, your server or your spare PC.</p>
  <div class="relcard" role="status" data-relcard data-state="looking">
    <span class="rs-looking"><span class="spin" aria-hidden="true"></span><span>Looking up the latest release…</span></span>
    <span class="rs-found"><b class="big hd" data-release-name>Latest release</b><span class="chip" data-release-run></span><span class="muted" data-release-when></span><span class="grow"></span><a class="small" href="changelog.html">{ic("history", 16)}What's new</a></span>
    <span class="rs-failed"><span class="dot up" aria-hidden="true"></span><span data-release-fail>Could not look up the latest release just now, so the buttons open the releases page.</span><span class="grow"></span><button type="button" class="small" data-release-retry>Try again</button></span>
  </div>
</div>
<section class="wrap" aria-label="Platforms" id="platforms"><div class="pgrid" role="list">{cards}</div>
  <div class="warnbox" role="note">{ic("info", 22)}<span><b>Not code-signed.</b> None of the installers are signed, so Windows SmartScreen may say it protected your PC. Check the SHA-256 first, then choose More info and Run anyway. Linux may ask you to mark the AppImage as executable.</span></div>
</section>
<section id="sha" class="wrap blk" aria-labelledby="sha-h">
  <div class="blkhead"><span class="eyebrow">Checksums</span><h2 id="sha-h" class="h2 h2s">Check what you downloaded</h2><p class="lead">Every release lists the SHA-256 of each file. Run the command for your system and compare.</p></div>
  <div class="two">
    <div class="card pad"><div class="tabs2" role="tablist" aria-label="Your system">{tabs}</div>{panels}<p class="muted small-t">The output should match the value in the list exactly. If it does not, delete the file and download it again.</p></div>
    <div class="card hashes" data-hash-table><div class="empty" data-hash-empty><b>No checksums yet</b><span>The list fills in from the notes of the latest release once it has been looked up. The <a href="{REL}">releases page</a> always has it.</span></div></div>
  </div>
</section>
<section id="appliance" class="wrap blk" aria-labelledby="app-h">
  <div class="blkhead"><span class="eyebrow">Appliance image</span><h2 id="app-h" class="h2 h2s">A spare PC that <span class="accentword">runs itself</span></h2><p class="lead">A Debian image that boots straight into the web app, FTP and NordVPN, and shows its addresses on the console.</p></div>
  <div class="two">
    <ol class="ol"><li><span><b>Pick the format.</b> <code>.qcow2</code> for a VM, or <code>.img.gz</code> to write to a USB stick or a spare disk.</span></li><li><span><b>Boot it.</b> Everything starts by itself: the web app, the FTP server and the NordVPN client.</span></li><li><span><b>Read the console.</b> It shows the Web UI and FTP addresses and whether the web app is healthy.</span></li><li><span><b>Open the Web UI.</b> The first account you create becomes the owner. Use the same account for FTP. No env file needed.</span></li></ol>
    <div class="con big" role="img" aria-label="The appliance console shows the Web UI address, the FTP address and the health state. The address is an example."><div style="--i:0">Material qBittorrent appliance</div><div style="--i:1"> </div><div style="--i:2">  Web UI:  http://192.168.1.20:8080/</div><div style="--i:3">  FTP:     ftp://192.168.1.20:2121/</div><div style="--i:4" class="okline">  Health:  healthy</div><div style="--i:5"> </div><div style="--i:6">login: <span class="cursor"></span></div></div>
  </div>
</section>
<section id="docker" class="wrap blk" aria-labelledby="dk-h">
  <div class="blkhead"><span class="eyebrow">Docker</span><h2 id="dk-h" class="h2 h2s">Host it on your network</h2><p class="lead">The same interface in your browser, with an FTP server to collect finished files. Sign-in, FTP and VPN are set up in the interface.</p></div>
  <div class="two"><div class="dkcol">{dkc}</div>
    <div class="card pad ports"><b class="hd">Ports</b><span><span class="chip">8080</span> Web UI</span><span><span class="chip">2121</span> FTP, read-only by default</span><span><span class="chip">6881</span> Torrent traffic, TCP and UDP</span><span class="muted">On Windows, host.bat does the same with a menu, waits for the health check and prints the links.</span></div></div>
</section>
<section id="deployer" class="wrap blk lastsec" aria-labelledby="dep-h">
  <div class="blkhead"><span class="eyebrow">Deployer</span><h2 id="dep-h" class="h2 h2s">One click to a <span class="accentword">running server</span></h2><p class="lead">The deployer puts the web app on this PC or on a Docker host over SSH. It carries the exact source of the release it was built from, checks it, and gives back the working links.</p></div>
  <div class="two">
    <div class="dep"><span class="hd b" id="tgt-l">Where should it run?</span>
      <div role="radiogroup" aria-labelledby="tgt-l" class="dtargets" data-targets>
        <button type="button" class="dtarget" role="radio" aria-checked="true" data-target="pc"><i>{ic("monitor", 20)}</i><span><b>This PC</b><small>Runs the web app in Docker on this computer</small></span></button>
        <button type="button" class="dtarget" role="radio" aria-checked="false" data-target="ssh"><i>{ic("server", 20)}</i><span><b>A Docker host over SSH</b><small>A home server or NAS you can reach with SSH</small></span></button>
      </div>
      <a class="pill" href="{REL}" data-asset="deployer">{ic("download", 20, 2.4)}Download the deployer</a></div>
    <div class="dep" role="img" aria-label="Deployer progress: source checked, started, health check passed, links ready." data-dep-prog>
      <b class="hd" data-dep-title>Deploying to this PC</b>
      <div class="dprog" aria-hidden="true"><span class="dp" style="--i:0"><i>{ic("check", 14, 3)}</i>Release source checked</span><span class="dp" style="--i:1"><i>{ic("check", 14, 3)}</i><span data-dep-step>Started in Docker on this PC</span></span><span class="dp" style="--i:2"><i>{ic("check", 14, 3)}</i>Health check passed</span><span class="dp" style="--i:3"><i>{ic("check", 14, 3)}</i>Links ready</span></div>
      <div class="cmd" aria-hidden="true"><span data-dep-host>http://localhost:8080</span><span class="chip okchip">Healthy</span></div>
      <p class="muted small-t">An illustration of the steps, not a live deployment.</p>
    </div>
  </div>
  <div class="card pad srcrow"><span class="srctext"><b class="hd">Build from source instead</b><span class="muted">One command on a fresh machine. A checked portable Node.js is fetched if needed; nothing is installed system-wide.</span></span><div class="cmd"><span class="p" aria-hidden="true">&gt;</span><span>.\\build.bat --run</span></div><div class="cmd"><span class="p" aria-hidden="true">$</span><span>./scripts/build.sh --run</span></div></div>
</section>'''

# ---------------------------------------------------------------- changelog page
TYPE_LABEL = {'feature': 'Feature', 'fix': 'Fix', 'design': 'Design', 'release': 'Release'}


def infer_type(s):
    """Same rules as features/docs/changelog-core.js inferType, so the server render and the filter agree."""
    if re.search(r'^(release|publish|version|bump|tag)\b|^v?\d+\.\d+\.\d+\b|\breleases?:', s, re.I): return 'release'
    if re.search(r'^(fix|bug|hotfix|repair|correct|patch)\b|\b(fix(es|ed)?|repairs?|crash|regression)\b', s, re.I): return 'fix'
    if re.search(r'^(design|style|ui|ux|theme|layout|polish)\b|\b(design|canvas|boards?|colou?rs?|typography|animation|icons?|layout|spacing)\b', s, re.I): return 'design'
    return 'feature'


def changelog_page():
    src = DESKTOP / 'src' / 'changelog.json'
    data = json.loads(src.read_text(encoding='utf-8')) if src.is_file() else {'entries': []}
    entries = data.get('entries', [])
    days = []
    for e in entries:
        d = str(e.get('date', ''))[:10]
        if days and days[-1][0] == d: days[-1][1].append(e)
        else: days.append((d, [e]))
    items, n = '', 0
    for gi, (day, es) in enumerate(days):
        rows = ''
        for e in es:
            t = infer_type(e.get('subject', ''))
            body = e.get('body', '').strip()
            body_html = ''
            if body:
                lines = [l for l in re.split(r'\n(?=- )', body)]
                if all(l.startswith('- ') for l in lines):
                    body_html = '<ul>' + ''.join(f'<li>{md_inline(re.sub(r"\s+", " ", l[2:]))}</li>' for l in lines) + '</ul>'
                else:
                    body_html = f'<p>{md_inline(re.sub(r"\s+", " ", body))}</p>'
            sha = esc(e.get('sha', ''))
            full = esc(e.get('fullSha', e.get('sha', '')))
            rows += (f'<li class="cent" data-cl-entry="{n}" id="c-{sha}"><div class="centh"><span class="chip kind k-{t}">{TYPE_LABEL[t]}</span><h3>{md_inline(e.get("subject", ""))}</h3></div>'
                     f'<div class="meta"><a class="chip mono" href="{REPO}/commit/{full}">{sha}</a><span class="chip">{esc(str(e.get("date", ""))[11:16])}</span>{info_btn("Commit " + e.get("sha", ""), "One change to the source, written on " + str(e.get("date", ""))[:10] + ". The link opens it on GitHub.")}</div>{body_html}</li>')
            n += 1
        items += f'<li class="rel{" latest" if gi == 0 else ""}" data-cl-day="{day}" style="--i:{min(gi, 8)}"><div class="relh"><h2 id="d-{day}">{day}</h2>{"<span class=" + chr(34) + "chip on" + chr(34) + ">Latest</span>" if gi == 0 else ""}<span class="grow"></span><span class="chip">{len(es)} change{"s" if len(es) != 1 else ""}</span></div><ol class="cents">{rows}</ol></li>'
    gen = esc(str(data.get('generatedAt', ''))[:10])
    blob = json.dumps({'entries': entries}, ensure_ascii=False).replace('</', '<\\/')
    kinds = '<button type="button" class="small on" aria-pressed="true" data-kind="">All</button>' + ''.join(f'<button type="button" class="small" aria-pressed="false" data-kind="{k}">{v}</button>' for k, v in TYPE_LABEL.items())
    return f'''<div class="wrap chero">
  <span class="eyebrow">{ic("history", 16)}Changelog</span>
  <h1 class="h1 dh1">Every change, <span class="accentword">every dish</span></h1>
  <p class="lead">Every change to the source, newest first, from the project's own changelog (generated {gen}). Every published build also gets a dim sum code name picked from its run number; the latest one is below.</p>
  <div class="relcard" role="status" data-relcard data-state="looking">
    <span class="rs-looking"><span class="spin" aria-hidden="true"></span><span>Looking up the latest release…</span></span>
    <span class="rs-found"><b class="big hd" data-release-name>Latest release</b><span class="chip" data-release-run></span><span class="muted" data-release-when></span><span class="grow"></span><a class="small" href="download.html">{ic("download", 16)}Download it</a></span>
    <span class="rs-failed"><span class="dot up" aria-hidden="true"></span><span data-release-fail>Could not look up the latest release just now. The <a href="{REL}">releases page</a> lists every build and its notes.</span><span class="grow"></span><button type="button" class="small" data-release-retry>Try again</button></span>
  </div>
  <div class="warn">{ic("info", 18)}<span><b>Installers are not code-signed.</b> Windows SmartScreen and macOS Gatekeeper may warn before you run them. Check the SHA-256 values in each release's notes against the files you downloaded.</span></div>
</div>
<div class="wrap" id="changes">
  <div class="cbar js-only" role="search" aria-label="Filter the changelog">
    {search_field('cl-q', 'Filter changes', 'Filter by text or commit (plain words, or /pattern/ for a regular expression)', ' data-cl-field')}
    <div class="cfilters" data-collapsible="cl-filters" data-collapsed-default="false"><h2 class="cfh">Filters</h2><div class="kinds" role="group" aria-label="Show changes of kind">{kinds}</div></div>
    <button type="button" class="small" data-cl-export>{ic("download", 16)}<span>Export as Markdown</span></button>
    <span role="status" class="count" data-cl-count>{n} of {n} changes</span>
  </div>
  <ol class="tl">{items}</ol>
  <div class="empty card" role="status" data-cl-empty hidden><b data-cl-empty-t>No change matches</b><span>The filter searches the subject, the details and the commit. Clear it to see every change.</span><button type="button" class="small" data-cl-clear>Clear the filter</button></div>
</div>
<script type="application/json" id="cl-data">{blob}</script>'''

# ---------------------------------------------------------------- tools page
def tools_page():
    return f'''<div class="wrap thero">
  <span class="eyebrow">{ic("tool", 16)}Tools</span>
  <h1 class="h1 dh1">The app's tools, <span class="accentword">in your browser</span></h1>
  <p class="lead">The same code as the desktop Tools page. Everything runs on this page; nothing is uploaded.</p>
  <noscript><p class="warn">These tools need JavaScript. The desktop app has them too.</p></noscript>
  {search_field('tq', 'Find a tool', 'Find a tool', ' data-tools-find')}
</div>
<div class="wrap tgrid" data-tools>
  <section class="tool" id="tool-base64" aria-labelledby="t-b64" data-tool="Base64 encode decode text file url-safe">
    <div class="thead"><i style="background:#7C5CFF">{ic("cmd", 22)}</i><h2 id="t-b64">Base64</h2>{info_btn("Base64", "Encode and decode text or files as Base64, standard or URL-safe.")}</div>
    <div class="seg" role="radiogroup" aria-label="Direction"><button type="button" role="radio" aria-checked="true" data-b64-mode="enc">Encode</button><button type="button" role="radio" aria-checked="false" data-b64-mode="dec">Decode</button></div>
    <label class="sr" for="b64in">Input</label><textarea id="b64in" class="ta" spellcheck="false">Material qBittorrent</textarea>
    <label class="chk"><input type="checkbox" id="b64url">URL-safe alphabet</label>
    <div class="out" id="b64out" role="status" aria-live="polite"></div>
    <div class="btnrow"><button type="button" class="small" id="b64copy">{ic("copy", 14)}<span>Copy</span></button><label class="small filelbl">{ic("up", 14)}Encode a file<input type="file" id="b64file" class="sr"></label></div>
  </section>
  <section class="tool" id="tool-colour" aria-labelledby="t-col" data-tool="Colour picker color contrast wcag hex rgb hsl oklch">
    <div class="thead"><i style="background:#FF8A3D">{ic("half", 22)}</i><h2 id="t-col">Colour picker</h2>{info_btn("Colour picker", "Pick colours, convert HEX, RGB, HSL and OKLCH, and check WCAG contrast.")}</div>
    <div class="btnrow"><label class="clr">Text<input type="color" id="c-fg" value="#ECEDF3"></label><label class="clr">Background<input type="color" id="c-bg" value="#0E0F14"></label><button type="button" class="small" id="c-swap">Swap</button></div>
    <div class="prev"><div class="pv" id="c-pv1">Normal text<small>16 px body copy</small></div><div class="pv lg" id="c-pv2">Large text</div></div>
    <div class="btnrow"><span class="ratio" id="c-ratio" role="status">0:1</span><div class="badges" id="c-badges"></div></div>
    <div class="out" id="c-lines"></div>
  </section>
  <section class="tool" id="tool-types" aria-labelledby="t-ty" data-tool="JSON types typescript schema python dataclasses">
    <div class="thead"><i style="background:#2FD38F">{ic("grid", 22)}</i><h2 id="t-ty">JSON types</h2>{info_btn("JSON types", "Paste JSON and get TypeScript interfaces, a JSON Schema or Python dataclasses.")}</div>
    <div class="seg" role="radiogroup" aria-label="Output"><button type="button" role="radio" aria-checked="true" data-ty="ts">TypeScript</button><button type="button" role="radio" aria-checked="false" data-ty="schema">JSON Schema</button><button type="button" role="radio" aria-checked="false" data-ty="py">Python</button></div>
    <label class="sr" for="tyin">JSON input</label><textarea id="tyin" class="ta" spellcheck="false">{{"name": "Sintel", "size": 4294967296, "done": false, "tags": ["4k", "film"]}}</textarea>
    <div class="out" id="tyout" role="status" aria-live="polite"></div>
    <div class="btnrow"><button type="button" class="small" id="tycopy">{ic("copy", 14)}<span>Copy</span></button></div>
  </section>
  <section class="tool" id="tool-convert" aria-labelledby="t-cv" data-tool="File converter json yaml csv tsv png jpeg webp image text utf-16">
    <div class="thead"><i style="background:#3D7BFF">{ic("folder", 22)}</i><h2 id="t-cv">File converter</h2>{info_btn("File converter", "Convert JSON, YAML, CSV and TSV, and PNG, JPEG and WebP images, on this page. Nothing is uploaded.")}</div>
    <label class="drop" id="cv-drop">{ic("up", 26)}<span><b>Drop a file here</b> or choose one</span><small>JSON, YAML, CSV, TSV, PNG, JPEG, WebP</small><input type="file" id="cv-file" class="sr" accept=".json,.yaml,.yml,.csv,.tsv,.txt,image/png,image/jpeg,image/webp"></label>
    <div class="btnrow"><span class="chip" id="cv-name">No file yet: converting the sample below</span>{ic("arrow", 18)}<div class="seg" role="radiogroup" aria-label="Convert to" id="cv-to"></div></div>
    <label class="sr" for="cv-in">Text to convert</label><textarea id="cv-in" class="ta" spellcheck="false">[{{"name": "Sintel", "year": 2010}}, {{"name": "Tears of Steel", "year": 2012}}]</textarea>
    <div class="out" id="cv-out" role="status"></div>
    <div class="btnrow"><button type="button" class="small" id="cv-save">{ic("download", 14)}<span>Save</span></button></div>
  </section>
  <div class="empty card wide" role="status" id="tools-none" hidden><b>No tool matches</b><span>There are four tools on the site: Base64, Colour picker, JSON types and File converter. The desktop app has more.</span><button type="button" class="small" id="tools-clear">Clear the search</button></div>
</div>'''

# ---------------------------------------------------------------- shared-ui copy (reused app modules)
SHARED_ALLOW = [
    'regex-builder.js', 'regex/workbench.js', 'regex/explain.js', 'regex/codegen.js', 'regex/engine.js', 'regex/history.js',
    'shell/palette.js', 'shell/fuzzy.js', 'shell/dom.js', 'shell/a11y.js', 'shell/notify.js', 'shell/menu.js', 'shell/shortcuts.js', 'shell/popover.js',
    'shell/collapse.js', 'shell/provenance.js', 'shell/where.js', 'shell/ctxmenu.js', 'shell/tabstate.js', 'shell/decorate.js',
    'features/personal/language.js', 'features/personal/translate.js', 'features/personal/dictionary.js', 'features/personal/shared.js',
    'features/personal/narration.js', 'features/personal/dishes.js', 'features/personal/funny.js', 'features/personal/timer.js', 'features/personal/pin.js',
    'features/personal/school-mode.js',
    'features/look/theme.js', 'features/look/logo.js', 'features/look/appearance-editor.js',
    'features/safety/history.js', 'features/safety/redact.js', 'features/safety/locks.js', 'features/safety/ladder.js', 'features/safety/confirm.js', 'features/safety/ui.js',
    'features/system/schedule-core.js',
    'features/tools/base64-core.js', 'features/tools/convert-core.js', 'features/tools/typegen.js', 'features/tools/color-core.js', 'features/tools/ui.js',
    'features/docs/changelog-core.js', 'features/docs/exporters.js',
]
# Small build-time patches of the copies. desktop/src stays untouched; each patch fails loudly if its source text moved.
SHARED_PATCHES = {
    'shell/tabstate.js': [("export const HOME_TAB = 'transfers';", "export const HOME_TAB = 'home'; // site build: the site's home page")],
    'shell/palette.js': [("const KIND_LABEL = { command: 'Command', tab: 'Tab', setting: 'Setting', tool: 'Tool', live: 'Live' };",
                          "const KIND_LABEL = { command: 'Command', tab: 'Tab', setting: 'Setting', tool: 'Tool', live: 'Live', page: 'Page', section: 'Section', article: 'Article' };")],
    'shell/notify.js': [("'Nothing yet. Finished downloads and problems show up here.'", "'Nothing yet. Copied links, release lookups and dim sum surprises show up here.'")],
    'shell/decorate.js': [('<button class="btn" type="button" data-d="settings">Notification settings</button><button class="btn" type="button" data-d="transfers">Go to Transfers</button>',
                           '<button class="btn" type="button" data-d="settings">Open site settings</button><button class="btn" type="button" data-d="transfers">Go to the home page</button>')],
}


def build_shared_ui():
    """Copies the reused window modules into shared-ui/ (an allow-list, no bundler) and checks every import resolves."""
    src = DESKTOP / 'src' / 'renderer'
    out = HERE / 'shared-ui'
    if out.exists(): shutil.rmtree(out)
    for rel in SHARED_ALLOW:
        dst = out / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        text = (src / rel).read_text(encoding='utf-8')
        for old, new in SHARED_PATCHES.get(rel, []):
            if old not in text: raise SystemExit(f'shared-ui: {rel} changed; update SHARED_PATCHES in site/_layout.py')
            text = text.replace(old, new, 1)
        dst.write_text(text, encoding='utf-8')
    for f in out.rglob('*.js'):
        for m in re.finditer(r"""(?:^|\n)\s*import\s[^;]*?from\s+['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)""", f.read_text(encoding='utf-8')):
            target = (f.parent / (m.group(1) or m.group(2))).resolve()
            if not target.is_file(): raise SystemExit(f'shared-ui: {f.relative_to(out)} imports {m.group(1) or m.group(2)}, which is not in SHARED_ALLOW')
    print(f'shared-ui ok ({len(SHARED_ALLOW)} modules)')


def write_search_index():
    pages = [{'id': k, 'file': f, 'label': l, 'dot': d} for k, f, l, d in PAGES]
    body = ('// Generated by site/_layout.py. Every page, section and article, for the command palette and the tabs.\n'
            f'export const PAGES = {json.dumps(pages, ensure_ascii=False)};\n'
            f'export const INDEX = {json.dumps(SEARCH_INDEX, ensure_ascii=False)};\n'
            f'export const BUILD = {json.dumps({"version": VERSION, "builtAt": BUILT_ISO, "codeName": CODENAME or None})};\n')
    (HERE / 'shared-ui' / 'search-index.js').write_text(body, encoding='utf-8')

# ---------------------------------------------------------------- write everything
build_shared_ui()
write('home', 'Material qBittorrent: download inside a throwaway machine', 'Run every torrent inside its own disposable Ubuntu or Windows machine and keep only the files.', home(), scripts=('js/story.js',), short='Home')
write('machines', 'Download machines · Material qBittorrent', 'How download machines keep torrents away from your computer.', machines, scripts=('js/toc.js',))
write('features', 'Features · Material qBittorrent', 'Every feature of Material qBittorrent.', features, scripts=('js/toc.js',))
write('docs', 'Docs · Material qBittorrent', 'Install, first run, keyboard, self-hosting and troubleshooting.', docs, scripts=('js/toc.js',))
for u, t, d, b in ARTICLES:
    write(ART_PID[u], t + ' · Material qBittorrent', d, b, scripts=('js/toc.js',))
write('download', 'Download · Material qBittorrent', 'Downloads for Windows, Linux, Docker, the appliance image and the deployer, with SHA-256 checksums.', download_page(), short='Download')
write('changelog', 'Changelog · Material qBittorrent', 'Every change to Material qBittorrent, with a filter and a Markdown export.', changelog_page(), modules=('js/changelog-page.js',), short='Changelog')
write('online', 'Tools in your browser · Material qBittorrent', 'Base64, a file converter, JSON types and a colour picker that run on the page. Nothing is uploaded.', tools_page(), modules=('js/tools-online.js',), short='Tools in your browser')
SEARCH_INDEX.append({'kind': 'page', 'label': 'Try the demo', 'path': 'Runs in your browser, nothing to install', 'href': DEMO, 'hay': 'demo sample torrents tour setup reset'})
write_search_index()
print(f'pages ok ({len(PAGES) - 1} pages, {len(SEARCH_INDEX)} index entries)')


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
