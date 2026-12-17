import { describe, expect, it } from 'vitest';
import { ValueExpression } from './value-expression';

describe('ValueExpression', () => {
    it.each([
        ['2 + 3 * 4', 14],
        ['math.sqrt(81) + 1', 10],
        ['sqrt(81) + 1', 10],
        ['math.sin(pi / 2)', 1],
        ['math.e', Math.E],
        ['math.PI + math.E', Math.PI + Math.E],
        ['pi + math.pi', Math.PI * 2],
    ])('evaluates the expression %s without external variables', (expression, expected) => {
        const valueExpression = new ValueExpression(expression);

        expect(valueExpression.evaluate([])).toBe(expected);
        expect(valueExpression.isExpressionValid()).toBe(true);
        expect(valueExpression.getValue()).toBe(expected);
        expect(valueExpression.dependsOnElements()).toEqual([]);
    });

    it.each(['PI', 'E', 'e', 'tau', 'phi', 'Infinity', 'NaN'])(
        'requires Math.js constant %s to use the math namespace',
        expression => {
            const valueExpression = new ValueExpression(expression);

            expect(valueExpression.evaluate([])).toBeUndefined();
            expect(valueExpression.errorMessage).toContain('Use math.');
        }
    );

    it('filters non-printing ASCII controls during evaluation while preserving Unicode', () => {
        const expression = 'params["尺寸"]\r\n+\t1\u0000\u007f';
        const valueExpression = new ValueExpression(expression);

        expect(valueExpression.evaluate([{ params: { '尺寸': 4 } }])).toBe(5);
        expect(valueExpression.getExpressionString()).toBe(`=${expression}`);
    });

    it('evaluates namespaced parameter references from the provided scope', () => {
        const valueExpression = new ValueExpression('params.waist / 4 + params.seamAllowance * 2');
        const baseScope = [{ params: { waist: 96, seamAllowance: 1.5 } }];

        expect(valueExpression.evaluate(baseScope)).toBe(27);
        expect(valueExpression.isExpressionValid()).toBe(true);
        expect(valueExpression.dependsOnElements()).toEqual(['params.waist', 'params.seamAllowance']);
    });

    it('tracks unique variable dependencies after evaluation', () => {
        const valueExpression = new ValueExpression('params.waist + params.seamAllowance + params.waist');
        const baseScope = [{ params: { waist: 96, seamAllowance: 1.5 } }];

        expect(valueExpression.evaluate(baseScope)).toBe(193.5);
        expect(valueExpression.dependsOnElements()).toEqual(['params.waist', 'params.seamAllowance']);
    });

    it('combines multiple scope objects, with later values taking precedence', () => {
        const valueExpression = new ValueExpression('params.width + params.offset');
        const baseScope = [{ params: { width: 10, offset: 2 } }, { params: { width: 14 } }];

        expect(valueExpression.evaluate(baseScope)).toBe(16);
    });

    it('marks an expression with an unresolved variable as invalid', () => {
        const valueExpression = new ValueExpression('params.missingValue + 1');

        expect(valueExpression.evaluate([])).toBeUndefined();
        expect(valueExpression.isExpressionValid()).toBe(false);
        expect(valueExpression.errorMessage).toContain('missingValue');
    });

    it('renames parameter references structurally', () => {
        const valueExpression = new ValueExpression('params.waist / 4 + params.waist');
        expect(valueExpression.renameParameterReference('waist', 'bodyWaist')).toBe(true);
        expect(valueExpression.getExpressionString()).toBe('=params.bodyWaist / 4 + params.bodyWaist');
        expect(valueExpression.evaluate([{ params: { bodyWaist: 20 } }])).toBe(25);
        expect(ValueExpression.getParameterVariableName('waist')).toBe('params.waist');
        expect(ValueExpression.getParameterName('params.waist')).toBe('waist');
    });

    it('round-trips the expression body and its design order', () => {
        const original = new ValueExpression('params.waist / 4');
        const saved = original.toJSONForSave(3);
        const restored = ValueExpression.fromJSONForLoad(saved);

        expect(saved).toEqual({
            type: 'value-expression',
            expression: 'params.waist / 4',
            orderInDesign: 3
        });
        expect(restored.getExpressionString()).toBe('=params.waist / 4');
        expect(restored.orderInDesign).toBe(3);
    });

    it('recognizes the configurable identifier and evaluates the expression body', () => {
        const valueExpression = ValueExpression.fromInputString('=2 + 3');

        expect(valueExpression.getExpressionString()).toBe('=2 + 3');
        expect(valueExpression.evaluate([])).toBe(5);

        ValueExpression.setExpressionIdentifier('expr:');
        try {
            expect(ValueExpression.isExpressionString('expr:6 * 7')).toBe(true);
            expect(ValueExpression.fromInputString('expr:6 * 7').evaluate([])).toBe(42);
        } finally {
            ValueExpression.setExpressionIdentifier('=');
        }
    });

});