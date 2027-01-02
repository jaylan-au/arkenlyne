# Release Notes

## Unreleased

### Added

- Pattern-piece names are automatically centered within piece previews and exported print layouts.
- Printed Output settings can hide piece-name labels on print sheets, PDF, and packed SVG; the option is on by default.
- Added the Standard Construction Shape tool for creating slot, tab, English Point, and V Notch polylines.
- Added in-memory undo and redo for Design element creation/deletion, with grouped transforms, dependency-safe replay, configurable history limits, and Ctrl/Cmd keyboard shortcuts.
- Stitching mark polylines expose their path length and stitch count to expressions, and can distribute a requested stitch count evenly along a path.
- The Expression Builder can save an expression as a new design parameter and use it in the selected element input.
- Added an experimental Cyberpunk interface theme with a midnight drawing canvas, luminous cyan grid and geometry halos, electric cyan and magenta accents, and translucent glass panels.
- Added an optional assembly-instructions PDF section listing every design parameter, its formula, and its evaluated value.
- Added a design description field to assembly instructions; non-empty descriptions print above the bill of pieces.
- Added a design-toolbar toggle to hide or show reference-point labels and their leader lines on the current board.

### Changed

- The design-area grid now follows the design at 5 mm increments when zooming and panning.
- Application build settings now come from the git-ignored `config/app-config.json` file instead of Vite environment variables.
- Press Delete with a design element selected to request its deletion.
- Added a signed Length input to Point Bisector; positive lengths point inside the angle and negative lengths point outside.

## 1.4.0 - 2026-12-26

### Added

- Added a floating command line for inspecting and editing design elements and parameters, discovering tools, completing commands with Tab, and filtering output with `| grep`. Element references support relative shortcuts such as `@-1` for the most recent eligible element. Open it with Ctrl+Backslash on Windows/Linux or Command+Backslash on macOS.
- Added an Add parameter button at the bottom of the Design Parameters list.
- New designs start with Outline, Construction, Centre, and Fold styles plus Construction and Outline layers.
- Find Element can list elements with errors and open them in the property inspector.
- Find Element can locate drawn elements with hard-coded numeric inputs.
- Point Intersection of Lines can hide the two input lines while retaining the intersection point.
- Path, polyline, and arc lengths can be disabled per design in Setup; transform copies omit duplicate length outputs.
- Parameter and drawn design element names cannot use reserved expression names.
- Added expression functions to derive arc radius, angle, and arc length from chord length and signed height, and minor arc angle from chord length and radius.
- Added expression functions to calculate an arc radius and signed angle from a start tangent and endpoint delta.

### Changed

- The command-line panel now uses the selected interface theme.
- Renamed the application to Arkenlyne, including its browser API, autosave/preferences, and parameter/settings file identifiers. Previously saved autosaves and preferences are not migrated, and old parameter/settings exports are no longer accepted.
- Breaking change: Arc, chord, and radius expression functions now use `cad.arc.`. Math.js functions and constants are also available through the `math.` namespace, with lowercase `pi` remaining a bare constant.
- Moving a parameter briefly highlights its new row position, with a longer accent hint for jump moves.
- Parameters can jump to the furthest position allowed by their dependencies.

### Fixed

- Command-line completion and prompt choices stay in a reserved single row instead of being clipped by long output.
- Saving all parameter drafts attempts each changed row once in list order, updates successful rows in the table, and leaves failures for the user to correct.
- Reserved `params` as a name for drawn elements and design parameters.
- Invalid default fillet radii show an error and select the editable element in the property inspector.
- Dependency popups show element names with IDs and identify transformation operations by type.
- Invalid offset paths no longer prevent a design file from loading; the error is reported on the affected element.
- Point-sequence tools reject insufficient selections before adding an element.
- File loads report recoverable element errors in a toast and the console while preserving the rest of the design.

## 1.3.0 - 2026-11-29

### Added

- Added marker types and independent orientation angles to printed markers.
- Added image references that can be positioned and uniformly scaled beneath design elements.
- Added a 50% default fade setting for image references.
- Added a New File option to the file menu.
- Added an optional design line style for pattern-piece boundaries.
- Added the design name before the sheet number on printed pattern pages.
- Added an experimental compact print layout that packs overlapping piece fragments onto fewer sheets.
- Added an optional mirrored half-outline mode for pattern pieces, including mirrored internal details.
- Added unique editable names for drawn design elements, shown in canvas labels and expression suggestions; names cannot match the element ID format.

### Changed

- Moved tool input serialization behind drawing and transform tool hooks, while preserving existing design-file compatibility.
- Updated new designs' element label and reference-point marker defaults for smaller labels and thinner lines.
- Compact printing slices only pieces with **Allow compaction slicing** enabled, and labels fragments with the piece name along their longest bounding-box edge.
- Aligned compact-fragment join labels along the boundary on the piece-label side, perpendicular to each join line.
- Refreshed the Modern light and dark application themes and tool icons, including shadows for page sidebars; Modern light is now the default.
- Improved the readability of green action buttons in Modern light.
- Refreshed the splash screen with a light drafting-board theme and branching colour lines.

### Fixed

- Fixed loading pattern pieces that reference markers created later in the design.
- Hidden-layer elements no longer block canvas selection of visible elements underneath.

## 1.2.0 - 2026-11-22

### Added

- Allowed repeated points in internal lines for loops and more complex paths.
- Added parameter templates to text-at-point and printed-marker labels, and assembly instructions.
- Added design layers to group elements for canvas visibility control, with setup, inspector, and toolbar assignment.
- Added a Setup page index for jumping to configuration sections.
- Added JSON import and export for design parameters.
- Added JSON import and export for Setup settings, excluding the design name; imports add missing styles/layers and update matching styles without removing existing entries.

### Changed

- Parameter imports now overwrite matching drafts and add new names while retaining other parameters.
- Made the Expression Builder resizable, moved its preview above the editor, and added item details and explicit insertion controls.
- Reordered and right-aligned the main navigation, and clarified JSON save/load menu labels.
- Replaced design toolbar preset labels with icons and hover hints, grouped under “Preset for next element.”
- Saved board references now use persistent board IDs instead of board ID prefixes.
- Removed named commercial font families from the splash screen stylesheet in favor of system font families.

### Fixed

- Fixed stitching marks in piece previews and print exports, including reversed and empty paths.
- Fixed loading pattern pieces containing printed markers and their labels.
- Fixed printed text labels appearing too high by using the same SVG text positioning as the design preview.
- Fixed loading pattern pieces that include text features.
- Allowed a single closed arc or path design element to define a cut boundary.

## 1.1.0 - 2026-11-08

### Added

- Added a toolbar control for changing the current board's ID prefix.
- Added a guarded Delete Transformation action for removing a transform and its unreferenced generated elements.
- Added the Stitching Mark Polyline leather tool for placing styled stitch-hole paths with adjustable spacing and optional polygon closure.
- Added `radToDeg` and `degToRad` standard expression functions for angle conversion.
- Added standard expression functions to convert between arc length and sweep angle in degrees.
- Added a standard expression function to calculate arc sagitta from arc length and radius.
- Added standard expression functions for chord length, SSS triangle corner angles in degrees, and SAS triangle side lengths with angles in degrees.
- Added parameter search and a multi-line expression editor to the Design Parameters screen.
- Expression Builder items show their descriptions on hover.

### Changed

- Grouped stitching, printed-marker, and text tools under Markers, and line and curve tools under Paths.
- The selection hit-area width for arcs, polylines, and Bézier paths can now be configured at build time.
- The Stitching Mark Polyline tool now defaults to a zero offset.
- The Offset Polyline tool now defaults to a zero offset.
- Recoverable runtime errors now use the error toast, while fatal application errors include expandable diagnostic details.
- Parameter-driven recalculation errors identify the affected design element and failing expression input.

## 1.0.0 - 2026-11-01

### Added

- Added optional pattern-piece seam allowances with outward cut outlines, configurable corner rounding, named line styles, and print-layout bounds support.
- Added the Line Segment drawing tool for creating a line path between two reference points.
- Added application-wide error handling with a recovery screen that preserves access to browser autosaves.
- Added Translate And Rotate, with polar translation, optional rotation center, source-centroid fallback, and an option to translate the center.
- Added expression and decimal support for associative transform parameters, including dependency-driven updates.
- Added numeric versions to tools and save-time `toolVersions` metadata for tools used in a design; loading does not use this metadata.
- Added a redacted Gitleaks scan for the working tree and Git history.

### Changed

- Property inspector text and number fields apply on blur or Enter; other parameter controls apply on change.

### Fixed

- Non-printing ASCII control characters in expressions are ignored during evaluation without changing the stored expression.
- Fixed transform parameter editing so negative and fractional literal values can be entered.
