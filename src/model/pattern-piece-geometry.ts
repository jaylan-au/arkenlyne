import { Point2D, Transform2D } from './geometry';
import type { PatternPieceBoundaryDirection, PatternPiecePathItem } from './pattern-piece-model';
import { Arc2D, isBezierPathShape, isPrintedMarkerPointShape, Polyline2D, ReferencePoint2D, Shape2D, StitchingMarksPath2D, Text2D } from './shapes';

export function getPatternPieceItemShape(item: PatternPiecePathItem): Shape2D | undefined {
    const shape = item.element?.outputShape;
    return shape && item.transform ? shape.transformed(item.transform) : shape;
}

export function getPatternPieceMirrorTransform(
    items: PatternPiecePathItem[]
): { transform?: Transform2D; error?: string } {
    if (!items.length) return { error: 'A mirrored boundary needs at least one path item.' };
    const start = getPatternPieceBoundaryEndpoints(items[0])?.start;
    const end = getPatternPieceBoundaryEndpoints(items[items.length - 1])?.end;
    if (!start || !end) return { error: 'The mirrored boundary needs valid first and last endpoints.' };
    if (![start.x, start.y, end.x, end.y].every(Number.isFinite)) {
        return { error: 'The mirrored boundary endpoints must have finite coordinates.' };
    }
    if (distanceBetweenPoints(start, end) <= 1e-8) {
        return { error: 'The mirrored boundary start and end points must be distinct.' };
    }
    return { transform: Transform2D.reflectionAcrossLine(start, end) };
}

export function getMirroredPatternPieceItems(
    items: PatternPiecePathItem[],
    transform: Transform2D,
    reverseOrder = false
): PatternPiecePathItem[] {
    const source = reverseOrder ? [...items].reverse() : items;
    return source.map(item => ({
        ...item,
        direction: reverseOrder
            ? item.direction === 'forward' ? 'reverse' : 'forward'
            : item.direction,
        transform
    }));
}

export function getPatternPieceOutputBoundarySegments(
    items: PatternPiecePathItem[],
    mirrorCopy: boolean
): { items: PatternPiecePathItem[]; error?: string } {
    if (!mirrorCopy) return { items };
    const { transform, error } = getPatternPieceMirrorTransform(items);
    if (!transform) return { items: [], error };
    // Reverse the reflected half so its traversal returns from the last endpoint to the first.
    return { items: [...items, ...getMirroredPatternPieceItems(items, transform, true)] };
}

function isPathKind(kind: PatternPiecePathItem['kind']): boolean {
    return kind === 'arc' || kind === 'polyline' || kind === 'bezier';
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
    const shape = getPatternPieceItemShape(item);
    if (item.kind === 'point' && shape instanceof ReferencePoint2D) {
        const point = item.transform
            ? item.transform.applyToPoint(item.element!.getReferencePoint())
            : item.element!.getReferencePoint();
        return { start: point, end: point };
    }
    if (item.kind === 'polyline' && shape instanceof Polyline2D) {
        return item.direction === 'forward'
            ? { start: shape.start, end: shape.end }
            : { start: shape.end, end: shape.start };
    }
    if (item.kind === 'bezier' && isBezierPathShape(shape)) {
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
        isBezierPathShape(element.outputShape))) return 'forward';
    const kind = isBezierPathShape(element.outputShape) ? 'bezier'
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
    allowGaps = false,
    closed = true
): PatternPieceBoundaryValidation {
    const errors: string[] = [];
    if (!items.length) return { valid: false, errors: ['Add at least two reference points to the cut boundary.'] };

    const seen = new Set<string>();
    let pointCount = 0;
    let pathCount = 0;
    items.forEach((item, index) => {
        if (seen.has(item.elementId)) errors.push(`Boundary item ${index + 1} is duplicated.`);
        seen.add(item.elementId);
        if (item.kind === 'point') pointCount++;
        if (isPathKind(item.kind)) pathCount++;
        if (!getPatternPieceBoundaryEndpoints(item)) {
            errors.push(`Boundary item ${index + 1} must reference a point or path design element.`);
        }
    });
    if (!(items.length === 1 && isPathKind(items[0].kind)) && pointCount + pathCount < 3) {
        errors.push(pointCount < 2 && pathCount < 2
            ? 'A cut boundary needs at least two reference-point vertices or connected path segments.'
            : 'A cut boundary needs at least three point vertices or path segments.');
    }
    if (errors.length) return { valid: false, errors };

    const firstEndpoints = getPatternPieceBoundaryEndpoints(items[0])!;
    let current = firstEndpoints.start;
    for (let index = 0; index < items.length; index++) {
        const item = items[index];
        const endpoints = getPatternPieceBoundaryEndpoints(item)!;
        if (isPathKind(item.kind)) {
            const gap = distanceBetweenPoints(current, endpoints.start);
            if (gap > tolerance && !allowGaps) {
                errors.push(`Path ${item.element?.name ?? item.elementId} does not meet the previous boundary item (${gap.toFixed(2)} mm gap).`);
            }
            current = endpoints.end;
        } else {
            if (index > 0 && isPathKind(items[index - 1].kind)) {
                const gap = distanceBetweenPoints(current, endpoints.start);
                if (gap > tolerance && !allowGaps) {
                    errors.push(`Path ${items[index - 1].element?.name ?? items[index - 1].elementId} does not meet point ${item.element?.name ?? item.elementId} (${gap.toFixed(2)} mm gap).`);
                }
            }
            current = endpoints.end;
        }
    }

    if (closed && isPathKind(items[items.length - 1].kind)) {
        const closingGap = distanceBetweenPoints(current, firstEndpoints.start);
        if (closingGap > tolerance && !allowGaps) {
            errors.push(`The closing path does not meet the first point (${closingGap.toFixed(2)} mm gap).`);
        }
    }
    if (!closed && distanceBetweenPoints(firstEndpoints.start, current) <= 1e-8) {
        errors.push('The mirrored boundary start and end points must be distinct.');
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
    const pointIds = new Set<string>();
    let pathCount = 0;
    for (const item of items) {
        if (item.kind !== 'point' && seen.has(item.elementId)) errors.push(`Feature item ${item.elementId} is duplicated.`);
        seen.add(item.elementId);
    }
    const activeItems = items.filter(item =>
        item.kind !== 'polyline' || !(item.element?.outputShape instanceof StitchingMarksPath2D) ||
        item.element.outputShape.markCenters.length > 0
    );
    if (!activeItems.length) return { valid: errors.length === 0, errors };
    const standaloneItems = activeItems.filter(item => item.kind === 'text' || item.kind === 'marker');
    for (const item of activeItems) {
        if (item.kind === 'point') pointIds.add(item.elementId);
        if (isPathKind(item.kind)) pathCount++;
        const shape = item.element?.outputShape;
        const isStandalone = item.kind === 'text' && shape instanceof Text2D ||
            item.kind === 'marker' && isPrintedMarkerPointShape(shape);
        if (!isStandalone && !getPatternPieceBoundaryEndpoints(item)) {
            errors.push(`Feature item ${item.elementId} must be a point, path, text label, or printed marker.`);
        }
    }
    if (errors.length) return { valid: false, errors };
    if (standaloneItems.length) {
        return activeItems.length === 1
            ? { valid: true, errors: [] }
            : { valid: false, errors: ['A text label or printed marker must be the only item in its feature.'] };
    }
    if (activeItems.length === 1 && isPathKind(activeItems[0].kind)) return { valid: true, errors: [] };
    if (!pathCount && pointIds.size < 2) {
        return { valid: false, errors: ['Select at least two reference points with different IDs, or one curve, for this feature.'] };
    }

    for (let index = 1; index < activeItems.length; index++) {
        const previous = activeItems[index - 1];
        const current = activeItems[index];
        if (!isPathKind(previous.kind) && !isPathKind(current.kind)) continue;
        const previousEnd = getPatternPieceBoundaryEndpoints(previous)!.end;
        const currentStart = getPatternPieceBoundaryEndpoints(current)!.start;
        const gap = distanceBetweenPoints(previousEnd, currentStart);
        if (gap > tolerance && !allowGaps) {
            errors.push(`Feature path ${isPathKind(previous.kind) ? previous.element?.name ?? previous.elementId : current.element?.name ?? current.elementId} does not meet the adjacent geometry (${gap.toFixed(2)} mm gap).`);
        }
    }
    return { valid: errors.length === 0, errors };
}
