import { describe, expect, it } from 'vitest';
import { findSwatchIndex, normalizeHexColor, stepSwatchIndex } from './color-swatch-picker';

const palette = [
    { name: 'Black', value: '#000000' },
    { name: 'Red', value: '#d32f2f' },
    { name: 'Blue', value: '#1976d2' }
];

describe('color swatch helpers', () => {
    it('normalises colours to lowercase 7-character hex', () => {
        expect(normalizeHexColor('#D32F2F')).toBe('#d32f2f');
        expect(normalizeHexColor('#d32f2fff')).toBe('#d32f2f');
    });

    it('finds the swatch matching a value regardless of case or alpha suffix', () => {
        expect(findSwatchIndex(palette, '#1976D2')).toBe(2);
        expect(findSwatchIndex(palette, '#1976d2ff')).toBe(2);
    });

    it('returns -1 when the value is a custom colour not in the palette', () => {
        expect(findSwatchIndex(palette, '#123456')).toBe(-1);
    });

    it('steps through the palette and wraps at both ends', () => {
        expect(stepSwatchIndex(0, 3, 1)).toBe(1);
        expect(stepSwatchIndex(2, 3, 1)).toBe(0);
        expect(stepSwatchIndex(0, 3, -1)).toBe(2);
    });
});
