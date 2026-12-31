import { describe, expect, it } from 'vitest';
import { DrawnDesignElement, DrawingToolParameter, DesignBoard, DesignFile, DesignLayer, DesignParameterElement, DesignServicesContainer, DesignStyle, FontFaceProperties, LineStyleDescriptor, PrintedOutputOptions, ToolInputParameterType, TransformOperationElement } from './model';
import { ToolLineSegment, ToolPointAbsolute, ToolPointAtCentroid, ToolPointAtAngleAndDistance, ToolPointAtAngleAndDistanceFromLine, ToolPointAtArcIntersection, ToolPointAtLineArcIntersection, ToolPointBisector, ToolPointDeltaXY, ToolPointIntersectionOfLines, ToolPointIntersectionXY, ToolPointTangentToArcEnd, ToolTranslatedCopy } from './tools';
import { ValueExpression } from './value-expression';
import { GeometryUtils, Point2D } from './geometry';
import { Arc2D, CatmullRomSpline2D, CubicBezier2D, Line2D, Polyline2D, ReferencePoint2D, Text2D } from './shapes';
import { ToolArcBetweenPointsWithHeight, ToolArcFromCenterRadiusAngles, ToolArcFrom3Points, ToolArcWaveBetweenPoints, ToolCubicBezier, ToolFilletBetweenLines, ToolOffsetPolyLine } from './tools';
import { restoreOutputShape, serializeOutputShape } from './model-serialization';
import { ToolTextAtPoint, ToolPrintedMarkerPoint } from './annotation-tools';

describe('Design layer persistence', () => {
    it('round-trips layer visibility and element assignment, and loads legacy unassigned elements', () => {
        const designServices = new DesignServicesContainer();
        const board = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const layer = new DesignLayer({ layerName: 'Draft', visible: false });
        const file = new DesignFile({
            designName: 'Layered',
            designServices,
            designBoards: [board],
            layers: [layer]
        }, false);
        const pointTool = new ToolPointAbsolute('TPA', { designServices });
        designServices.toolLibrary.push(pointTool);
        const element = file.addNewDrawnDesignElement(pointTool, board) as DrawnDesignElement;
        element.designLayers = [layer];
        element.setInputParameterValue('X', 4, false);
        element.setInputParameterValue('Y', 7, false);
        element.executeOrderedUpdate();

        const saved = JSON.parse(file.toJSONForSave());
        expect(saved.layers).toEqual([{ layerName: 'Draft', visible: false }]);
        expect(saved.designElements[0].designLayerNames).toEqual(['Draft']);

        const restored = DesignFile.fromJSONForLoad(
            saved,
            new DesignServicesContainer({ toolLibrary: [new ToolPointAbsolute('TPA')] })
        );
        const restoredElement = restored.designElements[0] as DrawnDesignElement;
        expect(restored.layers[0].visible).toBe(false);
        expect(restoredElement.designLayers).toEqual([restored.layers[0]]);

        delete saved.designElements[0].designLayerNames;
        const legacy = DesignFile.fromJSONForLoad(
            saved,
            new DesignServicesContainer({ toolLibrary: [new ToolPointAbsolute('TPA')] })
        );
        expect((legacy.designElements[0] as DrawnDesignElement).designLayers).toBeUndefined();
    });
});

describe('DrawnDesignElement display names', () => {
    it('uses the ID when unnamed and includes both ID and name in the full display name', () => {
        const element = new DrawnDesignElement({ id: 'point-1' });
        expect(element.getDisplayName()).toBe('point-1');
        expect(element.getFullDisplayName()).toBe('point-1');

        element.name = 'Waist point';
        expect(element.getDisplayName()).toBe('Waist point');
        expect(element.getFullDisplayName()).toBe('point-1 (Waist point)');
    });
});

describe('DrawnDesignElement input updates', () => {
    it('builds a cubic Bézier from live reference-point inputs', () => {
        const designServices = new DesignServicesContainer();
        const sourcePoints = [
            new Point2D(0, 0),
            new Point2D(0, 5),
            new Point2D(10, 5),
            new Point2D(10, 0)
        ].map((point, index) => {
            const element = new DrawnDesignElement({ id: `bezier-point-${index}`, designServices });
            element.setOutputShape(new ReferencePoint2D(point, element.id));
            designServices.designElements.push(element);
            return element;
        });
        const tool = new ToolCubicBezier('TCB', { designServices });
        const element = new DrawnDesignElement({
            id: 'cubic-bezier',
            designServices,
            drawingTool: tool,
            inputParameters: ['Start', 'Control1', 'Control2', 'End'].map((id, index) => ({
                id,
                value: sourcePoints[index]
            }))
        });
        designServices.designElements.push(element);

        element.executeOrderedUpdate();

        expect(element.outputShape).toBeInstanceOf(CubicBezier2D);
        expect(element.outputShapeType).toBe('Bezier');
        expect((element.outputShape as CubicBezier2D).control1).toEqual(new Point2D(0, 5));
        expect(designServices.designElementGraph.getDependencies(element.id)).toEqual(sourcePoints);

        sourcePoints[1].setOutputShape(new ReferencePoint2D(new Point2D(-2, 6), sourcePoints[1].id));
        element.executeOrderedUpdate();
        expect((element.outputShape as CubicBezier2D).control1).toEqual(new Point2D(-2, 6));
        expect(element.getReferencePoint()).toEqual(new Point2D(0, 0));
    });

    it('serializes and restores cubic Bézier output geometry', () => {
        const curve = new CubicBezier2D(
            new Point2D(1, 2),
            new Point2D(3, 4),
            new Point2D(5, 6),
            new Point2D(7, 8)
        );

        const restored = restoreOutputShape(serializeOutputShape(curve));

        expect(restored).toBeInstanceOf(CubicBezier2D);
        expect(restored).toMatchObject({
            start: new Point2D(1, 2),
            control1: new Point2D(3, 4),
            control2: new Point2D(5, 6),
            end: new Point2D(7, 8)
        });
    });

    it('uses a configurable standard style for reference points', () => {
        const originalStyle = ReferencePoint2D.standardStyle;
        try {
            ReferencePoint2D.setStandardStyle({ strokeColor: '#112233', strokeWidth: 2 });
            expect(ReferencePoint2D.standardStyle).toMatchObject({
                strokeColor: '#112233',
                strokeWidth: 2
            });
        } finally {
            ReferencePoint2D.setStandardStyle(originalStyle);
        }
    });

    it('uses the selected design style, falling back to the local style', () => {
        const localStyle = new LineStyleDescriptor({ lineColor: '#123456', lineWidth: 2 });
        const designStyle = new DesignStyle({
            styleName: 'Bold',
            styleDescriptor: new LineStyleDescriptor({ lineColor: '#abcdef', lineWidth: 3 })
        });
        const element = new DrawnDesignElement({ localStyle, designStyle });

        expect(element.getEffectiveStyle()).toBe(designStyle.styleDescriptor);
        element.designStyle = undefined;
        expect(element.getEffectiveStyle()).toBe(localStyle);
    });

    it('places a point at the centroid of design-element reference points', () => {
        const first = new DrawnDesignElement({ id: 'first-point' });
        first.setOutputShape(new ReferencePoint2D(new Point2D(0, 0), first.id));
        const second = new DrawnDesignElement({ id: 'second-point' });
        second.setOutputShape(new ReferencePoint2D(new Point2D(12, 0), second.id));
        const third = new DrawnDesignElement({ id: 'line-reference' });
        third.setReferencePoint(new Point2D(6, 12));
        third.setOutputShape(new Line2D(new Point2D(0, 12), new Point2D(12, 12)));
        const outputElement = new DrawnDesignElement({ id: 'centroid' });
        const output = new ToolPointAtCentroid('TPAC').execute(outputElement, { Points: [first, second, third] }) as ReferencePoint2D;

        expect(output.point).toEqual(new Point2D(6, 4));
        expect(outputElement.getReferencePoint()).toEqual(new Point2D(6, 4));
        expect(outputElement.outputShape).toBe(output);
    });

    it('requires centroid inputs to have reference points', () => {
        const tool = new ToolPointAtCentroid('TPAC');
        const outputElement = new DrawnDesignElement({ id: 'centroid' });
        expect(() => tool.execute(outputElement, { Points: [] })).toThrow(/At least one design element/);
        expect(() => tool.execute(outputElement, { Points: [new DrawnDesignElement({ id: 'missing-reference' })] }))
            .toThrow(/finite reference point/);
    });

    it('evaluates registered functions in design parameter scope', () => {
        const designServices = new DesignServicesContainer();
        designServices.expressionFunctionRegistry.register({
            path: 'geometry.double',
            displayName: 'Double',
            signature: 'double(value)',
            implementation: value => value * 2
        });
        const parameter = new DesignParameterElement({ id: 'function-result', designServices });
        parameter.setExpressionString('cad.geometry.double(6)');
        designServices.designElements.push(parameter);

        parameter.executeOrderedUpdate();

        expect(parameter.getValue()).toBe(12);
        expect(parameter.valueExpression.dependsOnElements()).toEqual([]);
    });

    it('creates an arc between two selected points at the requested height', () => {
        const designServices = new DesignServicesContainer();
        const pointA = new ReferencePoint2D(new Point2D(0, 0), 'A');
        const pointB = new ReferencePoint2D(new Point2D(10, 0), 'B');
        const tool = new ToolArcBetweenPointsWithHeight('TABPWH', { designServices });
        const element = new DrawnDesignElement({
            id: 'arc-height',
            designServices,
            drawingTool: tool,
            inputParameters: [
                { id: 'PointA', value: pointA },
                { id: 'PointB', value: pointB },
                { id: 'Height', value: 2 }
            ]
        });

        element.executeOrderedUpdate();

        expect(element.outputShape).toBeInstanceOf(Arc2D);
        expect(element.outputShapeType).toBe('Arc');
        expect((element.outputShape as Arc2D).center.x).toBeCloseTo(5);
        expect((element.outputShape as Arc2D).center.y).toBeCloseTo(5.25);
    });

    it('creates a reference point where two arc segments intersect', () => {
        const firstArc = new DrawnDesignElement({ id: 'first-arc' });
        firstArc.outputShape = new Arc2D(new Point2D(0, 0), 5, 0, 180);
        const secondArc = new DrawnDesignElement({ id: 'second-arc' });
        secondArc.outputShape = new Arc2D(new Point2D(6, 0), 5, 0, 180);
        const element = new DrawnDesignElement({ id: 'arc-intersection' });
        expect(new ToolPointAtArcIntersection('TPAI').getToolParameters().map(parameter => parameter.acceptedOutputShapeType))
            .toEqual(['Arc', 'Arc']);

        const output = new ToolPointAtArcIntersection('TPAI').execute(element, {
            ArcA: firstArc,
            ArcB: secondArc
        }) as ReferencePoint2D;

        expect(output.point.x).toBeCloseTo(3);
        expect(output.point.y).toBeCloseTo(4);
        expect(output.constructionShapes).toHaveLength(0);
        expect(element.getReferencePoint()).toEqual(output.point);
    });

    it('throws when the selected arc segments do not intersect', () => {
        const firstArc = new DrawnDesignElement({ id: 'first-arc' });
        firstArc.outputShape = new Arc2D(new Point2D(0, 0), 5, 0, 90);
        const secondArc = new DrawnDesignElement({ id: 'second-arc' });
        secondArc.outputShape = new Arc2D(new Point2D(6, 0), 5, 180, 270);

        expect(() => new ToolPointAtArcIntersection('TPAI').execute(new DrawnDesignElement({ id: 'miss' }), {
            ArcA: firstArc,
            ArcB: secondArc
        })).toThrow(/arcs do not intersect/);
    });

    it('creates a reference point where an infinite line intersects an arc', () => {
        const arc = new DrawnDesignElement({ id: 'arc' });
        arc.outputShape = new Arc2D(new Point2D(0, 0), 5, 0, 180);
        const linePointA = new ReferencePoint2D(new Point2D(0, -10), 'line-a');
        const linePointB = new ReferencePoint2D(new Point2D(0, 10), 'line-b');
        const element = new DrawnDesignElement({ id: 'line-arc-intersection' });

        const output = new ToolPointAtLineArcIntersection('TPLAI').execute(element, {
            Arc: arc,
            LinePointA: linePointA,
            LinePointB: linePointB
        }) as ReferencePoint2D;

        expect(output.point.x).toBeCloseTo(0);
        expect(output.point.y).toBeCloseTo(5);
        expect(output.constructionShapes).toHaveLength(2);
        expect(element.getReferencePoint()).toEqual(output.point);
    });

    it('throws when the line does not intersect the selected arc segment', () => {
        const arc = new DrawnDesignElement({ id: 'arc' });
        arc.outputShape = new Arc2D(new Point2D(0, 0), 5, 0, 90);
        expect(() => new ToolPointAtLineArcIntersection('TPLAI').execute(new DrawnDesignElement({ id: 'miss' }), {
            Arc: arc,
            LinePointA: new ReferencePoint2D(new Point2D(-10, -2), 'line-a'),
            LinePointB: new ReferencePoint2D(new Point2D(10, -2), 'line-b')
        })).toThrow(/line and arc do not intersect/);
    });

    it('creates a two-arc wave through the requested line crossing point and angle', () => {
        const start = new ReferencePoint2D(new Point2D(0, 0), 'A');
        const end = new ReferencePoint2D(new Point2D(10, 0), 'B');
        const element = new DrawnDesignElement({ id: 'arc-wave' });
        const output = new ToolArcWaveBetweenPoints('TAWP').execute(element, {
            Start: start,
            End: end,
            LineCrossingRatio: 0.25,
            CrossingAngle: 45
        }) as Polyline2D;
        const [startArc, endArc] = output.segments as Arc2D[];
        const arcPoint = (arc: Arc2D, angleD: number) => new Point2D(
            arc.center.x + arc.radius * Math.cos(angleD * Math.PI / 180),
            arc.center.y + arc.radius * Math.sin(angleD * Math.PI / 180)
        );

        expect(output.segments.length).toBe(2);
        expect(output.start).toEqual(start.point);
        expect(output.end).toEqual(end.point);
        expect(arcPoint(startArc, startArc.startAngleD).x).toBeCloseTo(start.point.x);
        expect(arcPoint(startArc, startArc.startAngleD).y).toBeCloseTo(start.point.y);
        expect(arcPoint(startArc, startArc.endAngleD).x).toBeCloseTo(2.5);
        expect(arcPoint(startArc, startArc.endAngleD).y).toBeCloseTo(0);
        expect(arcPoint(endArc, endArc.startAngleD).x).toBeCloseTo(2.5);
        expect(arcPoint(endArc, endArc.startAngleD).y).toBeCloseTo(0);
        expect(arcPoint(endArc, endArc.endAngleD).x).toBeCloseTo(end.point.x);
        expect(arcPoint(endArc, endArc.endAngleD).y).toBeCloseTo(end.point.y);
        expect(startArc.sweepDirection).toBe(-1);
        expect(endArc.sweepDirection).toBe(1);
        expect(startArc.center.y).toBeLessThan(0);
        expect(endArc.center.y).toBeGreaterThan(0);
        expect(element.getReferencePoint()).toEqual(end.point);
    });

    it.each([
        [45, false, 1],
        [-45, false, -1],
        [45, true, 1],
        [-45, true, -1]
    ] as const)('keeps wave arc sides consistent for angle %i and reversed direction %s', (crossingAngle, reversed, forwardSide) => {
        const startPoint = new Point2D(reversed ? 10 : 0, 0);
        const endPoint = new Point2D(reversed ? 0 : 10, 0);
        const expectedSide = forwardSide * (reversed ? -1 : 1);
        const start = new ReferencePoint2D(startPoint, 'A');
        const end = new ReferencePoint2D(endPoint, 'B');
        const output = new ToolArcWaveBetweenPoints('TAWP').execute(new DrawnDesignElement({ id: 'arc-wave' }), {
            Start: start,
            End: end,
            LineCrossingRatio: 0.25,
            CrossingAngle: crossingAngle
        }) as Polyline2D;
        const [startArc, endArc] = output.segments as Arc2D[];
        const crossingPoint = new Point2D(
            startPoint.x + (endPoint.x - startPoint.x) * 0.25,
            startPoint.y + (endPoint.y - startPoint.y) * 0.25
        );
        const arcPoint = (arc: Arc2D, angleD: number) => new Point2D(
            arc.center.x + arc.radius * Math.cos(angleD * Math.PI / 180),
            arc.center.y + arc.radius * Math.sin(angleD * Math.PI / 180)
        );
        const sideOfArc = (arc: Arc2D, chordStart: Point2D, chordEnd: Point2D) => {
            const midpoint = arcPoint(arc, (arc.startAngleD + arc.endAngleD) / 2);
            return Math.sign(
                (chordEnd.x - chordStart.x) * (midpoint.y - chordStart.y) -
                (chordEnd.y - chordStart.y) * (midpoint.x - chordStart.x)
            );
        };

        expect(arcPoint(startArc, startArc.startAngleD).x).toBeCloseTo(startPoint.x);
        expect(arcPoint(startArc, startArc.startAngleD).y).toBeCloseTo(startPoint.y);
        expect(arcPoint(startArc, startArc.endAngleD).x).toBeCloseTo(crossingPoint.x);
        expect(arcPoint(startArc, startArc.endAngleD).y).toBeCloseTo(crossingPoint.y);
        expect(arcPoint(endArc, endArc.startAngleD).x).toBeCloseTo(crossingPoint.x);
        expect(arcPoint(endArc, endArc.startAngleD).y).toBeCloseTo(crossingPoint.y);
        expect(arcPoint(endArc, endArc.endAngleD).x).toBeCloseTo(endPoint.x);
        expect(arcPoint(endArc, endArc.endAngleD).y).toBeCloseTo(endPoint.y);
        expect(sideOfArc(startArc, startPoint, crossingPoint)).toBe(expectedSide);
        expect(sideOfArc(endArc, crossingPoint, endPoint)).toBe(-expectedSide);
        expect(startArc.sweepDirection).toBe(expectedSide > 0 ? -1 : 1);
        expect(endArc.sweepDirection).toBe(expectedSide > 0 ? 1 : -1);
    });

    it('mirrors the default wave when the start and end points are reversed', () => {
        const tool = new ToolArcWaveBetweenPoints('TAWP');
        const start = new ReferencePoint2D(new Point2D(0, 0), 'A');
        const end = new ReferencePoint2D(new Point2D(10, 0), 'B');
        const forward = tool.execute(new DrawnDesignElement({ id: 'forward-wave' }), {
            Start: start,
            End: end,
            LineCrossingRatio: 0.5,
            CrossingAngle: 45
        }) as Polyline2D;
        const reversed = tool.execute(new DrawnDesignElement({ id: 'reversed-wave' }), {
            Start: end,
            End: start,
            LineCrossingRatio: 0.5,
            CrossingAngle: 45
        }) as Polyline2D;
        const [forwardStartArc, forwardEndArc] = forward.segments as Arc2D[];
        const [reversedStartArc, reversedEndArc] = reversed.segments as Arc2D[];

        expect(reversedStartArc.center.x).toBeCloseTo(forwardEndArc.center.x);
        expect(reversedStartArc.center.y).toBeCloseTo(-forwardEndArc.center.y);
        expect(reversedStartArc.radius).toBeCloseTo(forwardEndArc.radius);
        expect(reversedEndArc.center.x).toBeCloseTo(forwardStartArc.center.x);
        expect(reversedEndArc.center.y).toBeCloseTo(-forwardStartArc.center.y);
        expect(reversedEndArc.radius).toBeCloseTo(forwardStartArc.radius);
    });

    it('rejects invalid crossing ratios, angles, and coincident endpoints', () => {
        const start = new ReferencePoint2D(new Point2D(0, 0), 'A');
        const end = new ReferencePoint2D(new Point2D(10, 0), 'B');
        const tool = new ToolArcWaveBetweenPoints('TAWP');
        const element = new DrawnDesignElement({ id: 'arc-wave' });

        expect(() => tool.execute(element, { Start: start, End: end, LineCrossingRatio: 0, CrossingAngle: 45 }))
            .toThrow(/crossing ratio/);
        expect(() => tool.execute(element, { Start: start, End: end, LineCrossingRatio: 0.5, CrossingAngle: 91 }))
            .toThrow(/Crossing angle/);
        expect(() => tool.execute(element, { Start: start, End: end, LineCrossingRatio: 0.5, CrossingAngle: -91 }))
            .toThrow(/Crossing angle/);
        expect(() => tool.execute(element, { Start: start, End: end, LineCrossingRatio: 0.5, CrossingAngle: 0 }))
            .toThrow(/Crossing angle/);
        expect(() => tool.execute(element, {
            Start: start,
            End: new ReferencePoint2D(new Point2D(0, 0), 'same'),
            LineCrossingRatio: 0.5,
            CrossingAngle: 45
        })).toThrow(/distinct/);
    });

    it.each([
        [1, -1],
        [-1, 1]
    ] as const)('creates a point at an offset from the arc-end tangent for sweep direction %i', (sweepDirection, expectedXSign) => {
        const arcElement = new DrawnDesignElement({ id: 'source-arc' });
        arcElement.outputShape = new Arc2D(new Point2D(0, 0), 10, 0, 90, sweepDirection);
        const tool = new ToolPointTangentToArcEnd('TPTAE');
        const element = new DrawnDesignElement({ id: 'tangent-point' });

        const output = tool.execute(element, {
            Arc: arcElement,
            Angle: 30,
            Distance: 4
        }) as ReferencePoint2D;

        expect(output).toBeInstanceOf(ReferencePoint2D);
        expect(output.point.x).toBeCloseTo(expectedXSign * 4 * Math.cos(Math.PI / 6));
        expect(output.point.y).toBeCloseTo(10 + (sweepDirection === 1 ? -1 : 1) * 2);
        expect(output.constructionShapes).toHaveLength(1);
        expect(element.getReferencePoint()).toEqual(output.point);
    });

    it('rejects a selected design element that does not contain an arc', () => {
        const tool = new ToolPointTangentToArcEnd('TPTAE');
        expect(() => tool.execute(new DrawnDesignElement({ id: 'target' }), {
            Arc: new DrawnDesignElement({ id: 'not-arc' }),
            Angle: 0,
            Distance: 1
        })).toThrow(/containing an arc/);
    });

    it('places an arc with negative height on the opposite side of the chord', () => {
        const designServices = new DesignServicesContainer();
        const pointA = new ReferencePoint2D(new Point2D(0, 0), 'A');
        const pointB = new ReferencePoint2D(new Point2D(10, 0), 'B');
        const tool = new ToolArcBetweenPointsWithHeight('TABPWH', { designServices });
        const element = new DrawnDesignElement({
            id: 'negative-arc-height',
            designServices,
            drawingTool: tool,
            inputParameters: [
                { id: 'PointA', value: pointA },
                { id: 'PointB', value: pointB },
                { id: 'Height', value: -2 }
            ]
        });

        element.executeOrderedUpdate();

        const arc = element.outputShape as Arc2D;
        expect(arc.center.x).toBeCloseTo(5);
        expect(arc.center.y).toBeCloseTo(-5.25);
        expect(arc.sweepDirection).toBe(-1);
        const midpointAngle = (arc.startAngleD + arc.endAngleD) / 2 * Math.PI / 180;
        expect(arc.center.y + arc.radius * Math.sin(midpointAngle)).toBeCloseTo(2);
        expect(arc.getSVGPathData()).toContain(' 0 0 0 10 0');
    });

    it('creates a tangent fillet arc between two lines', () => {
        const designServices = new DesignServicesContainer();
        const tool = new ToolFilletBetweenLines('TFBL', { designServices });
        const element = new DrawnDesignElement({
            id: 'fillet',
            designServices,
            drawingTool: tool,
            inputParameters: [
                { id: 'PointA', value: new ReferencePoint2D(new Point2D(0, 0), 'A') },
                { id: 'Corner', value: new ReferencePoint2D(new Point2D(0, 10), 'B') },
                { id: 'PointC', value: new ReferencePoint2D(new Point2D(10, 10), 'C') },
                { id: 'Radius', value: 1 }
            ]
        });

        element.executeOrderedUpdate();

        expect(element.outputShape).toBeInstanceOf(Arc2D);
        expect((element.outputShape as Arc2D).center.x).toBeCloseTo(1);
        expect((element.outputShape as Arc2D).center.y).toBeCloseTo(9);
        expect((element.outputShape as Arc2D).radius).toBe(1);
    });

    it('adds a construction line from the middle point to the bisector output', () => {
        const designServices = new DesignServicesContainer();
        const tool = new ToolPointBisector('TPB', { designServices });
        const points = [
            new DrawnDesignElement({ id: 'a', designServices }),
            new DrawnDesignElement({ id: 'b', designServices }),
            new DrawnDesignElement({ id: 'c', designServices })
        ];
        [new Point2D(0, 0), new Point2D(10, 0), new Point2D(10, 10)].forEach((point, index) => {
            points[index].setReferencePoint(point);
            points[index].outputShape = new ReferencePoint2D(point, points[index].id);
        });
        designServices.designElements.push(...points);
        const element = new DrawnDesignElement({
            id: 'bisector',
            designServices,
            drawingTool: tool,
            inputParameters: [
                { id: 'PointA', value: points[0] },
                { id: 'PointB', value: points[1] },
                { id: 'PointC', value: points[2] },
                { id: 'Length', value: 5 }
            ]
        });

        element.executeOrderedUpdate();

        expect(tool.version).toBe(2);
        expect(tool.getToolParameters().find(parameter => parameter.id === 'Length')?.defaultValue).toBe(50);
        expect(element.outputShape).toBeInstanceOf(ReferencePoint2D);
        const pointShape = element.outputShape as ReferencePoint2D;
        expect(pointShape.point.x).toBeCloseTo(10 - 5 / Math.sqrt(2));
        expect(pointShape.point.y).toBeCloseTo(5 / Math.sqrt(2));
        expect(pointShape.constructionShapes).toHaveLength(1);
        expect(pointShape.constructionShapes[0]).toBeInstanceOf(Line2D);
        expect((pointShape.constructionShapes[0] as Line2D).start).toEqual(points[1].referencePoint);
        expect((pointShape.constructionShapes[0] as Line2D).end).toEqual(element.referencePoint);
    });

    it('places a negative bisector length outside the angle and handles angle wraparound', () => {
        const designServices = new DesignServicesContainer();
        const pointB = new Point2D(0, 0);
        const points = [
            new ReferencePoint2D(new Point2D(Math.cos(170 * Math.PI / 180), Math.sin(170 * Math.PI / 180)), 'a'),
            new ReferencePoint2D(pointB, 'b'),
            new ReferencePoint2D(new Point2D(Math.cos(-170 * Math.PI / 180), Math.sin(-170 * Math.PI / 180)), 'c')
        ];
        const element = new DrawnDesignElement({
            id: 'bisector',
            designServices,
            drawingTool: new ToolPointBisector('TPB', { designServices }),
            inputParameters: [
                { id: 'PointA', value: points[0] },
                { id: 'PointB', value: points[1] },
                { id: 'PointC', value: points[2] },
                { id: 'Length', value: -10 }
            ]
        });

        element.executeOrderedUpdate();

        expect(element.referencePoint.x).toBeCloseTo(10);
        expect(element.referencePoint.y).toBeCloseTo(0);
    });

    it('adds a construction line from Point A to angle-from-line output', () => {
        const designServices = new DesignServicesContainer();
        const pointA = new DrawnDesignElement({ id: 'a', designServices });
        const pointB = new DrawnDesignElement({ id: 'b', designServices });
        pointA.setReferencePoint(new Point2D(0, 0));
        pointB.setReferencePoint(new Point2D(10, 0));
        pointA.outputShape = new ReferencePoint2D(pointA.referencePoint, pointA.id);
        pointB.outputShape = new ReferencePoint2D(pointB.referencePoint, pointB.id);
        designServices.designElements.push(pointA, pointB);
        const element = new DrawnDesignElement({
            id: 'offset-point',
            designServices,
            drawingTool: new ToolPointAtAngleAndDistanceFromLine('TPAADFL', { designServices }),
            inputParameters: [
                { id: 'PointA', value: pointA },
                { id: 'PointB', value: pointB },
                { id: 'AngleD', value: 90 },
                { id: 'Distance', value: 5 }
            ]
        });

        element.executeOrderedUpdate();

        expect(element.outputShape).toBeInstanceOf(ReferencePoint2D);
        const pointShape = element.outputShape as ReferencePoint2D;
        expect(pointShape.constructionShapes).toHaveLength(1);
        expect((pointShape.constructionShapes[0] as Line2D).start).toEqual(pointA.referencePoint);
        expect((pointShape.constructionShapes[0] as Line2D).end).toEqual(element.referencePoint);
    });

    it('adds source geometry lines to XY and line-intersection outputs', () => {
        const designServices = new DesignServicesContainer();
        const points = [
            new DrawnDesignElement({ id: 'a', designServices }),
            new DrawnDesignElement({ id: 'b', designServices }),
            new DrawnDesignElement({ id: 'c', designServices }),
            new DrawnDesignElement({ id: 'd', designServices })
        ];
        [new Point2D(0, 0), new Point2D(10, 10), new Point2D(0, 10), new Point2D(10, 0)].forEach((point, index) => {
            points[index].setReferencePoint(point);
            points[index].outputShape = new ReferencePoint2D(point, points[index].id);
        });
        designServices.designElements.push(...points);

        const xy = new DrawnDesignElement({
            id: 'xy',
            designServices,
            drawingTool: new ToolPointIntersectionXY('TPIXY', { designServices }),
            inputParameters: [{ id: 'PointX', value: points[1] }, { id: 'PointY', value: points[2] }]
        });
        xy.executeOrderedUpdate();
        expect(xy.outputShape).toBeInstanceOf(ReferencePoint2D);
        const xyShape = xy.outputShape as ReferencePoint2D;
        expect(xyShape.constructionShapes).toHaveLength(2);
        expect((xyShape.constructionShapes[0] as Line2D).end).toEqual(xy.referencePoint);
        expect((xyShape.constructionShapes[1] as Line2D).end).toEqual(xy.referencePoint);

        const intersection = new DrawnDesignElement({
            id: 'intersection',
            designServices,
            drawingTool: new ToolPointIntersectionOfLines('TPIOL', { designServices }),
            inputParameters: [
                { id: 'Line1Point1', value: points[0] },
                { id: 'Line1Point2', value: points[1] },
                { id: 'Line2Point1', value: points[2] },
                { id: 'Line2Point2', value: points[3] }
            ]
        });
        intersection.executeOrderedUpdate();
        expect(intersection.outputShape).toBeInstanceOf(ReferencePoint2D);
        const intersectionShape = intersection.outputShape as ReferencePoint2D;
        expect(intersectionShape.constructionShapes).toHaveLength(2);
        expect((intersectionShape.constructionShapes[0] as Line2D).start).toEqual(points[0].referencePoint);
        expect((intersectionShape.constructionShapes[0] as Line2D).end).toEqual(points[1].referencePoint);
        expect((intersectionShape.constructionShapes[1] as Line2D).start).toEqual(points[2].referencePoint);
        expect((intersectionShape.constructionShapes[1] as Line2D).end).toEqual(points[3].referencePoint);

        const intersectionWithoutLines = new DrawnDesignElement({
            id: 'intersection-without-lines',
            designServices,
            drawingTool: new ToolPointIntersectionOfLines('TPIOL', { designServices }),
            inputParameters: [
                { id: 'Line1Point1', value: points[0] },
                { id: 'Line1Point2', value: points[1] },
                { id: 'Line2Point1', value: points[2] },
                { id: 'Line2Point2', value: points[3] },
                { id: 'ShowLines', value: false }
            ]
        });
        intersectionWithoutLines.executeOrderedUpdate();
        expect(intersectionWithoutLines.outputShape).toBeInstanceOf(ReferencePoint2D);
        expect((intersectionWithoutLines.outputShape as ReferencePoint2D).constructionShapes).toHaveLength(0);
    });

    it('creates an arc from the selected center design element reference point', () => {
        const designServices = new DesignServicesContainer();
        const center = new DrawnDesignElement({ id: 'center', designServices });
        center.setReferencePoint(new Point2D(12, 18));
        center.outputShape = new ReferencePoint2D(center.referencePoint, center.id);
        designServices.designElements.push(center);

        const element = new DrawnDesignElement({
            id: 'arc',
            designServices,
            drawingTool: new ToolArcFromCenterRadiusAngles('TACRA', { designServices }),
            inputParameters: [
                { id: 'Center', value: center },
                { id: 'Radius', value: 10 },
                { id: 'StartAngle', value: 0 },
                { id: 'EndAngle', value: 90 }
            ]
        });
        designServices.designElements.push(element);
        element.executeOrderedUpdate();

        expect(element.outputShape).toBeInstanceOf(Arc2D);
        expect((element.outputShape as Arc2D).center).toEqual(center.referencePoint);
    });

    it('creates a point at X/Y offsets from its selected reference point', () => {
        const designServices = new DesignServicesContainer();
        const origin = new DrawnDesignElement({ id: 'origin', designServices });
        origin.setReferencePoint(new Point2D(10, 20));
        origin.outputShape = new ReferencePoint2D(origin.referencePoint, origin.id);
        designServices.designElements.push(origin);
        const deltaPoint = new DrawnDesignElement({
            id: 'delta-point',
            designServices,
            drawingTool: new ToolPointDeltaXY('TPDXY', { designServices }),
            inputParameters: [
                { id: 'From', value: origin },
                { id: 'DeltaX', value: 3 },
                { id: 'DeltaY', value: -5 }
            ]
        });
        designServices.designElements.push(deltaPoint);

        deltaPoint.executeOrderedUpdate();

        expect(deltaPoint.getReferencePoint()).toEqual(new Point2D(13, 15));
        expect(deltaPoint.outputShape).toBeInstanceOf(ReferencePoint2D);
        expect(designServices.designElementGraph.getDependencies(deltaPoint.id)).toEqual([origin]);
    });

    it('resolves value expressions for the arc radius and both angles', () => {
        const designServices = new DesignServicesContainer();
        const parameters = [
            new DesignParameterElement({
                id: 'radius-param',
                name: 'radius',
                designServices,
                valueExpression: new ValueExpression('12', { designServices })
            }),
            new DesignParameterElement({
                id: 'start-angle-param',
                name: 'startAngle',
                designServices,
                valueExpression: new ValueExpression('30', { designServices })
            }),
            new DesignParameterElement({
                id: 'end-angle-param',
                name: 'endAngle',
                designServices,
                valueExpression: new ValueExpression('120', { designServices })
            })
        ];
        for (const parameter of parameters) {
            designServices.designElements.push(parameter);
            parameter.executeOrderedUpdate();
        }

        const center = new DrawnDesignElement({ id: 'center', designServices });
        center.setReferencePoint(new Point2D(4, 5));
        center.outputShape = new ReferencePoint2D(center.referencePoint, center.id);
        designServices.designElements.push(center);

        const tool = new ToolArcFromCenterRadiusAngles('TACRA', { designServices });
        const arcElement = new DrawnDesignElement({
            id: 'expression-arc',
            designServices,
            drawingTool: tool,
            inputParameters: [
                { id: 'Center', value: center },
                { id: 'Radius', value: new ValueExpression('params.radius') },
                { id: 'StartAngle', value: new ValueExpression('params.startAngle') },
                { id: 'EndAngle', value: new ValueExpression('params.endAngle') }
            ]
        });
        designServices.designElements.push(arcElement);

        arcElement.executeOrderedUpdate();

        expect(arcElement.outputShape).toBeInstanceOf(Arc2D);
        expect(arcElement.outputShape).toMatchObject({
            center: new Point2D(4, 5),
            radius: 12,
            startAngleD: 30,
            endAngleD: 120
        });
        expect(designServices.designElementGraph.getDependencies(arcElement.id)).toEqual([
            center,
            ...parameters
        ]);
    });

    it('defers tool execution until required reference-point inputs are supplied', () => {
        const tool = new ToolPointAtAngleAndDistance('TPAAD');
        const element = tool.createNewDesignElement(new DesignBoard({ idPrefix: 'A' }));

        expect(element.outputShape).toBeUndefined();

        element.setInputParameterValue('From', new ReferencePoint2D(new Point2D(10, 10), 'source'), false);
        element.setInputParameterValue('Distance', 5, false);
        element.executeOrderedUpdate();

        const diagonalOffset = 5 / Math.sqrt(2);
        expect(element.referencePoint.x).toBeCloseTo(10 + diagonalOffset);
        expect(element.referencePoint.y).toBeCloseTo(10 + diagonalOffset);
    });

    it('evaluates expression inputs in scope and records design parameter dependencies', () => {
        const designServices = new DesignServicesContainer();
        const parameter = new DesignParameterElement({ id: 'waist', name: 'waist', designServices });
        parameter.setExpressionString('96');
        designServices.designElements.push(parameter);
        parameter.executeOrderedUpdate();

        const tool = new ToolPointAbsolute('TPA');
        const element = new DrawnDesignElement({
            id: 'point',
            drawingTool: tool,
            designServices,
            inputParameters: [
                { id: 'X', value: new ValueExpression('params.waist / 4') },
                { id: 'Y', value: 0 }
            ]
        });
        designServices.designElements.push(element);

        element.executeOrderedUpdate();

        expect(element.referencePoint.x).toBe(24);
        expect(designServices.designElementGraph.getDependencies(element.id)).toEqual([parameter]);
    });

    it('resolves parameter text templates and registers dependencies on the owning element', () => {
        const designServices = new DesignServicesContainer();
        const parameter = new DesignParameterElement({ id: 'waist', name: 'waist', designServices });
        parameter.setExpressionString('96');
        designServices.designElements.push(parameter);
        parameter.executeOrderedUpdate();

        const textTool = new ToolTextAtPoint('TTAP', { designServices });
        const markerTool = new ToolPrintedMarkerPoint('TPMP', { designServices });
        expect(textTool.getToolParameters().find(value => value.id === 'Text')?.acceptsParameterTemplates).toBe(true);
        expect(markerTool.getToolParameters().find(value => value.id === 'Label')?.acceptsParameterTemplates).toBe(true);

        const element = new DrawnDesignElement({
            id: 'text',
            drawingTool: textTool,
            designServices,
            inputParameters: [
                { id: 'At', value: new ReferencePoint2D(new Point2D(0, 0), 'anchor') },
                { id: 'X', value: 0 },
                { id: 'Y', value: 0 },
                { id: 'Angle', value: 0 },
                { id: 'Text', value: 'Waist: {{params.waist}} cm' }
            ]
        });
        designServices.designElements.push(element);
        element.executeOrderedUpdate();

        expect((element.outputShape as Text2D).text).toBe('Waist: 96 cm');
        expect(designServices.designElementGraph.getDependencies(element.id)).toEqual([parameter]);

        parameter.setExpressionString('100');
        parameter.executeOrderedUpdate();
        element.executeOrderedUpdate();

        expect((element.outputShape as Text2D).text).toBe('Waist: 100 cm');
    });

    it('evaluates reference-point outputs and records their source element dependency', () => {
        const designServices = new DesignServicesContainer();
        const source = new DrawnDesignElement({
            id: 'source-point',
            drawingTool: new ToolPointAbsolute('TPA', { designServices }),
            designServices,
            inputParameters: [{ id: 'X', value: 4 }, { id: 'Y', value: 7 }]
        });
        designServices.designElements.push(source);
        source.executeOrderedUpdate();

        const target = new DrawnDesignElement({
            id: 'target-point',
            drawingTool: new ToolPointAbsolute('TPA', { designServices }),
            designServices,
            inputParameters: [
                { id: 'X', value: new ValueExpression('elements["source-point"].x + 1') },
                { id: 'Y', value: new ValueExpression('elements["source-point"].y - 2') }
            ]
        });
        designServices.designElements.push(target);
        target.executeOrderedUpdate();

        expect(target.getReferencePoint()).toEqual(new Point2D(5, 5));
        expect(designServices.designElementGraph.getDependencies(target.id)).toEqual([source]);
        expect(designServices.getExpressionItemsInScopeForElementId(target.id)
            .filter(item => item.kind === 'element-output').map(item => item.expression)).toEqual([
            'elements["source-point"].x',
            'elements["source-point"].y'
        ]);
    });

    it('provides cached path lengths to expressions and refreshes them on tool updates', () => {
        const designServices = new DesignServicesContainer();
        const start = new DrawnDesignElement({
            id: 'start',
            designServices,
            drawingTool: new ToolPointAbsolute('TPA', { designServices }),
            inputParameters: [{ id: 'X', value: 0 }, { id: 'Y', value: 0 }]
        });
        const end = new DrawnDesignElement({
            id: 'end',
            designServices,
            drawingTool: new ToolPointAbsolute('TPA', { designServices }),
            inputParameters: [{ id: 'X', value: 3 }, { id: 'Y', value: 4 }]
        });
        designServices.designElements.push(start, end);
        start.executeOrderedUpdate();
        end.executeOrderedUpdate();

        const path = new DrawnDesignElement({
            id: 'path',
            designServices,
            drawingTool: new ToolLineSegment('TLSEG', { designServices }),
            inputParameters: [{ id: 'Start', value: start }, { id: 'End', value: end }]
        });
        designServices.designElements.push(path);
        path.executeOrderedUpdate();

        const lengthOutput = designServices.getExpressionItemsForElements([path])
            .find(item => item.expression === 'elements["path"].length');
        expect(lengthOutput).toMatchObject({ value: 5, displayName: 'path - Length' });

        const dependent = new DrawnDesignElement({
            id: 'dependent',
            designServices,
            drawingTool: new ToolPointAbsolute('TPA', { designServices }),
            inputParameters: [
                { id: 'X', value: new ValueExpression('elements["path"].length') },
                { id: 'Y', value: 0 }
            ]
        });
        designServices.designElements.push(dependent);
        dependent.executeOrderedUpdate();
        expect(dependent.referencePoint.x).toBe(5);
        expect(designServices.designElementGraph.getDependencies(dependent.id)).toEqual([path]);

        end.setInputParameterValue('X', 6, false);
        end.setInputParameterValue('Y', 8, false);
        end.executeOrderedUpdate();
        path.executeOrderedUpdate();
        dependent.executeOrderedUpdate();

        expect(dependent.referencePoint.x).toBe(10);

        designServices.lengthExpressionOutputsEnabled = false;
        expect(path.getNumericExpressionOutputs().some(output => output.name === 'length')).toBe(false);
        const disabledLengthExpression = new ValueExpression('elements["path"].length');
        expect(disabledLengthExpression.evaluate(
            designServices.getExpressionScopeForElementId(dependent.id)
        )).toBeUndefined();
        expect(disabledLengthExpression.dependsOnElements()).toEqual(['elements["path"].length']);
    });

    it('does not expose length outputs from transformed-copy tools', () => {
        const copyTool = new ToolTranslatedCopy('TTRANSLATED', { designServices: new DesignServicesContainer() });
        const path = new CubicBezier2D(
            new Point2D(0, 0),
            new Point2D(0, 3),
            new Point2D(3, 3),
            new Point2D(3, 0)
        );

        expect(copyTool.getNumericExpressionOutputs(path)).toEqual([]);
    });

    it('includes parameter formulas in expression builder items', () => {
        const designServices = new DesignServicesContainer();
        const parameter = new DesignParameterElement({ id: 'waist', name: 'waist', designServices });
        parameter.setExpressionString('96');
        designServices.designElements.push(parameter);
        parameter.executeOrderedUpdate();

        const item = designServices.getExpressionItemsForElements([parameter])
            .find(expressionItem => expressionItem.kind === 'parameter');

        expect(item).toMatchObject({
            expression: 'params.waist',
            value: 96,
            formula: '=96'
        });
    });

    it('converts prefixed string parameters to expressions before dependency tracking', () => {
        const designServices = new DesignServicesContainer();
        const parameter = new DesignParameterElement({ id: 'waist', name: 'waist', designServices });
        parameter.setExpressionString('96');
        designServices.designElements.push(parameter);
        parameter.executeOrderedUpdate();

        const element = new DrawnDesignElement({
            id: 'point',
            drawingTool: new ToolPointAbsolute('TPA'),
            designServices,
            inputParameters: [{ id: 'X', value: '=params.waist / 4' }, { id: 'Y', value: '12' }]
        });
        designServices.designElements.push(element);
        element.executeOrderedUpdate();

        expect(element.referencePoint.x).toBe(24);
        expect(element.inputParameters[0].value).toBeInstanceOf(ValueExpression);
        expect(element.inputParameters[0].value.getExpressionString()).toBe('=params.waist / 4');
        expect(element.inputParameters[1].value).toBe(12);
        expect(designServices.designElementGraph.getDependencies(element.id)).toEqual([parameter]);
    });

    it('records the owner of a reference point input as a dependency', () => {
        const designServices = new DesignServicesContainer();
        const sourceTool = new ToolPointAbsolute('TPA', { designServices });
        const source = new DrawnDesignElement({
            id: 'source',
            drawingTool: sourceTool,
            designServices,
            inputParameters: [{ id: 'X', value: 3 }, { id: 'Y', value: 4 }]
        });
        source.executeOrderedUpdate();
        designServices.designElements.push(source);

        const targetTool = new ToolPointAtAngleAndDistance('TPAAD', { designServices });
        const target = new DrawnDesignElement({
            id: 'target',
            drawingTool: targetTool,
            designServices,
            inputParameters: [
                { id: 'From', value: source.outputShape },
                { id: 'Angle', value: 0 },
                { id: 'Distance', value: 5 }
            ]
        });
        designServices.designElements.push(target);

        target.updateInputParameters();

        expect(designServices.designElementGraph.getDependencies(target.id)).toEqual([source]);
    });

    it('updates reference point options and dependencies when the selected owner changes', () => {
        const designServices = new DesignServicesContainer();
        const sourceTool = new ToolPointAbsolute('TPA', { designServices });
        const firstSource = new DrawnDesignElement({
            id: 'first-source',
            name: 'First point',
            drawingTool: sourceTool,
            designServices,
            inputParameters: [{ id: 'X', value: 1 }, { id: 'Y', value: 2 }]
        });
        const secondSource = new DrawnDesignElement({
            id: 'second-source',
            name: 'Second point',
            drawingTool: sourceTool,
            designServices,
            inputParameters: [{ id: 'X', value: 3 }, { id: 'Y', value: 4 }]
        });
        firstSource.executeOrderedUpdate();
        secondSource.executeOrderedUpdate();
        const nonPoint = new DrawnDesignElement({ id: 'non-point', designServices });
        designServices.designElements.push(firstSource, secondSource, nonPoint);

        const target = new DrawnDesignElement({
            id: 'target',
            drawingTool: new ToolPointAtAngleAndDistance('TPAAD', { designServices }),
            designServices,
            inputParameters: [
                { id: 'From', value: firstSource },
                { id: 'Angle', value: 0 },
                { id: 'Distance', value: 5 }
            ]
        });
        designServices.designElements.push(target);
        target.executeOrderedUpdate();

        expect(designServices.getReferencePointsInScopeForElementId(target.id)).toEqual([firstSource, secondSource]);
        expect(designServices.designElementGraph.getDependencies(target.id)).toEqual([firstSource]);

        target.setInputParameterValue('From', secondSource);

        expect(designServices.designElementGraph.getDependencies(target.id)).toEqual([secondSource]);
        expect(designServices.designElementGraph.getDependants(firstSource.id)).toEqual([]);
        expect(designServices.designElementGraph.getDependants(secondSource.id).map(element => element.id)).toEqual(['target']);
    });

    it('records every selected design element as an array-input dependency', () => {
        const designServices = new DesignServicesContainer();
        const point = new DrawnDesignElement({ id: 'point', designServices });
        point.outputShape = new ReferencePoint2D(new Point2D(1, 2), point.id);
        const arc = new DrawnDesignElement({ id: 'arc', designServices });
        arc.outputShape = new Arc2D(new Point2D(5, 5), 2, 0, 90);
        const tool = new ToolPointAbsolute('TPA', { designServices });
        tool.addDesignElementsParameter('Sources', 'Sources');
        const target = new DrawnDesignElement({
            id: 'target',
            designServices,
            drawingTool: tool,
            inputParameters: [{ id: 'Sources', value: [point, arc] }]
        });
        designServices.designElements.push(point, arc, target);

        target.updateInputParameters();

        expect(designServices.designElementGraph.getDependencies(target.id)).toEqual([point, arc]);
    });

    it('recomputes a translated copy from its source and tracks its reference anchor', () => {
        const designServices = new DesignServicesContainer();
        const sourceTool = new ToolPointAbsolute('TPA', { designServices });
        const source = new DrawnDesignElement({
            id: 'source',
            name: 'Source point',
            designServices,
            drawingTool: sourceTool,
            inputParameters: [{ id: 'X', value: 4 }, { id: 'Y', value: 6 }]
        });
        source.executeOrderedUpdate();
        designServices.designElements.push(source);
        const operation = new TransformOperationElement({
            id: 'operation-1',
            operationToolId: 'TTRANSLATE',
            sourceElements: [source],
            parameters: { DeltaX: 10, DeltaY: -2 },
            designServices
        });
        designServices.designElements.push(operation);
        operation.executeOrderedUpdate(false);
        const copyTool = new ToolTranslatedCopy('TTRANSLATED', { designServices });
        const copy = new DrawnDesignElement({
            id: 'copy',
            designServices,
            drawingTool: copyTool,
            inputParameters: [
                { id: 'Source', value: source },
                { id: 'Operation', value: operation }
            ]
        });
        designServices.designElements.push(copy);

        copy.executeOrderedUpdate();

        expect(copy.outputShape).toBeInstanceOf(ReferencePoint2D);
        expect(copy.getReferencePoint()).toEqual(new Point2D(14, 4));
        expect(copy.name).toBe('copy [operation-1, source]');
        expect(designServices.designElementGraph.getDependencies(copy.id)).toEqual([source, operation]);
        expect(copy.getEffectiveStyle()).toBe(source.getEffectiveStyle());

        source.setInputParameterValue('X', 20, false);
        for (const dependant of designServices.getOrderedUpdateListForElement(source)) {
            dependant.executeOrderedUpdate(false);
        }
        expect(copy.getReferencePoint()).toEqual(new Point2D(30, 4));
    });

    it('lets downstream reference-point tools consume a translated arc center', () => {
        const designServices = new DesignServicesContainer();
        const arcCopy = new DrawnDesignElement({ id: 'arc-copy', designServices });
        arcCopy.outputShape = new Arc2D(new Point2D(15, 8), 4, 0, 90);
        arcCopy.setReferencePoint(new Point2D(15, 8));
        designServices.designElements.push(arcCopy);
        const pointTool = new ToolPointAtAngleAndDistance('TPAAD', { designServices });
        const point = new DrawnDesignElement({
            id: 'point-from-arc',
            designServices,
            drawingTool: pointTool,
            inputParameters: [
                { id: 'From', value: arcCopy },
                { id: 'Angle', value: 0 },
                { id: 'Distance', value: 5 }
            ]
        });
        designServices.designElements.push(point);

        point.executeOrderedUpdate();

        expect(point.referencePoint).toEqual(new Point2D(20, 8));
        expect(designServices.designElementGraph.getDependencies(point.id)).toEqual([arcCopy]);
    });

    it('replaces stale dependencies when input parameters change', () => {
        const designServices = new DesignServicesContainer();
        const firstParameter = new DesignParameterElement({ id: 'first', name: 'first', designServices });
        const secondParameter = new DesignParameterElement({ id: 'second', name: 'second', designServices });
        for (const parameter of [firstParameter, secondParameter]) {
            parameter.setExpressionString('1');
            designServices.designElements.push(parameter);
            parameter.executeOrderedUpdate();
        }

        const tool = new ToolPointAbsolute('TPA', { designServices });
        const element = new DrawnDesignElement({
            id: 'point',
            drawingTool: tool,
            designServices,
            inputParameters: [{ id: 'X', value: new ValueExpression('params.first') }, { id: 'Y', value: 0 }]
        });
        designServices.designElements.push(element);

        element.updateInputParameters();
        element.setInputParameterValue('X', new ValueExpression('params.second'));

        expect(designServices.designElementGraph.getDependencies(element.id)).toEqual([secondParameter]);
        expect(designServices.designElementGraph.getDependants(firstParameter.id)).toEqual([]);

        element.updateInputParameters([
            { id: 'X', value: new ValueExpression('params.first + missingValue') },
            { id: 'Y', value: 0 }
        ]);

        expect(designServices.designElementGraph.getDependencies(element.id)).toEqual([firstParameter]);
    });
});

describe('ToolArcFrom3Points', () => {
    it('creates the arc through the middle point and rejects collinear or nearly collinear points', () => {
        const tool = new ToolArcFrom3Points('TA3P');
        const element = new DrawnDesignElement({ id: 'arc-3-points' });
        const createPoint = (x: number, y: number) => new ReferencePoint2D(new Point2D(x, y));
        const inputs = (middleY: number) => ({
            PointA: createPoint(1, 0),
            PointB: createPoint(0, middleY),
            PointC: createPoint(-1, 0)
        });

        const arc = tool.execute(element, inputs(1)) as Arc2D;
        expect(arc).toBeInstanceOf(Arc2D);
        expect(arc.center.x).toBeCloseTo(0);
        expect(arc.center.y).toBeCloseTo(0);
        expect(arc.radius).toBeCloseTo(1);
        expect(arc.sweepDirection).toBe(1);

        expect(() => tool.execute(element, inputs(0))).toThrow(/co-linear/);
        expect(() => tool.execute(element, inputs(1e-8))).toThrow(/nearly co-linear/);
    });
});

describe('ToolOffsetPolyLine', () => {
    it('uses a polyline source path and preserves its explicit corners', () => {
        const source = new DrawnDesignElement({ id: 'source-path' });
        source.outputShape = new Polyline2D(
            new Point2D(0, 0),
            new Point2D(10, 10),
            [
                new Line2D(new Point2D(0, 0), new Point2D(10, 0)),
                new Line2D(new Point2D(10, 0), new Point2D(10, 10))
            ]
        );
        const output = new ToolOffsetPolyLine('TOPL').execute(new DrawnDesignElement({ id: 'offset-path' }), {
            Sources: [source],
            Centroid: new ReferencePoint2D(new Point2D(0, 5)),
            Offset: 1,
            StartOffset: 0,
            EndOffset: 0,
            CornerRadius: 0,
            Closed: false
        }) as Polyline2D;

        expect(output.segments).toHaveLength(2);
        expect(output.start).toEqual(new Point2D(0, 1));
        expect(output.end).toEqual(new Point2D(9, 10));
    });

    it('approximates spline sources with seam-allowance curve sampling', () => {
        const source = new DrawnDesignElement({ id: 'source-spline' });
        const spline = new CatmullRomSpline2D([
            new Point2D(0, 0),
            new Point2D(5, 8),
            new Point2D(10, 0)
        ], 0.5);
        source.outputShape = spline;
        const output = new ToolOffsetPolyLine('TOPL').execute(new DrawnDesignElement({ id: 'offset-spline' }), {
            Sources: [source],
            Centroid: new ReferencePoint2D(new Point2D(0, 10)),
            Offset: 0,
            StartOffset: 0,
            EndOffset: 0,
            CornerRadius: 2,
            Closed: false
        }) as Polyline2D;

        expect(output.start).toEqual(new Point2D(0, 0));
        expect(output.end).toEqual(new Point2D(10, 0));
        expect(output.segments.length).toBeGreaterThan(spline.segments.length);
        expect(output.segments.every(segment => segment instanceof Line2D)).toBe(true);
    });

    it('offsets line segments toward the centroid and trims by path distance', () => {
        const sourcePoint = (id: string, x: number, y: number) => {
            const element = new DrawnDesignElement({ id });
            element.outputShape = new ReferencePoint2D(new Point2D(x, y), id);
            element.setReferencePoint(new Point2D(x, y));
            return element;
        };
        const tool = new ToolOffsetPolyLine('TOPL');
        const outputElement = new DrawnDesignElement({ id: 'offset-polyline' });
        const result = tool.execute(outputElement, {
            Sources: [sourcePoint('start', 0, 0), sourcePoint('corner', 10, 0), sourcePoint('end', 10, 10)],
            Centroid: new ReferencePoint2D(new Point2D(0, 5)),
            Offset: 1,
            StartOffset: 2,
            EndOffset: 3,
            CornerRadius: 0,
            Closed: false
        }) as Polyline2D;

        expect(result.start.x).toBeCloseTo(2);
        expect(result.start.y).toBeCloseTo(1);
        expect(result.end.x).toBeCloseTo(9);
        expect(result.end.y).toBeCloseTo(7);
        expect(result.segments).toHaveLength(2);
        expect(result.segments[0].end).toEqual(new Point2D(9, 1));
        expect(result.segments[1].start).toEqual(new Point2D(9, 1));
        expect(outputElement.outputShape).toBe(result);
    });

    it('offsets arc radius toward its centroid and rejects collapsed geometry', () => {
        const pointElement = new DrawnDesignElement({ id: 'arc-start' });
        pointElement.outputShape = new ReferencePoint2D(new Point2D(-5, 0), pointElement.id);
        pointElement.setReferencePoint(new Point2D(-5, 0));
        const precedingPoint = new DrawnDesignElement({ id: 'preceding-point' });
        precedingPoint.outputShape = new ReferencePoint2D(new Point2D(-10, 0), precedingPoint.id);
        precedingPoint.setReferencePoint(new Point2D(-10, 0));
        const followingPoint = new DrawnDesignElement({ id: 'following-point' });
        followingPoint.outputShape = new ReferencePoint2D(new Point2D(10, 0), followingPoint.id);
        followingPoint.setReferencePoint(new Point2D(10, 0));
        const sourceArc = new DrawnDesignElement({ id: 'arc-source' });
        sourceArc.outputShape = new Arc2D(new Point2D(0, 0), 5, 180, 0);
        const tool = new ToolOffsetPolyLine('TOPL');
        const execute = (offset: number) => tool.execute(new DrawnDesignElement({ id: 'offset-arc' }), {
            Sources: [precedingPoint, pointElement, sourceArc, followingPoint],
            Centroid: new ReferencePoint2D(new Point2D(0, 0)),
            Offset: offset,
            StartOffset: 0,
            EndOffset: 0,
            CornerRadius: 0,
            Closed: false
        }) as Polyline2D;

        const result = execute(1);
        const outputArcs = result.segments.filter((segment): segment is Arc2D => segment instanceof Arc2D);
        expect(outputArcs).toHaveLength(1);
        expect(outputArcs[0].radius).toBeCloseTo(4);
        expect(() => execute(5)).toThrow(/collapses an arc/);
    });

    it('adds circular fillets to line corners when CornerRadius is positive', () => {
        const makePoint = (id: string, x: number, y: number) => {
            const element = new DrawnDesignElement({ id });
            element.outputShape = new ReferencePoint2D(new Point2D(x, y), id);
            element.setReferencePoint(new Point2D(x, y));
            return element;
        };
        const output = new ToolOffsetPolyLine('TOPL').execute(new DrawnDesignElement({ id: 'fillet' }), {
            Sources: [makePoint('a', 0, 0), makePoint('b', 10, 0), makePoint('c', 10, 10)],
            Centroid: new ReferencePoint2D(new Point2D(0, 5)),
            Offset: 1,
            StartOffset: 0,
            EndOffset: 0,
            CornerRadius: 2,
            Closed: false
        }) as Polyline2D;

        expect(output.segments).toHaveLength(3);
        expect(output.segments[0].end).toEqual(new Point2D(7, 1));
        expect(output.segments[1]).toBeInstanceOf(Arc2D);
        expect((output.segments[1] as Arc2D).center).toEqual(new Point2D(7, 3));
        expect((output.segments[1] as Arc2D).radius).toBe(2);
        expect(output.segments[2].start).toEqual(new Point2D(9, 3));
    });

    it('shrinks adjacent corner fillets so their tangent cutbacks do not overlap', () => {
        const makePoint = (id: string, x: number, y: number) => {
            const element = new DrawnDesignElement({ id });
            element.outputShape = new ReferencePoint2D(new Point2D(x, y), id);
            element.setReferencePoint(new Point2D(x, y));
            return element;
        };
        const output = new ToolOffsetPolyLine('TOPL').execute(new DrawnDesignElement({ id: 'overlap' }), {
            Sources: [
                makePoint('a', 0, 0), makePoint('b', 10, 0),
                makePoint('c', 10, 2), makePoint('d', 20, 2)
            ],
            Centroid: new ReferencePoint2D(new Point2D(0, 0)),
            Offset: 0,
            StartOffset: 0,
            EndOffset: 0,
            CornerRadius: 5,
            Closed: false
        }) as Polyline2D;

        const fillets = output.segments.filter((segment): segment is Arc2D => segment instanceof Arc2D);
        expect(fillets).toHaveLength(2);
        expect(fillets[0].radius).toBeCloseTo(1);
        expect(fillets[1].radius).toBeCloseTo(1);
    });

    it('adds a tangent fillet where a line meets an arc', () => {
        const makePoint = (id: string, x: number, y: number) => {
            const element = new DrawnDesignElement({ id });
            element.outputShape = new ReferencePoint2D(new Point2D(x, y), id);
            element.setReferencePoint(new Point2D(x, y));
            return element;
        };
        const arc = new DrawnDesignElement({ id: 'mixed-arc' });
        arc.outputShape = new Arc2D(new Point2D(0, 5), 5, 270, 360, 1);
        const output = new ToolOffsetPolyLine('TOPL').execute(new DrawnDesignElement({ id: 'mixed-fillet' }), {
            Sources: [makePoint('a', 0, -10), makePoint('b', 0, 0), arc],
            Centroid: new ReferencePoint2D(new Point2D(0, 0)),
            Offset: 0,
            StartOffset: 0,
            EndOffset: 0,
            CornerRadius: 2,
            Closed: false
        }) as Polyline2D;

        expect(output.segments.map(segment => segment instanceof Arc2D ? segment.radius : 'line')).toEqual(['line', 2, 5]);
        const reversedOutput = new ToolOffsetPolyLine('TOPL').execute(new DrawnDesignElement({ id: 'reversed-mixed-fillet' }), {
            Sources: [arc, makePoint('arc-end', 5, 5), makePoint('line-end', 10, 5)],
            Centroid: new ReferencePoint2D(new Point2D(0, 0)),
            Offset: 0,
            StartOffset: 0,
            EndOffset: 0,
            CornerRadius: 2,
            Closed: false
        }) as Polyline2D;
        expect(reversedOutput.segments.filter((segment): segment is Arc2D => segment instanceof Arc2D && Math.abs(segment.radius - 2) < 1e-8)).toHaveLength(1);
    });

    it('miters and fillets line-arc joins for inset and outset offsets', () => {
        const makePoint = (id: string, x: number, y: number) => {
            const element = new DrawnDesignElement({ id });
            element.outputShape = new ReferencePoint2D(new Point2D(x, y), id);
            element.setReferencePoint(new Point2D(x, y));
            return element;
        };
        const arc = new DrawnDesignElement({ id: 'offset-side-arc' });
        arc.outputShape = new Arc2D(new Point2D(0, 5), 5, 270, 360, 1);
        const execute = (offset: number, cornerRadius: number) => new ToolOffsetPolyLine('TOPL').execute(
            new DrawnDesignElement({ id: `offset-${offset}-${cornerRadius}` }),
            {
                Sources: [makePoint('offset-start', 0, -10), makePoint('offset-join', 0, 0), arc],
                Centroid: new ReferencePoint2D(new Point2D(10, 0)),
                Offset: offset,
                StartOffset: 0,
                EndOffset: 0,
                CornerRadius: cornerRadius,
                Closed: false
            }
        ) as Polyline2D;

        for (const offset of [-1, 1]) {
            const sharp = execute(offset, 0);
            expect(sharp.segments).toHaveLength(2);
            const sharpArc = sharp.segments[1] as Arc2D;
            const sharpArcStart = new Point2D(
                sharpArc.center.x + sharpArc.radius * Math.cos(sharpArc.startAngleD * Math.PI / 180),
                sharpArc.center.y + sharpArc.radius * Math.sin(sharpArc.startAngleD * Math.PI / 180)
            );
            expect(sharp.segments[0].end.x).toBeCloseTo(sharpArcStart.x);
            expect(sharp.segments[0].end.y).toBeCloseTo(sharpArcStart.y);

            const rounded = execute(offset, 1.5);
            const fillets = rounded.segments.filter((segment): segment is Arc2D =>
                segment instanceof Arc2D && Math.abs(segment.radius - 1.5) < 1e-8
            );
            expect(fillets).toHaveLength(1);
            expect(GeometryUtils.normalizeDegrees((fillets[0].endAngleD - fillets[0].startAngleD) * fillets[0].sweepDirection)
            ).toBeLessThanOrEqual(180);
        }
    });

    it('miters the point-side line after an arc instead of leaving a bevel', () => {
        const makePoint = (id: string, x: number, y: number) => {
            const element = new DrawnDesignElement({ id });
            element.outputShape = new ReferencePoint2D(new Point2D(x, y), id);
            element.setReferencePoint(new Point2D(x, y));
            return element;
        };
        const arc = new DrawnDesignElement({ id: 'point-side-arc' });
        arc.outputShape = new Arc2D(new Point2D(0, 5), 5, 270, 360, 1);
        const output = new ToolOffsetPolyLine('TOPL').execute(new DrawnDesignElement({ id: 'point-side-offset' }), {
            Sources: [arc, makePoint('after-arc', 10, 5), makePoint('after-corner', 10, 15)],
            Centroid: new ReferencePoint2D(new Point2D(0, 10)),
            Offset: 1,
            StartOffset: 0,
            EndOffset: 0,
            CornerRadius: 0,
            Closed: false
        }) as Polyline2D;

        expect(output.segments).toHaveLength(3);
        expect(output.segments[1].end.x).toBeCloseTo(output.segments[2].start.x);
        expect(output.segments[1].end.y).toBeCloseTo(output.segments[2].start.y);

        const rounded = new ToolOffsetPolyLine('TOPL').execute(new DrawnDesignElement({ id: 'rounded-point-side-offset' }), {
            Sources: [arc, makePoint('rounded-after-arc', 10, 5), makePoint('rounded-after-corner', 10, 15)],
            Centroid: new ReferencePoint2D(new Point2D(0, 10)),
            Offset: 1,
            StartOffset: 0,
            EndOffset: 0,
            CornerRadius: 1.5,
            Closed: false
        }) as Polyline2D;
        const fillets = rounded.segments.filter((segment): segment is Arc2D =>
            segment instanceof Arc2D && Math.abs(segment.radius - 1.5) < 1e-8
        );
        expect(fillets).toHaveLength(2);
        for (const fillet of fillets) {
            expect(GeometryUtils.normalizeDegrees((fillet.endAngleD - fillet.startAngleD) * fillet.sweepDirection))
                .toBeLessThanOrEqual(180);
        }
    });

    it('closes an open source path and ignores start and end offsets', () => {
        const makePoint = (id: string, x: number, y: number) => {
            const element = new DrawnDesignElement({ id });
            element.outputShape = new ReferencePoint2D(new Point2D(x, y), id);
            element.setReferencePoint(new Point2D(x, y));
            return element;
        };
        const output = new ToolOffsetPolyLine('TOPL').execute(new DrawnDesignElement({ id: 'closed-offset' }), {
            Sources: [makePoint('a', 0, 0), makePoint('b', 10, 0), makePoint('c', 10, 10)],
            Centroid: new ReferencePoint2D(new Point2D(0, 0)),
            Offset: 0,
            StartOffset: 100,
            EndOffset: 100,
            CornerRadius: 1
        }) as Polyline2D;

        expect(output.end.x).toBeCloseTo(output.start.x);
        expect(output.end.y).toBeCloseTo(output.start.y);
        expect(output.segments.filter(segment => segment instanceof Arc2D)).toHaveLength(3);
    });

    it('keeps an already closed source path closed', () => {
        const makePoint = (id: string, x: number, y: number) => {
            const element = new DrawnDesignElement({ id });
            element.outputShape = new ReferencePoint2D(new Point2D(x, y), id);
            element.setReferencePoint(new Point2D(x, y));
            return element;
        };
        const output = new ToolOffsetPolyLine('TOPL').execute(new DrawnDesignElement({ id: 'already-closed' }), {
            Sources: [makePoint('a', 0, 0), makePoint('b', 10, 0), makePoint('c', 10, 10), makePoint('a-again', 0, 0)],
            Centroid: new ReferencePoint2D(new Point2D(0, 0)),
            Offset: 0,
            StartOffset: 50,
            EndOffset: 50,
            CornerRadius: 1,
            Closed: true
        }) as Polyline2D;

        expect(output.end.x).toBeCloseTo(output.start.x);
        expect(output.end.y).toBeCloseTo(output.start.y);
        expect(output.segments.filter(segment => segment instanceof Arc2D)).toHaveLength(3);
    });
});

describe('Polyline output persistence', () => {
    it('saves and restores polyline endpoints and line/arc segments', () => {
        const board = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const element = new DrawnDesignElement({ id: 'polyline-output', drawingToolId: 'missing-polyline-tool' });
        const polyline = new Polyline2D(
            new Point2D(0, 0),
            new Point2D(0, 5),
            [
                new Line2D(new Point2D(0, 0), new Point2D(5, 0)),
                new Arc2D(new Point2D(0, 5), 5, 0, 180, -1)
            ]
        );
        element.setReferencePoint(polyline.start);
        element.setOutputShape(polyline);
        const file = new DesignFile({
            designName: 'Polyline persistence',
            designBoards: [board],
            designElements: [element],
            designServices: new DesignServicesContainer()
        });
        const saved = JSON.parse(file.toJSONForSave());
        const restored = DesignFile.fromJSONForLoad(saved, new DesignServicesContainer());
        const restoredElement = restored.designElements[0] as DrawnDesignElement;

        expect(restoredElement.outputShapeType).toBe('Polyline');
        expect(restoredElement.outputShape).toBeInstanceOf(Polyline2D);
        expect(restoredElement.outputShape).toMatchObject({ start: polyline.start, end: polyline.end });
        expect((restoredElement.outputShape as Polyline2D).segments.map(segment => segment.constructor.name))
            .toEqual(['Line2D', 'Arc2D']);
    });
});

describe('Design file reference-point marker settings', () => {
    it('uses the new appearance defaults for new designs and preserves them when saved', () => {
        const file = new DesignFile({ designServices: new DesignServicesContainer() }, false);
        const restored = DesignFile.fromJSONForLoad(file.toJSONForSave(), new DesignServicesContainer());
        for (const design of [file, restored]) {
            expect(design.elementLabelFontFormat.sizeMm).toBe(1.5);
            expect(design.referencePointMarkerSizeRatio).toBe(2);
            expect(design.referencePointMarkerStrokeWidth).toBe(0.4);
            expect(design.referencePointLeaderLineWidth).toBe(0.4);
            expect(design.textElementFontFormat.sizeMm).toBe(5);
        }
    });

    it('retains legacy appearance defaults when older files omit settings', () => {
        const saved = JSON.parse(new DesignFile({}, false).toJSONForSave());
        delete saved.elementLabelFontFormat;
        delete saved.referencePointMarkerSizeRatio;
        delete saved.referencePointMarkerStrokeWidth;
        delete saved.referencePointLeaderLineWidth;
        const restored = DesignFile.fromJSONForLoad(saved, new DesignServicesContainer());
        expect(restored.elementLabelFontFormat.sizeMm).toBe(3);
        expect(restored.referencePointMarkerSizeRatio).toBe(1.5);
        expect(restored.referencePointMarkerStrokeWidth).toBe(1);
        expect(restored.referencePointLeaderLineWidth).toBe(0.6);
    });

    it('saves and restores marker size ratio and outline width', () => {
        const file = new DesignFile({
            designName: 'Marker settings',
            designServices: new DesignServicesContainer()
        }, false);
        file.referencePointMarkerSizeRatio = 2.25;
        file.referencePointMarkerStrokeWidth = 0.6;
        file.referencePointLeaderLineWidth = 0.35;

        const restored = DesignFile.fromJSONForLoad(file.toJSONForSave(), new DesignServicesContainer());

        expect(restored.referencePointMarkerSizeRatio).toBe(2.25);
        expect(restored.referencePointMarkerStrokeWidth).toBe(0.6);
        expect(restored.referencePointLeaderLineWidth).toBe(0.35);
    });
});

describe('Design file autosave settings', () => {
    it('defaults to ten minutes and saves and restores the per-file interval', () => {
        const file = new DesignFile({ designServices: new DesignServicesContainer() }, false);
        expect(file.autoSaveIntervalMinutes).toBe(10);

        file.autoSaveIntervalMinutes = 15;
        const restored = DesignFile.fromJSONForLoad(file.toJSONForSave(), new DesignServicesContainer());

        expect(restored.autoSaveIntervalMinutes).toBe(15);
    });

    it('defaults legacy intervals to ten minutes and disables invalid or sub-minimum intervals', () => {
        const file = new DesignFile({ designServices: new DesignServicesContainer() }, false);
        const legacyData = JSON.parse(file.toJSONForSave());
        delete legacyData.autoSaveIntervalMinutes;
        expect(DesignFile.fromJSONForLoad(legacyData, new DesignServicesContainer()).autoSaveIntervalMinutes).toBe(10);

        legacyData.autoSaveIntervalMinutes = -1;
        expect(DesignFile.fromJSONForLoad(legacyData, new DesignServicesContainer()).autoSaveIntervalMinutes).toBe(0);

        legacyData.autoSaveIntervalMinutes = 2;
        expect(DesignFile.fromJSONForLoad(legacyData, new DesignServicesContainer()).autoSaveIntervalMinutes).toBe(0);
    });
});

describe('Design file assembly instructions', () => {
    it('saves and restores ordered instructions and design notes', () => {
        const file = new DesignFile({ designServices: new DesignServicesContainer() }, false);
        file.designDescription = 'A simple sample garment.';
        file.assemblyInstructions = ['Join the side seams.', 'Press the seam allowance.'];
        file.assemblyNotes = 'Use a medium-weight fabric.';
        file.includeDesignParametersInAssemblyPdf = true;

        const restored = DesignFile.fromJSONForLoad(file.toJSONForSave(), new DesignServicesContainer());

        expect(restored.designDescription).toBe('A simple sample garment.');
        expect(restored.assemblyInstructions).toEqual([
            'Join the side seams.',
            'Press the seam allowance.'
        ]);
        expect(restored.assemblyNotes).toBe('Use a medium-weight fabric.');
        expect(restored.includeDesignParametersInAssemblyPdf).toBe(true);
    });

    it('defaults legacy files to an empty instruction list and notes', () => {
        const legacyData = JSON.parse(new DesignFile({
            designServices: new DesignServicesContainer()
        }, false).toJSONForSave());
        delete legacyData.assemblyInstructions;
        delete legacyData.assemblyNotes;
        delete legacyData.designDescription;
        delete legacyData.includeDesignParametersInAssemblyPdf;

        const restored = DesignFile.fromJSONForLoad(legacyData, new DesignServicesContainer());

        expect(restored.assemblyInstructions).toEqual([]);
        expect(restored.assemblyNotes).toBe('');
        expect(restored.designDescription).toBe('');
        expect(restored.includeDesignParametersInAssemblyPdf).toBe(false);
    });
});

describe('Design board ID prefixes', () => {
    it('sets the prefix and selects the next available ID for that prefix', () => {
        const board = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const elements = [
            new DrawnDesignElement({ id: 'A-12', designBoard: board }),
            new DrawnDesignElement({ id: 'B-3', designBoard: board }),
            new DrawnDesignElement({ id: 'B-7', designBoard: board })
        ];

        board.setIdPrefix('B', elements);

        expect(board.idPrefix).toBe('B');
        expect(board.getNextElementId()).toBe('B-8');
    });

    it('uses the first ID when the new prefix has no existing elements', () => {
        const board = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });

        board.setIdPrefix('B', [new DrawnDesignElement({ id: 'A-1', designBoard: board })]);

        expect(board.getNextElementId()).toBe('B-1');
    });

    it('rejects prefixes already used by another board and recalculates the board prefix generator', () => {
        const firstBoard = new DesignBoard({ boardName: 'First', idPrefix: 'A' });
        const secondBoard = new DesignBoard({ boardName: 'Second', idPrefix: 'C' });
        const file = new DesignFile({ designBoards: [firstBoard, secondBoard] }, false);

        file.setDesignBoardIdPrefix(firstBoard, 'B');

        expect(file.boardPrefixGenerator.peekCurrentPrefix()).toBe('D');
        expect(() => file.setDesignBoardIdPrefix(firstBoard, 'C')).toThrow('already in use');
        expect(firstBoard.idPrefix).toBe('B');
    });
});

describe('GeometryUtils arc geometry', () => {
    it('exposes reusable arc containment and intersection helpers', () => {
        const firstArc = new Arc2D(new Point2D(0, 0), 5, 0, 180);
        const secondArc = new Arc2D(new Point2D(6, 0), 5, 0, 180);
        const intersections = GeometryUtils.arcIntersectionPoints(firstArc, secondArc);
        const lineIntersections = GeometryUtils.lineArcIntersectionPoints(
            firstArc,
            new Point2D(0, -10),
            new Point2D(0, 10)
        );

        expect(GeometryUtils.normalizeDegrees(-90)).toBe(270);
        expect(GeometryUtils.arcTraversalAngleD(firstArc, new Point2D(0, 5))).toBe(90);
        expect(GeometryUtils.isPointOnArc(firstArc, new Point2D(0, 5))).toBe(true);
        expect(intersections).toHaveLength(1);
        expect(intersections[0].x).toBeCloseTo(3);
        expect(intersections[0].y).toBeCloseTo(4);
        expect(lineIntersections).toHaveLength(1);
        expect(lineIntersections[0].point).toMatchObject({ x: 0, y: 5 });
        expect(lineIntersections[0].ratio).toBeCloseTo(0.75);
    });
});

describe('DesignFile JSON persistence', () => {
    it('round-trips ordered elements, expressions, boards, and flattened element references', () => {
        const designServices = new DesignServicesContainer();
        const pointTool = new ToolPointAbsolute('TPA', { designServices });
        pointTool.addDrawingToolParameter(new DrawingToolParameter({
            id: 'visible',
            name: 'Visible',
            inputType: ToolInputParameterType.BOOLEAN,
            defaultValue: false
        }));
        const offsetTool = new ToolPointAtAngleAndDistance('TPAAD', { designServices });
            offsetTool.addDesignElementsParameter('Sources', 'Sources');
        designServices.toolLibrary.push(pointTool, offsetTool);
        const board = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const file = new DesignFile({ designServices, designBoards: [board] });
        file.setLengthExpressionOutputsEnabled(false);
        expect(board.id).not.toBe(board.idPrefix);

        const width = new DesignParameterElement({
            id: '1',
            name: 'width',
            description: 'Pattern width',
            designServices,
            valueExpression: new ValueExpression('96', { designServices })
        });
        file.addDesignElement(width);
        width.executeOrderedUpdate();

        const origin = file.addNewDrawnDesignElement(pointTool, board) as DrawnDesignElement;
        origin.name = 'Origin';
        origin.referencePointLabelOffset = new Point2D(14, -8);
        origin.setInputParameterValue('X', new ValueExpression('params.width / 4', { designServices }), false);
        origin.setInputParameterValue('Y', 12, false);
        origin.setInputParameterValue('visible', true, false);
        origin.executeOrderedUpdate();

        const offset = file.addNewDrawnDesignElement(offsetTool, board) as DrawnDesignElement;
        offset.setInputParameterValue('From', origin, false);
        offset.setInputParameterValue('Sources', [origin], false);
        offset.setInputParameterValue('Angle', 90, false);
        offset.setInputParameterValue('Distance', 5, false);
        offset.executeOrderedUpdate();

        const json = file.toJSONForSave();
        const saved = JSON.parse(json);
        expect(saved.formatVersion).toBe(2);
        expect(saved.lengthExpressionOutputsEnabled).toBe(false);
        expect(saved.designBoards[0]).toMatchObject({ id: board.id, idPrefix: 'A' });
        expect(saved.designElements[1].boardId).toBe(board.id);
        expect(saved.designElements.map((element: any) => element.orderInDesign)).toEqual([0, 1, 2]);
        expect(saved.designElements[1].inputParameters[0].value).toMatchObject({
            type: 'value-expression',
            expression: 'params.width / 4',
            orderInDesign: 1
        });
        expect(saved.designElements[2].inputParameters[0].value).toEqual({
            type: 'design-element-reference',
            id: origin.id
        });
        expect(saved.designElements[2].inputParameters.find((input: any) => input.id === 'Sources').value).toEqual([
            { type: 'design-element-reference', id: origin.id }
        ]);
        expect(saved.designElements[1].referencePointLabelOffset).toEqual({ x: 14, y: -8 });
        expect(saved.designElements[1].inputParameters.find((input: any) => input.id === 'visible')).toMatchObject({
            id: 'visible',
            inputType: ToolInputParameterType.BOOLEAN,
            value: true
        });
        expect(json).not.toContain('designServices');

        const restoredServices = new DesignServicesContainer({ toolLibrary: [pointTool, offsetTool] });
        const restoredFile = DesignFile.fromJSONForLoad(json, restoredServices);
        const [restoredWidth, restoredOrigin, restoredOffset] = restoredFile.designElements as [
            DesignParameterElement,
            DrawnDesignElement,
            DrawnDesignElement
        ];
        const restoredExpression = restoredOrigin.inputParameters[0].value;

        expect(restoredFile.designBoards[0]).toMatchObject({ id: board.id, boardName: 'Main', idPrefix: 'A' });
        expect(restoredFile.lengthExpressionOutputsEnabled).toBe(false);
        expect(restoredServices.lengthExpressionOutputsEnabled).toBe(false);
        expect(restoredOrigin.inputParameters[0].value).toBeInstanceOf(ValueExpression);
        const visibleInput = restoredOrigin.inputParameters.find(input => input.id === 'visible');
        expect(visibleInput?.inputType).toBe(ToolInputParameterType.BOOLEAN);
        expect(visibleInput?.value).toBe(true);
        expect(restoredExpression.orderInDesign).toBe(1);
        expect(restoredOffset.inputParameters.find(input => input.id === 'From')?.value).toBe(restoredOrigin);
        expect(restoredOffset.inputParameters.find(input => input.id === 'Sources')?.value).toEqual([restoredOrigin]);
        expect(restoredOrigin.referencePoint.x).toBe(24);
        expect(restoredOffset.referencePoint.y).toBe(17);
        expect(restoredOrigin.referencePointLabelOffset).toEqual(new Point2D(14, -8));
        expect(restoredServices.designElementGraph.getDependencies(restoredOrigin.id)).toEqual([restoredWidth]);
        expect(restoredServices.designElementGraph.getDependencies(restoredOffset.id)).toEqual([restoredOrigin]);

        const legacyData = JSON.parse(json);
        delete legacyData.designElements[1].referencePointLabelOffset;
        delete legacyData.lengthExpressionOutputsEnabled;
        const legacyFile = DesignFile.fromJSONForLoad(
            legacyData,
            new DesignServicesContainer({ toolLibrary: [pointTool, offsetTool] })
        );
        expect(legacyFile.lengthExpressionOutputsEnabled).toBe(true);
        expect(legacyFile.designServices.lengthExpressionOutputsEnabled).toBe(true);
        expect((legacyFile.designElements[1] as DrawnDesignElement).referencePointLabelOffset).toEqual(new Point2D(0, 0));
    });

    it('preserves missing tools, reference points, and arc output across repeated saves', () => {
        const originalServices = new DesignServicesContainer();
        const pointTool = new ToolPointAbsolute('TPA', { designServices: originalServices });
        const arcTool = new ToolArcFromCenterRadiusAngles('TACRA', { designServices: originalServices });
        const tangentTool = new ToolPointTangentToArcEnd('TPTAE', { designServices: originalServices });
        originalServices.toolLibrary.push(pointTool, arcTool, tangentTool);
        const board = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const file = new DesignFile({ designServices: originalServices, designBoards: [board] });

        const center = file.addNewDrawnDesignElement(pointTool, board) as DrawnDesignElement;
        center.setInputParameterValue('X', 3, false);
        center.setInputParameterValue('Y', 4, false);
        center.executeOrderedUpdate();
        const arc = file.addNewDrawnDesignElement(arcTool, board) as DrawnDesignElement;
        arc.setInputParameterValue('Center', center, false);
        arc.setInputParameterValue('Radius', 12, false);
        arc.setInputParameterValue('StartAngle', 15, false);
        arc.setInputParameterValue('EndAngle', 105, false);
        arc.executeOrderedUpdate();
        const tangent = file.addNewDrawnDesignElement(tangentTool, board) as DrawnDesignElement;
        tangent.setInputParameterValue('Arc', arc, false);
        tangent.setInputParameterValue('Angle', 0, false);
        tangent.setInputParameterValue('Distance', 5, false);
        tangent.executeOrderedUpdate();

        const saved = JSON.parse(file.toJSONForSave());
        expect(saved.designElements[1]).toMatchObject({
            referencePoint: { x: 3, y: 4 },
            outputShape: {
                type: 'Arc',
                center: { x: 3, y: 4 },
                radius: 12,
                startAngleD: 15,
                endAngleD: 105
            }
        });

        const restoredServices = new DesignServicesContainer({
            toolLibrary: [
                new ToolPointAbsolute('TPA'),
                new ToolPointTangentToArcEnd('TPTAE')
            ]
        });
        const restoredFile = DesignFile.fromJSONForLoad(saved, restoredServices);
        const [restoredCenter, restoredArc, restoredTangent] = restoredFile.designElements as [
            DrawnDesignElement,
            DrawnDesignElement,
            DrawnDesignElement
        ];
        expect(restoredFile.missingDrawingToolIds).toEqual(['TACRA']);
        expect(restoredArc.drawingTool?.isMissingTool).toBe(true);
        expect(restoredArc.outputShape).toBeInstanceOf(Arc2D);
        expect(restoredArc.outputShape).toMatchObject({
            center: new Point2D(3, 4),
            radius: 12,
            startAngleD: 15,
            endAngleD: 105
        });
        expect(restoredArc.getReferencePoint()).toEqual(new Point2D(3, 4));
        expect(restoredTangent.hasReferencePoint()).toBe(true);
        expect(restoredTangent.inputParameters.find(input => input.id === 'Arc')?.value).toBe(restoredArc);
        expect(restoredServices.designElementGraph.getDependencies(restoredTangent.id)).toContain(restoredArc);
        expect(restoredServices.designElementGraph.getDependencies(restoredArc.id)).toContain(restoredCenter);

        const missingSnapshot = JSON.parse(file.toJSONForSave());
        delete missingSnapshot.designElements[1].outputShape;
        delete missingSnapshot.designElements[1].referencePoint;
        const reconstructedFile = DesignFile.fromJSONForLoad(
            missingSnapshot,
            new DesignServicesContainer({
                toolLibrary: [new ToolPointAbsolute('TPA'), new ToolPointTangentToArcEnd('TPTAE')]
            })
        );
        const reconstructedArc = reconstructedFile.designElements[1] as DrawnDesignElement;
        expect(reconstructedArc.outputShape).toBeInstanceOf(Arc2D);
        expect(reconstructedArc.outputShape).toMatchObject({
            center: new Point2D(3, 4),
            radius: 12,
            startAngleD: 15,
            endAngleD: 105
        });
        expect((reconstructedFile.designElements[2] as DrawnDesignElement).hasReferencePoint()).toBe(true);

        const unusableSnapshot = JSON.parse(file.toJSONForSave());
        delete unusableSnapshot.designElements[1].outputShape;
        delete unusableSnapshot.designElements[1].referencePoint;
        unusableSnapshot.designElements[1].inputParameters.find((input: any) => input.id === 'Radius').value = 'invalid';
        const preservedFile = DesignFile.fromJSONForLoad(
            unusableSnapshot,
            new DesignServicesContainer({
                toolLibrary: [new ToolPointAbsolute('TPA'), new ToolPointTangentToArcEnd('TPTAE')]
            })
        );
        const preservedArc = preservedFile.designElements[1] as DrawnDesignElement;
        const preservedTangent = preservedFile.designElements[2] as DrawnDesignElement;
        expect(preservedArc.outputShape).toBeInstanceOf(ReferencePoint2D);
        expect(preservedTangent.outputShape).toBeInstanceOf(ReferencePoint2D);
        expect(preservedTangent.getReferencePoint()).toEqual(tangent.getReferencePoint());
        expect(preservedFile.designServices.designElementGraph.getDependencies(preservedTangent.id)).toContain(preservedArc);

        const secondLoad = DesignFile.fromJSONForLoad(
            restoredFile.toJSONForSave(),
            new DesignServicesContainer({
                toolLibrary: [new ToolPointAbsolute('TPA'), new ToolPointTangentToArcEnd('TPTAE')]
            })
        );
        expect(secondLoad.missingDrawingToolIds).toEqual(['TACRA']);
        expect((secondLoad.designElements[1] as DrawnDesignElement).outputShape).toBeInstanceOf(Arc2D);
    });

    it('saves and restores design font formats with defaults for older files', () => {
        const designServices = new DesignServicesContainer();
        const file = new DesignFile({ designServices }, false);
        file.elementLabelFontFormat = new FontFaceProperties({
            type: 'monospace',
            sizeMm: 2.5,
            color: '#123456'
        });
        file.textElementFontFormat = new FontFaceProperties({
            type: 'serif',
            sizeMm: 6,
            color: '#abcdef'
        });

        const savedData = JSON.parse(file.toJSONForSave());
        const restoredFile = DesignFile.fromJSONForLoad(savedData, new DesignServicesContainer());

        expect(restoredFile.elementLabelFontFormat).toBeInstanceOf(FontFaceProperties);
        expect(restoredFile.elementLabelFontFormat).toEqual(file.elementLabelFontFormat);
        expect(restoredFile.textElementFontFormat).toBeInstanceOf(FontFaceProperties);
        expect(restoredFile.textElementFontFormat).toEqual(file.textElementFontFormat);

        delete savedData.elementLabelFontFormat;
        delete savedData.textElementFontFormat;
        const legacyFile = DesignFile.fromJSONForLoad(savedData, new DesignServicesContainer());
        expect(legacyFile.elementLabelFontFormat).toMatchObject({ type: 'sans-serif', sizeMm: 3, color: '#172321' });
        expect(legacyFile.textElementFontFormat).toMatchObject({ type: 'sans-serif', sizeMm: 5, color: '#172321' });
    });

    it('saves and restores printed output options and defaults older files', () => {
        const file = new DesignFile({}, false);
        file.printedOutputOptions = new PrintedOutputOptions({
            pageSize: 'A3',
            margins: { top: 12, bottom: 14, left: 8, right: 9 },
            tileOverlapMm: 15,
            tilingOrder: 'height-first',
            layoutAlgorithm: 'skyline',
            packingGapMm: 7,
            printPieceCopies: false,
            printPieceNames: false,
            allowLargePatternPieceGaps: true
        });

        const savedData = JSON.parse(file.toJSONForSave());
        const restoredFile = DesignFile.fromJSONForLoad(savedData, new DesignServicesContainer());
        expect(restoredFile.printedOutputOptions).toEqual(file.printedOutputOptions);

        const olderPrintSettings = JSON.parse(JSON.stringify(savedData));
        delete olderPrintSettings.printedOutputOptions.printPieceNames;
        expect(DesignFile.fromJSONForLoad(olderPrintSettings, new DesignServicesContainer())
            .printedOutputOptions.printPieceNames).toBe(true);

        delete savedData.printedOutputOptions;
        const legacyFile = DesignFile.fromJSONForLoad(savedData, new DesignServicesContainer());
        expect(legacyFile.printedOutputOptions).toMatchObject({
            pageSize: 'A4',
            margins: { top: 10, bottom: 10, left: 10, right: 10 },
            tileOverlapMm: 10,
            tilingOrder: 'width-first',
            layoutAlgorithm: 'maxrects',
            packingGapMm: 5,
            printPieceCopies: true,
            printPieceNames: true,
            allowLargePatternPieceGaps: true
        });

        const customFile = new DesignFile({}, false);
        customFile.printedOutputOptions = new PrintedOutputOptions({
            pageSize: 'custom',
            customPageWidthMm: 420,
            customPageHeightMm: 594
        });
        const restoredCustomFile = DesignFile.fromJSONForLoad(
            JSON.parse(customFile.toJSONForSave()),
            new DesignServicesContainer()
        );
        expect(restoredCustomFile.printedOutputOptions).toMatchObject({
            pageSize: 'custom',
            customPageWidthMm: 420,
            customPageHeightMm: 594
        });
    });
});