# Torrent creator
<!-- group: Downloads -->

Create a `.torrent` file from files or a folder with **Create a torrent** in the palette, or the create button in Transfers. It needs the built-in engine.

## Fields

| Field | Notes |
| --- | --- |
| Files or folder | What to share |
| Name | Defaults to the file or folder name |
| Comment | Optional text stored in the torrent |
| Trackers | One announce address per line. Public torrents may have none and rely on DHT. |
| Private | Turns off DHT and peer exchange, so only the listed trackers are used |
| Piece length | The size of each piece. Leave it on automatic unless you know you need it. |

## Choosing a piece length

Smaller pieces make a bigger torrent file and more overhead. Larger pieces waste more when a piece fails. A good target is about 1,000 to 2,000 pieces. Tools > Starter presets has a table and a calculator for this ([starter presets](starter-presets.md)).

## Trackers for public Linux images

The presets list open trackers, and the trackers that Ubuntu and Debian publish for their own images. Copy a list into the creator.

## After creating

The new torrent is added to the list and starts seeding if seeding is on ([goals and seeding](download-goals-and-seeding.md)). You can export a `.torrent` file again later with the *Export .torrent* command, once the metadata is available. Share it as a link ([share links](share-links.md)).
