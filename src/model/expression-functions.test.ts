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
        const explicitFactor = new ValueExpression('cad.bendAllowance(90, 3, 0.4, 2)');
        const scope = [{ cad: registry.getScope() }];

        expect(DEFAULT_LEATHER_K_FACTOR).toBe(0.5);
        expect(defaultFactor.evaluate(scope)).toBeCloseTo(Math.PI * (3 + 0.5 * 2) / 2);
        expect(explicitFactor.evaluate(scope)).toBeCloseTo(Math.PI * (3 + 0.4 * 2) / 2);
    });

    it('converts radians to degrees and degrees to radians', () => {
        const registry = createStandardExpressionFunctionRegistry();
        const scope = [{ cad: registry.getScope() }];

        expect(new ValueExpression('cad.radToDeg(PI)').evaluate(scope)).toBeCloseTo(180);
        expect(new ValueExpression('cad.degToRad(180)').evaluate(scope)).toBeCloseTo(Math.PI);
    });

    it('converts between arc sweep angle, arc length, and radius', () => {
        const registry = createStandardExpressionFunctionRegistry();
        const scope = [{ cad: registry.getScope() }];

        expect(new ValueExpression('cad.arcLengthFromAngleDAndRadius(90, 2)').evaluate(scope))
            .toBeCloseTo(Math.PI);
        expect(new ValueExpression('cad.arcAngleDFromLengthAndRadius(PI, 2)').evaluate(scope))
            .toBeCloseTo(90);
    });

    it('calculates arc sagitta from arc length and radius', () => {
        const registry = createStandardExpressionFunctionRegistry();
        const scope = [{ cad: registry.getScope() }];

        expect(new ValueExpression('cad.arcSagittaFromLengthAndRadius(PI, 2)').evaluate(scope))
            .toBeCloseTo(2 * (1 - Math.cos(Math.PI / 4)));
        expect(new ValueExpression('cad.arcSagittaFromLengthAndRadius(0, 2)').evaluate(scope)).toBe(0);
    });

    it('calculates chord lengths from a radius and central angle or arc length', () => {
        const registry = createStandardExpressionFunctionRegistry();
        const scope = [{ cad: registry.getScope() }];

        expect(new ValueExpression('cad.chordLengthFromRadiusAndCentralAngleD(2, 90)').evaluate(scope))
            .toBeCloseTo(2 * Math.sqrt(2));
        expect(new ValueExpression('cad.chordLengthFromRadiusAndArcLength(2, PI)').evaluate(scope))
            .toBeCloseTo(2 * Math.sqrt(2));
        expect(new ValueExpression('cad.chordLengthFromRadiusAndCentralAngleD(2, 360)').evaluate(scope))
            .toBeCloseTo(0);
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
        const negativeAngle = new ValueExpression('cad.arcLengthFromAngleDAndRadius(-90, 2)');
        const zeroRadius = new ValueExpression('cad.arcAngleDFromLengthAndRadius(1, 0)');
        const negativeLength = new ValueExpression('cad.arcAngleDFromLengthAndRadius(-1, 2)');
        const negativeSagittaArcLength = new ValueExpression('cad.arcSagittaFromLengthAndRadius(-1, 2)');
        const zeroSagittaRadius = new ValueExpression('cad.arcSagittaFromLengthAndRadius(1, 0)');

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
        const negativeAngle = new ValueExpression('cad.chordLengthFromRadiusAndCentralAngleD(2, -1)');
        const zeroRadius = new ValueExpression('cad.chordLengthFromRadiusAndArcLength(0, 1)');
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