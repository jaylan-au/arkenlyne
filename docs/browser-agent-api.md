# Browser Agent API

## Enable

The supported API is exposed as `window.patternCad`. Enable it in either of these ways:

- Open Pattern CAD with `?agentapi=1` in the URL, for example `http://localhost:5173/?agentapi=1`.
- Open **Design Setup** and check **Enable window.patternCad**.

The query parameter sets the initial state on page load. The Setup checkbox can change exposure until the next refresh. Without the parameter, the API starts disabled. The existing `window.patternEngine` global is retained for compatibility and is not controlled by this opt-in; this is not an access-control boundary.

## Discover

Every API operation returns a JSON-friendly result:

```js
{ ok: true, value: ... }
{ ok: false, error: { name: "Error", message: "..." } }
```

Inspect the version and available capabilities before issuing commands:

```js
window.patternCad.version
window.patternCad.capabilities()
window.patternCad.design.get()
window.patternCad.tools.list()
```

Tool schemas are read from the registered drawing tools and include parameter IDs, input kinds, required/default values, expression support, choices, and accepted output shape types. Use those IDs as keys in `tools.create` and `elements.update`.

## Author Designs

Create an element by tool ID. Element references are IDs or `{ elementId }` objects; arrays of references are used for element-list inputs. Reference-point inputs refer to the owning element ID. Numeric inputs accept finite numbers, or expression strings when the tool schema allows expressions. Boolean, string, and select inputs are validated against their declared kinds and choices.

```js
const created = window.patternCad.tools.create("TPA", {
  X: 20,
  Y: 35
});
```

The exact IDs and required values depend on `tools.list()`. Creation uses the current design board unless `options.boardId` is supplied. Use the persistent board `id` from `design.get().boards`. Update or remove drawn elements by ID:

```js
window.patternCad.elements.update("A-2", { X: "=params.waist / 4" });
window.patternCad.elements.delete("A-2");
```

Create or update named design parameters with expressions:

```js
window.patternCad.parameters.save({ name: "waist", expression: "720" });
window.patternCad.parameters.list();
```

Use the associative transform operations rather than creating transform-tool elements directly. Supply source element IDs, operation parameters, and reference element IDs required by the operation schema:

```js
window.patternCad.transforms.create("TTRANSLATE", ["A-2"], {
  DeltaX: 10,
  DeltaY: 0
});
```

`TTRANSLATEANDROTATE` accepts `Distance`, `TranslationAngle`, `RotationAngle`, and `TranslateRotationReferencePoint`; the optional reference element selects `Center`. If omitted, the source elements' reference-point centroid is used as the rotation center. Numeric transform parameters accept decimal values or expression strings prefixed with `=`, such as `"Angle": "=params.rotationAngle"`.

Pattern pieces can be created, listed, updated, and deleted with `pieces.create(name, boardId?)`, `pieces.list()`, `pieces.update(id, changes)`, and `pieces.delete(id)`. `boardId` is the persistent board `id` from `design.get().boards`. Updates can replace piece fields, ordered `boundarySegments`, or `features`. Each path item has an `elementId`, a `kind` (`point`, `arc`, `text`, or `marker`), and optionally an arc `direction` (`forward` or `reverse`). Boundary and feature paths are validated using the same geometry rules as the UI.
An internal feature may reference the same point multiple times; point-only features require at least two distinct points. Boundary items cannot be repeated.

Non-print settings are managed through `settings.saveStyle`, `settings.deleteStyle`, and `settings.updateFontFormat`. Font format kinds are `elementLabel` and `textElement`. Printing, print-output configuration, PDF generation, and print layout are not part of this API.

## Save and Load

`files.save()` returns the design JSON string. `files.load(json)` loads JSON into the current engine, and `files.newDesign()` creates a fresh design. The facade resolves the active design and services on every call, so it continues to work after load or new-design operations.

## Raw Access

`window.patternCad.raw` exposes live getters for `engine`, `design`, `services`, and `tools`. These are direct model objects, not stable API contracts. Prefer the versioned operations above; raw mutations may bypass validation, dependency maintenance, rendering, and UI notifications.