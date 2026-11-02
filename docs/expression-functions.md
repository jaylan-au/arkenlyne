# Custom Expression Functions

These functions are registered by Pattern CAD and are called through the `cad` namespace. The reference is generated from the function definitions in `src/model/standard-expression-functions.ts`.

Use an expression prefix when entering one in a regular numeric field, for example `=cad.bendAllowance(90, 3, 2)`. In the Expression Builder, enter the expression without the leading `=`; saving adds the prefix.

[Expressions guide](/expressions) · [Expression Builder guide](/expression-builder)

## Radians to Degrees

**Expression name:** `cad.radToDeg`  
**Signature:** `cad.radToDeg(radians)`

Converts an angle in radians to degrees.

### Parameters

| Parameter | Type | Optional | Default | Description |
| --- | --- | --- | --- | --- |
| `radians` | number | No | None | Angle in radians. |

### Examples

- `cad.radToDeg(PI)`: Converts pi radians to 180 degrees.

## Degrees to Radians

**Expression name:** `cad.degToRad`  
**Signature:** `cad.degToRad(degrees)`

Converts an angle in degrees to radians.

### Parameters

| Parameter | Type | Optional | Default | Description |
| --- | --- | --- | --- | --- |
| `degrees` | number | No | None | Angle in degrees. |

### Examples

- `cad.degToRad(180)`: Converts 180 degrees to pi radians.

## Arc Length from Angle and Radius

**Expression name:** `cad.arcLengthFromAngleDAndRadius`  
**Signature:** `cad.arcLengthFromAngleDAndRadius(sweepAngleDegrees, radius)`

Calculates arc length from a sweep angle in degrees and a radius.

### Parameters

| Parameter | Type | Optional | Default | Description |
| --- | --- | --- | --- | --- |
| `sweepAngleDegrees` | number | No | None | Non-negative arc sweep angle in degrees. |
| `radius` | number | No | None | Positive arc radius; the returned arc length uses the same units. |

### Examples

- `cad.arcLengthFromAngleDAndRadius(90, 2)`: Calculates a quarter-circle arc length with radius 2.

## Arc Angle from Length and Radius

**Expression name:** `cad.arcAngleDFromLengthAndRadius`  
**Signature:** `cad.arcAngleDFromLengthAndRadius(arcLength, radius)`

Calculates the required arc sweep angle in degrees from an arc length and radius.

### Parameters

| Parameter | Type | Optional | Default | Description |
| --- | --- | --- | --- | --- |
| `arcLength` | number | No | None | Non-negative arc length, using the same units as the radius. |
| `radius` | number | No | None | Positive arc radius. |

### Examples

- `cad.arcAngleDFromLengthAndRadius(PI, 2)`: Calculates a 90-degree sweep for arc length pi and radius 2.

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
