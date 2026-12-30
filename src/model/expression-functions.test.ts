import { describe, expect, it } from 'vitest';
import { ValueExpression } from './value-expression';
import { ExpressionFunctionRegistry } from './expression-functions';
import { createStandardExpressionFunctionRegistry, DEFAULT_LEATHER_K_FACTOR } from './standard-expression-functions';

describe('ExpressionFunctionRegistry', () => {
    it('evaluates namespaced functions from an explicit expression scope', () => {
        const registry = new ExpressionFunctionRegistry();
        registry.register({
            path: 'geometry.double',
            displayName: 'Double',
            signature: 'double(value)',
            implementation: value => value * 2
        });
        const expression = new ValueExpression('cad.geometry.double(4)');

        expect(expression.evaluate([{ cad: registry.getScope() }])).toBe(8);
        expect(registry.getItems()[0].expression).toBe('cad.geometry.double(');
    });

    it('tracks element output references without treating function namespaces as dependencies', () => {
        const registry = new ExpressionFunctionRegistry();
        registry.register({
            path: 'geometry.double',
            displayName: 'Double',
            signature: 'double(value)',
            implementation: value => value * 2
        });
        const expression = new ValueExpression('elements["point-A"].x + cad.geometry.double(2)');

        expect(expression.evaluate([
            { elements: { 'point-A': { x: 3, y: 4 } } },
            { cad: registry.getScope() }
        ])).toBe(7);
        expect(expression.dependsOnElements()).toEqual(['elements["point-A"].x']);
        expect(ValueExpression.getElementOutputDependency('elements["point-A"].x')).toEqual({
            elementId: 'point-A',
            output: 'x'
        });
    });

    it('recognizes length as a dependency on an element output', () => {
        const expression = new ValueExpression('elements["path-A"].length * 2');

        expect(expression.evaluate([{ elements: { 'path-A': { length: 5 } } }])).toBe(10);
        expect(expression.dependsOnElements()).toEqual(['elements["path-A"].length']);
        expect(ValueExpression.getElementOutputDependency('elements["path-A"].length')).toEqual({
            elementId: 'path-A',
            output: 'length'
        });
    });

    it('recognizes count as a dependency on an element output', () => {
        const expression = new ValueExpression('elements["stitches-A"].count + 1');

        expect(expression.evaluate([{ elements: { 'stitches-A': { count: 5 } } }])).toBe(6);
        expect(expression.dependsOnElements()).toEqual(['elements["stitches-A"].count']);
        expect(ValueExpression.getElementOutputDependency('elements["stitches-A"].count')).toEqual({
            elementId: 'stitches-A',
            output: 'count'
        });
    });

    it('keeps disabled length references as dependencies while evaluating them as invalid', () => {
        const expression = new ValueExpression('elements["path-A"].length + 1');

        expect(expression.evaluate([{ elements: { 'path-A': { x: 2, y: 3 } } }])).toBeUndefined();
        expect(expression.dependsOnElements()).toEqual(['elements["path-A"].length']);
    });

    it('rejects unsafe, duplicate, and conflicting paths', () => {
        const registry = new ExpressionFunctionRegistry();
        const definition = {
            path: 'geometry.distance',
            displayName: 'Distance',
            signature: 'distance(a, b)',
            implementation: (value: number) => value
        };
        registry.register(definition);

        expect(() => registry.register({ ...definition, path: 'geometry.distance' })).toThrow(/conflicts/);
        expect(() => registry.register({ ...definition, path: 'geometry' })).toThrow(/conflicts/);
        expect(() => registry.register({ ...definition, path: 'constructor.value' })).toThrow(/safe identifier/);
    });

    it('calculates bend allowance with the default leather K-factor or an explicit K-factor', () => {
        const registry = createStandardExpressionFunctionRegistry();
        const defaultFactor = new ValueExpression('cad.bendAllowance(90, 3, 2)');
        const explicitFactor = new ValueExpression('cad.bendAllowance(90, 3, 2, 0.4)');
        const scope = [{ cad: registry.getScope() }];

        expect(DEFAULT_LEATHER_K_FACTOR).toBe(0.5);
        expect(defaultFactor.evaluate(scope)).toBeCloseTo(Math.PI * (3 + 0.5 * 2) / 2);
        expect(explicitFactor.evaluate(scope)).toBeCloseTo(Math.PI * (3 + 0.4 * 2) / 2);
    });

    it('converts radians to degrees and degrees to radians', () => {
        const registry = createStandardExpressionFunctionRegistry();
        const scope = [{ cad: registry.getScope() }];

        expect(new ValueExpression('cad.radToDeg(math.pi)').evaluate(scope)).toBeCloseTo(180);
        expect(new ValueExpression('cad.degToRad(180)').evaluate(scope)).toBeCloseTo(Math.PI);
    });

    it('converts between arc sweep angle, arc length, and radius', () => {
        const registry = createStandardExpressionFunctionRegistry();
        const scope = [{ cad: registry.getScope() }];

        expect(new ValueExpression('cad.arc.arcLengthFromAngleDAndRadius(90, 2)').evaluate(scope))
            .toBeCloseTo(Math.PI);
        expect(new ValueExpression('cad.arc.arcAngleDFromLengthAndRadius(math.pi, 2)').evaluate(scope))
            .toBeCloseTo(90);
    });

    it('calculates arc sagitta from arc length and radius', () => {
        const registry = createStandardExpressionFunctionRegistry();
        const scope = [{ cad: registry.getScope() }];

        expect(new ValueExpression('cad.arc.arcSagittaFromLengthAndRadius(math.pi, 2)').evaluate(scope))
            .toBeCloseTo(2 * (1 - Math.cos(Math.PI / 4)));
        expect(new ValueExpression('cad.arc.arcSagittaFromLengthAndRadius(0, 2)').evaluate(scope)).toBe(0);
    });

    it('calculates chord lengths from a radius and central angle or arc length', () => {
        const registry = createStandardExpressionFunctionRegistry();
        const scope = [{ cad: registry.getScope() }];

        expect(new ValueExpression('cad.arc.chordLengthFromRadiusAndCentralAngleD(2, 90)').evaluate(scope))
            .toBeCloseTo(2 * Math.sqrt(2));
        expect(new ValueExpression('cad.arc.chordLengthFromRadiusAndArcLength(2, math.pi)').evaluate(scope))
            .toBeCloseTo(2 * Math.sqrt(2));
        expect(new ValueExpression('cad.arc.chordLengthFromRadiusAndCentralAngleD(2, 360)').evaluate(scope))
            .toBeCloseTo(0);
    });

    it('calculates radius, angle, and arc length from chord length and signed height', () => {
        const registry = createStandardExpressionFunctionRegistry();
        const scope = [{ cad: registry.getScope() }];
        const radius = new ValueExpression('cad.arc.radiusFromChordLengthAndHeight(2, 2)');
        const angle = new ValueExpression('cad.arc.arcAngleDFromChordLengthAndHeight(2, 2)');
        const reversedHeightAngle = new ValueExpression('cad.arc.arcAngleDFromChordLengthAndHeight(2, -2)');
        const arcLength = new ValueExpression('cad.arc.arcLengthFromChordLengthAndHeight(2, 2)');
        const minorAngle = new ValueExpression('cad.arc.arcAngleDFromChordLengthAndRadius(2, 1.25)');

        expect(radius.evaluate(scope)).toBeCloseTo(1.25);
        expect(angle.evaluate(scope)).toBeCloseTo(4 * Math.atan(2) * 180 / Math.PI);
        expect(reversedHeightAngle.evaluate(scope)).toBeCloseTo(4 * Math.atan(2) * 180 / Math.PI);
        expect(angle.evaluate(scope)).toBeGreaterThan(180);
        expect(arcLength.evaluate(scope)).toBeCloseTo(5 * Math.atan(2));
        expect(minorAngle.evaluate(scope)).toBeCloseTo(2 * Math.asin(0.8) * 180 / Math.PI);
        expect(minorAngle.evaluate(scope)).toBeLessThan(180);
    });

    it('rejects invalid chord lengths, heights, and impossible chord-radius pairs', () => {
        const registry = createStandardExpressionFunctionRegistry();
        const scope = [{ cad: registry.getScope() }];
        const zeroChord = new ValueExpression('cad.arc.radiusFromChordLengthAndHeight(0, 1)');
        const zeroHeight = new ValueExpression('cad.arc.arcLengthFromChordLengthAndHeight(2, 0)');
        const impossibleChord = new ValueExpression('cad.arc.arcAngleDFromChordLengthAndRadius(3, 1)');

        expect(zeroChord.evaluate(scope)).toBeUndefined();
        expect(zeroChord.errorMessage).toContain('Chord length');
        expect(zeroHeight.evaluate(scope)).toBeUndefined();
        expect(zeroHeight.errorMessage).toContain('height');
        expect(impossibleChord.evaluate(scope)).toBeUndefined();
        expect(impossibleChord.errorMessage).toContain('diameter');
    });

    it('calculates arc radius and signed angle from a tangent direction and point delta', () => {
        const registry = createStandardExpressionFunctionRegistry();
        const scope = [{ cad: registry.getScope() }];
        const radius = new ValueExpression('cad.arc.arcRadiusFromTangentAngleDAndDeltaXY(0, 20, 5)');
        const counterclockwiseAngle = new ValueExpression('cad.arc.arcAngleDFromTangentAngleDAndDeltaXY(0, 20, 5)');
        const clockwiseAngle = new ValueExpression('cad.arc.arcAngleDFromTangentAngleDAndDeltaXY(0, 20, -5)');
        const majorAngle = new ValueExpression('cad.arc.arcAngleDFromTangentAngleDAndDeltaXY(0, -20, 5)');

        expect(radius.evaluate(scope)).toBeCloseTo(42.5);
        expect(counterclockwiseAngle.evaluate(scope)).toBeCloseTo(2 * Math.atan2(5, 20) * 180 / Math.PI);
        expect(clockwiseAngle.evaluate(scope)).toBeCloseTo(-2 * Math.atan2(5, 20) * 180 / Math.PI);
        expect(majorAngle.evaluate(scope)).toBeGreaterThan(180);
    });

    it('rejects invalid and nearly straight tangent-to-point arcs', () => {
        const registry = createStandardExpressionFunctionRegistry();
        const scope = [{ cad: registry.getScope() }];
        const samePoint = new ValueExpression('cad.arc.arcRadiusFromTangentAngleDAndDeltaXY(0, 0, 0)');
        const tangentLine = new ValueExpression('cad.arc.arcAngleDFromTangentAngleDAndDeltaXY(0, 20, 0)');
        const nearTangent = new ValueExpression('cad.arc.arcRadiusFromTangentAngleDAndDeltaXY(0, 20, 1e-8)');
        const infiniteAngle = new ValueExpression('cad.arc.arcRadiusFromTangentAngleDAndDeltaXY(params.angle, 20, 5)');

        expect(samePoint.evaluate(scope)).toBeUndefined();
        expect(samePoint.errorMessage).toContain('differ from the arc start');
        expect(tangentLine.evaluate(scope)).toBeUndefined();
        expect(tangentLine.errorMessage).toContain('tangent line');
        expect(nearTangent.evaluate(scope)).toBeUndefined();
        expect(nearTangent.errorMessage).toContain('too close');
        expect(infiniteAngle.evaluate([{ cad: registry.getScope() }, { params: { angle: Infinity } }]))
            .toBeUndefined();
        expect(infiniteAngle.errorMessage).toContain('finite');
    });

    it('calculates a triangle corner angle in degrees using SSS side lengths', () => {
        const registry = createStandardExpressionFunctionRegistry();
        const scope = [{ cad: registry.getScope() }];

        expect(new ValueExpression('cad.triangleCornerAngleSSSD(3, 4, 5)').evaluate(scope))
            .toBeCloseTo(90);
        expect(new ValueExpression('cad.triangleCornerAngleSSSD(1, 1, 1)').evaluate(scope))
            .toBeCloseTo(60);
    });

    it('calculates a triangle side length using SAS with an angle in degrees', () => {
        const registry = createStandardExpressionFunctionRegistry();
        const scope = [{ cad: registry.getScope() }];

        expect(new ValueExpression('cad.triangleSideLengthSASD(3, 90, 4)').evaluate(scope))
            .toBeCloseTo(5);
        expect(new ValueExpression('cad.triangleSideLengthSASD(3, 60, 3)').evaluate(scope))
            .toBeCloseTo(3);
    });

    it('rejects invalid arc angles, lengths, and radii', () => {
        const registry = createStandardExpressionFunctionRegistry();
        const scope = [{ cad: registry.getScope() }];
        const negativeAngle = new ValueExpression('cad.arc.arcLengthFromAngleDAndRadius(-90, 2)');
        const zeroRadius = new ValueExpression('cad.arc.arcAngleDFromLengthAndRadius(1, 0)');
        const negativeLength = new ValueExpression('cad.arc.arcAngleDFromLengthAndRadius(-1, 2)');
        const negativeSagittaArcLength = new ValueExpression('cad.arc.arcSagittaFromLengthAndRadius(-1, 2)');
        const zeroSagittaRadius = new ValueExpression('cad.arc.arcSagittaFromLengthAndRadius(1, 0)');

        expect(negativeAngle.evaluate(scope)).toBeUndefined();
        expect(negativeAngle.errorMessage).toContain('Arc sweep angle');
        expect(zeroRadius.evaluate(scope)).toBeUndefined();
        expect(zeroRadius.errorMessage).toContain('Arc radius');
        expect(negativeLength.evaluate(scope)).toBeUndefined();
        expect(negativeLength.errorMessage).toContain('Arc length');
        expect(negativeSagittaArcLength.evaluate(scope)).toBeUndefined();
        expect(negativeSagittaArcLength.errorMessage).toContain('Arc length');
        expect(zeroSagittaRadius.evaluate(scope)).toBeUndefined();
        expect(zeroSagittaRadius.errorMessage).toContain('Arc radius');
    });

    it('rejects invalid chord and triangle inputs', () => {
        const registry = createStandardExpressionFunctionRegistry();
        const scope = [{ cad: registry.getScope() }];
        const negativeAngle = new ValueExpression('cad.arc.chordLengthFromRadiusAndCentralAngleD(2, -1)');
        const zeroRadius = new ValueExpression('cad.arc.chordLengthFromRadiusAndArcLength(0, 1)');
        const invalidTriangle = new ValueExpression('cad.triangleCornerAngleSSSD(1, 2, 3)');
        const invalidSasAngle = new ValueExpression('cad.triangleSideLengthSASD(3, 180, 4)');

        expect(negativeAngle.evaluate(scope)).toBeUndefined();
        expect(negativeAngle.errorMessage).toContain('Central angle');
        expect(zeroRadius.evaluate(scope)).toBeUndefined();
        expect(zeroRadius.errorMessage).toContain('Arc radius');
        expect(invalidTriangle.evaluate(scope)).toBeUndefined();
        expect(invalidTriangle.errorMessage).toContain('triangle inequality');
        expect(invalidSasAngle.evaluate(scope)).toBeUndefined();
        expect(invalidSasAngle.errorMessage).toContain('Included triangle angle');
    });

    it('rejects invalid bend allowance inputs', () => {
        const registry = createStandardExpressionFunctionRegistry();
        const scope = [{ cad: registry.getScope() }];
        const expression = new ValueExpression('cad.bendAllowance(0, 3, 2)');

        expect(expression.evaluate(scope)).toBeUndefined();
        expect(expression.errorMessage).toContain('Bend angle');
    });
});