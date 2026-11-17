import { describe, expect, it } from 'vitest';
import { parseDesignParameters, serializeDesignParameters } from './design-parameters-io';

describe('design parameter import/export', () => {
    it('round-trips parameter names, descriptions, expressions, and order', () => {
        const parameters = [
            { name: 'waist', description: 'Body measurement', expression: '96' },
            { name: 'quarterWaist', description: '', expression: '=params.waist / 4' }
        ];

        expect(parseDesignParameters(serializeDesignParameters(parameters))).toEqual(parameters);
    });

    it('rejects unsupported formats and invalid parameter entries', () => {
        expect(() => parseDesignParameters('{}')).toThrow('not a supported Pattern CAD parameters file');
        expect(() => parseDesignParameters(JSON.stringify({
            format: 'pattern-cad-parameters',
            version: 1,
            parameters: [{ name: 'waist', expression: 96 }]
        }))).toThrow('must have a name and expression');
    });
});
