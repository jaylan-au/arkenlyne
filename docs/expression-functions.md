# Custom Expression Functions

These functions are registered by Pattern CAD and are called through the `cad` namespace. The reference is generated from the function definitions in `src/model/standard-expression-functions.ts`.

Use an expression prefix when entering one in a regular numeric field, for example `=cad.bendAllowance(90, 3, 2)`. In the Expression Builder, enter the expression without the leading `=`; saving adds the prefix.

[Expressions guide](/expressions) · [Expression Builder guide](/expression-builder)

## Radians to Degrees

**Expression name:** `cad.radToDeg`<br>
**Signature:** `cad.radToDeg(radians)`

Converts an angle in radians to degrees.

### Parameters

| Parameter | Type | Optional | Default | Description |
| --- | --- | --- | --- | --- |
| `radians` | number | No | None | Angle in radians. |

### Examples

- `cad.radToDeg(math.pi)`: Converts pi radians to 180 degrees.

## Degrees to Radians

**Expression name:** `cad.degToRad`<br>
**Signature:** `cad.degToRad(degrees)`

Converts an angle in degrees to radians.

### Parameters

| Parameter | Type | Optional | Default | Description |
| --- | --- | --- | --- | --- |
| `degrees` | number | No | None | Angle in degrees. |

### Examples

- `cad.degToRad(180)`: Converts 180 degrees to pi radians.

## Arc Length from Angle and Radius

**Expression name:** `cad.arc.arcLengthFromAngleDAndRadius`<br>
**Signature:** `cad.arc.arcLengthFromAngleDAndRadius(sweepAngleDegrees, radius)`

Calculates arc length from a sweep angle in degrees and a radius.

### Parameters

| Parameter | Type | Optional | Default | Description |
| --- | --- | --- | --- | --- |
| `sweepAngleDegrees` | number | No | None | Non-negative arc sweep angle in degrees. |
| `radius` | number | No | None | Positive arc radius; the returned arc length uses the same units. |

### Examples

- `cad.arc.arcLengthFromAngleDAndRadius(90, 2)`: Calculates a quarter-circle arc length with radius 2.

## Arc Angle from Length and Radius

**Expression name:** `cad.arc.arcAngleDFromLengthAndRadius`<br>
**Signature:** `cad.arc.arcAngleDFromLengthAndRadius(arcLength, radius)`

Calculates the required arc sweep angle in degrees from an arc length and radius.

### Parameters

| Parameter | Type | Optional | Default | Description |
| --- | --- | --- | --- | --- |
| `arcLength` | number | No | None | Non-negative arc length, using the same units as the radius. |
| `radius` | number | No | None | Positive arc radius. |

### Examples

- `cad.arc.arcAngleDFromLengthAndRadius(math.pi, 2)`: Calculates a 90-degree sweep for arc length pi and radius 2.

## Arc Sagitta from Length and Radius

**Expression name:** `cad.arc.arcSagittaFromLengthAndRadius`<br>
**Signature:** `cad.arc.arcSagittaFromLengthAndRadius(arcLength, radius)`

Calculates the height of an arc above its chord from the arc length and radius.

### Parameters

| Parameter | Type | Optional | Default | Description |
| --- | --- | --- | --- | --- |
| `arcLength` | number | No | None | Non-negative arc length, using the same units as the radius. |
| `radius` | number | No | None | Positive arc radius; the returned sagitta uses the same units. |

### Examples

- `cad.arc.arcSagittaFromLengthAndRadius(math.pi, 2)`: Calculates the sagitta of a 90-degree arc with radius 2.

## Chord Length from Radius and Central Angle (degrees)

**Expression name:** `cad.arc.chordLengthFromRadiusAndCentralAngleD`<br>
**Signature:** `cad.arc.chordLengthFromRadiusAndCentralAngleD(radius, centralAngleDegrees)`

Calculates the chord length from a radius and a central angle in degrees.

### Parameters

| Parameter | Type | Optional | Default | Description |
| --- | --- | --- | --- | --- |
| `radius` | number | No | None | Positive arc radius; the returned chord length uses the same units. |
| `centralAngleDegrees` | number | No | None | Non-negative central angle in degrees. |

### Examples

- `cad.arc.chordLengthFromRadiusAndCentralAngleD(2, 90)`: Calculates the chord length for a 90-degree central angle and radius 2.

## Chord Length from Radius and Arc Length

**Expression name:** `cad.arc.chordLengthFromRadiusAndArcLength`<br>
**Signature:** `cad.arc.chordLengthFromRadiusAndArcLength(radius, arcLength)`

Calculates the chord length from an arc radius and arc length.

### Parameters

| Parameter | Type | Optional | Default | Description |
| --- | --- | --- | --- | --- |
| `radius` | number | No | None | Positive arc radius; the returned chord length uses the same units. |
| `arcLength` | number | No | None | Non-negative arc length, using the same units as the radius. |

### Examples

- `cad.arc.chordLengthFromRadiusAndArcLength(2, math.pi)`: Calculates the chord length for arc length pi and radius 2.

## Arc Radius from Chord Length and Height

**Expression name:** `cad.arc.radiusFromChordLengthAndHeight`<br>
**Signature:** `cad.arc.radiusFromChordLengthAndHeight(chordLength, signedHeight)`

Calculates the radius of an arc from its chord length and signed height.

### Parameters

| Parameter | Type | Optional | Default | Description |
| --- | --- | --- | --- | --- |
| `chordLength` | number | No | None | Positive chord length. |
| `signedHeight` | number | No | None | Non-zero signed distance from the chord midpoint to the arc; the sign selects the side of the chord. |

### Examples

- `cad.arc.radiusFromChordLengthAndHeight(2, 2)`: Calculates a radius of 1.25 for a major arc.

## Arc Angle from Chord Length and Height (degrees)

**Expression name:** `cad.arc.arcAngleDFromChordLengthAndHeight`<br>
**Signature:** `cad.arc.arcAngleDFromChordLengthAndHeight(chordLength, signedHeight)`

Calculates the arc angle in degrees from a chord length and signed height. The height magnitude determines the minor or major arc.

### Parameters

| Parameter | Type | Optional | Default | Description |
| --- | --- | --- | --- | --- |
| `chordLength` | number | No | None | Positive chord length. |
| `signedHeight` | number | No | None | Non-zero signed distance from the chord midpoint to the arc; the sign selects the side of the chord. |

### Examples

- `cad.arc.arcAngleDFromChordLengthAndHeight(2, 2)`: Calculates an arc angle greater than 180 degrees.

## Arc Length from Chord Length and Height

**Expression name:** `cad.arc.arcLengthFromChordLengthAndHeight`<br>
**Signature:** `cad.arc.arcLengthFromChordLengthAndHeight(chordLength, signedHeight)`

Calculates arc length from a chord length and signed height. The height magnitude determines the minor or major arc.

### Parameters

| Parameter | Type | Optional | Default | Description |
| --- | --- | --- | --- | --- |
| `chordLength` | number | No | None | Positive chord length; the returned arc length uses the same units. |
| `signedHeight` | number | No | None | Non-zero signed distance from the chord midpoint to the arc, using the same units as the chord. |

### Examples

- `cad.arc.arcLengthFromChordLengthAndHeight(2, 2)`: Calculates the length along the major arc.

## Minor Arc Angle from Chord Length and Radius (degrees)

**Expression name:** `cad.arc.arcAngleDFromChordLengthAndRadius`<br>
**Signature:** `cad.arc.arcAngleDFromChordLengthAndRadius(chordLength, radius)`

Calculates the minor arc angle in degrees from a chord length and radius.

### Parameters

| Parameter | Type | Optional | Default | Description |
| --- | --- | --- | --- | --- |
| `chordLength` | number | No | None | Positive chord length; it must not exceed the diameter. |
| `radius` | number | No | None | Positive arc radius. |

### Examples

- `cad.arc.arcAngleDFromChordLengthAndRadius(2, 1.25)`: Calculates the minor arc angle for a chord of length 2 and radius 1.25.

## Arc Radius from Tangent Angle and Point Delta

**Expression name:** `cad.arc.arcRadiusFromTangentAngleDAndDeltaXY`<br>
**Signature:** `cad.arc.arcRadiusFromTangentAngleDAndDeltaXY(tangentAngleDegrees, deltaX, deltaY)`

Calculates the positive arc radius from the tangent direction at the start and the end point delta.

### Parameters

| Parameter | Type | Optional | Default | Description |
| --- | --- | --- | --- | --- |
| `tangentAngleDegrees` | number | No | None | Finite tangent direction angle in degrees, measured from the positive X axis. |
| `deltaX` | number | No | None | Horizontal displacement from the arc start to the end point. |
| `deltaY` | number | No | None | Vertical displacement from the arc start to the end point. |

### Examples

- `cad.arc.arcRadiusFromTangentAngleDAndDeltaXY(0, 20, 5)`: Calculates a radius of 42.5.

## Arc Angle from Tangent and Point Delta (degrees)

**Expression name:** `cad.arc.arcAngleDFromTangentAngleDAndDeltaXY`<br>
**Signature:** `cad.arc.arcAngleDFromTangentAngleDAndDeltaXY(tangentAngleDegrees, deltaX, deltaY)`

Calculates the signed arc angle in degrees from the start tangent direction to the end point. Positive angles turn counterclockwise; negative angles turn clockwise.

### Parameters

| Parameter | Type | Optional | Default | Description |
| --- | --- | --- | --- | --- |
| `tangentAngleDegrees` | number | No | None | Finite tangent direction angle in degrees, measured from the positive X axis. |
| `deltaX` | number | No | None | Horizontal displacement from the arc start to the end point. |
| `deltaY` | number | No | None | Vertical displacement from the arc start to the end point. |

### Examples

- `cad.arc.arcAngleDFromTangentAngleDAndDeltaXY(0, 20, 5)`: Calculates a counterclockwise arc angle of about 28.07 degrees.

## Triangle Corner Angle SSS (degrees)

**Expression name:** `cad.triangleCornerAngleSSSD`<br>
**Signature:** `cad.triangleCornerAngleSSSD(sideA, sideB, sideC)`

Calculates the corner angle in degrees opposite sideC from the three side lengths using the side-side-side method.

### Parameters

| Parameter | Type | Optional | Default | Description |
| --- | --- | --- | --- | --- |
| `sideA` | number | No | None | Positive triangle side adjacent to the corner angle. |
| `sideB` | number | No | None | Positive triangle side adjacent to the corner angle. |
| `sideC` | number | No | None | Positive triangle side opposite the corner angle. |

### Examples

- `cad.triangleCornerAngleSSSD(3, 4, 5)`: Calculates the 90-degree angle opposite the side of length 5.

## Triangle Side Length SAS (degrees)

**Expression name:** `cad.triangleSideLengthSASD`<br>
**Signature:** `cad.triangleSideLengthSASD(sideA, includedAngleDegrees, sideB)`

Calculates the side opposite the included angle in degrees using the side-angle-side method.

### Parameters

| Parameter | Type | Optional | Default | Description |
| --- | --- | --- | --- | --- |
| `sideA` | number | No | None | Positive triangle side adjacent to the included angle. |
| `includedAngleDegrees` | number | No | None | Included angle in degrees; greater than 0 and less than 180. |
| `sideB` | number | No | None | Positive triangle side adjacent to the included angle. |

### Examples

- `cad.triangleSideLengthSASD(3, 90, 4)`: Calculates the side opposite the 90-degree included angle as 5.

## Bend Allowance

**Expression name:** `cad.bendAllowance`<br>
**Signature:** `cad.bendAllowance(angleDegrees, insideRadius, materialThickness, [kFactor])`

Calculates bend allowance using a 0.5 leather K-factor by default.

### Parameters

| Parameter | Type | Optional | Default | Description |
| --- | --- | --- | --- | --- |
| `angleDegrees` | number | No | None | Bend angle in degrees; greater than 0 and at most 180. |
| `insideRadius` | number | No | None | Inside bend radius in millimeters; must be non-negative. |
| `materialThickness` | number | No | None | Material thickness in millimeters; must be positive. |
| `kFactor` | number | Yes | `0.5` | Material neutral-axis factor from 0 to 1. Omit it to use the default. |

### Examples

- `cad.bendAllowance(90, 3, 2)`: Uses the default K-factor of 0.5.
- `cad.bendAllowance(90, 3, 2, 0.4)`: Uses an explicit K-factor of 0.4.

## Related references

- [Expressions guide](/expressions)
- [Expression Builder guide](/expression-builder)
- [Math.js function reference](https://mathjs.org/docs/reference/functions.html) lists built-in functions available under the `math.` namespace. The lowercase constant `pi` is also available without a namespace; Math.js built-ins are not included in this custom-function list or the builder suggestions.
