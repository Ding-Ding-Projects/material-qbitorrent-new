# JSON types
<!-- group: Tools -->

Paste a JSON sample and get a type definition from Tools > JSON types.

## Outputs

- TypeScript interfaces
- JSON Schema
- Python dataclasses

## How types are inferred

Arrays of objects are merged into one type, with fields that are missing in some items marked optional. Numbers, strings, booleans, null and nested objects each get their own type. A field that holds different kinds of values becomes a union.

## Errors

Invalid JSON is reported with the position of the problem. The tool never runs your JSON, only parses it.

Names come from the keys. Keys that are not valid names are quoted or renamed. Review the result: a sample cannot show every value a real service may send.

See also [file converter](file-converter.md) and [Base64](base64-tools.md).
