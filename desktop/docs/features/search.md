# Search
<!-- group: Automation -->

The Search tab searches through the search plugins of qBittorrent.

## Requirement

Search needs the **qBittorrent engine**. Switch the engine in Settings > Engine, using **Connect to qBittorrent** with the Web API address of a running qBittorrent. With the built-in engine, the tab explains this and offers nothing to run.

## Using it

1. Type what you want. The regex builder next to the box can write a pattern.
2. Choose a category, and which plugins to use (enabled ones by default).
3. Results arrive as plugins answer. Press Stop at any time.
4. Add a result to your torrents.

## Plugins

Install a plugin by pasting its address. Plugins are Python scripts that run inside qBittorrent, not inside this app, so only install plugins from sources you trust. The engine reports an install error as written.

## When nothing is found

Plugins may be disabled, blocked or out of date. Check the plugin list in qBittorrent. The [export centre](export-centre.md) covers data that the app keeps, such as the log.
