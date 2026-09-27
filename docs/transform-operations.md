# Transform Operations

Translate, rotate, and reflect use a shared geometry contract, while the design model stores each operation as an associative element. This keeps transformed output editable and recomputable instead of baking a one-time copy into the drawing.

## Execution flow

1. The palette-facing `ToolTranslateCopy`, `ToolRotateCopy`, and `ToolReflectCopy` define the operation's inputs and user-facing metadata. Their `execute()` methods intentionally do not create a single shape: the engine handles a selection of sources and creates one output element per source.
2. `PatternEngine.createTransformedCopies()` validates that sources and reference elements are in the current board's scope. Translation stores `DeltaX` and `DeltaY`; rotation stores `Angle` plus one center reference; reflection stores two references that define its axis. Reflection references must be distinct.
3. The engine creates one `TransformOperationElement` for the whole operation. It records the operation tool id, source elements, numeric parameters, and reference elements, then creates an internal `ToolTranslatedCopy` element for each source. Each copy points to both its source and the shared operation.
4. When an input changes, the dependency graph schedules the operation and copy elements for recomputation. `ToolTranslatedCopy.execute()` reads the operation record, builds a `Transform2D`, transforms the source shape and reference point, and carries over the source style. Saving retains operation and reference ids so the relationships can be restored.

The name `ToolTranslatedCopy` is historical: it is the internal executor for all three operation ids (`TTRANSLATE`, `TROTATE`, and `TREFLECT`), not only translation. The palette-facing tools are definitions for the operation inputs; calling their `execute()` directly is not the execution path.

## Geometry contract

`Transform2D` stores an affine matrix in the form

```text
x' = a*x + c*y + e
y' = b*x + d*y + f
```

Points include translation; vectors use only the linear portion. Translation uses an identity linear part, rotation accepts degrees and rotates around a supplied center, and reflection mirrors across the infinite line through two points. Matrix composition with `first.then(next)` applies `first` and then `next`. Positive rotation follows the usual mathematical coordinate convention; because rendered SVG coordinates increase downward on Y, it appears clockwise on screen.

Shape transforms are value-producing: `Shape2D.transformed()` returns a new shape and leaves the source untouched. Implementations currently accept only rigid transforms, whose linear part is orthogonal with determinant `+1` or `-1`. This supports translation, rotation, and reflection while preserving lengths and circles; scale and shear are rejected.

Each shape preserves its own geometry under that contract:

- Lines transform both endpoints; circles transform the center and keep the radius.
- Arcs transform the center and endpoints, derive new endpoint angles, and reverse sweep direction when the determinant is negative. Without that reversal a reflected arc would trace the wrong side between the same endpoints.
- Text transforms its position and baseline orientation, toggling its mirrored state for a reflection.
- Groups transform every child, and reference points also transform their construction shapes. New shape types must preserve this recursive behavior where they contain other shapes.

## Extension implications

- A new transform operation needs an input-defining tool and registration, engine validation/dispatch support, and a branch in the internal copy executor that builds the correct `Transform2D`. Keep operation parameters and reference-element parameter ids in the persisted operation record so edits and load/save round trips continue to work.
- New `Shape2D` subclasses must implement `transformed()` and preserve their defining metadata under all supported rigid transforms. Test points, endpoints, orientation, reflection handedness, nested shapes, and source immutability as appropriate.
- Adding scale, shear, or other non-rigid transforms is not just a matrix change: circles can become ellipses, arcs may need a different representation, text metrics/orientation need a policy, and bounding boxes and SVG output must agree. Revisit the rigid-transform guard and shape model together.
- Transform ordering is observable. When combining operations, use the documented `then()` direction and add an order-sensitive test; do not assume matrix multiplication reads left-to-right.
- Keep associative dependencies complete. The operation depends on every source and reference element, and each output depends on its source and operation. Omitting an edge can leave stale geometry after an edit or break update ordering after deserialization.

The focused behavior is covered by `src/model/shapes.test.ts` for geometric semantics and `src/model/engine.test.ts` for associative updates, reference dependencies, and persistence.