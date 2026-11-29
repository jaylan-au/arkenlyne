import { describe, expect, it } from 'vitest';
import {
    getBitmapImageDimensionsInMm,
    getSvgImageDimensionsInMm,
    parseSvgLengthInMm
} from './image-reference-import';

describe('image reference sizing', () => {
    it('interprets unitless SVG dimensions as millimeters and converts physical units', () => {
        expect(parseSvgLengthInMm('42')).toBe(42);
        expect(parseSvgLengthInMm('2.54cm')).toBe(25.4);
        expect(parseSvgLengthInMm('1in')).toBe(25.4);
        expect(parseSvgLengthInMm('96px')).toBeCloseTo(25.4);
    });

    it('uses SVG width and height or derives dimensions from viewBox', () => {
        expect(getSvgImageDimensionsInMm('<svg width="40mm" height="20mm"></svg>'))
            .toEqual({ widthMm: 40, heightMm: 20 });
        expect(getSvgImageDimensionsInMm('<svg width="40" viewBox="0 0 2 1"></svg>'))
            .toEqual({ widthMm: 40, heightMm: 20 });
        expect(getSvgImageDimensionsInMm('<svg viewBox="0 0 30 15"></svg>'))
            .toEqual({ widthMm: 30, heightMm: 15 });
        expect(getSvgImageDimensionsInMm('<svg stroke-width="2" width="12" height="6"></svg>'))
            .toEqual({ widthMm: 12, heightMm: 6 });
    });

    it('sizes large bitmaps to a reasonable default while preserving aspect ratio', () => {
        const dimensions = getBitmapImageDimensionsInMm(2400, 1200);
        expect(dimensions.widthMm).toBe(150);
        expect(dimensions.heightMm).toBe(75);
    });
});
