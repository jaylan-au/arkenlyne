import { describe, expect, it } from 'vitest';
import { Arc2D, Line2D, ReferencePoint2D, ShapeGroup2D, Text2D } from './shapes';
import { Point2D, Transform2D } from './geometry';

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
