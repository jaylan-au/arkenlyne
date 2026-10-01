# Browser Agent API Implementation Plan

## Goal

Add a versioned, documented browser interface that an agent can use to inspect and author complete designs through stable, JSON-friendly operations. The user can expose `window.patternCad` and a raw-object escape hatch with the Setup checkbox or by opening the app with `?agentapi=1`. The flag is not stored in design JSON; after refresh, exposure defaults to whether the query parameter is present. Preserve the existing unconditional `window.patternEngine` global for compatibility, so this is an additive interface, not an access-control boundary.

Cover tools, design parameters, pattern pieces, non-print design settings, and save/load. Printing, print-output configuration, and PDF workflows are out of scope.

## Implementation Steps

### 1. Define the API Contract

- Add a dedicated facade module, proposed as `src/model/browser-agent-api.ts`, with a version, capability discovery, JSON-safe DTOs, and consistent result and error behavior.
- Resolve the current engine and design dynamically rather than capturing model instances that become stale after load or new-design operations.
- Discover tools and parameter schemas from `PatternEngine.getToolLibrary()` and `DrawingTool.getToolParameters()`. Avoid per-tool allowlists so the entire registered tool library, including future tools, uses the same API.
- Cover all input kinds: numbers, strings, expressions, booleans, reference points, single design elements, element lists, and enumerated choices. Resolve references by IDs inside the facade, with room for owner ID plus optional anchor ID as named anchors are implemented.

### 2. Support Core Design Authoring

- Provide engine-level operations as needed to read the current design, create/update/delete tool-backed elements by tool ID and input payload, maintain dependencies, recalculate, and render changes.
- Use engine update paths such as `PatternEngine.applyDataChange()` after mutations.
- Provide complete design-parameter CRUD and expression updates.
- Create translate, rotate, and reflect operations through `createTransformedCopies()` and its persisted associative operation model, not by directly invoking palette tool shells.
- Return IDs and plain summaries for routine use; do not require agents to retain live model instances.

### 3. Support Pattern Pieces and Non-Print Settings

- Add facade operations for creating, listing, updating, and removing pieces, including quantities, offsets, ordered boundary segments, and piece-owned features.
- Reuse existing piece model operations and geometry validation.
- Expose non-print design settings such as styles and text/element-label formatting through explicit operations.
- Ensure mutations validate/recalculate and notify the UI through existing update and event patterns.
- Exclude print layout, output settings, PDF generation, and printing.

### 4. Add Setup and URL Opt-In With Page-Scope Exposure

- Keep `agentApiEnabled` in top-level `App` state, initially true only when the URL has `agentapi=1`. Pass it and a toggle callback to `DesignSetupPage`.
- Add an accessible checkbox to Setup. Enabling installs `window.patternCad`; disabling removes it.
- Treat the query parameter as a startup opt-in, not a permanent lock: the Setup checkbox can change the runtime state, while refresh restores the URL-derived initial value.
- Expose the stable facade and a clearly marked `raw` section for advanced access to live engine, design, services, and tool objects. Prefer live getters so references do not go stale after loading or creating a design.
- Preserve the existing `window.patternEngine` global unchanged for compatibility. This means the checkbox opts into the documented interface; it does not revoke existing page access.
- Keep the state across route changes, reset it on refresh, and never serialize it into `DesignFile`, setup values, or saved JSON.

### 5. Document Use and Discovery

- Add `docs/browser-agent-api.md` as the agent-facing guide. Document how the user enables the checkbox, where `window.patternCad` appears, version/capability discovery, tool schemas, input/reference conventions, workflows for new designs, parameters, geometry, transforms, pieces, non-print settings, validation, and save/load. Include result/error behavior, raw-object caveats, and the no-print scope.
- Add a non-rendered HTML comment near the app mount in `index.html` pointing agents to the Setup checkbox, `window.patternCad`, and the guide. If that comment is not reliably shipped, also add a source comment at API installation in `src/index.tsx`.
- Do not add visible helper text for this discovery hint; the checkbox is the user-facing control.

### 6. Verify Integration and Compatibility

- Test default-off behavior without the query parameter, query-enabled behavior with `agentapi=1`, facade install/remove, and refresh restoring the URL-derived state.
- Test tool-schema completeness across registered tools and input kinds; element creation/update; parameter expressions; all three transforms; pattern-piece boundaries/features; non-print settings; save/load; error cases; and live references after load/new-design.
- Verify the flag is absent from saved JSON and the legacy `window.patternEngine` global remains intact.
- Run focused Vitest coverage, `npm test`, and `npm run build`.
- Manually verify enabling Setup, navigating away and back, authoring through the facade, save/reload, disabling, and refresh behavior.

## Relevant Files

- `src/model/browser-agent-api.ts` — proposed facade contract, schemas, JSON value conversion, operations, errors, and raw live accessors.
- `src/model/engine.ts` — mutation, render/update, transform, parameter, persistence, and tool-library APIs.
- `src/model/model.ts` — design parameters, element/piece model operations, serialization, and input/reference conventions.
- `src/model/tools.ts` — registered tool metadata and execution semantics; keep facade creation generic.
- `src/index.tsx` — transient opt-in state, browser global install/remove, TypeScript `Window` typing, UI update integration, and retained legacy global.
- `src/ui/design-setup-page.tsx` — checkbox presentation wired to `App`; keep it outside persisted design settings.
- `src/model/pattern-piece-geometry.ts` and `src/ui/pattern-pieces-page.tsx` — reuse piece validation and operations.
- `index.html` — non-rendered agent discovery hint.
- `docs/browser-agent-api.md` — proposed agent-facing API guide.
- `src/model/engine.test.ts`, `src/model/model.test.ts`, and a focused API test file if needed — facade, lifecycle, mutation, serialization, and regression coverage.

## Decisions and Scope

- The Setup checkbox controls runtime exposure of `window.patternCad`; startup defaults from `agentapi=1`, and refresh re-evaluates that URL parameter. The state is never design data.
- Preserve `window.patternEngine` unconditionally for compatibility. The opt-in is additive and is not a security boundary.
- The versioned facade is the supported contract; raw objects are an explicitly unstable escape hatch and may be replaced by load/new-design.
- Discover tools dynamically and support common input types generically so agents can use the full tool library without per-tool API branches.
- Include pattern pieces and non-print design settings; exclude print configuration, printing, and PDF workflows.
- The page hint must not render. The guide and Setup checkbox are the actual usage path.