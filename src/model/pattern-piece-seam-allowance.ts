import * as ClipperLib from 'clipper-lib';
import { Point2D } from './geometry';
import { appendPoint, getArcEndpoint, sampleArc, sampleCubicBezier } from './path-approximation';
import type { PatternPiecePathItem } from './pattern-piece-model';
import { Arc2D, CatmullRomSpline2D, CubicBezier2D, Line2D, Polyline2D, ReferencePoint2D, isBezierPathShape } from './shapes';
import { getPatternPieceBoundaryEndpoints, getPatternPieceItemShape } from './pattern-piece-geometry';

// Clipper uses integer coordinates; this keeps the geometry precise to 0.0001 mm.
const CLIPPER_SCALE = 10000;

export type PatternPieceSeamAllowanceResult = {
    outlines: Polyline2D[];
    error?: string;
};

function appendPolyline(points: Point2D[], polyline: Polyline2D): void {
    appendPoint(points, polyline.start);
    let current = polyline.start;
    for (const segment of polyline.segments) {
        const start = segment instanceof Line2D ? segment.start : getArcEndpoint(segment, false);
        const end = segment instanceof Line2D ? segment.end : getArcEndpoint(segment, true);
        if (Math.hypot(current.x - start.x, current.y - start.y) > 1e-8) {
            appendPoint(points, start);
        }
        if (segment instanceof Line2D) {
            appendPoint(points, end);
        } else {
            sampleArc(segment, points);
        }
        current = end;
    }
}

function sampleBoundary(items: PatternPiecePathItem[]): Point2D[] {
    const points: Point2D[] = [];
    for (const item of items) {
        const shape = getPatternPieceItemShape(item);
        if (item.kind === 'point' && shape instanceof ReferencePoint2D && item.element) {
            appendPoint(points, getPatternPieceBoundaryEndpoints(item)!.start);
        } else if (item.kind === 'arc' && shape instanceof Arc2D) {
            sampleArc(shape, points, item.direction === 'reverse');
        } else if (item.kind === 'polyline' && shape instanceof Polyline2D) {
            appendPolyline(points, item.direction === 'reverse' ? shape.reversed() : shape);
        } else if (item.kind === 'bezier' && isBezierPathShape(shape)) {
            const curve = item.direction === 'reverse' ? shape.reversed() : shape;
            if (curve instanceof CubicBezier2D) {
                appendPoint(points, curve.start);
                sampleCubicBezier(curve, points);
            } else if (curve instanceof CatmullRomSpline2D) {
                appendPoint(points, curve.start);
                curve.segments.forEach(segment => sampleCubicBezier(segment, points));
            }
        }
    }
    if (points.length > 1 && Math.hypot(
        points[0].x - points[points.length - 1].x,
        points[0].y - points[points.length - 1].y
    ) <= 1e-8) points.pop();
    return points;
}

function toClipperPath(points: Point2D[]): ClipperLib.Path | undefined {
    if (points.length < 3 || points.some(point =>
        !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
        Math.abs(point.x * CLIPPER_SCALE) > Number.MAX_SAFE_INTEGER / 4 ||
        Math.abs(point.y * CLIPPER_SCALE) > Number.MAX_SAFE_INTEGER / 4
    )) return undefined;
    const path = points.map(point => ({
        X: Math.round(point.x * CLIPPER_SCALE),
        Y: Math.round(point.y * CLIPPER_SCALE)
    }));
    return ClipperLib.Clipper.Area(path) === 0 ? undefined : path;
}

function roundPolygon(path: ClipperLib.Path, radiusMm: number): ClipperLib.Path {
    if (radiusMm <= 0 || path.length < 3) return path;
    const result: ClipperLib.Path = [];
    const radius = radiusMm * CLIPPER_SCALE;
    for (let index = 0; index < path.length; index++) {
        const previous = path[(index - 1 + path.length) % path.length];
        const current = path[index];
        const next = path[(index + 1) % path.length];
        const incomingLength = Math.hypot(current.X - previous.X, current.Y - previous.Y);
        const outgoingLength = Math.hypot(next.X - current.X, next.Y - current.Y);
        if (incomingLength <= 1e-8 || outgoingLength <= 1e-8) continue;

        const incoming = { x: (current.X - previous.X) / incomingLength, y: (current.Y - previous.Y) / incomingLength };
        const outgoing = { x: (next.X - current.X) / outgoingLength, y: (next.Y - current.Y) / outgoingLength };
        const turn = Math.atan2(incoming.x * outgoing.y - incoming.y * outgoing.x,
            incoming.x * outgoing.x + incoming.y * outgoing.y);
        const tangentRatio = Math.tan(Math.abs(turn) / 2);
        if (Math.abs(turn) < 1e-5 || Math.abs(Math.abs(turn) - Math.PI) < 1e-5 || tangentRatio <= 1e-8) {
            result.push(current);
            continue;
        }

        const tangentDistance = Math.min(radius * tangentRatio, incomingLength * 0.45, outgoingLength * 0.45);
        const effectiveRadius = tangentDistance / tangentRatio;
        const before = {
            X: current.X - incoming.x * tangentDistance,
            Y: current.Y - incoming.y * tangentDistance
        };
        const sign = Math.sign(turn);
        const center = {
            X: before.X - incoming.y * sign * effectiveRadius,
            Y: before.Y + incoming.x * sign * effectiveRadius
        };
        const after = {
            X: current.X + outgoing.x * tangentDistance,
            Y: current.Y + outgoing.y * tangentDistance
        };
        const startAngle = Math.atan2(before.Y - center.Y, before.X - center.X);
        const arcSteps = Math.max(1, Math.ceil(Math.abs(turn) / (Math.PI / 36)));
        result.push(before);
        for (let step = 1; step <= arcSteps; step++) {
            const angle = startAngle + turn * step / arcSteps;
            result.push({
                X: center.X + effectiveRadius * Math.cos(angle),
                Y: center.Y + effectiveRadius * Math.sin(angle)
            });
        }
        result.push(after);
    }
    return result;
}

function toPolyline(path: ClipperLib.Path): Polyline2D | undefined {
    const points = path.map(point => new Point2D(point.X / CLIPPER_SCALE, point.Y / CLIPPER_SCALE));
    if (points.length < 3) return undefined;
    const segments = points.map((point, index) => new Line2D(point, points[(index + 1) % points.length]));
    return new Polyline2D(points[0], points[0], segments);
}

export function createPatternPieceSeamAllowance(
    boundarySegments: PatternPiecePathItem[],
    allowanceMm: number,
    cornerRadiusMm: number
): PatternPieceSeamAllowanceResult {
    if (!Number.isFinite(allowanceMm) || allowanceMm <= 0) {
        return { outlines: [], error: 'Seam allowance must be a finite measurement greater than zero.' };
    }
    if (!Number.isFinite(cornerRadiusMm) || cornerRadiusMm < 0) {
        return { outlines: [], error: 'Seam allowance corner radius must be a finite, nonnegative measurement.' };
    }

    const sourcePath = toClipperPath(sampleBoundary(boundarySegments));
    if (!sourcePath) return { outlines: [], error: 'The cut boundary cannot produce a closed seam allowance.' };

    try {
        const simplePaths = ClipperLib.Clipper.SimplifyPolygon(sourcePath, ClipperLib.PolyFillType.pftEvenOdd);
        if (!simplePaths.length) return { outlines: [], error: 'The cut boundary cannot produce a closed seam allowance.' };

        const offsetter = new ClipperLib.ClipperOffset(1000, 0.1 * CLIPPER_SCALE);
        offsetter.AddPaths(simplePaths, ClipperLib.JoinType.jtMiter, ClipperLib.EndType.etClosedPolygon);
        const offsetPaths: ClipperLib.Paths = [];
        offsetter.Execute(offsetPaths, allowanceMm * CLIPPER_SCALE);
        if (!offsetPaths.length) {
            return { outlines: [], error: 'The seam allowance collapses the cut boundary.' };
        }

        const roundedPaths = offsetPaths.map(path => roundPolygon(path, cornerRadiusMm));
        const resolver = new ClipperLib.Clipper();
        resolver.StrictlySimple = true;
        resolver.AddPaths(roundedPaths, ClipperLib.PolyType.ptSubject, true);
        const resolvedPaths: ClipperLib.Paths = [];
        resolver.Execute(
            ClipperLib.ClipType.ctUnion,
            resolvedPaths,
            ClipperLib.PolyFillType.pftNonZero,
            ClipperLib.PolyFillType.pftNonZero
        );
        const outlines = resolvedPaths.map(toPolyline).filter((outline): outline is Polyline2D => !!outline);
        if (!outlines.length) return { outlines: [], error: 'The seam allowance does not produce a printable outline.' };
        return { outlines };
    } catch (error) {
        return {
            outlines: [],
            error: `Could not resolve the seam allowance: ${error instanceof Error ? error.message : String(error)}`
        };
    }
}
