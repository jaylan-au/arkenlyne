import { describe, expect, it } from 'vitest';
import { DrawnDesignElement, DesignServicesContainer } from './model';
import { ToolCatmullRomSpline } from './tools';
import { CatmullRomSpline2D, CubicBezier2D, ReferencePoint2D } from './shapes';
import { Point2D, Transform2D } from './geometry';
import { restoreOutputShape, serializeOutputShape } from './model-serialization';

const samplePoints = () => [new Point2D(0, 0), new Point2D(3, 0), new Point2D(6, 3), new Point2D(9, 0)];

describe('CatmullRomSpline2D', () => {
    it('passes through every reference point with one cubic segment per interval', () => {
        const points = samplePoints();
        const spline = new CatmullRomSpline2D(points, 0.5);

        expect(spline.segments).toHaveLength(points.length - 1);
        spline.segments.forEach((segment, index) => {
            expect(segment).toBeInstanceOf(CubicBezier2D);
            expect(segment.start).toEqual(points[index]);
            expect(segment.end).toEqual(points[index + 1]);
        });
        expect(spline.start).toEqual(points[0]);
        expect(spline.end).toEqual(points[points.length - 1]);
        expect(spline.pathString.startsWith('M 0 0 C ')).toBe(true);
    });

    it('uses the standard Catmull-Rom tangents at tension 0.5', () => {
        const spline = new CatmullRomSpline2D(samplePoints(), 0.5);
        const middle = spline.segments[1];

        expect(middle.control1.x).toBeCloseTo(4);
        expect(middle.control1.y).toBeCloseTo(0.5);
        expect(middle.control2.x).toBeCloseTo(5);
        expect(middle.control2.y).toBeCloseTo(3);
    });

    it('produces straight segments at zero tension', () => {
        const spline = new CatmullRomSpline2D(samplePoints(), 0);

        spline.segments.forEach(segment => {
            expect(segment.control1).toEqual(segment.start);
            expect(segment.control2).toEqual(segment.end);
        });
    });

    it('reverses and transforms the point list', () => {
        const spline = new CatmullRomSpline2D(samplePoints(), 0.5);
        const reversed = spline.reversed();
        const transformed = spline.transformed(Transform2D.translation(10, -1));

        expect(reversed.start).toEqual(spline.end);
        expect(reversed.end).toEqual(spline.start);
        expect(reversed.tension).toBe(0.5);
        expect(transformed.start).toEqual(new Point2D(10, -1));
        expect(transformed.end).toEqual(new Point2D(19, -1));
        expect(transformed.tension).toBe(0.5);
    });

    it('rejects fewer than two points', () => {
        expect(() => new CatmullRomSpline2D([new Point2D(0, 0)], 0.5)).toThrow();
    });

    it('serializes and restores its points and tension', () => {
        const spline = new CatmullRomSpline2D(samplePoints(), 0.75);

        const restored = restoreOutputShape(serializeOutputShape(spline));

        expect(restored).toBeInstanceOf(CatmullRomSpline2D);
        expect((restored as CatmullRomSpline2D).points).toEqual(samplePoints());
        expect((restored as CatmullRomSpline2D).tension).toBe(0.75);
        expect((restored as CatmullRomSpline2D).pathString).toBe(spline.pathString);
    });

    it('rejects invalid serialized tension', () => {
        expect(restoreOutputShape({ type: 'CatmullRomSpline', points: [{ x: 0, y: 0 }, { x: 1, y: 1 }], tension: -1 })).toBeUndefined();
    });
});

describe('ToolCatmullRomSpline', () => {
    const createPointElements = (designServices: DesignServicesContainer, points: Point2D[]) => points.map((point, index) => {
        const element = new DrawnDesignElement({ id: `spline-point-${index}`, designServices });
        element.setOutputShape(new ReferencePoint2D(point, element.id));
        designServices.designElements.push(element);
        return element;
    });

    it('builds a spline from ordered reference points and tension', () => {
        const designServices = new DesignServicesContainer();
        const sources = createPointElements(designServices, samplePoints());
        const tool = new ToolCatmullRomSpline('TCR', { designServices });
        const element = new DrawnDesignElement({
            id: 'catmull-rom',
            designServices,
            drawingTool: tool,
            inputParameters: [
                { id: 'Points', value: sources },
                { id: 'Tension', value: 0.5 }
            ]
        });
        designServices.designElements.push(element);

        element.executeOrderedUpdate();

        expect(element.outputShape).toBeInstanceOf(CatmullRomSpline2D);
        expect(element.outputShapeType).toBe('Bezier');
        expect(element.getReferencePoint()).toEqual(new Point2D(0, 0));
        expect(designServices.designElementGraph.getDependencies(element.id)).toEqual(sources);
    });

    it('rejects fewer than two points and negative tension', () => {
        const designServices = new DesignServicesContainer();
        const sources = createPointElements(designServices, samplePoints().slice(0, 1));
        const tool = new ToolCatmullRomSpline('TCR', { designServices });

        expect(() => tool.execute(new DrawnDesignElement({ id: 'short', designServices }), {
            Points: sources,
            Tension: 0.5
        })).toThrow();

        const twoPoints = createPointElements(designServices, samplePoints().slice(0, 2));
        expect(() => tool.execute(new DrawnDesignElement({ id: 'negative', designServices }), {
            Points: twoPoints,
            Tension: -0.5
        })).toThrow();
    });
});
