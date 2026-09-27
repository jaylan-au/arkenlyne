import { describe, expect, it } from 'vitest';
import { Arc2D } from './shapes';
import { Point2D } from './geometry';

describe('Arc2D SVG output', () => {
    it.each([
        [0, 90, 'A 10 10 0 0 1'],
        [0, 270, 'A 10 10 0 1 1'],
        [350, 10, 'A 10 10 0 0 1'],
        [10, 350, 'A 10 10 0 1 1']
    ])('chooses the correct arc flags for %i to %i degrees', (startAngle, endAngle, expectedArcCommand) => {
        const arc = new Arc2D(new Point2D(0, 0), 10, startAngle, endAngle);

        expect(arc.getSVGPathData()).toContain(expectedArcCommand);
    });

    it('uses two half arcs for a full revolution and normalizes negative radii', () => {
        const arc = new Arc2D(new Point2D(4, 5), -10, 0, 360);
        const path = arc.getSVGPathData();

        expect(arc.radius).toBe(10);
        expect(path.match(/ A /g)).toHaveLength(2);
        expect(path).toContain('A 10 10 0 0 1');
    });
});
