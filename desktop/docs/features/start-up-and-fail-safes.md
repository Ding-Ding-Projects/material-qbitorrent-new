# Start-up and fail safes
<!-- group: System -->

## Start with the system

The start-up setting lets the app start when you sign in. Choose **normal** or **minimized**. In minimized mode the window stays hidden and the tray icon shows the app. On Windows installed with Squirrel the app starts through its updater so the newest version runs. On Linux the app writes an autostart entry.

## Quit guard

Closing the app while work is running asks first. It lists what is still going on, for example:

- downloads in progress
- torrents sharing
- download machines being set up or copying files
- machine images downloading

Choose **Keep running in the tray**, **Quit anyway** or **Cancel**. Everything resumes when you open the app again. Tick *Don't ask again* if you do not want the question. When the system is shutting down, the app does not block it.

## Crash recovery

- If the window crashes or freezes, it reloads instead of leaving a blank window. To avoid a loop, it reloads at most three times in a minute.
- Unexpected errors in the background are written to `crash.log` in the app data folder, with the time.
- Settings are written to a temporary file first, then moved into place, so a crash or power cut never leaves half-written settings.

## Failed operations

Long operations show real progress where you started them. A failed step stays on screen with a retry that continues from that step. The Tools > Self-check page shows how this looks ([self-check](offline-documentation.md)).

## One copy

Starting the app a second time opens the first window. A magnet link opened this way goes to the running app.

See [safety features](safety-features.md) and [accessibility](accessibility.md).
