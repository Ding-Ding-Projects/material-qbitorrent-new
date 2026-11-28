// Sample content for the in-browser demo of Material qBittorrent.
// Every name here is made up. The torrents stand for clearly legal content:
// Linux installer images, public-domain films and Creative Commons albums.
// Addresses use the documentation ranges (192.0.2.0/24, 198.51.100.0/24,
// 203.0.113.0/24) and example.org/example.com, so nothing points anywhere real.
(function () {
  'use strict';
  var GB = 1073741824;
  var MB = 1048576;

  var TRACKERS = [
    'udp://tracker.example.org:1337/announce',
    'https://tracker.example.com/announce',
    'udp://open.tracker.example.net:6969/announce',
  ];

  // progress: 0..1. state: downloading | stalled | queued | paused | completed | error.
  // speed: typical download speed in bytes per second while downloading.
  var torrents = [
    {
      name: 'Arcadia Linux 24.10 Desktop amd64 ISO', state: 'downloading', progress: 0.38, speed: 6.2 * MB,
      category: 'Linux ISOs', tags: ['linux', 'iso'], peers: 41, seeds: 312, ageHours: 2,
      files: [['arcadia-24.10-desktop-amd64.iso', 5.6 * GB], ['SHA256SUMS', 412], ['SHA256SUMS.sig', 833]],
      comment: 'Arcadia Linux release image. Verify the checksum before you install.',
    },
    {
      name: 'Pinebrook OS 3.2 Server x86_64', state: 'downloading', progress: 0.71, speed: 3.1 * MB,
      category: 'Linux ISOs', tags: ['linux', 'server'], peers: 18, seeds: 96, ageHours: 5,
      files: [['pinebrook-3.2-server-x86_64.iso', 1.9 * GB], ['README.txt', 2311]],
    },
    {
      name: 'The Lighthouse Keeper (1921) public domain, restored 1080p', state: 'completed', progress: 1, speed: 0,
      category: 'Films', tags: ['public domain', 'silent film'], peers: 0, seeds: 57, ageHours: 30, ratio: 0.42,
      files: [['The Lighthouse Keeper (1921)/The Lighthouse Keeper (1921) 1080p.mkv', 3.4 * GB], ['The Lighthouse Keeper (1921)/English intertitles.srt', 41 * 1024], ['The Lighthouse Keeper (1921)/About this restoration.txt', 3 * 1024]],
    },
    {
      name: 'Harbor Lights Collective - Tidal Sketches (CC BY-SA 4.0) FLAC', state: 'completed', progress: 1, speed: 0,
      category: 'Music', tags: ['creative commons', 'flac'], peers: 0, seeds: 23, ageHours: 52, ratio: 1.17,
      files: [
        ['Tidal Sketches/01 - Low Water.flac', 38 * MB], ['Tidal Sketches/02 - Salt Lines.flac', 44 * MB], ['Tidal Sketches/03 - The Ferry at Six.flac', 51 * MB],
        ['Tidal Sketches/04 - Moorings.flac', 36 * MB], ['Tidal Sketches/05 - Night Swell.flac', 58 * MB], ['Tidal Sketches/cover.jpg', 2.4 * MB], ['Tidal Sketches/LICENSE.txt', 1024],
      ],
    },
    {
      name: 'Fernwood Linux 41 Workstation Live', state: 'paused', progress: 0.42, speed: 4.4 * MB,
      category: 'Linux ISOs', tags: ['linux'], peers: 0, seeds: 140, ageHours: 9,
      files: [['Fernwood-Workstation-Live-41.iso', 2.3 * GB], ['CHECKSUM', 256]],
    },
    {
      name: 'Paper Moon Riders (1934) public domain, 720p', state: 'queued', progress: 0, speed: 2.6 * MB,
      category: 'Films', tags: ['public domain'], peers: 0, seeds: 34, ageHours: 1,
      files: [['Paper Moon Riders (1934)/Paper Moon Riders (1934) 720p.mp4', 1.2 * GB], ['Paper Moon Riders (1934)/poster.png', 1.1 * MB]],
    },
    {
      name: 'Lumen Drift - Night Ferries (CC BY 4.0) MP3 320', state: 'stalled', progress: 0.13, speed: 0.9 * MB,
      category: 'Music', tags: ['creative commons'], peers: 0, seeds: 0, ageHours: 20,
      files: [
        ['Night Ferries/01 - Departure Board.mp3', 11 * MB], ['Night Ferries/02 - Lantern Deck.mp3', 13 * MB], ['Night Ferries/03 - Fog Horn Waltz.mp3', 9.5 * MB],
        ['Night Ferries/04 - Arrivals.mp3', 12 * MB], ['Night Ferries/cover.jpg', 1.6 * MB],
      ],
    },
    {
      name: 'Northwind Linux 9.4 netinstall ISO', state: 'error', progress: 0.06, speed: 1.4 * MB,
      category: 'Linux ISOs', tags: ['linux', 'netinstall'], peers: 0, seeds: 61, ageHours: 14,
      error: 'Could not write "northwind-9.4-netinst.iso": the disk is full. Free some space, then resume.',
      files: [['northwind-9.4-netinst.iso', 784 * MB]],
    },
  ];

  var rssFeeds = [
    {
      url: 'https://feeds.example.org/arcadia-linux/releases.xml', name: 'Arcadia Linux releases',
      items: [
        ['Arcadia Linux 24.10 Desktop amd64', 5.6 * GB], ['Arcadia Linux 24.10 Server amd64', 2.1 * GB], ['Arcadia Linux 25.04 beta Desktop amd64', 5.8 * GB],
        ['Arcadia Linux 24.04.2 LTS Desktop amd64', 5.4 * GB], ['Arcadia Linux 24.04.2 LTS Server arm64', 1.9 * GB], ['Arcadia Linux 25.04 rc Desktop amd64', 5.8 * GB],
      ],
    },
    {
      url: 'https://archive.example.org/open-films/new.rss', name: 'Open Film Archive: new restorations',
      items: [
        ['Paper Moon Riders (1934) public domain 720p', 1.2 * GB], ['The Clockmaker\'s Daughter (1926) public domain 1080p', 2.8 * GB], ['Harbour Patrol (1931) public domain 480p', 640 * MB],
        ['Silver Lake Nights (1928) public domain 1080p', 3.1 * GB],
      ],
    },
    {
      url: 'https://music.example.com/commons/weekly.atom', name: 'Free Music Commons weekly',
      items: [
        ['Lumen Drift - Night Ferries (CC BY 4.0) MP3 320', 49 * MB], ['Copper Fields - Small Hours (CC BY-SA 4.0) FLAC', 310 * MB], ['The Quiet Orchard - Rain Studies (CC0) MP3 320', 72 * MB],
      ],
    },
  ];

  var rssRules = [
    { name: 'Arcadia desktop releases', mustContain: 'arcadia.*desktop', mustNotContain: 'beta|rc', category: 'Linux ISOs', savePath: '', enabled: true, feeds: [] },
    { name: 'Silent films', mustContain: '19[12]\\d', mustNotContain: '480p', category: 'Films', savePath: '', enabled: false, feeds: [] },
  ];

  // Search results come from this list, filtered by the words people type.
  var searchCatalog = [
    ['Arcadia Linux 24.10 Desktop amd64 ISO', 5.6 * GB, 1834, 112], ['Arcadia Linux 24.10 Server amd64 ISO', 2.1 * GB, 642, 31],
    ['Pinebrook OS 3.2 Server x86_64', 1.9 * GB, 287, 22], ['Pinebrook OS 3.2 Desktop x86_64', 3.3 * GB, 341, 40],
    ['Fernwood Linux 41 Workstation Live', 2.3 * GB, 920, 64], ['Fernwood Linux 41 Server netinstall', 870 * MB, 211, 9],
    ['Northwind Linux 9.4 DVD amd64', 4.0 * GB, 488, 37], ['Northwind Linux 9.4 netinstall ISO', 784 * MB, 302, 12],
    ['The Lighthouse Keeper (1921) public domain 1080p', 3.4 * GB, 77, 5], ['Paper Moon Riders (1934) public domain 720p', 1.2 * GB, 45, 3],
    ['The Clockmaker\'s Daughter (1926) public domain 1080p', 2.8 * GB, 39, 6], ['Silver Lake Nights (1928) public domain 1080p', 3.1 * GB, 28, 2],
    ['Harbor Lights Collective - Tidal Sketches (CC BY-SA 4.0) FLAC', 229 * MB, 66, 4], ['Lumen Drift - Night Ferries (CC BY 4.0) MP3 320', 49 * MB, 12, 1],
    ['Copper Fields - Small Hours (CC BY-SA 4.0) FLAC', 310 * MB, 51, 3], ['The Quiet Orchard - Rain Studies (CC0) MP3 320', 72 * MB, 33, 2],
    ['Open Atlas of Coastal Birds (CC BY 4.0) PDF and photos', 1.4 * GB, 19, 1], ['City Sounds Field Recordings Vol. 2 (CC0) WAV', 2.2 * GB, 24, 3],
  ];

  var ollamaModels = [
    { name: 'llama3.2:3b', size: 2.0 * GB, params: '3.2B', quant: 'Q4_K_M', family: 'llama' },
    { name: 'qwen2.5:7b', size: 4.7 * GB, params: '7.6B', quant: 'Q4_K_M', family: 'qwen2' },
    { name: 'phi3.5:latest', size: 2.2 * GB, params: '3.8B', quant: 'Q4_0', family: 'phi3' },
  ];

  var chatReplies = [
    [/hello|hi\b|hey/i, 'Hello! This is a canned reply from the demo. In the app, your own local Ollama model answers here, and nothing leaves your computer.'],
    [/seed|ratio|upload/i, 'A share ratio of 1.0 means you have uploaded as much as you downloaded. In Material qBittorrent you can stop seeding at a ratio or after a time in Settings, Automation. (Demo reply.)'],
    [/vpn|nord/i, 'Download machines can run NordVPN with a kill switch inside the machine, so torrent traffic never leaves through your normal connection. (Demo reply.)'],
    [/speed|limit|slow/i, 'Smart speed limits combine every active rule and the lowest cap wins. Try adding a rule in Settings and watch the status bar change. (Demo reply.)'],
    [/linux|iso/i, 'Linux installer images are a great use of BitTorrent: popular releases download fast because many people share them. Always check the published checksum. (Demo reply.)'],
  ];
  var chatFallback = 'This is a canned demo reply. In the desktop app, the model you pick answers with Ollama on your own computer.';

  var minecraftVersions = ['1.21.4', '1.21.3', '1.21.1', '1.20.6', '1.20.4', '1.19.4', '1.18.2', '1.16.5', '1.12.2'];
  var minecraftSnapshots = ['25w02a', '24w46a', '24w45a'];

  var peerClients = ['qBittorrent 5.0.2', 'Transmission 4.0.6', 'Deluge 2.1.1', 'libtorrent 2.0.10', 'qBittorrent 4.6.7', 'BiglyBT 3.7.0.0', 'rTorrent 0.15.1'];

  window.__MQB_DEMO_DATA = {
    torrents: torrents, trackers: TRACKERS, rssFeeds: rssFeeds, rssRules: rssRules, searchCatalog: searchCatalog,
    ollamaModels: ollamaModels, chatReplies: chatReplies, chatFallback: chatFallback,
    minecraftVersions: minecraftVersions, minecraftSnapshots: minecraftSnapshots, peerClients: peerClients,
    authenticator: { issuer: 'Demo Mail', label: 'you@example.com', secret: 'JBSWY3DPEHPK3PXP' },
  };
})();
