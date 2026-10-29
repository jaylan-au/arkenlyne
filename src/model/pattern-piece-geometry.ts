import { Point2D } from './geometry';
import {
    PatternPieceBoundaryDirection,
    PatternPiecePathItem
} from './model';
import { Arc2D, CubicBezier2D, getArcWaveArcs, isPrintedMarkerPointShape, Polyline2D, ReferencePoint2D, Text2D } from './shapes';

function isCurvePathKind(kind: PatternPiecePathItem['kind']): boolean {
    return kind === 'arc' || kind === 'arc-wave' || kind === 'polyline' || kind === 'bezier';
}

export type PatternPieceBoundaryEndpoints = {
    start: Point2D;
    end: Point2D;
};

export type PatternPieceBoundaryValidation = {
    valid: boolean;
    errors: string[];
};

export function getPatternPieceBoundaryEndpoints(
    item: PatternPiecePathItem
): PatternPieceBoundaryEndpoints | undefined {
    const shape = item.element?.outputShape;
    if (item.kind === 'point' && shape instanceof ReferencePoint2D) {
        const point = item.element!.getReferencePoint();
        return { start: point, end: point };
    }
    if (item.kind === 'arc-wave') {
        const arcs = getArcWaveArcs(shape);
        if (!arcs) return undefined;
        const firstEndpoints = getArcEndpoints(arcs[0]);
        const lastEndpoints = getArcEndpoints(arcs[1]);
        return item.direction === 'forward'
            ? { start: firstEndpoints.start, end: lastEndpoints.end }
            : { start: lastEndpoints.end, end: firstEndpoints.start };
    }
    if (item.kind === 'polyline' && shape instanceof Polyline2D) {
        return item.direction === 'forward'
            ? { start: shape.start, end: shape.end }
            : { start: shape.end, end: shape.start };
    }
    if (item.kind === 'bezier' && shape instanceof CubicBezier2D) {
        return item.direction === 'forward'
            ? { start: shape.start, end: shape.end }
            : { start: shape.end, end: shape.start };
    }
    if (item.kind !== 'arc' || !(shape instanceof Arc2D)) return undefined;

    let start: Point2D;
    let end: Point2D;
    if (!shape.isFullCircle) {
        const startAngle = shape.startAngleD * Math.PI / 180;
        const endAngle = shape.endAngleD * Math.PI / 180;
        start = new Point2D(
            shape.center.x + shape.radius * Math.cos(startAngle),
            shape.center.y + shape.radius * Math.sin(startAngle)
        );
        end = new Point2D(
            shape.center.x + shape.radius * Math.cos(endAngle),
            shape.center.y + shape.radius * Math.sin(endAngle)
        );
    } else {
        const angle = shape.startAngleD * Math.PI / 180;
        start = new Point2D(
            shape.center.x + shape.radius * Math.cos(angle),
            shape.center.y + shape.radius * Math.sin(angle)
        );
        end = start;
    }

    return item.direction === 'forward' ? { start, end } : { start: end, end: start };
}

function getArcEndpoints(arc: Arc2D): PatternPieceBoundaryEndpoints {
    const startAngle = arc.startAngleD * Math.PI / 180;
    const endAngle = arc.endAngleD * Math.PI / 180;
    return {
        start: new Point2D(
            arc.center.x + arc.radius * Math.cos(startAngle),
            arc.center.y + arc.radius * Math.sin(startAngle)
        ),
        end: new Point2D(
            arc.center.x + arc.radius * Math.cos(endAngle),
            arc.center.y + arc.radius * Math.sin(endAngle)
        )
    };
}

export function reversePatternPieceBoundarySegment(
    item: PatternPiecePathItem
): PatternPiecePathItem {
    return { ...item, direction: item.direction === 'forward' ? 'reverse' : 'forward' };
}

export function distanceBetweenPoints(first: Point2D, second: Point2D): number {
    return Math.hypot(first.x - second.x, first.y - second.y);
}

export function inferPatternPieceBoundaryDirection(
    previousEnd: Point2D,
    element: PatternPiecePathItem['element'],
    tolerance = 1
): PatternPieceBoundaryDirection | undefined {
    if (!element || !(element.outputShape instanceof Arc2D || element.outputShape instanceof Polyline2D ||
        element.outputShape instanceof CubicBezier2D || getArcWaveArcs(element.outputShape))) return 'forward';
    const kind = getArcWaveArcs(element.outputShape) ? 'arc-wave'
        : element.outputShape instanceof CubicBezier2D ? 'bezier'
            : element.outputShape instanceof Polyline2D ? 'polyline' : 'arc';
    const forward = getPatternPieceBoundaryEndpoints({ elementId: element.id, kind, direction: 'forward', element });
    const reverse = getPatternPieceBoundaryEndpoints({ elementId: element.id, kind, direction: 'reverse', element });
    if (!forward || !reverse) return undefined;

    const forwardDistance = distanceBetweenPoints(previousEnd, forward.start);
    const reverseDistance = distanceBetweenPoints(previousEnd, reverse.start);
    const forwardMatches = forwardDistance <= tolerance;
    const reverseMatches = reverseDistance <= tolerance;
    if (forwardMatches === reverseMatches) return undefined;
    return forwardMatches ? 'forward' : 'reverse';
}

export function validatePatternPieceBoundary(
    items: PatternPiecePathItem[],
    tolerance = 1,
    allowGaps = false
): PatternPieceBoundaryValidation {
    const errors: string[] = [];
    if (!items.length) return { valid: false, errors: ['Add at least two reference points to the cut boundary.'] };

    const seen = new Set<string>();
    let pointCount = 0;
    let curveCount = 0;
    items.forEach((item, index) => {
        if (seen.has(item.elementId)) errors.push(`Boundary item ${index + 1} is duplicated.`);
        seen.add(item.elementId);
        if (item.kind === 'point') pointCount++;
        if (isCurvePathKind(item.kind)) curveCount++;
        if (!getPatternPieceBoundaryEndpoints(item)) {
            errors.push(`Boundary item ${index + 1} must reference a point or path design element.`);
        }
    });
    if (pointCount < 2) errors.push('A cut boundary needs at least two reference-point vertices.');
    if (pointCount < 3 && curveCount === 0) errors.push('A cut boundary needs at least three point vertices or a curve.');
    if (errors.length) return { valid: false, errors };

    if (items[0].kind !== 'point') {
        return { valid: false, errors: ['Start the cut boundary with a reference-point vertex.'] };
    }
    let current = getPatternPieceBoundaryEndpoints(items[0])!.end;
    for (let index = 1; index < items.length; index++) {
        const item = items[index];
        const endpoints = getPatternPieceBoundaryEndpoints(item)!;
        if (isCurvePathKind(item.kind)) {
            const gap = distanceBetweenPoints(current, endpoints.start);
            if (gap > tolerance && !allowGaps) {
                errors.push(`Path ${item.element?.name ?? item.elementId} does not meet the previous boundary item (${gap.toFixed(2)} mm gap).`);
            }
            current = endpoints.end;
        } else {
            if (isCurvePathKind(items[index - 1].kind)) {
                const gap = distanceBetweenPoints(current, endpoints.start);
                if (gap > tolerance && !allowGaps) {
                    errors.push(`Path ${items[index - 1].element?.name ?? items[index - 1].elementId} does not meet point ${item.element?.name ?? item.elementId} (${gap.toFixed(2)} mm gap).`);
                }
            }
            current = endpoints.end;
        }
    }

    if (isCurvePathKind(items[items.length - 1].kind)) {
        const closingGap = distanceBetweenPoints(current, getPatternPieceBoundaryEndpoints(items[0])!.start);
        if (closingGap > tolerance && !allowGaps) {
            errors.push(`The closing path does not meet the first point (${closingGap.toFixed(2)} mm gap).`);
        }
    }

    return { valid: errors.length === 0, errors };
}

export function validatePatternPieceFeaturePath(
    items: PatternPiecePathItem[],
    tolerance = 1,
    allowGaps = false
): PatternPieceBoundaryValidation {
    if (!items.length) return { valid: false, errors: ['Select a curve or at least two reference points for this feature.'] };
    const errors: string[] = [];
    const seen = new Set<string>();
    let pointCount = 0;
    let curveCount = 0;
    const standaloneItems = items.filter(item => item.kind === 'text' || item.kind === 'marker');
    for (const item of items) {
        if (seen.has(item.elementId)) errors.push(`Feature item ${item.elementId} is duplicated.`);
        seen.add(item.elementId);
        if (item.kind === 'point') pointCount++;
        if (isCurvePathKind(item.kind)) curveCount++;
        const shape = item.element?.outputShape;
        const isStandalone = item.kind === 'text' && shape instanceof Text2D ||
            item.kind === 'marker' && isPrintedMarkerPointShape(shape);
        if (!isStandalone && !getPatternPieceBoundaryEndpoints(item)) {
            errors.push(`Feature item ${item.elementId} must be a point, path, text label, or printed marker.`);
        }
    }
    if (errors.length) return { valid: false, errors };
    if (standaloneItems.length) {
        return items.length === 1
            ? { valid: true, errors: [] }
            : { valid: false, errors: ['A text label or printed marker must be the only item in its feature.'] };
    }
    if (items.length === 1 && isCurvePathKind(items[0].kind)) return { valid: true, errors: [] };
    if (!curveCount && pointCount < 2) {
        return { valid: false, errors: ['Select at least two reference points, or one curve, for this feature.'] };
    }
    if (pointCount === 0) {
        return { valid: false, errors: ['A multi-item curve path needs a reference-point element.'] };
    }

    for (let index = 1; index < items.length; index++) {
        const previous = items[index - 1];
        const current = items[index];
        if (!isCurvePathKind(previous.kind) && !isCurvePathKind(current.kind)) continue;
        const previousEnd = getPatternPieceBoundaryEndpoints(previous)!.end;
        const currentStart = getPatternPieceBoundaryEndpoints(current)!.start;
        const gap = distanceBetweenPoints(previousEnd, currentStart);
        if (gap > tolerance && !allowGaps) {
            errors.push(`Feature path ${isCurvePathKind(previous.kind) ? previous.element?.name ?? previous.elementId : current.element?.name ?? current.elementId} does not meet the adjacent geometry (${gap.toFixed(2)} mm gap).`);
        }
    }
    return { valid: errors.length === 0, errors };
}
