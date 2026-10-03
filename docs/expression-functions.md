# Custom Expression Functions

These functions are registered by Pattern CAD and are called through the `cad` namespace. The reference is generated from the function definitions in `src/model/standard-expression-functions.ts`.

Use an expression prefix when entering one in a regular numeric field, for example `=cad.bendAllowance(90, 3, 2)`. In the Expression Builder, enter the expression without the leading `=`; saving adds the prefix.

[Expressions guide](/expressions) · [Expression Builder guide](/expression-builder)

## Bend Allowance

**Expression name:** `cad.bendAllowance`  
**Signature:** `cad.bendAllowance(angleDegrees, insideRadius, [kFactor,] materialThickness)`

Calculates bend allowance using a 0.5 leather K-factor by default.

### Parameters

| Parameter | Type | Optional | Default | Description |
| --- | --- | --- | --- | --- |
| `angleDegrees` | number | No | None | Bend angle in degrees; greater than 0 and at most 180. |
| `insideRadius` | number | No | None | Inside bend radius in millimeters; must be non-negative. |
| `kFactor` | number | Yes | `0.5` | Material neutral-axis factor from 0 to 1. Omit it to use the default; when supplied, place it before materialThickness. |
| `materialThickness` | number | No | None | Material thickness in millimeters; must be positive. |

### Examples

- `cad.bendAllowance(90, 3, 2)`: Uses the default K-factor of 0.5.
- `cad.bendAllowance(90, 3, 0.4, 2)`: Uses an explicit K-factor of 0.4.

## Related references

- [Expressions guide](/expressions)
- [Expression Builder guide](/expression-builder)
- [Math.js function reference](https://mathjs.org/docs/reference/functions.html) lists built-in functions evaluated by the app. These are not included in this custom-function list or the builder suggestions.
