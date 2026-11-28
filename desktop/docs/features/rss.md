# RSS feeds and rules
<!-- group: Automation -->

The RSS tab watches feeds and adds torrents that match your rules.

## Feeds

Add a feed by address. The app reads both RSS and Atom. For each item it finds a link to a `.torrent` file or a magnet link. A feed that does not return RSS or Atom is rejected with a clear message.

- Feeds refresh every 30 minutes by default. Change **Refresh minutes** in the RSS settings, or use the refresh button.
- Items already seen are remembered, so the same item is never added twice.
- A feed that fails shows its error and is retried at the next refresh. The Log records the failure.

## Rules

A rule has a name, optional text patterns, a category, a folder, and a switch.

| Field | Meaning |
| --- | --- |
| Must contain | A regular expression the title must match, ignoring case |
| Must not contain | A regular expression the title must not match |
| Category | The category given to torrents the rule adds |
| Save to | The folder, or empty for your default folder |
| Feeds | Which feeds the rule reads. Empty means every feed. |

A pattern that is not a valid regular expression is refused when you save the rule. The regex builder next to the fields can write the pattern for you.

## Automatic download

**Auto download** must be on for rules to add torrents. When it is off, matching items are only listed, and you can add them by hand.

## Presets

Start from a ready-made rule for common Linux distribution images in Tools > Starter presets ([starter presets](starter-presets.md)). Preset rules are created switched off.

Back up feeds and rules from the [export centre](export-centre.md). See also [automation](automation.md).
