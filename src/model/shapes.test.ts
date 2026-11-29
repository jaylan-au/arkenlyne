import { describe, expect, it } from 'vitest';
import { Arc2D, CubicBezier2D, ImageReference2D, Line2D, Polyline2D, ReferencePoint2D, ShapeGroup2D, Text2D } from './shapes';
import { GeometryUtils, Point2D, Transform2D } from './geometry';

describe('Arc endpoint geometry', () => {
    it.each([
        [1, 180],
        [-1, 0]
    ] as const)('gets the endpoint and tangent angle for sweep direction %i', (sweepDirection, expectedTangent) => {
        const center = new Point2D(3, 4);
        const endPoint = GeometryUtils.arcEndPoint(center, 5, 90);

        expect(endPoint.x).toBeCloseTo(3);
        expect(endPoint.y).toBeCloseTo(9);
        expect(GeometryUtils.arcEndTangentAngleD(90, sweepDirection)).toBe(expectedTangent);
    });

    describe('Image reference geometry', () => {
        it('uses the top-left point and scaled image dimensions for bounds', () => {
            const image = new ImageReference2D('data:image/png;base64,abc', 40, 20, 10, 15, 2);
            const bounds = image.getBoundingBox();
            expect(bounds.min).toEqual(new Point2D(10, 15));
            expect(bounds.max).toEqual(new Point2D(90, 55));
            expect(image.opacity).toBe(0.5);
        });

        it('transforms its bounds with rigid transforms', () => {
            const image = new ImageReference2D('data:image/png;base64,abc', 10, 5, 0, 0, 1)
                .transformed(Transform2D.rotationAround(new Point2D(0, 0), 90));
            const bounds = image.getBoundingBox();
            expect(bounds.min.x).toBeCloseTo(-5);
            expect(bounds.min.y).toBeCloseTo(0);
            expect(bounds.max.x).toBeCloseTo(0);
            expect(bounds.max.y).toBeCloseTo(10);
            expect(image.fade).toBe(50);
        });
    });
});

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

    it('bounds only the swept section for partial, reverse, wrapped, and full arcs', () => {
        const quarter = new Arc2D(new Point2D(0, 0), 10, 0, 90).getBoundingBox();
        expect(quarter.min.x).toBeCloseTo(0);
        expect(quarter.min.y).toBeCloseTo(0);
        expect(quarter.max.x).toBeCloseTo(10);
        expect(quarter.max.y).toBeCloseTo(10);

        const reverseQuarter = new Arc2D(new Point2D(0, 0), 10, 0, 270, -1).getBoundingBox();
        expect(reverseQuarter.min.x).toBeCloseTo(0);
        expect(reverseQuarter.min.y).toBeCloseTo(-10);
        expect(reverseQuarter.max.x).toBeCloseTo(10);
        expect(reverseQuarter.max.y).toBeCloseTo(0);

        const wrapped = new Arc2D(new Point2D(0, 0), 10, 350, 10).getBoundingBox();
        expect(wrapped.min.x).toBeCloseTo(9.848);
        expect(wrapped.min.y).toBeCloseTo(-1.736);
        expect(wrapped.max.x).toBeCloseTo(10);
        expect(wrapped.max.y).toBeCloseTo(1.736);

        const full = new Arc2D(new Point2D(4, 5), 10, 30, 30, 1, true).getBoundingBox();
        expect(full.min).toEqual(new Point2D(-6, -5));
        expect(full.max).toEqual(new Point2D(14, 15));
    });

    it('calculates swept arc bounds without including the rest of its circle', () => {
        const quarter = new Arc2D(new Point2D(0, 0), 10, 0, 90);
        expect(quarter.getBoundingBox().min.x).toBeCloseTo(0);
        expect(quarter.getBoundingBox().min.y).toBeCloseTo(0);
        expect(quarter.getBoundingBox().max.x).toBeCloseTo(10);
        expect(quarter.getBoundingBox().max.y).toBeCloseTo(10);

        const reverseQuarter = new Arc2D(new Point2D(0, 0), 10, 0, 270, -1);
        expect(reverseQuarter.getBoundingBox().min.x).toBeCloseTo(0);
        expect(reverseQuarter.getBoundingBox().min.y).toBeCloseTo(-10);
        expect(reverseQuarter.getBoundingBox().max.x).toBeCloseTo(10);
        expect(reverseQuarter.getBoundingBox().max.y).toBeCloseTo(0);

        const full = new Arc2D(new Point2D(4, 5), 10, 30, 30, 1, true);
        expect(full.getBoundingBox().min).toEqual(new Point2D(-6, -5));
        expect(full.getBoundingBox().max).toEqual(new Point2D(14, 15));
    });

    it('reflects an arc while preserving its endpoints and sweep direction', () => {
        const arc = new Arc2D(new Point2D(0, 0), 10, 350, 10);
        const reflected = arc.transformed(Transform2D.reflectionAcrossLine(
            new Point2D(0, -1),
            new Point2D(0, 1)
        ));

        expect(reflected.startAngleD).toBeCloseTo(-170);
        expect(reflected.endAngleD).toBeCloseTo(170);
        expect(reflected.sweepDirection).toBe(-1);
        expect(reflected.getSVGPathData()).toContain('A 10 10 0 0 0');
    });

    it('transforms nested shape groups and reference-point construction shapes without mutating sources', () => {
        const sourcePoint = new ReferencePoint2D(new Point2D(1, 2), 'source');
        sourcePoint.addConstructionShape(new Line2D(new Point2D(1, 2), new Point2D(3, 2)));
        const sourceGroup = new ShapeGroup2D(new Map([['point', sourcePoint]]));

        const translated = sourceGroup.transformed(Transform2D.translation(5, -4));
        const translatedPoint = translated.shapes.get('point') as ReferencePoint2D;
        const constructionLine = translatedPoint.constructionShapes[0] as Line2D;

        expect(translatedPoint.point).toEqual(new Point2D(6, -2));
        expect(constructionLine.end).toEqual(new Point2D(8, -2));
        expect(sourcePoint.point).toEqual(new Point2D(1, 2));
    });

    it('rotates around a center, reflects across an arbitrary line, and composes transforms', () => {
        const point = new Point2D(2, 1);
        const rotation = Transform2D.rotationAround(new Point2D(1, 1), 90);
        const reflection = Transform2D.reflectionAcrossLine(new Point2D(0, 0), new Point2D(1, 1));

        expect(rotation.applyToPoint(point).x).toBeCloseTo(1);
        expect(rotation.applyToPoint(point).y).toBeCloseTo(2);
        expect(reflection.applyToPoint(new Point2D(1, 0)).x).toBeCloseTo(0);
        expect(reflection.applyToPoint(new Point2D(1, 0)).y).toBeCloseTo(1);
        expect(Transform2D.translation(3, 4).then(rotation).applyToPoint(new Point2D(1, 1)))
            .toEqual(new Point2D(-3, 4));
    });

    it('transforms text position and orientation under rigid transforms', () => {
        const text = new Text2D(new Point2D(2, 1), 'grainline', 0, false, new Point2D(1, 1));
        const rotated = text.transformed(Transform2D.rotationAround(new Point2D(1, 1), 90));
        const reflected = text.transformed(Transform2D.reflectionAcrossLine(new Point2D(0, 0), new Point2D(0, 1)));

        expect(rotated.position.x).toBeCloseTo(1);
        expect(rotated.position.y).toBeCloseTo(2);
        expect(rotated.rotationD).toBeCloseTo(90);
        expect(rotated.rotationPivot?.x).toBeCloseTo(1);
        expect(rotated.rotationPivot?.y).toBeCloseTo(1);
        expect(reflected.position.x).toBeCloseTo(-2);
        expect(reflected.mirrored).toBe(true);
        expect(reflected.rotationPivot?.x).toBeCloseTo(-1);
        expect(reflected.rotationPivot?.y).toBeCloseTo(1);
    });
});

describe('Polyline2D SVG output', () => {
    it('keeps endpoints, emits one path, reverses, and transforms its segments', () => {
        const polyline = new Polyline2D(
            new Point2D(0, 0),
            new Point2D(0, 1),
            [
                new Line2D(new Point2D(0, 0), new Point2D(1, 0)),
                new Arc2D(new Point2D(0, 0), 1, 0, 90)
            ]
        );

        expect(polyline.pathString).toContain('M 0 0 L 1 0 A 1 1 0 0 1 0 1');
        expect(polyline.reversed().start).toEqual(new Point2D(0, 1));
        expect(polyline.reversed().end).toEqual(new Point2D(0, 0));
        expect(polyline.transformed(Transform2D.translation(3, 4)).start).toEqual(new Point2D(3, 4));
    });
});

describe('CubicBezier2D path geometry', () => {
    it('emits a cubic SVG path and calculates curve bounds from its extrema', () => {
        const curve = new CubicBezier2D(
            new Point2D(0, 0),
            new Point2D(0, 3),
            new Point2D(3, 3),
            new Point2D(3, 0)
        );

        expect(curve.pathString).toBe('M 0 0 C 0 3 3 3 3 0');
        expect(curve.getBoundingBox().min).toEqual(new Point2D(0, 0));
        expect(curve.getBoundingBox().max.x).toBeCloseTo(3);
        expect(curve.getBoundingBox().max.y).toBeCloseTo(2.25);
    });

    it('reverses and transforms all four defining points', () => {
        const curve = new CubicBezier2D(
            new Point2D(0, 0),
            new Point2D(0, 3),
            new Point2D(3, 3),
            new Point2D(3, 0)
        );
        const reversed = curve.reversed();
        const transformed = curve.transformed(Transform2D.translation(4, -2));

        expect(reversed.start).toEqual(curve.end);
        expect(reversed.control1).toEqual(curve.control2);
        expect(reversed.control2).toEqual(curve.control1);
        expect(reversed.end).toEqual(curve.start);
        expect(transformed.start).toEqual(new Point2D(4, -2));
        expect(transformed.control1).toEqual(new Point2D(4, 1));
        expect(transformed.control2).toEqual(new Point2D(7, 1));
        expect(transformed.end).toEqual(new Point2D(7, -2));
    });
});

describe('ReferencePoint2D label styling', () => {
    it('matches its circle diameter and outline color to the element-label format', () => {
        const point = new ReferencePoint2D(new Point2D(1, 2), 'A');

        point.applyElementLabelStyle(6, '#abcdef', 2, 0.5);

        expect(point.pointRadius * 2).toBe(12);
        expect(point.getBoundingBox()).toMatchObject({
            min: new Point2D(-5, -4),
            max: new Point2D(7, 8)
        });
    });
});
