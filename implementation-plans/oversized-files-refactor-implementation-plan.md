# Oversized Files Refactor Implementation Plan

Status: reconstructed from the approved plan. The original session copy was overwritten by the model.ts plan, so details here were rebuilt from the approved decisions.

## Goal

Split the three oversized files so each has one job. Keep behaviour unchanged, and do not let tests or the `tsc` error count regress.

| File | Lines | Problem |
|---|---|---|
| `src/model/engine.ts` | 1519 | `PatternEngine` has about 90 methods covering canvas, selection, element CRUD, expression context, SVG rendering, and file I/O |
| `src/ui/ui-components.tsx` | 1082 | Eight components, the `toolIcons` map, and `renderParameterInput` in one file |
| `src/ui/app.tsx` | 918 | Root `App` mixes autosave timer, design lifecycle, tool-palette input, file flows, settings, and preference helpers |

## Approved decisions

- Scope: the oversized-files refactor only.
- Phases: all five.
- UI components go in a `src/ui/components/` subfolder.
- Keep `src/ui/ui-components.tsx` as a barrel re-export.
- Git: a new branch (`refactor/oversized-files`) with one commit per phase.
- Expression dependencies: Option B from the model cleanup plan, only once that cleanup is done.

## Phases

1. **Tool registry (done).** Move the 27 hard-coded `addToolToLibrary` calls into `src/model/tool-registry.ts` as `createDefaultDrawingTools()`. Test pins IDs and order. Commit `258076b`.
2. **Split `engine.ts`.** Create `src/model/engine/` modules for canvas navigation, selection, element CRUD, expression context, SVG render, and file I/O. Keep the `PatternEngine` public API. Selection state (`selectedDesignElements`, `activeDesignAreaSelection`) needs one owner because pointer, selection, and rendering code all share it. Commit per module.
3. **Split `ui-components.tsx`.** Move each component into `src/ui/components/`. Extract `renderParameterInput` as a plain function. Keep the barrel at `src/ui/ui-components.tsx`.
4. **Split `app.tsx`.** Move autosave, design lifecycle, tool-palette input, and settings into `src/ui/app/`. Keep `loadAutosavePreference` exported from `src/ui/app.tsx`.

## Verification (every phase)

- `npm test`: baseline 199 tests in 12 files. Phase 3 now gives 200 in 13 files.
- `npx tsc --noEmit -p .`: total must not exceed 20945 error lines.
- `npm run build` at the end.

## Notes

- Autosave lowercased keys are intentional (see `src/services/design-autosave-store.ts`). Do not change them.
- Do not start the dev server during this work.
