// One shared table of explanations for every Settings row.
// Each entry says what the setting does, its default, when to change it and any risk.
// The Settings page looks rows up by card title + row label, so the table and the page
// cannot drift apart without test/shell2-explain.test.js turning red.

export const slug = (v) => String(v ?? '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
export const settingId = (card, label) => `${slug(card)}.${slug(label)}`;

// Which Settings tab each card lives in. Cards not listed here go to Extras.
export const TABS = [
  ['general', 'General'], ['downloads', 'Downloads'], ['connection', 'Connection'], ['speed', 'Speed'],
  ['machines', 'Download machines'], ['vpn', 'VPN'], ['automation', 'Automation'], ['appearance', 'Appearance'],
  ['accessibility', 'Accessibility'], ['extras', 'Extras'], ['about', 'About'],
];
export const CARD_TAB = {
  General: 'general', 'This computer': 'general', 'Magnet links': 'general', Backup: 'general', 'Personal wording': 'general',
  Downloads: 'downloads', Lists: 'downloads',
  Engine: 'connection', 'FTP harvest': 'connection',
  Speed: 'speed', 'Smart speed limits': 'speed',
  'Download machines': 'machines',
  VPN: 'vpn',
  Automation: 'automation',
  Appearance: 'appearance',
  Accessibility: 'accessibility',
  About: 'about',
};
export const tabForCard = (title) => CARD_TAB[title] || 'extras';

// [card, label, does, default, when to change it, risk, options]
// options: { path: 'settings.path', def: value, hosted: true }
const R = [
  ['General', 'App name', 'Changes the name this app shows for itself: the title bar, window title, tray tooltip, notification titles, the About card and the command palette.', 'Material qBittorrent.', 'Change it when you want a name of your own, for example to tell two copies apart. Use Reset to go back.', 'Only the display name changes. The data folder, installer identity and update feed keep the shipped name, so nothing breaks.', { path: 'appearance.displayName', def: '' }],
  ['Downloads', 'Default save folder', 'Sets where new torrents are saved unless you pick another folder in the Add dialog.', 'A "Material qBittorrent" folder inside your system Downloads folder.', 'Change it when downloads should land on a larger or faster disk.', 'The folder must exist and be writable. Torrents already added stay where they are.', { path: 'savePath' }],
  ['Downloads', 'Add torrents paused', 'Adds every new torrent in a paused state so nothing starts until you press Resume.', 'Off.', 'Turn it on when you want to choose files or set limits before a download starts.', 'Paused torrents use no bandwidth, but you may forget to resume them.', { path: 'addPaused', def: false }],
  ['Downloads', 'Notifications', 'Shows a system notification when a download finishes. Toasts inside the window always appear.', 'On.', 'Turn it off if system notifications are distracting.', 'With it off you only see finished downloads when the window is open.', { path: 'notifications', def: true }],
  ['Speed', 'Download limit', 'Caps the total download speed across all torrents. Empty or zero means unlimited.', 'Unlimited.', 'Set it when downloads slow down video calls or other devices on your network.', 'A very low limit makes downloads crawl. Smart speed limits can only lower this cap further.', { path: 'limits.dl', def: -1 }],
  ['Speed', 'Upload limit', 'Caps the total upload speed. Empty or zero means unlimited.', 'Unlimited.', 'Set it when uploading uses too much of your connection.', 'Uploading nothing hurts the swarm and can slow your own downloads, so keep some upload.', { path: 'limits.up', def: -1 }],
  ['Engine', 'Engine', 'Chooses what runs your torrents: the built-in engine, or a qBittorrent you control through its Web API.', 'Built-in.', 'Switch to qBittorrent when you already run one, for example on a server or NAS.', 'Switching restarts the connection. Torrents stay in the engine that owns them.', { path: 'engine', def: 'builtin' }],
  ['Engine', 'Web UI address', 'The address of the qBittorrent Web UI including its port, for example http://127.0.0.1:8080.', 'http://127.0.0.1:8080.', 'Change it when your qBittorrent runs on another computer or port.', 'Use https when the connection leaves your own network, because the sign-in is sent to this address.', { path: 'qbt.url', def: 'http://127.0.0.1:8080' }],
  ['Engine', 'Username', 'The Web UI account name used to sign in to qBittorrent.', 'admin.', 'Change it when you renamed the account in qBittorrent.', 'A wrong name makes Test connection fail. Nothing else is affected.', { path: 'qbt.username', def: 'admin' }],
  ['Engine', 'Password', 'The Web UI password. It is stored encrypted with your system keychain and never shown again.', 'Empty.', 'Type a new one only when it changed in qBittorrent. Leave it empty to keep the saved one.', 'Anyone with this computer account could use the saved password through the app.', {}],
  ['Engine', 'Connection', 'Tests the address and sign-in, or saves them and connects.', 'Not connected until you save.', 'Press Test connection after changing the address or password.', 'Save and connect restarts the engine connection, so running transfers pause briefly.', {}],
  ['FTP harvest', 'FTP server', 'Serves the download folder over FTP so other devices on your network can fetch finished files.', 'Off.', 'Turn it on to copy finished files to a phone or another computer.', 'FTP is not encrypted. Keep it to a trusted network.', { hosted: true }],
  ['FTP harvest', 'Read only', 'Lets FTP clients list and download files but never change or delete them.', 'On.', 'Turn it off only if you must upload or delete through FTP.', 'With it off any signed-in FTP client can delete your downloads.', { hosted: true }],
  ['FTP harvest', 'Address for FTP clients', 'The host name or IP that FTP clients are told to reconnect to for file transfers.', 'Detected from the address you used to open this page.', 'Set it when clients cannot connect, for example behind a reverse proxy or a changing address.', 'A wrong address makes listings work but transfers hang.', { hosted: true }],
  ['FTP harvest', 'Sign-in', 'Explains which account FTP clients use and which passive ports are open.', 'Your owner account and the passive port range shown.', 'Read it when setting up an FTP client.', 'The FTP password is your account password, so share it carefully.', { hosted: true }],
  ['Magnet links', 'Default app for magnet links', 'Registers this app as the handler for magnet: links so browsers open them here.', 'On.', 'Turn it off if another torrent app should open magnet links.', 'Another app may already own magnet links. The system decides whether the change is accepted.', { path: 'isMagnetHandler', def: true }],
  ['Appearance', 'Accent colour', 'Sets the colour used for buttons, progress bars and highlights.', 'Violet (#7C5CFF).', 'Change it to match your taste or to improve contrast.', 'Very light accents can make white button text hard to read.', { path: 'appearance.accent', def: '#7C5CFF' }],
  ['Appearance', 'Theme', 'Chooses dark, light, or following your system setting.', 'Dark.', 'Pick System to follow day and night automatically.', 'None. It only changes colours.', { path: 'appearance.theme', def: 'dark' }],
  ['Appearance', 'Density', 'Sets the row height of the transfer list: comfortable or compact.', 'Comfortable.', 'Choose compact to see more torrents at once.', 'Compact rows have smaller touch targets.', { path: 'appearance.density', def: 'comfortable' }],
  ['Appearance', 'Panel layout', 'Chooses where the details panel docks (right or bottom) and resets the saved sizes of the details panel and notification centre.', 'Docked right, default sizes.', 'Dock at the bottom on narrow windows or wide lists. Reset when a panel is stuck too small or too large.', 'Reset only affects panel sizes and position, never your data.', { path: 'panels', def: 'right' }],
  ['Accessibility', 'Text size', 'Scales all text and controls from 85% up to 200%.', '100%.', 'Raise it for easier reading, lower it to fit more on screen.', 'At very large sizes some panels need scrolling.', { path: 'appearance.textSize', def: 100 }],
  ['Accessibility', 'High contrast', 'Uses brighter text and heavier outlines.', 'Off.', 'Turn it on if borders or muted text are hard to see.', 'None. It only changes colours and borders.', { path: 'appearance.highContrast', def: false }],
  ['Accessibility', 'Larger touch targets', 'Makes buttons, tabs, switches and rows bigger.', 'Off.', 'Good for touch screens and for steadier clicking.', 'Fewer items fit on screen at once.', { path: 'appearance.largeTargets', def: false }],
  ['Accessibility', 'Motion', 'Controls animations: follow the system reduced-motion setting, always on, or off.', 'System.', 'Choose Off if movement is distracting or uncomfortable.', 'None. Every state is also shown without animation.', { path: 'appearance.motion', def: 'system' }],
  ['Accessibility', 'Sounds', 'Plays short synthesised sounds for added, finished and failed downloads, with a volume slider.', 'On at volume 60.', 'Turn them off in quiet places or lower the volume.', 'None. Sounds are never the only signal; toasts always appear.', { path: 'appearance.sounds', def: true }],
  ['Automation', 'Stop seeding at ratio', 'Stops a torrent once you have uploaded this many times its size. Zero means no limit.', '0 (no limit).', 'Set 1 or 2 to give back fairly without seeding forever.', 'Some private trackers require a minimum ratio, so check their rules first.', { def: 0 }],
  ['Automation', 'Stop seeding after', 'Stops seeding a torrent after this many minutes. Zero means no limit.', '0 (no limit).', 'Use it to bound how long a finished torrent keeps uploading.', 'Stopping early reduces how much you give back to the swarm.', { def: 0 }],
  ['Automation', 'When a limit is reached', 'Chooses what happens at a share limit: pause the torrent or remove it from the list. Files are kept either way.', 'Pause.', 'Choose Remove to keep the list tidy.', 'Removed torrents leave the list; you must add them again to seed.', { def: 'pause' }],
  ['Automation', 'Download at most', 'Limits how many torrents download at once; the rest wait in a queue. Zero means no limit.', '0 (no limit).', 'Use a small number on slow connections so a few torrents finish sooner.', 'The qBittorrent engine uses its own queue settings instead.', { def: 0 }],
  ['Automation', 'Alternative speed limits', 'Switches on a second, slower pair of limits you can toggle or schedule.', 'Off.', 'Turn on when you need the connection for something else.', 'While on, downloads run at the alternative speeds, even if the main limits are higher.', { def: false }],
  ['Automation', 'Alternative limits', 'Sets the download and upload speeds used while alternative limits are on.', '512 KB/s down and 128 KB/s up.', 'Pick values your daytime connection can share comfortably.', 'Zero is not allowed here; use at least 1 KB/s.', { def: '512 / 128' }],
  ['Automation', 'Schedule', 'Turns alternative limits on automatically between two times of day.', 'Off, 08:00 to 23:00 on weekdays when enabled.', 'Use it for work hours or evenings.', 'A window that ends before it starts wraps past midnight.', { def: false }],
  ['Automation', 'Days', 'Chooses the days of the week the schedule applies to.', 'Monday to Friday.', 'Add weekends if your routine is the same every day.', 'With no day selected the schedule never runs.', { def: 'Mon-Fri' }],
  ['Automation', 'Watched folder', 'Any .torrent file saved in this folder is added automatically, then renamed to .added.', 'Empty (off).', 'Set it when another tool or browser drops .torrent files into one place.', 'The folder must exist and be readable. Files are renamed, not deleted.', { def: '' }],
  ['Automation', 'Default download goal', 'Makes new torrents stop part-way (a percentage or number of gigabytes) and pause so you can finish later.', 'Everything (no goal).', 'Use it to preview large downloads or to cap how much each takes.', 'Torrents pause at the goal, so remember to press Resume to finish them.', { def: 'none' }],
  ['This computer', 'Keep the computer awake while downloading', 'Prevents the computer from sleeping while something is downloading.', 'On.', 'Turn it off on laptops where battery life matters more.', 'With it off, a sleeping computer pauses every transfer.', { path: 'preventSleep', def: true }],
  ['This computer', 'Start with the system', 'Opens the app when you sign in to your computer.', 'Off.', 'Turn it on so downloads resume after every restart.', 'Adds a start-up item you can remove here later.', { path: 'startWithSystem', def: false }],
  ['This computer', 'How it starts', 'Chooses a normal window or a quiet minimized start into the tray.', 'Normal window.', 'Choose Minimized when the app starts with the system.', 'A minimized start can look like nothing happened; open it from the tray.', { path: 'startMode', def: 'normal' }],
  ['This computer', 'Close to the tray', 'Closing the window keeps downloads running in the tray instead of quitting.', 'On.', 'Turn it off if closing the window should quit the app.', 'With it on, downloads keep using bandwidth after the window closes.', { path: 'minimizeToTray', def: true }],
  ['This computer', 'Ask before quitting', 'Asks before quitting while downloads, sharing or download machines are still running.', 'On.', 'Turn it off if the prompt gets in the way.', 'You could quit by accident and interrupt a transfer.', { path: 'confirmQuit', def: true }],
  ['This computer', 'Setup', 'Runs the first-run setup again: engine, download folder, magnet links and start-up.', 'Not running.', 'Use it after moving to a new computer or changing your mind.', 'Setup may change the same settings you see in these tabs.', {}],
  ['This computer', 'Recover from crashes', 'Reloads the window by itself if it crashes or freezes. Problems are written to crash.log.', 'On.', 'Turn it off only when debugging a crash.', 'A crash loop can reload repeatedly; downloads keep running regardless.', { path: 'crashRecovery', def: true }],
  ['Backup', 'Settings', 'Exports your settings to a JSON file or imports one. Passwords are never included.', 'Nothing exported automatically.', 'Export before changing computers or experimenting.', 'Importing replaces matching settings with the file contents.', {}],
  ['Backup', 'Torrent list', 'Exports every torrent as JSON, CSV or a list of magnet links.', 'Nothing exported automatically.', 'Export to keep a record or move torrents elsewhere.', 'The export lists names and links, which may be private to you.', {}],
  ['Personal wording', 'Wording file', 'Applies a JSON file of replacement phrases across the app. It stays on this device.', 'No file loaded.', 'Upload one to rename terms to your own words.', 'A bad file is rejected and nothing changes. Clearing reloads the window.', {}],
  ['Download machines', 'One machine or many', 'Chooses whether each download gets its own throwaway machine or all share one.', 'One per download.', 'Pick shared for many small downloads.', 'Shared machines keep torrents less isolated from each other.', { path: 'machines.mode', def: 'per-download' }],
  ['Download machines', 'System', 'Picks the operating system inside the download machine: Ubuntu or Windows 11.', 'Ubuntu.', 'Choose Windows 11 only if you need it and your provider supports it.', 'Multipass only makes Ubuntu machines; Windows Sandbox only Windows.', { path: 'machines.os', def: 'ubuntu' }],
  ['Download machines', 'After the download', 'Chooses whether a machine deletes itself once its files are copied out.', 'Delete it.', 'Keep it if you reuse the machine.', 'Kept machines use disk space until you delete them. Windows Sandbox is always wiped.', { path: 'machines.disposable', def: true }],
  ['Download machines', 'NordVPN inside the download machine', 'Installs NordVPN in each machine, connects to a P2P server and turns on its kill switch.', 'Off.', 'Turn it on to hide your address from peers.', 'Machines wait until you sign in, and the kill switch blocks traffic until the VPN is on.', { path: 'machines.nordvpn', def: false }],
  ['Download machines', 'Provider', 'Chooses the virtualisation tool that creates download machines.', 'Multipass.', 'Switch when your system lacks Multipass or you need Windows.', 'Missing tools may be installed for you; some providers are unavailable on your system.', { path: 'machines.provider', def: 'multipass' }],
  ['Download machines', 'Download images automatically', 'Fetches the system image for your chosen provider in the background before the first download needs it.', 'On.', 'Turn it off on metered connections.', 'Images are large; they are downloaded once and checked, then kept on this computer.', { path: 'machines.prefetch', def: true }],
  ['Download machines', 'NordVPN access token', 'The Nord Account access token used by Ubuntu download machines. It is saved encrypted on this computer and only sent into your own machines.', 'Not saved.', 'Paste one when you turn on NordVPN inside download machines.', 'Anyone who gets the token can use your NordVPN account, so never share it.', {}],
  ['Download machines', 'NordVPN service credentials', 'The manual-setup username and password used by Windows download machines. Saved encrypted.', 'Not saved.', 'Fill them in when you use Windows download machines with NordVPN.', 'They are separate from your normal Nord login; keep them private.', {}],
  ['Download machines', 'NordVPN country', 'Optional country for the VPN server inside download machines. Empty means the fastest P2P server.', 'Empty (fastest).', 'Set it to appear in a specific country.', 'Not every country has P2P servers.', {}],
  ['Lists', 'RSS feeds', 'Shows how many feeds you follow. The plus button adds a feed here.', 'No feeds.', 'Add a feed to get new items for rules to download.', 'Feeds are fetched on a schedule, which uses a little bandwidth.', {}],
  ['Lists', 'RSS download rules', 'Rules that download matching feed items automatically. The plus button opens the rule editor.', 'No rules.', 'Add one to auto-download items by pattern.', 'A broad pattern can download many unwanted items. Use Must not contain to exclude.', {}],
  ['Lists', 'Smart speed limit rules', 'Rules that cap speed while a condition holds. The plus button opens the rule editor.', 'No rules.', 'Add one to slow downloads during games, schedules or while a VPN is on or off.', 'When several rules apply the lowest cap wins.', {}],
  ['Lists', 'Categories', 'Groups torrents in the side rail. The plus button gives selected torrents a category.', 'No categories.', 'Use categories to separate movies, software and so on.', 'Categories belong to torrents; deleting all torrents of a category removes it.', {}],
  ['Lists', 'Tags', 'Free-form labels on torrents. The plus button tags selected torrents.', 'No tags.', 'Use tags for temporary labels such as "to watch".', 'None. Tags are only labels.', {}],
  ['Lists', 'Trackers', 'Extra announce addresses for a torrent. The plus button adds trackers to a chosen torrent.', 'Whatever each torrent already has.', 'Add trackers when a torrent has few peers.', 'Only add trackers you trust; they learn your address.', {}],
  ['Lists', 'Watched folder', 'The folder scanned for new .torrent files. The plus button sets it here.', 'Empty (off).', 'Set it to drop torrent files into one place.', 'The folder must exist and be readable.', {}],
  ['Lists', 'Scheduled settings rules', 'Rules that change appearance settings during a time window and restore them afterwards. The plus button opens the editor.', 'No rules.', 'Add one to switch to a dark theme at night.', 'A rule overrides your manual change while its window is active.', {}],
  ['Smart speed limits', 'Rule name', 'The name of a smart speed rule. Saving a rule with an existing name replaces it.', 'Empty.', 'Pick a short name you will recognise.', 'Reusing a name overwrites that rule.', {}],
  ['Smart speed limits', 'When', 'Chooses what switches the rule on: a schedule, a big download, a running app, Home Assistant or NordVPN.', 'On a schedule.', 'Pick the trigger that matches why you want a cap.', 'Process and Home Assistant checks run in the background.', {}],
  ['Smart speed limits', 'Download cap', 'The download speed cap in KB/s while the rule applies. Zero means no cap.', '500 KB/s.', 'Set what your other activity can spare.', 'Combined with other active rules, the lowest cap wins.', {}],
  ['Smart speed limits', 'Upload cap', 'The upload speed cap in KB/s while the rule applies. Zero means no cap.', '100 KB/s.', 'Set it so uploads leave room for calls and games.', 'Very low upload slows your downloads too.', {}],
  ['Smart speed limits', 'Home Assistant address', 'The address of your Home Assistant, for example http://homeassistant.local:8123.', 'Not connected.', 'Connect it to use people, devices and helpers in rules.', 'Needs a long-lived access token with access to your home data.', {}],
  ['Smart speed limits', 'Home Assistant access token', 'A long-lived access token from your Home Assistant profile. It is stored encrypted.', 'Not saved.', 'Create one in Home Assistant and paste it once.', 'Anyone with the token can read your Home Assistant, so keep it private.', {}],
  ['VPN', 'Server location', 'Chooses the country and city of the NordVPN server, or the fastest one.', 'Fastest.', 'Pick a country to appear to be there.', 'Not every city has P2P servers.', { hosted: true }],
  ['VPN', 'Server group', 'Chooses a NordVPN server group; P2P servers are made for torrents.', 'P2P.', 'Leave it on P2P for torrents.', 'Other groups may block or slow peer-to-peer traffic.', { hosted: true }],
  ['VPN', 'Technology', 'Chooses NordLynx (fast) or OpenVPN (works on more networks).', 'NordLynx.', 'Use OpenVPN if NordLynx is blocked.', 'Changing it reconnects the VPN and pauses torrents briefly.', { hosted: true }],
  ['VPN', 'Protocol', 'For OpenVPN: UDP is faster, TCP passes strict firewalls.', 'UDP.', 'Use TCP on networks that block UDP.', 'TCP is slower.', { hosted: true }],
  ['VPN', 'Kill switch', 'Blocks all internet traffic from this server if the VPN drops.', 'On.', 'Keep it on for torrents.', 'With it off, a dropped VPN exposes your real address.', { hosted: true }],
  ['VPN', 'App kill switch', 'Pauses every torrent while the VPN is down and resumes them when it returns.', 'Off.', 'Turn it on as a second safety net.', 'Torrents pause during VPN outages, which is the purpose.', { hosted: true }],
  ['VPN', 'Threat Protection Lite', 'Blocks known malicious and ad domains through DNS.', 'Off.', 'Turn it on for extra protection.', 'It may block a site you need.', { hosted: true }],
  ['VPN', 'Obfuscate', 'Hides that you use a VPN. OpenVPN only.', 'Off.', 'Use it on networks that block VPNs.', 'Slower connections.', { hosted: true }],
  ['VPN', 'Auto-connect', 'Connects the VPN automatically when the server starts.', 'Off.', 'Turn it on for unattended servers.', 'If the VPN cannot connect, torrents stay paused.', { hosted: true }],
  ['VPN', 'Custom DNS', 'Up to three DNS server addresses separated by spaces. Empty uses NordVPN DNS.', 'NordVPN DNS.', 'Use it for a private resolver.', 'A wrong DNS breaks name lookups.', { hosted: true }],
  ['VPN', 'LAN access', 'Subnets that bypass the VPN so the web UI and FTP stay reachable at home.', 'Private ranges allowed.', 'Add your home subnet in CIDR form, for example 192.168.1.0/24.', 'Allowed subnets are outside the VPN.', { hosted: true }],
  ['VPN', 'Post-quantum encryption', 'Uses quantum-resistant key exchange. NordLynx only.', 'Off.', 'Turn it on for extra future-proofing.', 'May reduce speed slightly.', { hosted: true }],
  ['VPN', 'Virtual locations', 'Allows servers that are physically elsewhere but give an IP in your chosen country.', 'Off.', 'Turn it on when a country has no physical P2P server.', 'The server is not physically in that country.', { hosted: true }],
  ['VPN', 'LAN discovery', 'Lets devices on your home network find this server while the VPN is on.', 'Off.', 'Turn it on for local discovery.', 'Opens discovery to your local network.', { hosted: true }],
  ['VPN', 'Meshnet', 'Reach this server privately from your other NordVPN devices.', 'Off.', 'Use it instead of opening ports.', 'Peers you allow can reach the web UI and FTP.', { hosted: true }],
  ['VPN', 'Firewall', 'Lets NordVPN manage firewall rules. Needed for the kill switch.', 'On.', 'Leave on.', 'Turning it off disables the kill switch protection.', { hosted: true }],
  ['VPN', 'Routing', 'Sends traffic through the VPN routes.', 'On.', 'Turn off only to troubleshoot.', 'Traffic may bypass the VPN while off.', { hosted: true }],
  ['VPN', 'IPv6', 'Tunnels IPv6 traffic too.', 'Off.', 'Turn it on if your network needs IPv6.', 'IPv6 can leak outside the tunnel on some setups.', { hosted: true }],
  ['VPN', 'Notifications', 'Shows NordVPN connection notices.', 'Off.', 'Turn it on to hear about connects and drops.', 'None.', { hosted: true }],
  ['VPN', 'Allow a port', 'Lets one port bypass the VPN, for example the FTP port.', 'None.', 'Use it when harvesting from outside the LAN.', 'An allowed port is outside the VPN.', { hosted: true }],
  ['VPN', 'Allow-list now', 'Shows the subnets and ports that currently bypass the VPN.', 'Private LAN ranges.', 'Read it to audit what bypasses the VPN.', 'None. It is read-only.', { hosted: true }],
  ['VPN', 'Reset', 'Puts every NordVPN setting back to its default, then re-enables the kill switch.', 'Not applied.', 'Use it when settings got tangled.', 'You lose all custom VPN settings.', { hosted: true }],
  ['VPN', 'Account', 'Shows the signed-in NordVPN account and lets you sign out.', 'Signed out.', 'Sign out to switch accounts.', 'Signing out turns the VPN off.', { hosted: true }],
  ['VPN', 'Change server automatically', 'Gets a new NordVPN server and IP after a set amount downloaded, a set time, or both.', 'Off.', 'Turn it on to rotate your address.', 'Torrents pause for a moment while it switches.', { hosted: true }],
  ['VPN', 'Every', 'How many gigabytes or minutes before the server changes. Zero turns that trigger off.', '0 and 0.', 'Set one or both.', 'Frequent changes interrupt transfers.', { hosted: true }],
  ['VPN', 'Stay in the same country', 'Picks the new server from the country you are connected to.', 'On.', 'Turn it off to rotate across countries.', 'Rotating across countries changes your apparent location.', { hosted: true }],
  ['VPN', 'Now', 'Shows the rotation status and lets you change server immediately.', 'Idle.', 'Press Change server now to test.', 'Torrents pause for a moment.', { hosted: true }],
  ['School mode', 'School mode', 'Forces English and hides Cantonese, bilingual, funny levels and dim sum features. It is a user-experience lock, not a security boundary.', 'Off.', 'Turn it on for a plain classroom setup.', 'Turning it off needs your PIN.', {}],
  ['School mode', 'PIN', 'The PIN that unlocks School mode.', 'Not set.', 'Set one before turning School mode on.', 'Forgetting it means resetting the shared record.', {}],
  ['Language', 'Language', 'Chooses English, Cantonese or both.', 'English.', 'Change it to your language.', 'None.', {}],
  ['Fun level', 'Fun level', 'Controls how playful wording and effects are.', 'Plain.', 'Raise it for a livelier app.', 'Facts stay accurate at every level.', {}],
  ['Fun level', 'Show emojis in dialog titles', 'Adds emoji to dialog titles.', 'Off.', 'Turn it on for personality.', 'None.', {}],
  ['Focus modes', 'Focus', 'Reduces the interface to what matters for focused work.', 'Off.', 'Turn it on to avoid distraction.', 'Some controls are hidden.', {}],
  ['Focus modes', 'Calm', 'Softens motion and colours.', 'Off.', 'Turn it on for a quieter look.', 'None.', {}],
  ['Focus modes', 'Timer', 'Runs a focus and break timer.', 'Off.', 'Use it to pace work.', 'None.', {}],
  ['Focus modes', 'Focus minutes', 'Length of one focus period in minutes.', '25.', 'Match your rhythm.', 'None.', {}],
  ['Focus modes', 'Break minutes', 'Length of one break in minutes.', '5.', 'Match your rhythm.', 'None.', {}],
  ['Narrator', 'Read notifications aloud', 'Speaks notifications using your system voice.', 'Off.', 'Turn it on for eyes-free use.', 'Spoken text may be overheard.', {}],
  ['Narrator', 'Voice', 'Chooses the speech voice.', 'System voice.', 'Pick one you like.', 'None.', {}],
  ['Narrator', 'Rate', 'Speech speed.', 'Normal.', 'Adjust to comfort.', 'None.', {}],
  ['Narrator', 'Pitch', 'Speech pitch.', 'Normal.', 'Adjust to comfort.', 'None.', {}],
  ['Dim sum surprise', 'How often', 'How often a surprise dish appears at start-up.', '10% of launches, and it cannot be turned off.', 'Read only.', 'None.', {}],
];

export const SETTINGS = R.map(([card, label, does, def, when, risk, opts = {}]) => ({
  id: settingId(card, label), card, label, tab: tabForCard(card), does, def, when, risk, path: opts.path, defValue: opts.def, hosted: !!opts.hosted,
}));
export const SETTING_IDS = SETTINGS.map((s) => s.id);
const BY_ID = new Map(SETTINGS.map((s) => [s.id, s]));
export const explanationFor = (card, label) => BY_ID.get(settingId(card, label)) || null;
export const explanationById = (id) => BY_ID.get(id) || null;

// A row the table does not know (for example one added by an extension): never invent facts.
export function fallbackExplanation({ card = '', label = '', help = '' } = {}) {
  return {
    id: settingId(card || 'extras', label || 'setting'), card, label, tab: tabForCard(card), generic: true,
    does: help ? `${help.replace(/\s+/g, ' ').trim()}` : `Changes "${label}" in ${card || 'Settings'}.`,
    def: 'Not documented in the shared table yet. The control shows the current value.',
    when: 'Change it when the description above matches what you want.',
    risk: 'Unknown. Check the result straight away and use Reset or Undo if available.',
  };
}

const getPath = (obj, path) => String(path).split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// Where the shown value comes from, stated plainly.
export function provenance(entry, settings) {
  if (!entry || entry.generic) return 'Source: the control shows the saved value; no built-in default is recorded for it.';
  if (!entry.path || !settings) return `Built-in default: ${entry.def}`;
  const v = getPath(settings, entry.path);
  if (v === undefined || entry.defValue === undefined) return `Built-in default: ${entry.def}`;
  return same(v, entry.defValue)
    ? `Right now: the built-in default (${entry.def.replace(/\.$/, '')}). Nothing is saved for it.`
    : `Right now: your saved value, stored in your settings file. The built-in default is ${entry.def.replace(/\.$/, '')}.`;
}
