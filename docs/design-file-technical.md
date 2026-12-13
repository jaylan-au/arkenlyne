# Design Files

Pattern CAD design files are JSON documents. **Save File (JSON)** saves an editable design file;
PDF and SVG downloads are exports for printing or sharing and cannot be loaded as editable designs.

## File Structure

The current writer emits `formatVersion: 2`. The top-level JSON object contains:

| Field | Contents |
| --- | --- |
| `designName` | The design's name. |
| `layers` | Layer names and visibility. |
| `styles` | Reusable line-style definitions. |
| `elementLabelFontFormat`, `textElementFontFormat` | Typography settings. |
| `printedOutputOptions` | Page size, margins, tiling, packing, and print options. |
| `lengthExpressionOutputsEnabled` | Whether path and arc lengths are available in expressions; defaults to `true`. |
| `designBoards` | Boards with a persistent `id`, a name, and an `idPrefix` used for generated element IDs. |
| `designElements` | Ordered design parameters, drawn elements, transforms, and pattern pieces. |
| `toolVersions` | Numeric versions of registered drawing and transform tools used by the design. This diagnostic metadata is ignored when loading. |

Each design element has a `type`, `id`, `name`, `description`, and `orderInDesign`. Elements on a
board store that board's persistent `id` in `boardId`; the `idPrefix` is not a board ID. Version 1
files used the board prefix as `boardId`; loading those files resolves the legacy reference and
saving migrates it to the persistent board ID. The element type determines its other fields:

- `design-parameter-element` stores its value expression.
- `drawn-design-element` stores a `drawingToolId`, input parameters, its saved output shape and
  reference point, plus style and optional layer assignments. The writer emits `designLayerNames`
  as an empty or single-name list; older files with no assignment remain unlayered and visible.
- `transform-operation-element` stores its operation ID, source and reference element IDs, and
  parameters.
- `pattern-piece-element` stores its boundary and feature paths as references to design element
  IDs, along with piece settings.

Values that refer to other elements are stored as ID references, not copies of those elements.
Expressions use a tagged `value-expression` object. Drawn elements also store their computed output
shape, allowing the saved geometry to be restored independently of the tool definition when needed.

## Tool Input Serialization

Drawing tools can override `serializeInputParameters` and `deserializeInputParameters` for their own
inputs. Transform tools can similarly override `serializeTransformParameters` and
`deserializeTransformParameters`. The default implementations preserve the existing JSON format;
deserializers can also accept older tool-specific input shapes. Call the base implementation when
handling shared values such as element references and expressions. Tool versions remain diagnostic
metadata and are not passed to these methods.

The design-file loader still creates elements and resolves references in separate passes; shape
serialization remains shared across tools. Tool-specific data must be JSON-compatible, and the
shared `design-element-reference`, `reference-point`, and `value-expression` tags are reserved.

## Pattern Piece Geometry Compatibility

When adding a tool whose output can be selected for a pattern piece, keep the piece editor's shape
classification and the design-file loader's pattern-piece kind checks in sync. Test saving and
loading that output as a boundary and/or internal feature, as appropriate, including transformed
outputs. Also check validation, preview, export, and saved-shape serialization. A printed marker was
previously selectable as an internal feature but rejected on load because the loader did not
recognize its shape.

## When a Tool Is Unavailable

On load, the app matches each drawn element's `drawingToolId` and each transform operation's
`operationToolId` against tools available in the current app. If no matching tool exists:

- The design still loads, and the app reports the missing tool ID or IDs.
- A hidden placeholder stands in for each unavailable drawing tool. Saved inputs and transform
  parameters are preserved as written, and output geometry is kept where available.
- Elements that depend on unavailable geometry keep their saved results where available and should
  not be treated as freshly recomputed geometry. When no output shape was saved, the loader may
  attempt the existing built-in transform calculation for compatibility with older files.
- Saving the design again retains the original tool ID, inputs, and cached output data. If a later
  version of the app provides a real tool with that same ID, loading the file there can resolve it
  to that tool and recalculate it.
- If unavailable tool inputs or parameters are changed, saving reports an error instead of silently
  discarding the changes. Reload with the tool available before editing them.

Unavailable-tool preservation is a recovery path, not a replacement for the original tool. Keep a
copy of the JSON file and open it in an app version that includes the required tool before editing
or relying on geometry that depends on it.

The loader also supplies defaults for some fields omitted by older files. This does not make
arbitrary or malformed JSON valid: unknown element types, broken element references, and invalid
JSON can prevent a file from loading.