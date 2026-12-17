import type { ExpressionFunctionDefinition } from './expression-functions';
import { ExpressionFunctionRegistry } from './expression-functions';

export const DEFAULT_LEATHER_K_FACTOR = 0.5;
const TANGENT_OFFSET_RELATIVE_TOLERANCE = 1e-9;

function getArcPropertiesFromChordLengthAndHeight(chordLength: number, signedHeight: number) {
    if (!Number.isFinite(chordLength) || chordLength <= 0) {
        throw new Error('Chord length must be a finite, positive number.');
    }
    if (!Number.isFinite(signedHeight) || signedHeight === 0) {
        throw new Error('Signed arc height must be finite and non-zero.');
    }

    const heightMagnitude = Math.abs(signedHeight);
    const scale = Math.max(chordLength, heightMagnitude);
    const normalizedChordLength = chordLength / scale;
    const normalizedHeight = heightMagnitude / scale;
    const radius = scale * (
        normalizedChordLength ** 2 + 4 * normalizedHeight ** 2
    ) / (8 * normalizedHeight);
    const angleRadians = 4 * Math.atan2(2 * normalizedHeight, normalizedChordLength);

    if (!Number.isFinite(radius)) {
        throw new Error('Arc radius must be finite for the given chord length and height.');
    }

    return { radius, angleRadians };
}

function getArcPropertiesFromTangentAndDelta(
    tangentAngleDegrees: number,
    deltaX: number,
    deltaY: number
) {
    if (!Number.isFinite(tangentAngleDegrees)) {
        throw new Error('Tangent angle must be a finite number of degrees.');
    }
    if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY)) {
        throw new Error('Point deltas must be finite numbers.');
    }

    const scale = Math.max(Math.abs(deltaX), Math.abs(deltaY));
    if (scale === 0) {
        throw new Error('The delta point must differ from the arc start point.');
    }

    const normalizedX = deltaX / scale;
    const normalizedY = deltaY / scale;
    const deltaLength = Math.hypot(normalizedX, normalizedY);
    const angleRadians = (tangentAngleDegrees % 360) * Math.PI / 180;
    const tangentOffset = normalizedX * Math.cos(angleRadians) + normalizedY * Math.sin(angleRadians);
    const normalOffset = -normalizedX * Math.sin(angleRadians) + normalizedY * Math.cos(angleRadians);

    if (Math.abs(normalOffset) <= TANGENT_OFFSET_RELATIVE_TOLERANCE * deltaLength) {
        throw new Error('The delta point is on or too close to the tangent line to define a finite arc.');
    }

    const radiusFactor = deltaLength ** 2 / (2 * Math.abs(normalOffset));
    const radius = scale * radiusFactor;
    const arcAngleDegrees = 2 * Math.atan2(normalOffset, tangentOffset) * 180 / Math.PI;
    if (!Number.isFinite(radius) || radius <= 0) {
        throw new Error('The arc radius must be finite for the given tangent and point.');
    }
    if (!Number.isFinite(arcAngleDegrees)) {
        throw new Error('The arc angle must be finite for the given tangent and point.');
    }

    return { radius, arcAngleDegrees };
}

export const STANDARD_EXPRESSION_FUNCTIONS: ExpressionFunctionDefinition[] = [
    {
        path: 'radToDeg',
        displayName: 'Radians to Degrees',
        description: 'Converts an angle in radians to degrees.',
        signature: 'radToDeg(radians)',
        parameters: [
            { name: 'radians', type: 'number', description: 'Angle in radians.' }
        ],
        examples: [
            { expression: 'cad.radToDeg(math.pi)', description: 'Converts pi radians to 180 degrees.' }
        ],
        implementation: (radians: number) => radians * 180 / Math.PI
    },
    {
        path: 'degToRad',
        displayName: 'Degrees to Radians',
        description: 'Converts an angle in degrees to radians.',
        signature: 'degToRad(degrees)',
        parameters: [
            { name: 'degrees', type: 'number', description: 'Angle in degrees.' }
        ],
        examples: [
            { expression: 'cad.degToRad(180)', description: 'Converts 180 degrees to pi radians.' }
        ],
        implementation: (degrees: number) => degrees * Math.PI / 180
    },
    {
        path: 'arc.arcLengthFromAngleDAndRadius',
        displayName: 'Arc Length from Angle and Radius',
        description: 'Calculates arc length from a sweep angle in degrees and a radius.',
        signature: 'arcLengthFromAngleDAndRadius(sweepAngleDegrees, radius)',
        parameters: [
            { name: 'sweepAngleDegrees', type: 'number', description: 'Non-negative arc sweep angle in degrees.' },
            { name: 'radius', type: 'number', description: 'Positive arc radius; the returned arc length uses the same units.' }
        ],
        examples: [
            { expression: 'cad.arc.arcLengthFromAngleDAndRadius(90, 2)', description: 'Calculates a quarter-circle arc length with radius 2.' }
        ],
        implementation: (sweepAngleDegrees: number, radius: number) => {
            if (!Number.isFinite(sweepAngleDegrees) || sweepAngleDegrees < 0) {
                throw new Error('Arc sweep angle must be a finite, non-negative number of degrees.');
            }
            if (!Number.isFinite(radius) || radius <= 0) {
                throw new Error('Arc radius must be a finite, positive number.');
            }

            return sweepAngleDegrees * Math.PI / 180 * radius;
        }
    },
    {
        path: 'arc.arcAngleDFromLengthAndRadius',
        displayName: 'Arc Angle from Length and Radius',
        description: 'Calculates the required arc sweep angle in degrees from an arc length and radius.',
        signature: 'arcAngleDFromLengthAndRadius(arcLength, radius)',
        parameters: [
            { name: 'arcLength', type: 'number', description: 'Non-negative arc length, using the same units as the radius.' },
            { name: 'radius', type: 'number', description: 'Positive arc radius.' }
        ],
        examples: [
            { expression: 'cad.arc.arcAngleDFromLengthAndRadius(math.pi, 2)', description: 'Calculates a 90-degree sweep for arc length pi and radius 2.' }
        ],
        implementation: (arcLength: number, radius: number) => {
            if (!Number.isFinite(arcLength) || arcLength < 0) {
                throw new Error('Arc length must be a finite, non-negative number.');
            }
            if (!Number.isFinite(radius) || radius <= 0) {
                throw new Error('Arc radius must be a finite, positive number.');
            }

            return arcLength / radius * 180 / Math.PI;
        }
    },
    {
        path: 'arc.arcSagittaFromLengthAndRadius',
        displayName: 'Arc Sagitta from Length and Radius',
        description: 'Calculates the height of an arc above its chord from the arc length and radius.',
        signature: 'arcSagittaFromLengthAndRadius(arcLength, radius)',
        parameters: [
            { name: 'arcLength', type: 'number', description: 'Non-negative arc length, using the same units as the radius.' },
            { name: 'radius', type: 'number', description: 'Positive arc radius; the returned sagitta uses the same units.' }
        ],
        examples: [
            { expression: 'cad.arc.arcSagittaFromLengthAndRadius(math.pi, 2)', description: 'Calculates the sagitta of a 90-degree arc with radius 2.' }
        ],
        implementation: (arcLength: number, radius: number) => {
            if (!Number.isFinite(arcLength) || arcLength < 0) {
                throw new Error('Arc length must be a finite, non-negative number.');
            }
            if (!Number.isFinite(radius) || radius <= 0) {
                throw new Error('Arc radius must be a finite, positive number.');
            }

            const halfSweep = arcLength / radius / 2;
            return 2 * radius * Math.sin(halfSweep / 2) ** 2;
        }
    },
    {
        path: 'arc.chordLengthFromRadiusAndCentralAngleD',
        displayName: 'Chord Length from Radius and Central Angle (degrees)',
        description: 'Calculates the chord length from a radius and a central angle in degrees.',
        signature: 'chordLengthFromRadiusAndCentralAngleD(radius, centralAngleDegrees)',
        parameters: [
            { name: 'radius', type: 'number', description: 'Positive arc radius; the returned chord length uses the same units.' },
            { name: 'centralAngleDegrees', type: 'number', description: 'Non-negative central angle in degrees.' }
        ],
        examples: [
            { expression: 'cad.arc.chordLengthFromRadiusAndCentralAngleD(2, 90)', description: 'Calculates the chord length for a 90-degree central angle and radius 2.' }
        ],
        implementation: (radius: number, centralAngleDegrees: number) => {
            if (!Number.isFinite(radius) || radius <= 0) {
                throw new Error('Arc radius must be a finite, positive number.');
            }
            if (!Number.isFinite(centralAngleDegrees) || centralAngleDegrees < 0) {
                throw new Error('Central angle must be a finite, non-negative number of degrees.');
            }

            return 2 * radius * Math.abs(Math.sin(centralAngleDegrees * Math.PI / 360));
        }
    },
    {
        path: 'arc.chordLengthFromRadiusAndArcLength',
        displayName: 'Chord Length from Radius and Arc Length',
        description: 'Calculates the chord length from an arc radius and arc length.',
        signature: 'chordLengthFromRadiusAndArcLength(radius, arcLength)',
        parameters: [
            { name: 'radius', type: 'number', description: 'Positive arc radius; the returned chord length uses the same units.' },
            { name: 'arcLength', type: 'number', description: 'Non-negative arc length, using the same units as the radius.' }
        ],
        examples: [
            { expression: 'cad.arc.chordLengthFromRadiusAndArcLength(2, math.pi)', description: 'Calculates the chord length for arc length pi and radius 2.' }
        ],
        implementation: (radius: number, arcLength: number) => {
            if (!Number.isFinite(radius) || radius <= 0) {
                throw new Error('Arc radius must be a finite, positive number.');
            }
            if (!Number.isFinite(arcLength) || arcLength < 0) {
                throw new Error('Arc length must be a finite, non-negative number.');
            }

            return 2 * radius * Math.abs(Math.sin(arcLength / radius / 2));
        }
    },
    {
        path: 'arc.radiusFromChordLengthAndHeight',
        displayName: 'Arc Radius from Chord Length and Height',
        description: 'Calculates the radius of an arc from its chord length and signed height.',
        signature: 'radiusFromChordLengthAndHeight(chordLength, signedHeight)',
        parameters: [
            { name: 'chordLength', type: 'number', description: 'Positive chord length.' },
            { name: 'signedHeight', type: 'number', description: 'Non-zero signed distance from the chord midpoint to the arc; the sign selects the side of the chord.' }
        ],
        examples: [
            { expression: 'cad.arc.radiusFromChordLengthAndHeight(2, 2)', description: 'Calculates a radius of 1.25 for a major arc.' }
        ],
        implementation: (chordLength: number, signedHeight: number) =>
            getArcPropertiesFromChordLengthAndHeight(chordLength, signedHeight).radius
    },
    {
        path: 'arc.arcAngleDFromChordLengthAndHeight',
        displayName: 'Arc Angle from Chord Length and Height (degrees)',
        description: 'Calculates the arc angle in degrees from a chord length and signed height. The height magnitude determines the minor or major arc.',
        signature: 'arcAngleDFromChordLengthAndHeight(chordLength, signedHeight)',
        parameters: [
            { name: 'chordLength', type: 'number', description: 'Positive chord length.' },
            { name: 'signedHeight', type: 'number', description: 'Non-zero signed distance from the chord midpoint to the arc; the sign selects the side of the chord.' }
        ],
        examples: [
            { expression: 'cad.arc.arcAngleDFromChordLengthAndHeight(2, 2)', description: 'Calculates an arc angle greater than 180 degrees.' }
        ],
        implementation: (chordLength: number, signedHeight: number) =>
            getArcPropertiesFromChordLengthAndHeight(chordLength, signedHeight).angleRadians * 180 / Math.PI
    },
    {
        path: 'arc.arcLengthFromChordLengthAndHeight',
        displayName: 'Arc Length from Chord Length and Height',
        description: 'Calculates arc length from a chord length and signed height. The height magnitude determines the minor or major arc.',
        signature: 'arcLengthFromChordLengthAndHeight(chordLength, signedHeight)',
        parameters: [
            { name: 'chordLength', type: 'number', description: 'Positive chord length; the returned arc length uses the same units.' },
            { name: 'signedHeight', type: 'number', description: 'Non-zero signed distance from the chord midpoint to the arc, using the same units as the chord.' }
        ],
        examples: [
            { expression: 'cad.arc.arcLengthFromChordLengthAndHeight(2, 2)', description: 'Calculates the length along the major arc.' }
        ],
        implementation: (chordLength: number, signedHeight: number) => {
            const { radius, angleRadians } = getArcPropertiesFromChordLengthAndHeight(chordLength, signedHeight);
            const arcLength = radius * angleRadians;
            if (!Number.isFinite(arcLength)) {
                throw new Error('Arc length must be finite for the given chord length and height.');
            }
            return arcLength;
        }
    },
    {
        path: 'arc.arcAngleDFromChordLengthAndRadius',
        displayName: 'Minor Arc Angle from Chord Length and Radius (degrees)',
        description: 'Calculates the minor arc angle in degrees from a chord length and radius.',
        signature: 'arcAngleDFromChordLengthAndRadius(chordLength, radius)',
        parameters: [
            { name: 'chordLength', type: 'number', description: 'Positive chord length; it must not exceed the diameter.' },
            { name: 'radius', type: 'number', description: 'Positive arc radius.' }
        ],
        examples: [
            { expression: 'cad.arc.arcAngleDFromChordLengthAndRadius(2, 1.25)', description: 'Calculates the minor arc angle for a chord of length 2 and radius 1.25.' }
        ],
        implementation: (chordLength: number, radius: number) => {
            if (!Number.isFinite(chordLength) || chordLength <= 0) {
                throw new Error('Chord length must be a finite, positive number.');
            }
            if (!Number.isFinite(radius) || radius <= 0) {
                throw new Error('Arc radius must be a finite, positive number.');
            }

            const chordToRadiusRatio = chordLength / radius;
            if (chordToRadiusRatio > 2) {
                throw new Error('Chord length must not exceed the arc diameter.');
            }

            return 2 * Math.asin(chordToRadiusRatio / 2) * 180 / Math.PI;
        }
    },
    {
        path: 'arc.arcRadiusFromTangentAngleDAndDeltaXY',
        displayName: 'Arc Radius from Tangent Angle and Point Delta',
        description: 'Calculates the positive arc radius from the tangent direction at the start and the end point delta.',
        signature: 'arcRadiusFromTangentAngleDAndDeltaXY(tangentAngleDegrees, deltaX, deltaY)',
        parameters: [
            { name: 'tangentAngleDegrees', type: 'number', description: 'Finite tangent direction angle in degrees, measured from the positive X axis.' },
            { name: 'deltaX', type: 'number', description: 'Horizontal displacement from the arc start to the end point.' },
            { name: 'deltaY', type: 'number', description: 'Vertical displacement from the arc start to the end point.' }
        ],
        examples: [
            { expression: 'cad.arc.arcRadiusFromTangentAngleDAndDeltaXY(0, 20, 5)', description: 'Calculates a radius of 42.5.' }
        ],
        implementation: (tangentAngleDegrees: number, deltaX: number, deltaY: number) =>
            getArcPropertiesFromTangentAndDelta(tangentAngleDegrees, deltaX, deltaY).radius
    },
    {
        path: 'arc.arcAngleDFromTangentAngleDAndDeltaXY',
        displayName: 'Arc Angle from Tangent and Point Delta (degrees)',
        description: 'Calculates the signed arc angle in degrees from the start tangent direction to the end point. Positive angles turn counterclockwise; negative angles turn clockwise.',
        signature: 'arcAngleDFromTangentAngleDAndDeltaXY(tangentAngleDegrees, deltaX, deltaY)',
        parameters: [
            { name: 'tangentAngleDegrees', type: 'number', description: 'Finite tangent direction angle in degrees, measured from the positive X axis.' },
            { name: 'deltaX', type: 'number', description: 'Horizontal displacement from the arc start to the end point.' },
            { name: 'deltaY', type: 'number', description: 'Vertical displacement from the arc start to the end point.' }
        ],
        examples: [
            { expression: 'cad.arc.arcAngleDFromTangentAngleDAndDeltaXY(0, 20, 5)', description: 'Calculates a counterclockwise arc angle of about 28.07 degrees.' }
        ],
        implementation: (tangentAngleDegrees: number, deltaX: number, deltaY: number) =>
            getArcPropertiesFromTangentAndDelta(tangentAngleDegrees, deltaX, deltaY).arcAngleDegrees
    },
    {
        path: 'triangleCornerAngleSSSD',
        displayName: 'Triangle Corner Angle SSS (degrees)',
        description: 'Calculates the corner angle in degrees opposite sideC from the three side lengths using the side-side-side method.',
        signature: 'triangleCornerAngleSSSD(sideA, sideB, sideC)',
        parameters: [
            { name: 'sideA', type: 'number', description: 'Positive triangle side adjacent to the corner angle.' },
            { name: 'sideB', type: 'number', description: 'Positive triangle side adjacent to the corner angle.' },
            { name: 'sideC', type: 'number', description: 'Positive triangle side opposite the corner angle.' }
        ],
        examples: [
            { expression: 'cad.triangleCornerAngleSSSD(3, 4, 5)', description: 'Calculates the 90-degree angle opposite the side of length 5.' }
        ],
        implementation: (sideA: number, sideB: number, sideC: number) => {
            if (![sideA, sideB, sideC].every(side => Number.isFinite(side) && side > 0)) {
                throw new Error('Triangle side lengths must be finite, positive numbers.');
            }

            const scale = Math.max(sideA, sideB, sideC);
            const a = sideA / scale;
            const b = sideB / scale;
            const c = sideC / scale;
            if (a + b <= c || a + c <= b || b + c <= a) {
                throw new Error('Triangle side lengths must satisfy the triangle inequality.');
            }

            const cosine = (a * a + b * b - c * c) / (2 * a * b);
            return Math.acos(Math.max(-1, Math.min(1, cosine))) * 180 / Math.PI;
        }
    },
    {
        path: 'triangleSideLengthSASD',
        displayName: 'Triangle Side Length SAS (degrees)',
        description: 'Calculates the side opposite the included angle in degrees using the side-angle-side method.',
        signature: 'triangleSideLengthSASD(sideA, includedAngleDegrees, sideB)',
        parameters: [
            { name: 'sideA', type: 'number', description: 'Positive triangle side adjacent to the included angle.' },
            { name: 'includedAngleDegrees', type: 'number', description: 'Included angle in degrees; greater than 0 and less than 180.' },
            { name: 'sideB', type: 'number', description: 'Positive triangle side adjacent to the included angle.' }
        ],
        examples: [
            { expression: 'cad.triangleSideLengthSASD(3, 90, 4)', description: 'Calculates the side opposite the 90-degree included angle as 5.' }
        ],
        implementation: (sideA: number, includedAngleDegrees: number, sideB: number) => {
            if (![sideA, sideB].every(side => Number.isFinite(side) && side > 0)) {
                throw new Error('Triangle side lengths must be finite, positive numbers.');
            }
            if (!Number.isFinite(includedAngleDegrees) || includedAngleDegrees <= 0 || includedAngleDegrees >= 180) {
                throw new Error('Included triangle angle must be greater than 0 and less than 180 degrees.');
            }

            const scale = Math.max(sideA, sideB);
            const a = sideA / scale;
            const b = sideB / scale;
            const halfAngleSine = Math.sin(includedAngleDegrees * Math.PI / 360);
            return scale * Math.sqrt((a - b) ** 2 + 4 * a * b * halfAngleSine ** 2);
        }
    },
    {
        path: 'bendAllowance',
        displayName: 'Bend Allowance',
        description: 'Calculates bend allowance using a 0.5 leather K-factor by default.',
        signature: 'bendAllowance(angleDegrees, insideRadius, materialThickness, [kFactor])',
        parameters: [
            { name: 'angleDegrees', type: 'number', description: 'Bend angle in degrees; greater than 0 and at most 180.' },
            { name: 'insideRadius', type: 'number', description: 'Inside bend radius in millimeters; must be non-negative.' },
            { name: 'materialThickness', type: 'number', description: 'Material thickness in millimeters; must be positive.' },
            { name: 'kFactor', type: 'number', optional: true, defaultValue: DEFAULT_LEATHER_K_FACTOR, description: 'Material neutral-axis factor from 0 to 1. Omit it to use the default.' }
        ],
        examples: [
            { expression: 'cad.bendAllowance(90, 3, 2)', description: 'Uses the default K-factor of 0.5.' },
            { expression: 'cad.bendAllowance(90, 3, 2, 0.4)', description: 'Uses an explicit K-factor of 0.4.' }
        ],
        implementation: (
            angleDegrees: number,
            insideRadius: number,
            materialThickness: number,
            kFactor = DEFAULT_LEATHER_K_FACTOR
        ) => {
            if (!Number.isFinite(angleDegrees) || angleDegrees <= 0 || angleDegrees > 180) {
                throw new Error('Bend angle must be greater than 0 and no more than 180 degrees.');
            }
            if (!Number.isFinite(insideRadius) || insideRadius < 0) {
                throw new Error('Inside bend radius must be a finite, non-negative number.');
            }
            if (!Number.isFinite(materialThickness) || materialThickness <= 0) {
                throw new Error('Material thickness must be a finite, positive number.');
            }
            if (!Number.isFinite(kFactor) || kFactor < 0 || kFactor > 1) {
                throw new Error('K-factor must be between 0 and 1.');
            }

            return angleDegrees * Math.PI / 180 * (insideRadius + kFactor * materialThickness);
        }
    }
];

export function registerStandardExpressionFunctions(registry: ExpressionFunctionRegistry): void {
    for (const definition of STANDARD_EXPRESSION_FUNCTIONS) registry.register(definition);
}

export function createStandardExpressionFunctionRegistry(): ExpressionFunctionRegistry {
    const registry = new ExpressionFunctionRegistry();
    registerStandardExpressionFunctions(registry);
    return registry;
}