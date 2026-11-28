# Base64
<!-- group: Tools -->

Encode and decode text or files as Base64 from Tools > Base64.

## Options

- **Standard** (`+` and `/`) or **URL-safe** (`-` and `_`).
- **Padding** with `=` on or off.
- Files: choose or drop a file to encode it, and save decoded bytes as a file.

## Decoding

The decoder accepts standard or URL-safe input, a `data:` URL prefix, whitespace and missing padding. It tells you the mime type from a data URL.

When the input is not valid, the message says why and where, for example `Invalid character "$" at position 3`. Mixing standard and URL-safe characters is reported. When the bytes are not valid UTF-8, the tool says so rather than showing broken text.

## Size

The tool shows the input and output sizes. Base64 is about one third larger than the original.

Everything happens on this computer. Nothing is uploaded. See also [file converter](file-converter.md) and [JSON types](json-types.md).
