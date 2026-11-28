# Export centre
<!-- group: Documents and data -->

Tools > Export centre takes your data out of the app, and brings settings and rules back in.

## What you can export

| Data | Notes |
| --- | --- |
| Torrents | The torrent list |
| Settings | Secrets are removed |
| RSS feeds and rules | |
| Smart speed rules | |
| Execution log | |
| Notification history | What is stored on this device |
| Changelog | |

## Formats

JSON, NDJSON, CSV, TSV, Markdown table, HTML table and plain text. Before anything is saved, the page states the rows, columns, encoding and line endings, and **everything the format changes**:

- Nested objects and lists are flattened in the table formats.
- CSV and TSV turn every value into text.
- Text that starts with `=`, `+`, `-` or `@` gets a leading apostrophe so a spreadsheet does not run it as a formula.
- Plain text cuts long values.

JSON and NDJSON keep everything. The encoding is UTF-8. For CSV you can add a byte order mark, which helps Excel read accents.

## Secrets

Passwords, tokens and keys are never exported. The page lists which settings were left out.

## Import

Settings, RSS feeds and rules, and smart speed rules can be imported from a JSON file. You first see a preview of what would be added or changed. Items not in the file are left alone. The import runs as steps, and a failed step offers Retry from here.

Downloads use the system save dialog in the desktop app, and a download link in a browser. See [changelog viewer](changelog-viewer.md) and [automation](automation.md).
