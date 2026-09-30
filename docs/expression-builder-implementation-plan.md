# Scoped Expression Functions and Builder

## Goal

Extend expression evaluation with registerable, namespaced functions and a modal builder that shares the engine's exact scope rules. Keep the current `$parameter` syntax, expose only explicitly supported numeric outputs from prior eligible design elements, and defer arbitrary design-element properties and starter helper functions.

## Implementation Steps

1. Add a typed expression-function registry in a separate model module, following the tool-library pattern. Support registering namespaced functions with display metadata and callable implementations; reject invalid or duplicate paths. Keep the default registry empty. Pass functions into mathjs through explicit evaluation-scope objects; do not use global `math.import()`.
2. Centralize expression scope construction and discovery in `PatternEngine` and design services. Add a UI-facing API for the scope and insertable-item descriptors for a target element. Preserve existing ordering and same-board rules for parameters, and include registered functions in evaluation and in-scope reports.
3. Add explicit, extensible numeric-output providers for drawn elements. Initially expose only reference-point `x` and `y` using `elements["id"].x` and `.y`; do not expose arbitrary model fields, shapes, or other design-element properties. Ensure references to these outputs create dependencies on the source design element. Keep output enumeration behind a provider/API so more output kinds can be added later without changing the builder.
4. Correct or update expression symbol and dependency extraction for parameter references, namespaced output references, and namespaced function calls. Namespace roots and functions must not be mistaken for design-element dependencies; references to element outputs must map to their source element. Preserve update ordering and route unavailable or out-of-scope references through the existing expression error path.
5. Build an expression-builder modal reusing `ModalDialog`. It receives the target element's scope and insertable descriptors from the engine; lists parameters, eligible element numeric outputs, and in-scope registered functions; supports search, insertion at the textarea selection, and live preview using the same mathjs scope as normal evaluation. Preview must not mutate the design.
6. Add a compact "Build expression" affordance below each eligible numeric/expression input in `PropertyInspector`. Save sends the draft string through the existing parameter-change and commit callbacks so normal dependency updates run; Cancel closes without applying the draft. Keep the expression editor out of non-numeric and otherwise ineligible fields.

## Relevant Files

- `src/model/value-expression.ts` - mathjs evaluation, scope merge, expression parsing, and dependency/symbol extraction.
- `src/model/model.ts` - `ScopeResolver`, `DesignServicesContainer.getValuesInScopeForElementId`, `DrawingTool` scope APIs, and `DrawnDesignElement` output/reference-point access; add an explicit output-provider extension point here or alongside the new registry.
- `src/model/engine.ts` - `PatternEngine`, `ValueExpressionContext`, `getValueExpressionContextForElementId`, engine registration, and the public scope/discovery API.
- `src/model/expression-functions.ts` - proposed isolated typed function registry and namespace-scope construction, parallel to `src/model/tools.ts`.
- `src/ui/ui-components.tsx` - `PropertyInspector`, numeric expression field, `ModalDialog`, and affordance integration.
- `src/ui/expression-builder-modal.tsx` - proposed builder modal content, search, insertion, preview, and save/cancel draft lifecycle; reuse `ModalDialog` from `src/ui/ui-components.tsx`.
- `src/index.tsx` - existing `handleParameterChange` and `handleParameterCommit` path passed to `PropertyInspector`.
- `src/style.scss` - concise builder layout, list/search/preview states, and affordance styling consistent with the existing UI.
- `src/model/value-expression.test.ts`, `src/model/model.test.ts`, `src/model/engine.test.ts` - focused scope, dependency, registration, and evaluation coverage.

## Verification

1. Add a focused mathjs test proving namespaced functions evaluate from an explicit scope object and are not added to the global math instance; test namespace composition and duplicate/invalid registration behavior.
2. Test engine scope/discovery for earlier same-board design parameters, eligible reference-point `x`/`y` outputs, and registered functions; verify later, other-board, arbitrary-property, and unsupported-shape outputs are omitted.
3. Test expression dependency extraction and recomputation when a referenced parameter or element `x`/`y` output changes; verify namespace/function symbols do not create false dependencies.
4. Verify builder behavior: search each item group, insert at cursor/selection, update preview for valid and invalid expressions, Save commits the exact draft through the existing update flow, and Cancel leaves the model unchanged.
5. Run `npm test` and `npm run build`; manually check the property inspector and modal for the save/cancel and cursor-insertion workflow.

## Decisions and Boundaries

- Mathjs supports namespaced function values in explicit scope objects; do not reject the feature and do not mutate its global function namespace.
- Retain `$parameter` syntax. Use `elements["<id>"].x` and `.y` for the initial explicitly supported element outputs, and a dedicated root namespace (recommended `cad`) with nested registered function namespaces for custom functions.
- No built-in or starter helper functions are added in this task; implement registration and in-scope discovery so they can be added later.
- Do not expose arbitrary properties of design elements. Only the defined numeric-output API is visible initially.
- Scope must be consistent between normal evaluation, in-scope reporting, and preview. Preserve existing scope, ordering, and board-visibility rules.
- Save commits via existing property-inspector callbacks; Cancel must not write to the selected element.