import { describe, expect, it } from 'vitest';
import { Point2D } from './geometry';
import { Arc2D, CatmullRomSpline2D, Circle2D, CubicBezier2D, Line2D, Polyline2D, StitchingMarksPath2D } from './shapes';
import { getPathLength } from './path-length';
import { DesignServicesContainer } from './design-services';
import { ToolLineSegment } from './line-tools';
import { ToolOffsetPolyLine } from './offset-tools';

describe('getPathLength', () => {
    it('calculates line and arc lengths directly, including full and reversed arcs', () => {
        expect(getPathLength(new Line2D(new Point2D(0, 0), new Point2D(3, 4)))).toBe(5);
        expect(getPathLength(new Arc2D(new Point2D(), 2, 0, 90))).toBeCloseTo(Math.PI);
        expect(getPathLength(new Arc2D(new Point2D(), 2, 90, 0, -1))).toBeCloseTo(Math.PI);
        expect(getPathLength(new Arc2D(new Point2D(), 2, 30, 30, 1, true))).toBeCloseTo(4 * Math.PI);
    });

    it('sums the line and arc segments of a polyline', () => {
        const path = new Polyline2D(
            new Point2D(0, 0),
            new Point2D(4, 2),
            [
                new Line2D(new Point2D(0, 0), new Point2D(2, 0)),
                new Arc2D(new Point2D(2, 2), 2, -90, 0)
            ]
        );

        expect(getPathLength(path)).toBeCloseTo(2 + Math.PI);
        expect(new ToolOffsetPolyLine('TOPL').getNumericExpressionOutputs(path)).toMatchObject([
            { name: 'length', value: 2 + Math.PI }
        ]);
    });

    it('approximates cubic Bézier and Catmull-Rom path lengths', () => {
        const bezier = new CubicBezier2D(
            new Point2D(0, 0),
            new Point2D(0, 3),
            new Point2D(3, 3),
            new Point2D(3, 0)
        );
        const spline = new CatmullRomSpline2D([
            new Point2D(0, 0),
            new Point2D(3, 0),
            new Point2D(6, 0)
        ], 0.5);

        expect(getPathLength(bezier)).toBeCloseTo(6, 2);
        expect(getPathLength(spline)).toBeCloseTo(6, 2);
    });

    it('does not expose lengths for non-path shapes or decorative stitching marks', () => {
        expect(getPathLength(new Circle2D(new Point2D(), 2))).toBeUndefined();
        expect(getPathLength(new StitchingMarksPath2D([new Point2D(0, 0)], 1))).toBeUndefined();
    });

    it('skips tool length calculations when the design setting is disabled', () => {
        const designServices = new DesignServicesContainer({ lengthExpressionOutputsEnabled: false });
        const tool = new ToolLineSegment('TLSEG', { designServices });
        const path = new Line2D(new Point2D(0, 0), new Point2D(3, 4));

        expect(tool.getNumericExpressionOutputs(path)).toEqual([]);
    });
});
