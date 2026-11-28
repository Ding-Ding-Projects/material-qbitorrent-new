# Download goals and seeding
<!-- group: Speed and queue -->

## Download part now, finish later

Every torrent can have a **download goal**: a percentage (for example 50%) or a size (for example 10 GB). When the torrent reaches the goal it pauses and keeps everything it has downloaded. Press **Resume** to finish the rest.

- Set a goal in the Add dialog or in the details panel.
- Settings > Automation has a **default goal** applied to new torrents.
- A percentage goal must be between 1 and 100. A size goal is in bytes, shown in friendly units.
- A goal that is already reached when you set it pauses the torrent at once.

## Seeding

Seeding is **off by default**: a finished torrent stops instead of uploading. Turn seeding on in Settings > Automation or with the *Toggle seeding* command. Torrents that were stopped because seeding was off are remembered, and turning seeding on resumes them.

## Share limits

When seeding is on, the automation settings can stop it for you:

- **Maximum ratio.** Zero means no limit.
- **Maximum seeding time** in minutes. Zero means no limit.
- **When a limit is reached:** pause the torrent, or remove it from the list (the files are kept).

## Queue

**Maximum active downloads** limits how many torrents download at once. Zero means no limit. Torrents over the limit wait as *queued*.

See [automation](automation.md) for the rest of the settings and [smart speed limits](smart-speed-limits.md) for speed caps.
