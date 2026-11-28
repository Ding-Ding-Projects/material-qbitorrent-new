# Changelog viewer
<!-- group: Documents and data -->

Tools > Changelog lists every change to the app, newest first, grouped by day.

## Where it comes from

A script, `scripts/gen-changelog.mjs`, writes `src/changelog.json` from the project history while the release is built. Each entry has the date with time zone, the short commit id, the subject and the body. If the commit has a release tag, the entry also shows its code name. Nothing is written by hand.

## Filters

- **Search** the subject, body, commit id and code name. Plain text is the default. Turn on **Regex** to use a regular expression, or build one with the regex builder next to the box.
- **Type:** feature, fix, design or release. The type is guessed from the subject line, so it is a helpful label, not a guarantee.
- **Date range:** type dates as `YYYY-MM-DD`, or pick them. A wrong date shows a message and keeps what you typed.

All filters combine.

## Commit links

Each commit id links to the commit on GitHub.

## Export and copy

Export the filtered list as Markdown, JSON or CSV, or copy it. The file states the date range, the search and the types. See [export centre](export-centre.md).

Entry bodies are shown as safe Markdown.
