import { describe, expect, it, vi } from 'vitest';
import {
    DesignStyle,
    DesignBoard,
    DesignFile,
    DrawnDesignElement,
    LineStyleDescriptor,
    PatternPieceElement,
    PatternPiecePathItem,
    DesignServicesContainer
} from './model';
import { Point2D } from './geometry';
import {
    distanceBetweenPoints,
    getPatternPieceBoundaryEndpoints,
    inferPatternPieceBoundaryDirection,
    reversePatternPieceBoundarySegment,
    validatePatternPieceBoundary,
    validatePatternPieceFeaturePath
} from './pattern-piece-geometry';
import { exportPatternPieceSvg, getPatternPieceNameLabel, getPatternPiecePreviewPaths, renderPatternPieceBoundarySvg, renderPatternPieceFeatureSvg } from './pattern-piece-export';
import { Arc2D, CatmullRomSpline2D, CubicBezier2D, Line2D, Polyline2D, ReferencePoint2D, ShapeGroup2D, StitchingMarksPath2D, Text2D } from './shapes';
import { ToolArcFromCenterRadiusAngles, ToolArcWaveBetweenPoints, ToolCatmullRomSpline, ToolCubicBezier, ToolLineSegment, ToolPointAbsolute, ToolPrintedMarkerPoint, ToolStitchingMarkPolyline, ToolTextAtPoint, ToolTranslatedCopy } from './tools';

function pointItem(id: string, point: Point2D): PatternPiecePathItem {
    const element = new DrawnDesignElement({ id });
    element.outputShape = new ReferencePoint2D(point, id);
    element.setReferencePoint(point);
    return { elementId: id, kind: 'point', direction: 'forward', element };
}

function arcItem(
    id: string,
    arc: Arc2D,
    direction: 'forward' | 'reverse' = 'forward'
): PatternPiecePathItem {
    const element = new DrawnDesignElement({ id, outputShape: arc });
    element.setReferencePoint(arc.center);
    return { elementId: id, kind: 'arc', direction, element };
}

function lineItem(
    id: string,
    line: Line2D,
    direction: 'forward' | 'reverse' = 'forward'
): PatternPiecePathItem {
    const element = new DrawnDesignElement({
        id,
        outputShape: new Polyline2D(line.start, line.end, [line])
    });
    element.setReferencePoint(new Point2D(
        line.start.x / 2 + line.end.x / 2,
        line.start.y / 2 + line.end.y / 2
    ));
    return { elementId: id, kind: 'polyline', direction, element };
}

function polylineItem(
    id: string,
    polyline: Polyline2D,
    direction: 'forward' | 'reverse' = 'forward'
): PatternPiecePathItem {
    const element = new DrawnDesignElement({ id, outputShape: polyline });
    element.setReferencePoint(polyline.start);
    return { elementId: id, kind: 'polyline', direction, element };
}

function bezierItem(
    id: string,
    curve: CubicBezier2D,
    direction: 'forward' | 'reverse' = 'forward'
): PatternPiecePathItem {
    const element = new DrawnDesignElement({ id, outputShape: curve });
    element.setReferencePoint(curve.start);
    return { elementId: id, kind: 'bezier', direction, element };
}

function textItem(id: string, text: string, position: Point2D): PatternPiecePathItem {
    const element = new DrawnDesignElement({ id, outputShape: new Text2D(position, text) });
    element.setReferencePoint(position);
    return { elementId: id, kind: 'text', direction: 'forward', element };
}

function markerItem(id: string, text: string, position: Point2D): PatternPiecePathItem {
    const element = new DrawnDesignElement({ id });
    element.outputShape = new ShapeGroup2D(new Map([
        ['Horizontal', new Line2D(new Point2D(position.x - 2, position.y), new Point2D(position.x + 2, position.y))],
        ['Vertical', new Line2D(new Point2D(position.x, position.y - 2), new Point2D(position.x, position.y + 2))],
        ['Label', new Text2D(position, text)]
    ]));
    element.setReferencePoint(position);
    return { elementId: id, kind: 'marker', direction: 'forward', element };
}

describe('Pattern piece boundary geometry', () => {
    it('fits an escaped name label at the center of the piece and repeats it for each copy', () => {
        const piece = new PatternPieceElement({
            id: 'named-piece',
            name: ' Front & back ',
            quantity: 2,
            boundarySegments: [
                pointItem('label-a', new Point2D(0, 0)),
                pointItem('label-b', new Point2D(20, 0)),
                pointItem('label-c', new Point2D(20, 10)),
                pointItem('label-d', new Point2D(0, 10))
            ]
        });

        expect(getPatternPieceNameLabel(piece)).toEqual({
            text: 'Front & back',
            position: new Point2D(10, 5),
            fontSize: 2.5
        });
        const svg = exportPatternPieceSvg(piece);
        expect(svg.match(/data-role="piece-name-label"/g)).toHaveLength(2);
        expect(svg).toContain('x="10" y="5.75" text-anchor="middle"');
        expect(svg).toContain('Front &amp; back');
    });

    it('uses an arc-wave stored as a reversible polyline path for boundaries and internal lines', () => {
        const wave = new DrawnDesignElement({ id: 'arc-wave' });
        const start = new ReferencePoint2D(new Point2D(0, 0), 'wave-start');
        const end = new ReferencePoint2D(new Point2D(10, 0), 'wave-end');
        new ToolArcWaveBetweenPoints('TAWP').execute(wave, {
            Start: start,
            End: end,
            LineCrossingRatio: 0.5,
            CrossingAngle: 45
        });
        const item: PatternPiecePathItem = {
            elementId: wave.id,
            kind: 'polyline',
            direction: 'forward',
            element: wave
        };
        const reversed = reversePatternPieceBoundarySegment(item);
        const forwardEndpoints = getPatternPieceBoundaryEndpoints(item)!;
        const reverseEndpoints = getPatternPieceBoundaryEndpoints(reversed)!;

        expect(distanceBetweenPoints(forwardEndpoints.start, start.point)).toBeCloseTo(0);
        expect(distanceBetweenPoints(forwardEndpoints.end, end.point)).toBeCloseTo(0);
        expect(distanceBetweenPoints(reverseEndpoints.start, end.point)).toBeCloseTo(0);
        expect(distanceBetweenPoints(reverseEndpoints.end, start.point)).toBeCloseTo(0);
        expect(inferPatternPieceBoundaryDirection(end.point, wave)).toBe('reverse');
        expect(validatePatternPieceFeaturePath([item]).valid).toBe(true);
        expect(validatePatternPieceBoundary([
            pointItem('wave-boundary-start', start.point),
            item,
            pointItem('wave-boundary-end', end.point)
        ]).valid).toBe(true);

        const forwardFeature = getPatternPiecePreviewPaths(new PatternPieceElement({
            id: 'wave-forward-feature',
            features: [{ id: 'wave-forward', pathItems: [item] }]
        })).features[0];
        const reversedFeature = getPatternPiecePreviewPaths(new PatternPieceElement({
            id: 'wave-reversed-feature',
            features: [{ id: 'wave-reversed', pathItems: [reversed] }]
        })).features[0];
        expect(forwardFeature.kind).toBe('path');
        expect(reversedFeature.kind).toBe('path');
        if (forwardFeature.kind !== 'path' || reversedFeature.kind !== 'path') return;
        expect(forwardFeature.path.startsWith('M 0 0')).toBe(true);
        expect(reversedFeature.path.startsWith('M 10 0')).toBe(true);
        expect((forwardFeature.path.match(/A /g) ?? [])).toHaveLength(2);
        expect((reversedFeature.path.match(/A /g) ?? [])).toHaveLength(2);
    });

    it('uses cubic Bézier paths as directed boundary and internal-line geometry', () => {
        const curve = new CubicBezier2D(
            new Point2D(0, 0),
            new Point2D(-2, 4),
            new Point2D(8, 4),
            new Point2D(10, 0)
        );
        const bezier = bezierItem('bezier-path', curve);
        const boundary = [
            pointItem('bezier-start', curve.start),
            bezier,
            pointItem('bezier-end', curve.end),
            pointItem('bezier-top-right', new Point2D(10, 10)),
            pointItem('bezier-top-left', new Point2D(0, 10))
        ];
        const reverse = reversePatternPieceBoundarySegment(bezier);
        const piece = new PatternPieceElement({
            id: 'bezier-piece',
            name: 'Cubic piece',
            boundarySegments: boundary,
            features: [{ id: 'bezier-feature', role: 'fold', pathItems: [reverse] }]
        });

        expect(getPatternPieceBoundaryEndpoints(reverse)).toEqual({ start: curve.end, end: curve.start });
        expect(inferPatternPieceBoundaryDirection(curve.end, bezier.element)).toBe('reverse');
        expect(validatePatternPieceBoundary(boundary).valid).toBe(true);
        expect(validatePatternPieceFeaturePath([reverse]).valid).toBe(true);
        expect(piece.getBoundingBox()?.min.x).toBeLessThan(0);
        expect(piece.getBoundingBox()?.min.x).toBeGreaterThan(-2);
        expect(piece.getBoundingBox()?.max).toEqual(new Point2D(10, 10));

        const preview = getPatternPiecePreviewPaths(piece);
        expect(preview.boundary).toContain('C -2 4 8 4 10 0');
        expect(preview.features[0]).toMatchObject({
            kind: 'path',
            path: 'M 10 0 C 8 4 -2 4 0 0'
        });
        expect(exportPatternPieceSvg(piece, true)).toContain('C -2 4 8 4 10 0');
    });

    it('treats a polyline as a directed, reversible path unit', () => {
        const polyline = new Polyline2D(
            new Point2D(1, 0),
            new Point2D(1, 10),
            [new Line2D(new Point2D(1, 0), new Point2D(1, 10))]
        );
        const item = polylineItem('path', polyline);
        const reverse = reversePatternPieceBoundarySegment(item);
        const element = item.element!;
        const boundary = [
            pointItem('start', new Point2D(0, 0)),
            pointItem('path-start', new Point2D(1, 10)),
            reverse,
            pointItem('path-end', new Point2D(1, 0))
        ];

        expect(getPatternPieceBoundaryEndpoints(reverse)).toEqual({
            start: new Point2D(1, 10),
            end: new Point2D(1, 0)
        });
        expect(inferPatternPieceBoundaryDirection(new Point2D(1, 10), element)).toBe('reverse');
        expect(validatePatternPieceBoundary(boundary).valid).toBe(true);
        expect(getPatternPiecePreviewPaths(new PatternPieceElement({ id: 'path-piece', boundarySegments: boundary })).boundary)
            .toContain('L 1 10 L 1 0');
    });

    it('returns point vertices and directed arc endpoints', () => {
        const point = pointItem('point', new Point2D(10, 0));
        const arc = arcItem('arc', new Arc2D(new Point2D(0, 0), 10, 0, 90), 'reverse');

        expect(getPatternPieceBoundaryEndpoints(point)).toEqual({
            start: new Point2D(10, 0),
            end: new Point2D(10, 0)
        });
        const arcEndpoints = getPatternPieceBoundaryEndpoints(arc)!;
        expect(arcEndpoints.start.x).toBeCloseTo(0);
        expect(arcEndpoints.start.y).toBeCloseTo(10);
        expect(arcEndpoints.end.x).toBeCloseTo(10);
        expect(arcEndpoints.end.y).toBeCloseTo(0);
        expect(reversePatternPieceBoundarySegment(arc).direction).toBe('forward');
    });

    it('unions boundary and feature bounds without applying workspace translation', () => {
        const piece = new PatternPieceElement({
            id: 'bounded-piece',
            boundarySegments: [
                pointItem('bound-start', new Point2D(10, 0)),
                arcItem('bound-arc', new Arc2D(new Point2D(0, 0), 10, 0, 90))
            ],
            features: [{
                id: 'bound-feature',
                role: 'fold',
                pathItems: [
                    pointItem('feature-a', new Point2D(-5, -3)),
                    pointItem('feature-b', new Point2D(4, 7))
                ]
            }],
            translationX: 100,
            translationY: -40
        });

        expect(piece.getBoundingBox()).toMatchObject({
            min: new Point2D(-5, -3),
            max: new Point2D(10, 10)
        });
        expect(new PatternPieceElement({ id: 'empty-piece' }).getBoundingBox()).toBeUndefined();
    });

    it('validates a closed point boundary and reports duplicate vertices and arc gaps', () => {
        const rectangle = [
            pointItem('bottom-left', new Point2D(0, 0)),
            pointItem('bottom-right', new Point2D(10, 0)),
            pointItem('top-right', new Point2D(10, 8)),
            pointItem('top-left', new Point2D(0, 8))
        ];
        expect(validatePatternPieceBoundary(rectangle).valid).toBe(true);

        const invalid = validatePatternPieceBoundary([
            rectangle[0],
            rectangle[1],
            rectangle[1],
            rectangle[3]
        ]);
        expect(invalid.valid).toBe(false);
        expect(invalid.errors.some(message => message.includes('duplicated'))).toBe(true);
        const arcGap = validatePatternPieceBoundary([
            rectangle[0],
            arcItem('bad-arc', new Arc2D(new Point2D(0, 0), 10, 0, 90)),
            rectangle[2]
        ]);
        expect(arcGap.errors.some(message => message.includes('does not meet'))).toBe(true);
        expect(validatePatternPieceBoundary([
            rectangle[0],
            arcItem('bad-arc-allowed', new Arc2D(new Point2D(0, 0), 10, 0, 90)),
            rectangle[2]
        ], 1, true).valid).toBe(true);
    });

    it('joins a mirrored half-outline and mirrors its internal lines as one piece', () => {
        const halfOutline = [
            pointItem('mirror-start', new Point2D(0, 0)),
            pointItem('mirror-side', new Point2D(-10, 10)),
            pointItem('mirror-end', new Point2D(0, 20))
        ];
        const piece = new PatternPieceElement({
            id: 'mirrored-piece',
            name: 'Mirrored piece',
            mirrorCopy: true,
            boundarySegments: halfOutline,
            features: [{
                id: 'fold',
                pathItems: [
                    pointItem('fold-start', new Point2D(0, 5)),
                    pointItem('fold-end', new Point2D(-5, 10))
                ]
            }]
        });

        expect(validatePatternPieceBoundary(halfOutline, 1, false, false).valid).toBe(true);
        expect(getPatternPiecePreviewPaths(piece).boundary)
            .toBe('M 0 0 L -10 10 L 0 20 L 10 10 L 0 0 Z');
        expect(getPatternPiecePreviewPaths(piece).features[0])
            .toMatchObject({ kind: 'path', path: 'M 0 5 L -5 10 M 0 5 L 5 10' });
        expect(piece.getBoundingBox()).toMatchObject({
            min: new Point2D(-10, 0),
            max: new Point2D(10, 20)
        });
        expect(exportPatternPieceSvg(piece)).toContain('L 10 10 L 0 0 Z');

        piece.seamAllowanceEnabled = true;
        piece.seamAllowanceMm = 1;
        expect(piece.getSeamAllowanceResult().error).toBeUndefined();
        expect(piece.getSeamAllowanceResult().outlines).toHaveLength(1);
    });

    it('allows one closed arc or path to define a cut boundary', () => {
        const fullCircleArc = arcItem('full-circle-boundary', new Arc2D(new Point2D(0, 0), 10, 0, 360));
        const closedPath = polylineItem('closed-path-boundary', new Polyline2D(
            new Point2D(0, 0),
            new Point2D(0, 0),
            [
                new Line2D(new Point2D(0, 0), new Point2D(10, 0)),
                new Line2D(new Point2D(10, 0), new Point2D(10, 10)),
                new Line2D(new Point2D(10, 10), new Point2D(0, 10)),
                new Line2D(new Point2D(0, 10), new Point2D(0, 0))
            ]
        ));

        expect(validatePatternPieceBoundary([fullCircleArc]).valid).toBe(true);
        expect(validatePatternPieceBoundary([closedPath]).valid).toBe(true);
        expect(validatePatternPieceBoundary([arcItem('open-arc-boundary', new Arc2D(new Point2D(0, 0), 10, 0, 90))]).errors)
            .toContain('The closing path does not meet the first point (14.14 mm gap).');
        expect(validatePatternPieceBoundary([pointItem('single-boundary-point', new Point2D(0, 0))]).valid).toBe(false);
    });

    it('uses one-segment polylines as reversible boundary and internal paths', () => {
        const lines = [
            lineItem('bottom', new Line2D(new Point2D(0, 0), new Point2D(10, 0))),
            lineItem('right', new Line2D(new Point2D(10, 0), new Point2D(10, 8))),
            lineItem('top', new Line2D(new Point2D(10, 8), new Point2D(0, 8))),
            lineItem('left', new Line2D(new Point2D(0, 8), new Point2D(0, 0)))
        ];
        const reverse = reversePatternPieceBoundarySegment(lines[0]);
        const piece = new PatternPieceElement({
            id: 'line-piece',
            name: 'Line piece',
            boundarySegments: lines,
            features: [{ id: 'fold-line', pathItems: [reverse] }]
        });

        expect(validatePatternPieceBoundary(lines).valid).toBe(true);
        expect(validatePatternPieceFeaturePath([reverse]).valid).toBe(true);
        expect(getPatternPieceBoundaryEndpoints(reverse)).toEqual({
            start: new Point2D(10, 0),
            end: new Point2D(0, 0)
        });
        expect(inferPatternPieceBoundaryDirection(new Point2D(10, 0), lines[0].element)).toBe('reverse');
        expect(piece.getBoundingBox()).toMatchObject({
            min: new Point2D(0, 0),
            max: new Point2D(10, 8)
        });

        const preview = getPatternPiecePreviewPaths(piece);
        expect(preview.boundary).toBe('M 0 0 L 10 0 L 10 8 L 0 8 L 0 0 Z');
        expect(preview.features[0]).toMatchObject({
            kind: 'path',
            path: 'M 10 0 L 0 0'
        });
        expect(exportPatternPieceSvg(piece, true)).toContain('M 0 0 L 10 0 L 10 8 L 0 8 L 0 0 Z');
    });

    it('auto-orients an arc only when one endpoint matches the preceding point', () => {
        const next = new DrawnDesignElement({
            id: 'next',
            outputShape: new Arc2D(new Point2D(0, 0), 10, 0, 180)
        });
        expect(inferPatternPieceBoundaryDirection(new Point2D(-10, 0), next)).toBe('reverse');
        expect(inferPatternPieceBoundaryDirection(new Point2D(100, 100), next)).toBeUndefined();
        expect(distanceBetweenPoints(new Point2D(0, 0), new Point2D(3, 4))).toBe(5);
    });
});

describe('Pattern piece fold and stitch path validation', () => {
    it('accepts repeated points in internal lines while rejecting degenerate or repeated paths', () => {
        const a = pointItem('a', new Point2D(0, 0));
        const b = pointItem('b', new Point2D(10, 0));
        const c = pointItem('c', new Point2D(10, 10));
        const loop = [a, b, c, a, b];
        expect(validatePatternPieceFeaturePath(loop).valid).toBe(true);
        expect(validatePatternPieceFeaturePath([a, a]).valid).toBe(false);
        expect(validatePatternPieceBoundary([a, b, c, a]).valid).toBe(false);
        const line = lineItem('line', new Line2D(new Point2D(0, 0), new Point2D(10, 0)));
        expect(validatePatternPieceFeaturePath([line, line]).errors.some(error => error.includes('duplicated'))).toBe(true);
        const piece = new PatternPieceElement({ id: 'piece', features: [{ id: 'loop', pathItems: loop }] });
        expect(getPatternPiecePreviewPaths(piece).features[0]).toMatchObject({
            path: 'M 0 0 L 10 0 L 10 10 L 0 0 L 10 0'
        });
    });

    it('accepts a single arc, two points, or one connected point and arc', () => {
        const arc = arcItem('arc', new Arc2D(new Point2D(0, 0), 10, 0, 90));
        const start = pointItem('start', new Point2D(10, 0));
        const end = pointItem('end', new Point2D(0, 10));

        expect(validatePatternPieceFeaturePath([arc]).valid).toBe(true);
        expect(validatePatternPieceFeaturePath([start, end]).valid).toBe(true);
        expect(validatePatternPieceFeaturePath([start, arc]).valid).toBe(true);
        expect(validatePatternPieceFeaturePath([arc, end]).valid).toBe(true);
    });

    it('enforces point-to-arc adjacency unless large gaps are enabled', () => {
        const start = pointItem('start', new Point2D(10, 0));
        const arc = arcItem('arc', new Arc2D(new Point2D(0, 0), 5, 0, 90));
        const end = pointItem('end', new Point2D(0, 10));
        const path = [start, arc, end];

        expect(validatePatternPieceFeaturePath(path).errors).toHaveLength(2);
        expect(validatePatternPieceFeaturePath(path, 1, true).valid).toBe(true);
    });

    it('requires at least two points when the path contains no arc', () => {
        const point = pointItem('only-point', new Point2D(1, 2));
        const result = validatePatternPieceFeaturePath([point]);

        expect(result.valid).toBe(false);
        expect(result.errors[0]).toMatch(/at least two reference points/);
    });

    it('accepts a single text label or marker but rejects mixing either with a path', () => {
        const label = textItem('label', 'Front', new Point2D(4, 5));
        const marker = markerItem('marker', 'A', new Point2D(8, 9));
        const point = pointItem('point', new Point2D(10, 10));

        expect(validatePatternPieceFeaturePath([label]).valid).toBe(true);
        expect(validatePatternPieceFeaturePath([marker]).valid).toBe(true);
        expect(validatePatternPieceFeaturePath([label, point]).errors[0]).toMatch(/only item/);
        expect(validatePatternPieceFeaturePath([marker, point]).errors[0]).toMatch(/only item/);
    });
});

describe('Pattern piece seam allowance', () => {
    const squareBoundary = (prefix: string, size = 10) => [
        pointItem(`${prefix}-a`, new Point2D(0, 0)),
        pointItem(`${prefix}-b`, new Point2D(size, 0)),
        pointItem(`${prefix}-c`, new Point2D(size, size)),
        pointItem(`${prefix}-d`, new Point2D(0, size))
    ];

    it('defaults off and skips generation when disabled or the allowance is zero', () => {
        const boundarySegments = squareBoundary('square');
        const piece = new PatternPieceElement({ id: 'piece', boundarySegments });
        const originalBounds = piece.getBoundingBox()!;

        expect(piece.seamAllowanceEnabled).toBe(false);
        expect(piece.seamAllowanceMm).toBe(0);
        expect(piece.getSeamAllowanceResult()).toEqual({ outlines: [] });

        piece.seamAllowanceEnabled = true;
        piece.seamAllowanceMm = 0;
        expect(piece.getSeamAllowanceResult()).toEqual({ outlines: [] });
        expect(piece.getBoundingBox()).toEqual(originalBounds);
    });

    it('styles the original boundary independently of the seam allowance cut line', () => {
        const boundaryStyle = new DesignStyle({
            styleName: 'Boundary & seam',
            styleDescriptor: new LineStyleDescriptor({ lineColor: '#112233', lineWidth: 0.8, dashStyle: '3 1' })
        });
        const allowanceStyle = new DesignStyle({
            styleName: 'Cut',
            styleDescriptor: new LineStyleDescriptor({ lineColor: '#445566', lineWidth: 0.4 })
        });
        const piece = new PatternPieceElement({
            id: 'piece',
            name: 'Styled piece',
            boundarySegments: squareBoundary('styled'),
            boundaryStyleName: boundaryStyle.styleName,
            seamAllowanceStyleName: allowanceStyle.styleName
        });
        const styles = [boundaryStyle, allowanceStyle];
        const styledBoundary = renderPatternPieceBoundarySvg(getPatternPiecePreviewPaths(piece, styles));
        expect(styledBoundary).toContain('data-style="Boundary &amp; seam" stroke="#112233" stroke-width="0.8" stroke-dasharray="3 1"');
        expect(exportPatternPieceSvg(piece, false, styles)).toContain(styledBoundary);

        piece.seamAllowanceEnabled = true;
        piece.seamAllowanceMm = 2;
        const svg = renderPatternPieceBoundarySvg(getPatternPiecePreviewPaths(piece, styles));
        expect(svg).toContain('data-role="cut" data-style="Cut"');
        expect(svg).toContain('stroke="#445566"');
        expect(svg).toContain('data-role="seamline" data-style="Boundary &amp; seam" stroke="#112233" stroke-width="0.8" stroke-dasharray="3 1"');

        piece.boundaryStyleName = '';
        expect(renderPatternPieceBoundarySvg(getPatternPiecePreviewPaths(piece, styles)))
            .toContain('data-role="seamline" d=');
        piece.boundaryStyleName = 'Missing';
        expect(() => exportPatternPieceSvg(piece, false, styles)).toThrow('Boundary line style "Missing" is unavailable');
    });

    it('creates an outward cut outline, applies rounding, styles it, and expands bounds', () => {
        const style = new DesignStyle({
            styleName: 'Allowance dashed',
            styleDescriptor: new LineStyleDescriptor({ lineColor: '#123456', lineWidth: 0.6, dashStyle: '2 1' })
        });
        const piece = new PatternPieceElement({
            id: 'piece',
            name: 'Allowance test',
            boundarySegments: squareBoundary('square'),
            seamAllowanceEnabled: true,
            seamAllowanceMm: 2,
            seamAllowanceCornerRadiusMm: 1,
            seamAllowanceStyleName: style.styleName
        });

        const result = piece.getSeamAllowanceResult();
        const bounds = piece.getBoundingBox()!;
        const paths = getPatternPiecePreviewPaths(piece, [style]);
        const boundarySvg = renderPatternPieceBoundarySvg(paths);

        expect(result.error).toBeUndefined();
        expect(result.outlines).toHaveLength(1);
        expect(result.outlines[0].segments.length).toBeGreaterThan(4);
        expect(bounds.min.x).toBeCloseTo(-2, 2);
        expect(bounds.min.y).toBeCloseTo(-2, 2);
        expect(bounds.max.x).toBeCloseTo(12, 2);
        expect(bounds.max.y).toBeCloseTo(12, 2);
        expect(paths.seamLine).toBeDefined();
        expect(paths.seamAllowanceStyle).toBe(style.styleDescriptor);
        expect(boundarySvg).toContain('data-role="cut"');
        expect(boundarySvg).toContain('data-role="seamline"');
        expect(boundarySvg).toContain('stroke="#123456"');
        expect(boundarySvg).toContain('stroke-dasharray="2 1"');
        expect(exportPatternPieceSvg(piece, false, [style])).toContain('data-role="seamline"');
    });

    it('resolves a concave offset that closes a narrow notch', () => {
        const coordinates = [
            [0, 0], [20, 0], [20, 20], [12, 20],
            [12, 4], [8, 4], [8, 20], [0, 20]
        ];
        const piece = new PatternPieceElement({
            id: 'notched',
            boundarySegments: coordinates.map(([x, y], index) =>
                pointItem(`notched-${index}`, new Point2D(x, y))
            ),
            seamAllowanceEnabled: true,
            seamAllowanceMm: 3
        });

        const result = piece.getSeamAllowanceResult();

        expect(result.error).toBeUndefined();
        expect(result.outlines).toHaveLength(1);
        expect(result.outlines[0].getBoundingBox().min.x).toBeCloseTo(-3, 2);
        expect(result.outlines[0].getBoundingBox().max.x).toBeCloseTo(23, 2);
    });

    it('offsets polyline, arc, cubic Bézier, and Catmull-Rom boundary segments', () => {
        const firstPoint = pointItem('curve-start', new Point2D(0, 0));
        const secondPoint = pointItem('curve-corner', new Point2D(10, 0));
        const endPoint = pointItem('curve-end', new Point2D(10, 10));
        const lastPoint = pointItem('curve-last', new Point2D(0, 10));
        const polyline = polylineItem('polyline-side', new Polyline2D(
            new Point2D(0, 0),
            new Point2D(10, 0),
            [new Line2D(new Point2D(0, 0), new Point2D(10, 0))]
        ));
        const arc = arcItem('arc-side', new Arc2D(new Point2D(5, 5), Math.SQRT1_2 * 10, -45, 45));
        const bezier = bezierItem('bezier-side', new CubicBezier2D(
            new Point2D(10, 0),
            new Point2D(14, 0),
            new Point2D(14, 10),
            new Point2D(10, 10)
        ));
        const splineElement = new DrawnDesignElement({
            id: 'spline-side',
            outputShape: new CatmullRomSpline2D([
                new Point2D(10, 0), new Point2D(14, 0), new Point2D(14, 10), new Point2D(10, 10)
            ], 0.5)
        });
        const splineItem: PatternPiecePathItem = {
            elementId: splineElement.id,
            kind: 'bezier',
            direction: 'forward',
            element: splineElement
        };
        const boundaries = [
            [firstPoint, polyline, arc, lastPoint],
            [firstPoint, secondPoint, bezier, lastPoint],
            [firstPoint, secondPoint, splineItem, lastPoint]
        ];

        for (const boundarySegments of boundaries) {
            const piece = new PatternPieceElement({
                id: 'curved-piece',
                boundarySegments,
                seamAllowanceEnabled: true,
                seamAllowanceMm: 1
            });
            expect(piece.getSeamAllowanceResult().error).toBeUndefined();
            expect(piece.getSeamAllowanceResult().outlines.length).toBeGreaterThan(0);
        }
    });
});

describe('PatternPieceElement persistence', () => {
    it('round-trips an internal line that revisits points', () => {
        const pointTool = new ToolPointAbsolute('TPA');
        const services = new DesignServicesContainer({ toolLibrary: [pointTool] });
        const board = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const file = new DesignFile({ designServices: services, designBoards: [board] }, false);
        const points = [[0, 0], [10, 0], [10, 10]].map(([x, y], index) => {
            const element = new DrawnDesignElement({
                id: `point-${index}`, designBoard: board, designServices: services,
                drawingToolId: pointTool.id, drawingTool: pointTool,
                inputParameters: [{ id: 'X', value: x }, { id: 'Y', value: y }]
            });
            file.addDesignElement(element);
            element.executeOrderedUpdate(false);
            return element;
        });
        const toItem = (element: DrawnDesignElement): PatternPiecePathItem =>
            ({ elementId: element.id, kind: 'point', direction: 'forward', element });
        const piece = file.addPatternPieceElement('Loop', board);
        piece.boundarySegments = points.map(toItem);
        piece.features = [{ id: 'loop', pathItems: [points[0], points[1], points[2], points[0]].map(toItem) }];
        piece.executeOrderedUpdate(false);

        const restoredServices = new DesignServicesContainer({ toolLibrary: [new ToolPointAbsolute('TPA')] });
        const restored = DesignFile.fromJSONForLoad(file.toJSONForSave(), restoredServices);
        const restoredPiece = restored.designElements.find(element => element instanceof PatternPieceElement) as PatternPieceElement;
        const items = restoredPiece.features[0].pathItems;
        expect(items.map(item => item.elementId)).toEqual(['point-0', 'point-1', 'point-2', 'point-0']);
        expect(items[0].element).toBe(items[3].element);
        expect(restoredServices.designElementGraph.getDependencies(restoredPiece.id)).toHaveLength(3);
        expect(exportPatternPieceSvg(restoredPiece)).toContain('d="M 0 0 L 10 0 L 10 10 L 0 0"');
    });

    it('defaults legacy pieces to seam allowance off and persists enabled settings', () => {
        const services = new DesignServicesContainer();
        const board = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const file = new DesignFile({ designServices: services, designBoards: [board] }, false);
        const piece = file.addPatternPieceElement('Piece', board);
        const json = file.toJSONDataForSave() as any;
        const savedPiece = json.designElements.find((element: any) => element.id === piece.id);
        delete savedPiece.mirrorCopy;
        delete savedPiece.allowCompactionSlicing;
        delete savedPiece.boundaryStyleName;
        delete savedPiece.seamAllowanceEnabled;
        delete savedPiece.seamAllowanceMm;
        delete savedPiece.seamAllowanceCornerRadiusMm;
        delete savedPiece.seamAllowanceStyleName;

        const restored = DesignFile.fromJSONForLoad(json, new DesignServicesContainer());
        const restoredPiece = restored.designElements.find(element =>
            element instanceof PatternPieceElement
        ) as PatternPieceElement;

        expect(restoredPiece.seamAllowanceEnabled).toBe(false);
        expect(restoredPiece.allowCompactionSlicing).toBe(false);
        expect(restoredPiece.boundaryStyleName).toBe('');
        expect(restoredPiece.seamAllowanceMm).toBe(0);
        expect(restoredPiece.seamAllowanceCornerRadiusMm).toBe(0);

        restoredPiece.seamAllowanceEnabled = true;
        restoredPiece.seamAllowanceMm = 8;
        restoredPiece.seamAllowanceCornerRadiusMm = 2;
        restoredPiece.seamAllowanceStyleName = 'Dashed';
        restoredPiece.mirrorCopy = true;
        restoredPiece.allowCompactionSlicing = true;
        restoredPiece.boundaryStyleName = 'Outline';
        const roundTripped = DesignFile.fromJSONForLoad(
            restored.toJSONForSave(),
            new DesignServicesContainer()
        );
        const roundTrippedPiece = roundTripped.designElements.find(element =>
            element instanceof PatternPieceElement
        ) as PatternPieceElement;

        expect(roundTrippedPiece).toMatchObject({
            seamAllowanceEnabled: true,
            seamAllowanceMm: 8,
            seamAllowanceCornerRadiusMm: 2,
            seamAllowanceStyleName: 'Dashed',
            mirrorCopy: true,
            allowCompactionSlicing: true,
            boundaryStyleName: 'Outline'
        });
    });

    it('restores line-segment output as a polyline path', () => {
        const pointTool = new ToolPointAbsolute('TPA');
        const lineTool = new ToolLineSegment('TLSEG');
        const services = new DesignServicesContainer({ toolLibrary: [pointTool, lineTool] });
        const board = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const file = new DesignFile({ designServices: services, designBoards: [board] }, false);
        const makePoint = (id: string, x: number, y: number) => {
            const element = new DrawnDesignElement({
                id,
                designBoard: board,
                designServices: services,
                drawingToolId: pointTool.id,
                drawingTool: pointTool,
                inputParameters: [{ id: 'X', value: x }, { id: 'Y', value: y }]
            });
            file.addDesignElement(element);
            element.executeOrderedUpdate(false);
            return element;
        };
        const start = makePoint('line-start', 0, 0);
        const end = makePoint('line-end', 10, 0);
        const line = new DrawnDesignElement({
            id: 'line-segment',
            designBoard: board,
            designServices: services,
            drawingToolId: lineTool.id,
            drawingTool: lineTool,
            inputParameters: [{ id: 'Start', value: start }, { id: 'End', value: end }]
        });
        file.addDesignElement(line);
        line.executeOrderedUpdate(false);
        const piece = file.addPatternPieceElement('Line boundary', board);
        piece.features = [{
            id: 'internal-line',
            pathItems: [{ elementId: line.id, kind: 'polyline', direction: 'forward', element: line }]
        }];
        piece.executeOrderedUpdate(false);

        const restoredServices = new DesignServicesContainer({ toolLibrary: [
            new ToolPointAbsolute('TPA'),
            new ToolLineSegment('TLSEG')
        ] });
        const restored = DesignFile.fromJSONForLoad(file.toJSONForSave(), restoredServices);
        const restoredLine = restored.designElements.find(element => element.id === line.id) as DrawnDesignElement;
        const restoredPiece = restored.designElements.find(element => element instanceof PatternPieceElement) as PatternPieceElement;

        expect(restoredLine.outputShape).toBeInstanceOf(Polyline2D);
        expect(restoredLine.outputShapeType).toBe('Polyline');
        expect(restoredPiece.features[0].pathItems[0]).toMatchObject({
            elementId: line.id,
            kind: 'polyline',
            direction: 'forward',
            element: restoredLine
        });
    });

    it('restores text features on pattern pieces', () => {
        const pointTool = new ToolPointAbsolute('TPA');
        const textTool = new ToolTextAtPoint('TTAP');
        const services = new DesignServicesContainer({ toolLibrary: [pointTool, textTool] });
        const board = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const file = new DesignFile({ designServices: services, designBoards: [board] }, false);
        const anchor = new DrawnDesignElement({
            id: 'text-anchor',
            designBoard: board,
            designServices: services,
            drawingToolId: pointTool.id,
            drawingTool: pointTool,
            inputParameters: [{ id: 'X', value: 0 }, { id: 'Y', value: 0 }]
        });
        file.addDesignElement(anchor);
        anchor.executeOrderedUpdate(false);
        const label = new DrawnDesignElement({
            id: 'text-label',
            designBoard: board,
            designServices: services,
            drawingToolId: textTool.id,
            drawingTool: textTool,
            inputParameters: [
                { id: 'At', value: anchor },
                { id: 'X', value: 0 },
                { id: 'Y', value: 0 },
                { id: 'Angle', value: 0 },
                { id: 'Text', value: 'Top Cover' }
            ]
        });
        file.addDesignElement(label);
        label.executeOrderedUpdate(false);
        const piece = file.addPatternPieceElement('Labeled piece', board);
        piece.features = [{
            id: 'text-feature',
            pathItems: [{ elementId: label.id, kind: 'text', direction: 'forward', element: label }]
        }];
        piece.executeOrderedUpdate(false);

        const restoredServices = new DesignServicesContainer({
            toolLibrary: [new ToolPointAbsolute('TPA'), new ToolTextAtPoint('TTAP')]
        });
        const restored = DesignFile.fromJSONForLoad(file.toJSONForSave(), restoredServices);
        const restoredLabel = restored.designElements.find(element => element.id === label.id) as DrawnDesignElement;
        const restoredPiece = restored.designElements.find(
            element => element instanceof PatternPieceElement
        ) as PatternPieceElement;

        expect(restoredLabel.outputShape).toBeInstanceOf(Text2D);
        expect(restoredPiece.features[0].pathItems[0]).toMatchObject({
            elementId: label.id,
            kind: 'text',
            direction: 'forward',
            element: restoredLabel
        });
    });

    it('restores printed marker features with their cross and label', () => {
        const pointTool = new ToolPointAbsolute('TPA');
        const markerTool = new ToolPrintedMarkerPoint('TPMP');
        const copyTool = new ToolTranslatedCopy('TTRANSLATED');
        const services = new DesignServicesContainer({ toolLibrary: [pointTool, markerTool, copyTool] });
        const board = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const file = new DesignFile({ designServices: services, designBoards: [board] }, false);
        const piece = file.addPatternPieceElement('Marked piece', board);
        const anchor = new DrawnDesignElement({
            id: 'marker-anchor',
            designBoard: board,
            designServices: services,
            drawingToolId: pointTool.id,
            drawingTool: pointTool,
            inputParameters: [{ id: 'X', value: 10 }, { id: 'Y', value: 20 }]
        });
        file.addDesignElement(anchor);
        anchor.executeOrderedUpdate(false);
        const marker = new DrawnDesignElement({
            id: 'printed-marker',
            designBoard: board,
            designServices: services,
            drawingToolId: markerTool.id,
            drawingTool: markerTool,
            inputParameters: [
                { id: 'At', value: anchor },
                { id: 'MarkerSize', value: 4 },
                { id: 'Label', value: 'Place here' },
                { id: 'LabelAngle', value: 35 },
                { id: 'OffsetX', value: 3 },
                { id: 'OffsetY', value: -2 }
            ]
        });
        file.addDesignElement(marker);
        marker.executeOrderedUpdate(false);
        const operation = file.addTransformOperationElement('TTRANSLATE', [marker], { DeltaX: 10, DeltaY: 0 }, board);
        const copy = new DrawnDesignElement({
            id: 'marker-copy',
            designBoard: board,
            designServices: services,
            drawingToolId: copyTool.id,
            drawingTool: copyTool,
            inputParameters: [{ id: 'Source', value: marker }, { id: 'Operation', value: operation }]
        });
        file.addDesignElement(copy);
        copy.executeOrderedUpdate(false);
        piece.features = [marker, copy].map((element, index) => ({
            id: `marker-feature-${index}`,
            pathItems: [{ elementId: element.id, kind: 'marker', direction: 'forward', element }]
        }));
        piece.executeOrderedUpdate(false);

        const restored = DesignFile.fromJSONForLoad(file.toJSONForSave(), new DesignServicesContainer({
            toolLibrary: [new ToolPointAbsolute('TPA'), new ToolPrintedMarkerPoint('TPMP'), new ToolTranslatedCopy('TTRANSLATED')]
        }));
        const restoredMarker = restored.designElements.find(element => element.id === marker.id) as DrawnDesignElement;
        expect(restoredMarker.inputParameters).toEqual(expect.arrayContaining([
            expect.objectContaining({ id: 'MarkerType', value: 0 }),
            expect.objectContaining({ id: 'MarkerAngle', value: 0 })
        ]));
        const restoredPiece = restored.designElements.find(element => element instanceof PatternPieceElement) as PatternPieceElement;
        const item = restoredPiece.features[0].pathItems[0];
        expect(item).toMatchObject({ elementId: marker.id, kind: 'marker', element: restoredMarker });
        expect(validatePatternPieceFeaturePath([item]).valid).toBe(true);
        const shape = restoredMarker.outputShape as ShapeGroup2D;
        const label = shape.shapes.get('Label') as Text2D;
        expect(label.text).toBe('Place here');
        expect(label.rotationD).toBe(35);
        vi.spyOn(label, 'createSvgOutput').mockReturnValue({
            node: { querySelector: () => ({ outerHTML: '<text>Place here</text>' }) }
        } as any);
        const preview = getPatternPiecePreviewPaths(restoredPiece).features[0];
        expect(preview.kind).toBe('marker');
        const svg = renderPatternPieceFeatureSvg(preview);
        expect(svg).toContain('M 11 18 L 15 18 M 13 16 L 13 20');
        expect(svg).toContain('<text>Place here</text>');
        const restoredCopy = restored.designElements.find(element => element.id === copy.id) as DrawnDesignElement;
        expect(restoredPiece.features[1].pathItems[0]).toMatchObject({ kind: 'marker', element: restoredCopy });
        const copiedShape = restoredCopy.outputShape as ShapeGroup2D;
        expect((copiedShape.shapes.get('Label') as Text2D).text).toBe('Place here');
        expect((copiedShape.shapes.get('Horizontal') as Line2D).start).toEqual(new Point2D(21, 18));

        for (const type of [1, 2, 3]) {
            restoredMarker.inputParameters.find(input => input.id === 'MarkerType')!.value = type;
            restoredMarker.inputParameters.find(input => input.id === 'MarkerAngle')!.value = 90;
            restoredMarker.executeOrderedUpdate(false);
            const roundTrip = DesignFile.fromJSONForLoad(restored.toJSONForSave(), new DesignServicesContainer({
                toolLibrary: [new ToolPointAbsolute('TPA'), new ToolPrintedMarkerPoint('TPMP'), new ToolTranslatedCopy('TTRANSLATED')]
            }));
            const roundTripMarker = roundTrip.designElements.find(element => element.id === marker.id) as DrawnDesignElement;
            const roundTripPiece = roundTrip.designElements.find(element => element instanceof PatternPieceElement) as PatternPieceElement;
            expect(roundTripMarker.inputParameters).toEqual(expect.arrayContaining([
                expect.objectContaining({ id: 'MarkerType', value: type }),
                expect.objectContaining({ id: 'MarkerAngle', value: 90 })
            ]));
            const markerShape = roundTripMarker.outputShape as ShapeGroup2D;
            const markerLabel = markerShape.shapes.get('Label') as Text2D;
            vi.spyOn(markerLabel, 'createSvgOutput').mockReturnValue({
                node: { querySelector: () => ({ outerHTML: '<text>Place here</text>' }) }
            } as any);
            expect(validatePatternPieceFeaturePath([roundTripPiece.features[0].pathItems[0]]).valid).toBe(true);
            const markerSvg = renderPatternPieceFeatureSvg(getPatternPiecePreviewPaths(roundTripPiece).features[0]);
            expect(markerSvg).toContain('M 14 17 L 13 18');
            expect(markerSvg).toContain('M 12 17 L 13 18');
            if (type === 2) expect(markerSvg).toContain('M 14 19 L 13 18');
            if (type === 3) expect(markerSvg).toContain('M 15 18 L 11 18');
        }
    });

    it('restores Bézier path kinds and referenced curve geometry', () => {
        const pointTool = new ToolPointAbsolute('TPA');
        const bezierTool = new ToolCubicBezier('TCB');
        const services = new DesignServicesContainer({ toolLibrary: [pointTool, bezierTool] });
        const board = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const file = new DesignFile({ designServices: services, designBoards: [board] }, false);
        const makePoint = (id: string, x: number, y: number) => {
            const element = new DrawnDesignElement({
                id,
                designBoard: board,
                designServices: services,
                drawingToolId: pointTool.id,
                drawingTool: pointTool,
                inputParameters: [{ id: 'X', value: x }, { id: 'Y', value: y }]
            });
            file.addDesignElement(element);
            element.executeOrderedUpdate(false);
            return element;
        };
        const start = makePoint('start-point', 0, 0);
        const control1 = makePoint('control-point-1', 0, 5);
        const control2 = makePoint('control-point-2', 10, 5);
        const end = makePoint('end-point', 10, 0);
        const curve = new DrawnDesignElement({
            id: 'cubic-curve',
            designBoard: board,
            designServices: services,
            drawingToolId: bezierTool.id,
            drawingTool: bezierTool,
            inputParameters: [
                { id: 'Start', value: start },
                { id: 'Control1', value: control1 },
                { id: 'Control2', value: control2 },
                { id: 'End', value: end }
            ]
        });
        file.addDesignElement(curve);
        curve.executeOrderedUpdate(false);
        const piece = file.addPatternPieceElement('Curve boundary', board);
        piece.setBoundarySegments([
            { elementId: start.id, kind: 'point', direction: 'forward', element: start },
            { elementId: curve.id, kind: 'bezier', direction: 'forward', element: curve },
            { elementId: end.id, kind: 'point', direction: 'forward', element: end }
        ]);
        piece.features = [{
            id: 'internal-curve',
            pathItems: [{ elementId: curve.id, kind: 'bezier', direction: 'reverse', element: curve }]
        }];
        piece.executeOrderedUpdate(false);

        const restoredServices = new DesignServicesContainer({ toolLibrary: [
            new ToolPointAbsolute('TPA'),
            new ToolCubicBezier('TCB')
        ] });
        const restored = DesignFile.fromJSONForLoad(file.toJSONForSave(), restoredServices);
        const restoredCurve = restored.designElements.find(element => element.id === curve.id) as DrawnDesignElement;
        const restoredPiece = restored.designElements.find(element => element instanceof PatternPieceElement) as PatternPieceElement;

        expect(restoredCurve.outputShape).toBeInstanceOf(CubicBezier2D);
        expect(restoredPiece.boundarySegments.map(item => item.kind)).toEqual(['point', 'bezier', 'point']);
        expect(restoredPiece.boundarySegments[1].element).toBe(restoredCurve);
        expect(restoredPiece.features[0].pathItems[0]).toMatchObject({
            elementId: curve.id,
            kind: 'bezier',
            direction: 'reverse',
            element: restoredCurve
        });
    });

    it('restores spline and stitching-mark outputs used in boundaries and features', () => {
        const pointTool = new ToolPointAbsolute('TPA');
        const splineTool = new ToolCatmullRomSpline('TCR');
        const stitchTool = new ToolStitchingMarkPolyline('TSMP');
        const services = new DesignServicesContainer({ toolLibrary: [pointTool, splineTool, stitchTool] });
        const board = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const file = new DesignFile({ designServices: services, designBoards: [board] }, false);
        const makeElement = (id: string, tool: typeof pointTool | typeof splineTool | typeof stitchTool, inputParameters: { id: string; value: any }[]) => {
            const element = new DrawnDesignElement({
                id, designBoard: board, designServices: services,
                drawingToolId: tool.id, drawingTool: tool, inputParameters
            });
            file.addDesignElement(element);
            element.executeOrderedUpdate(false);
            return element;
        };
        const start = makeElement('start', pointTool, [{ id: 'X', value: 0 }, { id: 'Y', value: 0 }]);
        const end = makeElement('end', pointTool, [{ id: 'X', value: 20 }, { id: 'Y', value: 0 }]);
        const third = makeElement('third', pointTool, [{ id: 'X', value: 10 }, { id: 'Y', value: 10 }]);
        const spline = makeElement('spline', splineTool, [
            { id: 'Points', value: [start, third, end] }, { id: 'Tension', value: 0.5 }
        ]);
        const stitch = makeElement('stitch', stitchTool, [
            { id: 'Sources', value: [start, end] }, { id: 'Centroid', value: third },
            { id: 'Offset', value: 0 }, { id: 'GapFirst', value: false },
            { id: 'StitchMarkPitch', value: 5 }
        ]);
        expect(spline.outputShape).toBeInstanceOf(CatmullRomSpline2D);
        expect(stitch.outputShape).toBeInstanceOf(StitchingMarksPath2D);

        for (const [source, kind] of [[spline, 'bezier'], [stitch, 'polyline']] as const) {
            const item: PatternPiecePathItem = { elementId: source.id, kind, direction: 'forward', element: source };
            const piece = file.addPatternPieceElement(`${source.id} piece`, board);
            piece.setBoundarySegments([
                { elementId: start.id, kind: 'point', direction: 'forward', element: start },
                item,
                { elementId: end.id, kind: 'point', direction: 'forward', element: end },
                { elementId: third.id, kind: 'point', direction: 'forward', element: third }
            ]);
            piece.features = [{ id: 'feature', pathItems: [{ ...item, direction: 'reverse' }] }];
            piece.executeOrderedUpdate(false);
        }

        const restored = DesignFile.fromJSONForLoad(file.toJSONForSave(), new DesignServicesContainer({
            toolLibrary: [new ToolPointAbsolute('TPA'), new ToolCatmullRomSpline('TCR'), new ToolStitchingMarkPolyline('TSMP')]
        }));
        for (const [id, kind, Shape] of [
            ['spline', 'bezier', CatmullRomSpline2D],
            ['stitch', 'polyline', StitchingMarksPath2D]
        ] as const) {
            const original = file.designElements.find(element => element.id === id) as DrawnDesignElement;
            const source = restored.designElements.find(element => element.id === id) as DrawnDesignElement;
            const piece = restored.designElements.find(element =>
                element instanceof PatternPieceElement && element.name === `${id} piece`
            ) as PatternPieceElement;
            expect(source.outputShape).toBeInstanceOf(Shape);
            expect(source.outputShape).toEqual(original.outputShape);
            expect(piece.boundarySegments[1]).toMatchObject({ elementId: id, kind, element: source });
            expect(piece.features[0].pathItems[0]).toMatchObject({ elementId: id, kind, direction: 'reverse', element: source });
            expect(validatePatternPieceBoundary(piece.boundarySegments).valid).toBe(true);
            expect(validatePatternPieceFeaturePath(piece.features[0].pathItems).valid).toBe(true);
            if (source.outputShape instanceof StitchingMarksPath2D) {
                expect(getPatternPiecePreviewPaths(piece).features[0]).toMatchObject({
                    path: source.outputShape.reversed().pathString
                });
            }
        }
    });

    it('restores edge references, piece features, and graph dependencies', () => {
        const tool = new ToolPointAbsolute('TPA');
        const services = new DesignServicesContainer({ toolLibrary: [tool] });
        const arcTool = new ToolArcFromCenterRadiusAngles('TACRA', { designServices: services });
        services.toolLibrary.push(arcTool);
        const board = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const file = new DesignFile({ designServices: services, designBoards: [board] }, false);
        const source = new DrawnDesignElement({
            id: 'A-10',
            name: 'Start point',
            designBoard: board,
            designServices: services,
            drawingToolId: tool.id,
            drawingTool: tool,
            inputParameters: [{ id: 'X', value: 0 }, { id: 'Y', value: 0 }]
        });
        file.addDesignElement(source);
        source.executeOrderedUpdate(false);
        const featureStart = new DrawnDesignElement({
            id: 'A-11', designBoard: board, designServices: services, drawingToolId: tool.id, drawingTool: tool,
            inputParameters: [{ id: 'X', value: 20 }, { id: 'Y', value: 0 }]
        });
        const featureEnd = new DrawnDesignElement({
            id: 'A-12', designBoard: board, designServices: services, drawingToolId: tool.id, drawingTool: tool,
            inputParameters: [{ id: 'X', value: 0 }, { id: 'Y', value: 20 }]
        });
        file.addDesignElement(featureStart);
        file.addDesignElement(featureEnd);
        featureStart.executeOrderedUpdate(false);
        featureEnd.executeOrderedUpdate(false);
        const featureArc = new DrawnDesignElement({
            id: 'A-13', name: 'Feature arc', designBoard: board, designServices: services,
            drawingToolId: arcTool.id, drawingTool: arcTool,
            inputParameters: [
                { id: 'Center', value: source },
                { id: 'Radius', value: 20 },
                { id: 'StartAngle', value: 0 },
                { id: 'EndAngle', value: 90 }
            ]
        });
        file.addDesignElement(featureArc);
        featureArc.executeOrderedUpdate(false);
        const piece = file.addPatternPieceElement('Front panel', board);
        piece.setBoundarySegments([{ elementId: source.id, kind: 'point', direction: 'forward', element: source }]);
        piece.quantity = 2;
        piece.visible = false;
        piece.includeInPrint = false;
        piece.translationX = 35;
        piece.translationY = -12;
        piece.features = [{
            id: 'feature-1',
            role: 'stitch',
            styleName: 'Dashed',
            pathItems: [
                { elementId: featureStart.id, kind: 'point', direction: 'forward', element: featureStart },
                { elementId: featureArc.id, kind: 'arc', direction: 'forward', element: featureArc },
                { elementId: featureEnd.id, kind: 'point', direction: 'forward', element: featureEnd }
            ]
        }];
        piece.executeOrderedUpdate(false);

        const restoredServices = new DesignServicesContainer({ toolLibrary: [
            new ToolPointAbsolute('TPA'),
            new ToolArcFromCenterRadiusAngles('TACRA')
        ] });
        const restoredFile = DesignFile.fromJSONForLoad(file.toJSONForSave(), restoredServices);
        const restoredSource = restoredFile.designElements.find(element => element.id === source.id);
        const restoredPiece = restoredFile.designElements.find(
            element => element instanceof PatternPieceElement
        ) as PatternPieceElement;

        expect(restoredPiece.boundarySegments).toMatchObject([
            { elementId: source.id, kind: 'point', direction: 'forward' }
        ]);
        expect(restoredPiece.boundarySegments[0].element).toBe(restoredSource);
        expect(restoredPiece.quantity).toBe(2);
        expect(restoredPiece.visible).toBe(false);
        expect(restoredPiece.includeInPrint).toBe(false);
        expect(restoredPiece.translationX).toBe(35);
        expect(restoredPiece.translationY).toBe(-12);
        expect(restoredPiece.features[0].styleName).toBe('Dashed');
        expect(restoredPiece.features[0].pathItems.map(item => item.element?.id))
            .toEqual([featureStart.id, featureArc.id, featureEnd.id]);
        expect(restoredServices.designElementGraph.getDependencies(restoredPiece.id).map(element => element.id))
            .toEqual([source.id, featureStart.id, featureArc.id, featureEnd.id]);
        expect(restoredServices.designElementGraph.removeElement(source.id)).toBe(false);
    });
});

describe('Pattern piece SVG export', () => {
    it('preserves every stitching circle in previews and exports in either direction', () => {
        const element = new DrawnDesignElement({ id: 'stitches' });
        const shape = new ToolStitchingMarkPolyline('TSMP').execute(element, {
            Sources: [new ReferencePoint2D(new Point2D(0, 0)), new ReferencePoint2D(new Point2D(10, 0))],
            Centroid: new ReferencePoint2D(new Point2D(0, 10)),
            Offset: 2,
            StitchMarkSize: 2.5,
            StitchMarkPitch: 5,
            GapFirst: false
        }) as StitchingMarksPath2D;
        element.setOutputShape(shape);
        expect(shape.markCenters).toEqual([new Point2D(0, 2), new Point2D(5, 2), new Point2D(10, 2)]);
        expect(shape.radius).toBe(1.25);
        const piece = new PatternPieceElement({
            id: 'stitch-piece',
            name: 'Stitch piece',
            boundarySegments: [
                pointItem('a', new Point2D(0, 0)),
                pointItem('b', new Point2D(20, 0)),
                pointItem('c', new Point2D(20, 10)),
                pointItem('d', new Point2D(0, 10))
            ],
            features: [
                { id: 'forward', pathItems: [{ elementId: element.id, kind: 'polyline', direction: 'forward', element }] },
                { id: 'reverse', pathItems: [{ elementId: element.id, kind: 'polyline', direction: 'reverse', element }] }
            ]
        });
        const preview = getPatternPiecePreviewPaths(piece);
        expect(preview.features[0]).toMatchObject({ kind: 'path', path: shape.pathString });
        expect(preview.features[1]).toMatchObject({ kind: 'path', path: shape.reversed().pathString });
        const svg = exportPatternPieceSvg(piece);
        expect(svg).toContain(`d="${shape.pathString}"`);
        expect(svg).toContain(`d="${shape.reversed().pathString}"`);
    });

    it('keeps stitch circles independent of adjacent feature geometry', () => {
        const shape = new StitchingMarksPath2D([new Point2D(3, 5), new Point2D(8, 5)], 1);
        const element = new DrawnDesignElement({ id: 'stitches', outputShape: shape });
        const piece = new PatternPieceElement({
            id: 'mixed',
            features: [{
                id: 'mixed-feature',
                pathItems: [
                    pointItem('before', new Point2D(3, 5)),
                    { elementId: element.id, kind: 'polyline', direction: 'forward', element },
                    pointItem('after', new Point2D(10, 5))
                ]
            }]
        });
        const feature = getPatternPiecePreviewPaths(piece).features[0];
        expect(feature.kind).toBe('path');
        if (feature.kind !== 'path') throw new Error('Expected path feature');
        expect(feature.path).toContain(shape.pathString);
        expect(feature.path).toContain('M 8 5 L 10 5');
        expect(feature.path).not.toContain('L 3 5');
    });

    it('preserves stitch circles and the closing edge when used in a boundary', () => {
        const shape = new StitchingMarksPath2D([new Point2D(10, 0), new Point2D(10, 10)], 1);
        const element = new DrawnDesignElement({ id: 'stitches', outputShape: shape });
        const piece = new PatternPieceElement({
            id: 'stitched-boundary',
            boundarySegments: [
                pointItem('a', new Point2D(0, 0)),
                pointItem('b', new Point2D(10, 0)),
                { elementId: element.id, kind: 'polyline', direction: 'forward', element },
                pointItem('c', new Point2D(10, 10)),
                pointItem('d', new Point2D(0, 10))
            ]
        });
        const path = getPatternPiecePreviewPaths(piece).boundary;
        expect(path).toContain(shape.pathString);
        expect(path).toContain('M 10 10 L 0 10 L 0 0');
    });

    it('does not add empty stitch marks to a piece preview or its bounds', () => {
        const shape = new StitchingMarksPath2D([], 0.5);
        const element = new DrawnDesignElement({ id: 'empty-stitches', outputShape: shape });
        const piece = new PatternPieceElement({
            id: 'empty-stitch-piece',
            name: 'Empty stitch piece',
            boundarySegments: [
                pointItem('a', new Point2D(100, 100)),
                pointItem('b', new Point2D(120, 100)),
                pointItem('c', new Point2D(120, 110)),
                pointItem('d', new Point2D(100, 110))
            ],
            features: [{ id: 'empty', pathItems: [{ elementId: element.id, kind: 'polyline', direction: 'forward', element }] }]
        });
        expect(getPatternPiecePreviewPaths(piece).features[0]).toMatchObject({ kind: 'path', path: '' });
        expect(piece.getBoundingBox()?.min).toEqual(new Point2D(100, 100));
        expect(exportPatternPieceSvg(piece)).toContain('height="28mm"');

        const feature = piece.features[0];
        feature.pathItems = [
            pointItem('start', new Point2D(100, 105)),
            feature.pathItems[0],
            pointItem('end', new Point2D(110, 105))
        ];
        expect(validatePatternPieceFeaturePath(feature.pathItems).valid).toBe(true);
        expect(getPatternPiecePreviewPaths(piece).features[0]).toMatchObject({ path: 'M 100 105 L 110 105' });
    });

    it('provides unshifted boundary and feature paths for workspace previews', () => {
        const piece = new PatternPieceElement({
            id: 'preview-piece',
            name: 'Preview',
            boundarySegments: [
                pointItem('preview-start', new Point2D(10, 20)),
                pointItem('preview-end', new Point2D(30, 20))
            ],
            translationX: 100,
            translationY: -40,
            features: [{
                id: 'preview-fold',
                role: 'fold',
                pathItems: [
                    pointItem('preview-feature-start', new Point2D(12, 22)),
                    pointItem('preview-feature-end', new Point2D(28, 22))
                ]
            }]
        });

        const paths = getPatternPiecePreviewPaths(piece);

        expect(paths.boundary).toBe('M 10 20 L 30 20 Z');
        expect(paths.features).toMatchObject([{
            featureId: 'preview-fold',
            role: 'fold',
            path: 'M 12 22 L 28 22',
            lineStyle: { lineColor: '#c04f26', lineWidth: 0.25, dashStyle: '4 2' }
        }]);
        expect(paths.boundary).not.toContain('110');
    });

    it('exports repeated geometry at full millimeter scale with semantic features and a scale check', () => {
        const piece = new PatternPieceElement({
            id: 'piece-1',
            name: 'Front panel',
            boundarySegments: [
                pointItem('bottom-left', new Point2D(0, 0)),
                pointItem('bottom-right', new Point2D(20, 0)),
                pointItem('top-right', new Point2D(20, 10)),
                pointItem('top-left', new Point2D(0, 10))
            ],
            quantity: 2,
            features: [
                {
                    id: 'fold-1', role: 'fold', pathItems: [
                        pointItem('fold-start', new Point2D(10, 0)),
                        pointItem('fold-end', new Point2D(10, 10))
                    ]
                },
                {
                    id: 'stitch-1', role: 'stitch', pathItems: [
                        pointItem('stitch-start', new Point2D(2, 2)),
                        arcItem('stitch-arc', new Arc2D(new Point2D(10, 2), 8, 180, 360)),
                        pointItem('stitch-end', new Point2D(18, 2))
                    ]
                }
            ]
        });

        const svg = exportPatternPieceSvg(piece);

        expect(svg).toContain('width="60mm"');
        expect(svg).toContain('height="34mm"');
        expect(svg).toContain('<title>Front panel</title>');
        expect(svg.match(/data-copy="/g)).toHaveLength(2);
        expect(svg).toContain('data-role="cut"');
        expect(svg).toContain('data-role="fold"');
        expect(svg).toContain('data-role="stitch"');
        expect(svg).toContain('stroke-dasharray="4 2"');
        expect(svg).toContain('stroke-dasharray="1 1.5"');
        expect(svg).toContain('50 mm');
        expect(svg).toContain('A 8 8');
        expect(svg).toContain('20 10');

        const selectedStyle = new DesignStyle({
            styleName: 'Pattern dash',
            styleDescriptor: new LineStyleDescriptor({ lineColor: '#123456', lineWidth: 0.8, dashStyle: '2 3' })
        });
        piece.features = [{
            id: 'styled-line',
            styleName: selectedStyle.styleName,
            pathItems: [pointItem('styled-start', new Point2D(3, 3)), pointItem('styled-end', new Point2D(8, 3))]
        }];
        const styledSvg = exportPatternPieceSvg(piece, false, [selectedStyle]);
        expect(styledSvg).toContain('data-style="Pattern dash"');
        expect(styledSvg).toContain('stroke="#123456" stroke-width="0.8" stroke-dasharray="2 3"');
        const fallbackSvg = exportPatternPieceSvg(piece);
        expect(fallbackSvg).toContain('stroke="#000000" stroke-width="0.25"');
        expect(fallbackSvg).not.toContain('stroke-dasharray=');

        piece.features = [{
            id: 'single-arc-fold',
            role: 'fold',
            pathItems: [arcItem('single-fold-arc', new Arc2D(new Point2D(10, 5), 1, 0, 90))]
        }];
        expect(exportPatternPieceSvg(piece)).toContain('d="M 11 5 A 1 1 0 0 1 10 6"');

        piece.quantity = 1;
        expect(exportPatternPieceSvg(piece)).toContain('width="60mm"');
    });

    it('joins allowed arc gaps with straight boundary segments in SVG output', () => {
        const piece = new PatternPieceElement({
            id: 'gapped-arc-piece',
            name: 'Gapped arc piece',
            boundarySegments: [
                pointItem('gap-start', new Point2D(0, 0)),
                arcItem('gap-arc', new Arc2D(new Point2D(10, 0), 5, 0, 90)),
                pointItem('gap-top', new Point2D(10, 15)),
                pointItem('gap-close', new Point2D(0, 15))
            ]
        });

        expect(validatePatternPieceBoundary(piece.boundarySegments).valid).toBe(false);
        expect(() => exportPatternPieceSvg(piece)).toThrow(/does not meet/);
        const svg = exportPatternPieceSvg(piece, true);
        expect(svg).toContain('M 0 0 L 15 0 A 5 5 0 0 1 10 5 L 10 15 L 0 15 Z');
    });

    it('emits reversed arc sweep and rejects an open boundary', () => {
        const piece = new PatternPieceElement({
            id: 'arc-piece',
            name: 'Arc piece',
            boundarySegments: [
                pointItem('left', new Point2D(-10, 0)),
                arcItem('arc', new Arc2D(new Point2D(0, 0), 10, 0, 180), 'reverse'),
                pointItem('right', new Point2D(10, 0))
            ]
        });
        const svg = exportPatternPieceSvg(piece);
        expect(svg).toContain('A 10 10 0 0 0 10 0');

        piece.boundarySegments.pop();
        expect(() => exportPatternPieceSvg(piece)).toThrow(/two reference-point vertices/);
    });

    it('renders standalone text and marker features with the design font and includes their bounds', () => {
        const piece = new PatternPieceElement({
            id: 'labeled-piece',
            name: 'Labeled piece',
            boundarySegments: [
                pointItem('label-boundary-1', new Point2D(0, 0)),
                pointItem('label-boundary-2', new Point2D(20, 0)),
                pointItem('label-boundary-3', new Point2D(20, 10)),
                pointItem('label-boundary-4', new Point2D(0, 10))
            ],
            features: [
                { id: 'text-feature', pathItems: [textItem('label', 'Long label', new Point2D(25, 12))] },
                { id: 'marker-feature', pathItems: [markerItem('printed-marker', 'A&B', new Point2D(10, 5))] }
            ]
        });
        const textFormat = { type: 'monospace' as const, sizeMm: 10, color: '#aabbcc' };
        const preview = getPatternPiecePreviewPaths(piece);
        const standaloneText = preview.features[0].element.outputShape as Text2D;
        vi.spyOn(standaloneText, 'createSvgOutput').mockReturnValue({
            node: {
                querySelector: () => ({
                    outerHTML: '<text x="25" y="26" fill="#aabbcc" font-family="monospace" font-size="10">Long label</text>'
                })
            }
        } as any);
        const markerText = (preview.features[1].element.outputShape as ShapeGroup2D).shapes.get('Label') as Text2D;
        vi.spyOn(markerText, 'createSvgOutput').mockReturnValue({
            node: {
                querySelector: () => ({
                    outerHTML: '<text x="10" y="19" fill="#aabbcc" font-family="monospace" font-size="10">A&amp;B</text>'
                })
            }
        } as any);
        const svg = exportPatternPieceSvg(piece, false, [], textFormat);

        expect(preview.features.map(feature => feature.kind)).toEqual(['text', 'marker']);
        expect(svg).toContain('width="95mm"');
        expect(svg).toContain('font-family="monospace"');
        expect(svg).toContain('font-size="10"');
        expect(svg).toContain('fill="#aabbcc"');
        expect(svg).toContain('Long label');
        expect(svg).toContain('A&amp;B');
        expect(svg).toContain('<path d="M 8 5 L 12 5 M 10 3 L 10 7"');
        expect(svg).toContain('<text x="25" y="26"');
    });
});
