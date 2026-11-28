# File converter
<!-- group: Tools -->

Convert files locally from Tools > File converter. Nothing leaves your computer.

## Formats

- **Data:** JSON, YAML, CSV and TSV, in any direction that keeps the data. A file that cannot be represented in the target says what would be lost.
- **Text encoding:** UTF-8 and UTF-16LE.
- **Images:** PNG, JPEG and WebP.

## Using it

1. Choose or drop a file, or paste text.
2. Choose the target format.
3. Check the preview and save.

## Honest limits

CSV has no nesting, so nested data is flattened into text cells, and the converter says which fields. JPEG has no transparency, so transparent areas become a solid colour. Image quality for JPEG and WebP is a slider.

The [export centre](export-centre.md) uses the same rules for its tables. See also [JSON types](json-types.md).
