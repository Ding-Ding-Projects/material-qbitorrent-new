# System features
<!-- group: System -->

## Extensions

Small add-ons run beside the app in their own process. Each lives in a folder with a `manifest.json`.

- The manifest has an `id` that matches the folder name, a `name`, a `version` such as 1.2.3, an optional description of up to 300 characters, and a relative `main` script.
- **Permissions** are declared and you consent to them. Today they are `torrents:read` (see which torrents start and finish, names and sizes only) and `notify` (show notifications). Changed permissions ask again.
- Messages are one JSON object per line, at most 64 KiB, and the extension has 5 seconds to answer.
- No passwords or tokens are ever sent to an extension.

Descriptions from extensions are shown as safe Markdown ([Markdown preview](offline-documentation.md)).

## Updates

Check for a new version and install it from Tools > Updates. Your settings and data stay. A newer build of the same version counts as an update. After the download, **Restart to install** closes the app and then opens the installer; if you keep the app running, the installer opens the next time it closes.

## Scheduled settings

Rules change the theme, motion, density, sounds or text size at set times. When a window ends, the earlier value returns. If two rules overlap, the later rule in the list wins. Windows can pass midnight.

## Minecraft servers

Create and run Minecraft Java servers, with world options, from Tools.

## Ollama

Install Ollama, pull models, chat and manage them. Models run on your computer.

## Virtual disks

Create, mount and unmount VHDX disks. Windows only.

## Other tools

[Base64](base64-tools.md), [colour picker](color-picker.md), [file converter](file-converter.md), [JSON types](json-types.md), [open in editor](open-in-editor.md).
