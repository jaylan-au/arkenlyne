# model.ts Cleanup Implementation Plan

## Goal

Resolve the open TODOs, stubs, and type errors in `src/model/model.ts` found during the TODO audit. Fix real gaps (dependency tracking on expression changes, dead or unfinished stubs, unused event flag). Remove TODOs the code already covers. Keep runtime behaviour unchanged unless a step says otherwise.

## Findings

### `DesignParameterElement.setExpressionString` (model.ts ~853)

- The TODO is only partly true. `setExpressionString` delegates to `ValueExpression.setExpressionString` (value-expression.ts ~97), which stores the string and sets `needsEvaluation`. Dependencies are refreshed in `executeOrderedUpdate` (model.ts ~862-871).
- Engine path is correct: `engine.ts` ~798-803 calls `setExpressionString`, then `executeOrderedUpdate`, then updates dependants.
- Real gap: any caller that sets an expression without `executeOrderedUpdate` leaves the graph stale. `renameParameterReference` (value-expression.ts ~121) calls `setExpressionString` on the value expression directly, outside this contract.

### Stubs on `DrawnDesignElement` (model.ts ~582-595)

- `getCenterPoint()` and `getDrawnComponents()` return placeholders and have no callers in `src`. Dead code.
- `getBoundingBox()` returns a zero-size box. Check callers before deciding to implement or remove.

### Other model.ts TODOs

- ~371: pre-execution validation and parameter pre-parsing. Open.
- ~385: reference-point parameter without default value. Reproduce first.
- ~508: layer and style references. Low priority, may drop.
- ~709 and ~715: skip output-shape updates when unchanged, and send events. `sendEvents` / `_sendEvents` is unused in both `executeOrderedUpdate` methods, so events are never sent.

### Type errors in model.ts

| Line | Error | Runtime risk | Verdict |
|---|---|---|---|
| 74 | `PRINTED_PAGE_SIZES: Record<PrintedPageSize, ...>` has no `'custom'` entry | None. Both callers branch on `'custom'` first (`pattern-piece-layout.ts` ~393-395, `assembly-instructions-pdf.ts` ~19-21) | Real type error; fix |
| 514-515 | `init!.referencePointLabelOffset.x` possibly undefined | None. The `Number.isFinite` guard already ensures the value exists | Real type error; fix (low risk) |
| 679 | `input.value` possibly null/undefined; `.label` read inside a `find` callback | None. Callback is synchronous, but TS drops `instanceof` narrowing for property reads inside callbacks | Real type error; fix |

Type errors outside model.ts (`shapes.ts` ~599, `ui-components.tsx`, `tool-creation.ts`, `pattern-pieces-page.tsx`, `vite.config.ts`) are out of scope.

## Implementation Phases

### 1. Type errors (no behaviour change)

- `PRINTED_PAGE_SIZES` typed as `Record<Exclude<PrintedPageSize, 'custom'>, ...>`.
- Lines ~514-515: read the offset through a local variable with optional chaining, so no `!` is needed.
- Line ~679: copy `input.value` into a local `const` after the `instanceof` check; use it in the `find` callback.
- Verify with `npx tsc --noEmit -p .`: no model.ts errors; total count must not rise.

### 2. Expression dependency contract

- Choose Option A or B (see Open Decisions).
  - Option A: remove the TODO and add a one-line comment that `executeOrderedUpdate` refreshes dependencies. Fix the rename path so dependants update.
  - Option B: `DesignParameterElement.setExpressionString` refreshes the graph itself (same dependency logic as `executeOrderedUpdate`, without evaluation).
- Tests in `model.test.ts`: set an expression referencing another parameter and assert graph edges; rename a referenced parameter and assert dependants update.

### 3. Dead stubs and `getBoundingBox`

- Grep `src` for callers of `getBoundingBox`, `getCenterPoint`, `getDrawnComponents`.
- Remove `getCenterPoint` and `getDrawnComponents` if no callers.
- `getBoundingBox`: implement from drawn shapes (reuse existing bounding-box helpers) if used; otherwise remove.
- Unit test for any implemented method.

### 4. Events and change detection (~709, ~715)

- Decide whether `sendEvents` emits through `designServices.emitter`; check `DesignServicesEvents` and existing listeners.
- Skip the output-shape update only when the shape truly did not change (compare serialised shape, not identity).
- Tests: events fire when `sendEvents` is true, not when false.

### 5. Remaining TODOs

- ~371: implement pre-parse only if the tool execution path needs it; otherwise remove the TODO with a short reason.
- ~385: reproduce first; fix only if it fails.
- ~508: remove if no feature depends on it.
- Remove each TODO once its work is done (per `AGENTS.md`).

### 6. Verification

- `npm test` (baseline 199 passing, 12 files).
- `npx tsc --noEmit -p .`: no model.ts errors; total must not exceed baseline of 20945 error lines.
- `npm run build` where practical.

## Open Decisions

1. Expression dependencies: Option A (document + fix rename path) or Option B (refresh graph inside `setExpressionString`)? Recommend B for robustness.
2. `getBoundingBox`: implement, or remove if unused?
3. Events: should `sendEvents` now emit events, or should the flag be removed?
