# Share links
<!-- group: Downloads -->

Share a finished torrent as a public web link that anyone can open in a browser. Choose **Share selected torrent as a link** from the palette, or use the share button in the details panel.

## Two ways to host the link

| Mode | How it works |
| --- | --- |
| This computer | The app starts a small local server and opens a free Cloudflare Quick Tunnel to it. It needs `cloudflared`, which the dialog can download once. |
| Disposable Docker server | The files are copied into a temporary container, so your computer is not the one serving them. Docker must be installed. |

## Options

- **Expires after** a number of hours. When the time ends, the link stops working and the tunnel or container is removed.
- **Maximum downloads.** After that many downloads the share ends.

The dialog shows each step (check files, start the server, open the tunnel) and then the link with a copy button. Active shares are listed so you can stop one at any time.

## Web seed

The shared address is also added to the torrent as a web seed, so people who use the torrent itself can download from the same source.

## Things to know

- Anyone with the link can download the files until it ends. Do not share private files.
- The tunnel link changes every time you start a share.
- If the files are not on disk where the torrent expects them, the share cannot start, and the dialog says which file is missing.
- If the tunnel closes unexpectedly, the share ends and the list updates.
