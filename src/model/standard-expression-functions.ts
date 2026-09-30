import type { ExpressionFunctionDefinition } from './expression-functions';
import { ExpressionFunctionRegistry } from './expression-functions';

export const DEFAULT_LEATHER_K_FACTOR = 0.5;

export const STANDARD_EXPRESSION_FUNCTIONS: ExpressionFunctionDefinition[] = [
    {
        path: 'bendAllowance',
        displayName: 'Bend Allowance',
        description: 'Calculates bend allowance using a 0.5 leather K-factor by default.',
        signature: 'bendAllowance(angleDegrees, insideRadius, [kFactor,] materialThickness)',
        implementation: (
            angleDegrees: number,
            insideRadius: number,
            kFactorOrThickness: number,
            materialThickness?: number
        ) => {
            const kFactor = materialThickness === undefined ? DEFAULT_LEATHER_K_FACTOR : kFactorOrThickness;
            const thickness = materialThickness === undefined ? kFactorOrThickness : materialThickness;
            if (!Number.isFinite(angleDegrees) || angleDegrees <= 0 || angleDegrees > 180) {
                throw new Error('Bend angle must be greater than 0 and no more than 180 degrees.');
            }
            if (!Number.isFinite(insideRadius) || insideRadius < 0) {
                throw new Error('Inside bend radius must be a finite, non-negative number.');
            }
            if (!Number.isFinite(thickness) || thickness <= 0) {
                throw new Error('Material thickness must be a finite, positive number.');
            }
            if (!Number.isFinite(kFactor) || kFactor < 0 || kFactor > 1) {
                throw new Error('K-factor must be between 0 and 1.');
            }

            return angleDegrees * Math.PI / 180 * (insideRadius + kFactor * thickness);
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