# Automation
<!-- group: Automation -->

Settings > Automation holds the rules that act without you. The same engine runs in the desktop app and the web app.

## What it can do

- **Share limits:** maximum ratio and seeding time, and what happens at the limit ([goals and seeding](download-goals-and-seeding.md)).
- **Queue:** maximum active downloads.
- **Alternative speed limits:** a second pair of limits, switched on by hand or by a weekly schedule. The schedule has a start time, an end time and the days. A window that passes midnight belongs to the day it started.
- **Watched folder:** drop a `.torrent` file in the folder and it is added.
- **RSS:** feeds and rules ([RSS](rss.md)).
- **Smart speed rules** ([smart speed limits](smart-speed-limits.md)).
- **VPN server rotation:** change server after a number of gigabytes or minutes ([NordVPN](nordvpn-kill-switch.md)).
- **Home Assistant:** read entity states for speed rules.

## The log

The **Log** tab lists what the app did and why, newest last, for the last 500 entries. Each automatic action writes a line, so you can see why a torrent paused or a limit changed. You can filter it with the regex builder and export it ([export centre](export-centre.md)).

## Where settings are kept

Automation settings are saved with the other settings in the app's data folder. The web app keeps them in its data volume. Passwords and tokens are encrypted, and are never part of an export.

## Scheduled look changes

To change the theme or motion on a schedule, use *Scheduled settings* ([system features](system-features.md)).
