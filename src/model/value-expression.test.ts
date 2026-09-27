import { describe, expect, it } from 'vitest';
import { ValueExpression } from './value-expression';

describe('ValueExpression', () => {
    it.each([
        ['2 + 3 * 4', 14],
        ['sqrt(81) + 1', 10],
    ])('evaluates the expression %s without external variables', (expression, expected) => {
        const valueExpression = new ValueExpression(expression);

        expect(valueExpression.evaluate([])).toBe(expected);
        expect(valueExpression.isExpressionValid()).toBe(true);
        expect(valueExpression.getValue()).toBe(expected);
        expect(valueExpression.dependsOnElements()).toEqual([]);
    });

    it('evaluates dollar-prefixed parameter names from the provided scope', () => {
        const valueExpression = new ValueExpression('$waist / 4 + $seamAllowance * 2');
        const baseScope = [{ $waist: 96, $seamAllowance: 1.5 }];

        expect(valueExpression.evaluate(baseScope)).toBe(27);
        expect(valueExpression.isExpressionValid()).toBe(true);
        expect(valueExpression.dependsOnElements()).toEqual(['$waist', '$seamAllowance']);
    });

    it('tracks unique variable dependencies after evaluation', () => {
        const valueExpression = new ValueExpression('$waist + $seamAllowance + $waist');
        const baseScope = [{ $waist: 96, $seamAllowance: 1.5 }];

        expect(valueExpression.evaluate(baseScope)).toBe(193.5);
        expect(valueExpression.dependsOnElements()).toEqual(['$waist', '$seamAllowance']);
    });

    it('combines multiple scope objects, with later values taking precedence', () => {
        const valueExpression = new ValueExpression('$width + $offset');
        const baseScope = [{ $width: 10, $offset: 2 }, { $width: 14 }];

        expect(valueExpression.evaluate(baseScope)).toBe(16);
    });

    it('marks an expression with an unresolved variable as invalid', () => {
        const valueExpression = new ValueExpression('$missingValue + 1');

        expect(valueExpression.evaluate([])).toBeUndefined();
        expect(valueExpression.isExpressionValid()).toBe(false);
        expect(valueExpression.errorMessage).toContain('$missingValue');
    });

    it('supports changing the parameter identifier and renaming references structurally', () => {
        const valueExpression = new ValueExpression('$waist / 4 + $waist');
        expect(valueExpression.renameParameterReference('waist', 'bodyWaist')).toBe(true);
        expect(valueExpression.getExpressionString()).toBe('=$bodyWaist / 4 + $bodyWaist');
        expect(valueExpression.evaluate([{ $bodyWaist: 20 }])).toBe(25);

        ValueExpression.setParameterIdentifier('@');
        try {
            expect(ValueExpression.getParameterVariableName('waist')).toBe('@waist');
            expect(ValueExpression.getParameterName('@waist')).toBe('waist');
        } finally {
            ValueExpression.setParameterIdentifier('$');
        }
    });

    it('round-trips the expression body and its design order', () => {
        const original = new ValueExpression('$waist / 4');
        const saved = original.toJSONForSave(3);
        const restored = ValueExpression.fromJSONForLoad(saved);

        expect(saved).toEqual({
            type: 'value-expression',
            expression: '$waist / 4',
            orderInDesign: 3
        });
        expect(restored.getExpressionString()).toBe('=$waist / 4');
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