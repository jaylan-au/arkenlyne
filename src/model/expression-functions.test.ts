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

    it('rejects invalid bend allowance inputs', () => {
        const registry = createStandardExpressionFunctionRegistry();
        const scope = [{ cad: registry.getScope() }];
        const expression = new ValueExpression('cad.bendAllowance(0, 3, 2)');

        expect(expression.evaluate(scope)).toBeUndefined();
        expect(expression.errorMessage).toContain('Bend angle');
    });
});