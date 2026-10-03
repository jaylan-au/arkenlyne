# Named Reference Points Implementation Plan

## Goal

Extend each `DrawnDesignElement` to expose multiple named, selectable reference points without creating child design elements. Preserve the current reference point as the implicit default so existing tools and design files keep their present behavior. Carry a stable anchor ID anywhere a selected point is stored or used, especially in transform operations.

## Implementation Phases

### 1. Anchor Contract and Compatibility

- Add a reference-point descriptor containing a stable ID, display name, position, and optional construction geometry.
- Define a reserved default anchor corresponding to the current `getReferencePoint()` and `getReferencePointShape()` behavior. Keep existing methods defaulting to it, and add anchor-ID accessors.
- Give the common drawing-tool interface a default implementation that exposes only the default point; tools can publish additional anchors through the shared contract.
- Keep anchor IDs stable across reevaluation and save/load.

### 2. Inputs, Dependencies, and Persistence

- Represent a selected reference as an owner element ID plus anchor ID, and resolve it to a `ReferencePoint2D` before tool execution so existing point-based logic remains compatible.
- Extend value serialization/restoration for the tagged reference. Interpret legacy element references and labeled reference points as the default anchor.
- Keep dependency graph edges attached to the owning element. Anchors do not create graph nodes.
- Persist anchor identity, not derived coordinates; recompute positions from the current source geometry.

### 3. Selection and Display

- Enumerate available anchors for each in-scope element and show them grouped by owner in the existing picker.
- Render and hit-test one handle per anchor. Canvas selection returns both the owner and anchor ID.
- Resolve overlapping handles deterministically, such as by choosing the nearest eligible handle.
- Preserve current selection behavior for elements that expose only their default anchor.

### 4. Shared Tool and Input Integration

- Route all reference-point inputs through the common anchor API so every tool can offer the same anchor choices without tool-specific picker behavior.
- Update shared input resolution, validation, property controls, tool-creation state, and operation setup to preserve owner-plus-anchor identity.
- Keep element and multi-element selection separate from reference-point selection.

### 5. Transform Operations

- Store the selected anchor ID alongside each transform reference and validate that the anchor exists and is in scope.
- Resolve the requested anchor position for transform geometry, rather than always using the owner’s default point.
- When transformed copies are recomputed, transform and expose every source anchor under the same stable IDs and names.
- Keep associative dependencies on source and reference owner elements so edits continue to propagate.

### 6. Pattern-Piece Paths

- Add optional anchor IDs to boundary and feature references where a source contributes a reference point; default missing IDs to the legacy anchor on load.
- Use the selected anchor position in boundary editing, endpoint resolution, validation, preview, and export.
- Keep arc references and whole-element geometry represented by their source elements, not spawned anchor elements.

### 7. Verification and Compatibility

- Test named-anchor access, selection identity, owner-level dependency tracking, transform reference identity and copy propagation, piece endpoints, save/load, and migration of old single-point files.
- Run `npm test` and `npm run build`.
- Manually verify selecting two different anchors from one element for a normal reference input and a transform reference, then save/reload and edit the source to confirm associative updates.

## Relevant Files

- `src/model/model.ts` — anchor contract, `DrawingTool.resolveInputParameterValue()`, `DrawnDesignElement` accessors and dependency registration, `TransformOperationElement` reference identity, and value serialization/restoration.
- `src/model/shapes.ts` — `ReferencePoint2D` presentation and optional construction geometry for distinct handles.
- `src/model/tools.ts` — shared tool anchor publication/resolution and transformed-copy anchor propagation.
- `src/model/engine.ts` — in-scope anchor enumeration, canvas handle rendering/hit-testing, reference selection callbacks, and transform reference validation/update flow.
- `src/ui/ui-components.tsx` — grouped anchor choices in reference-point property inputs.
- `src/index.tsx` — preserve owner-plus-anchor identity across generic tool-creation and operation-selection sessions.
- `src/model/pattern-piece-geometry.ts` — resolve piece path endpoints from the selected anchor.
- `src/model/pattern-piece-export.ts` — emit piece boundary/feature geometry from selected anchors.
- `src/ui/pattern-pieces-page.tsx` — retain anchor IDs when assembling and editing piece paths.
- `src/model/model.test.ts`, `src/model/engine.test.ts`, and `src/model/pattern-piece.test.ts` — focused contract, selection/transform, migration, and export coverage.

## Decisions and Scope

- Anchors are named outputs owned by their source element. Do not create `DesignElement` children; the dependency graph remains element-level.
- Keep the existing default-point API and interpret old saved references as the default anchor.
- Store stable anchor IDs separately from display names and coordinates. Recompute positions from current element/tool geometry; store owner ID plus anchor ID in references.
- Keep multi-element selection semantics unchanged; only inputs typed as reference points select anchors.
- Include pattern-piece path identity so secondary anchors can be used there too. Independent anchor editing/CRUD and tool-specific action redesign are out of scope.