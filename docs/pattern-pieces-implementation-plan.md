# Pattern Pieces Implementation Plan

## Goal

Add a dedicated workflow for composing printable leather pattern pieces from existing point and arc design elements. Click point elements by their reference points to create vertices; click arc elements by their arc geometry to include directed curves. Pieces retain associative references to their source geometry, support piece-specific fold and stitch paths, track quantity, and export as full-size SVG.

Layers remain useful for organizing and showing/hiding drawing geometry, but they do not define a printable piece: they have no boundary ordering, segment direction, quantity, or print-specific features.

## User Workflow

1. Draft and edit source geometry on the Design page.
2. Open the Pattern Pieces page and create a piece with a name and quantity.
3. Assemble its cut boundary using either workflow:
   - Click point and arc design elements in traversal order. Points become vertices; infer an arc's direction from its connection to the preceding vertex when unambiguous.
   - Use the existing canvas selection to add a set of point/arc elements, then arrange, reverse arcs, or remove entries in the boundary editor.
4. Review endpoint continuity and closed-loop status. Show errors at the affected junctions and disable export until the boundary is valid.
5. Add piece-owned fold or stitch paths by clicking point and arc elements, choosing a semantic role, and applying its print style.
6. Arrange visible piece previews over the faded design: toggle each piece's canvas visibility, enter workspace X/Y offsets, or drag its SVG group. These offsets do not alter source anchors.
7. Download a full-size SVG. Export quantity as repeated copies with spacing and include a known-length scale-check ruler. Print at 100%; automatic page tiling and PDF export are a later phase.

## Implementation Phases

### 1. Boundary Geometry

- Add ordered path-item records that reference a point or arc design element and specify `forward` or `reverse` traversal for arcs.
- Treat point elements as boundary vertices, straight segments between consecutive points (and final-to-first) as cut lines, and arc elements as curved segments between their endpoints.
- Validate supported elements, arc-to-point endpoint continuity, closure, duplicate references, and minimum geometry with a documented tolerance.
- Do not alter source geometry or silently bridge an arc gap.
- Start with a 1 mm endpoint tolerance; keep it configurable internally and make validation errors actionable.
- Define piece-owned feature paths with semantic roles, initially fold and stitch, composed from the same point and arc items.

### 2. Associative Model and Persistence

- Add a non-rendering `PatternPieceElement` subtype of `DesignElement` with an ID, name, board, directed boundary references, quantity, and feature paths.
- Persist a canvas visibility flag and workspace translation coordinates on each piece; these position only its preview SVG group.
- Register dependency edges to referenced boundary and feature elements so edits propagate and source deletion is blocked while a piece depends on that source.
- Extend the `DesignElementJSON` discriminator and the `DesignFile` save/load flow to serialize element references by ID and restore them after all elements have been constructed.
- Keep existing design JSON loadable when it contains no pattern pieces.

### 3. Pattern Pieces Editor

- Add a Pattern Pieces page and navigation route with create, rename, and delete controls.
- Use the engine's reference-point selection filter, scoped to eligible point and arc elements; clicks append immediately in order.
- Fade the source design group on this route and render separate piece SVG groups above it, with per-piece visibility, coordinate offsets, and drag-to-move.
- Reuse canvas multi-selection for the set-selection path, then allow explicit ordering and reversal in the editor.
- Provide explicit reorder, reverse, and remove actions so users can repair the sequence.
- Accept point `ReferencePoint2D` elements and `Arc2D` elements for boundaries and piece-local fold/stitch paths.
- Keep pattern pieces out of the generic drawn-element property inspector.

### 4. Full-Size SVG Export

- Add a pure exporter that resolves current source shapes at export time.
- Emit implicit straight paths between point vertices, directed arc segments, and piece features in separate, semantically styled SVG groups.
- Set physical SVG width/height and viewBox in millimeters, and include a known-length scale-check ruler.
- Export the requested quantity as repeated outlines with a small gap, without duplicating source model geometry.
- Provide a download action on the Pattern Pieces page. Defer printer pagination and PDF generation.

### 5. Hardening and Verification

- Test point vertices, arc endpoints, reversed traversal, arc sweeps, closure, connectivity tolerance, invalid references, and source immutability.
- Test feature roles, quantity, preview visibility/translation persistence, dependency updates, source deletion protection, JSON round trips, and legacy-file loading.
- Test SVG dimensions, units, emitted edge/feature content, and repeated copies.
- Run `npm test` and `npm run build`.
- Manually verify a curved closed piece, a reversed boundary edge, a fold/stitch line, full-size SVG dimensions, and quantity greater than one.

## Relevant Existing Files

- `src/model/geometry.ts` — `Point2D` and transform conventions.
- `src/model/shapes.ts` — `ReferencePoint2D`, `Arc2D`, and SVG/path geometry.
- `src/model/model.ts` — `DesignElement`, JSON types, dependency graph, and `DesignFile` persistence.
- `src/model/engine.ts` — canvas selection, point picking, update propagation, and rendering.
- `src/index.tsx` — main navigation, routing, and canvas workflow orchestration.
- `src/ui/ui-components.tsx` — reusable selection and UI patterns.
- `src/style.scss` — route layout and editor styling.

## Proposed New Files

- `src/model/pattern-piece-export.ts` — pure boundary resolution and SVG generation.
- `src/ui/pattern-pieces-page.tsx` — piece list, boundary editor, validation, feature controls, and SVG download.
- `src/model/pattern-piece.test.ts` — focused geometry, model, and export tests, or extend existing test files where that better matches local conventions.

## Decisions and Deferred Scope

- Pattern pieces are first-class associative design elements, not layers or baked polygons.
- Boundaries reference existing point and arc design elements. Consecutive points imply straight cut segments; arcs retain explicit traversal direction.
- Both ordered canvas clicks and select-then-arrange editing are supported through the existing selection framework.
- Piece-only feature paths belong to the piece and do not mutate construction geometry.
- Initial export is full-size SVG with millimeter units, a scale-check ruler, and quantity repeats.
- Tiled PDF, page layout, nesting/optimization, seam-allowance offsets, and automatic self-intersection repair are deferred beyond the first vertical slice.
