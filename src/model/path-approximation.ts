import { Point2D } from './geometry';
import { Arc2D, CubicBezier2D } from './shapes';

export const CURVE_TOLERANCE_MM = 0.05;
export const MAX_CURVE_DEPTH = 12;

export function appendPoint(points: Point2D[], point: Point2D): void {
    const previous = points[points.length - 1];
    if (!previous || Math.hypot(previous.x - point.x, previous.y - point.y) > 1e-8) {
        points.push(Point2D.fromPoint2D(point));
    }
}

export function getArcEndpoint(arc: Arc2D, atEnd: boolean): Point2D {
    const angle = (atEnd ? arc.endAngleD : arc.startAngleD) * Math.PI / 180;
    return new Point2D(
        arc.center.x + arc.radius * Math.cos(angle),
        arc.center.y + arc.radius * Math.sin(angle)
    );
}

export function sampleArc(arc: Arc2D, points: Point2D[], reverse = false): void {
    const startAngle = reverse ? arc.endAngleD : arc.startAngleD;
    const direction = reverse ? -arc.sweepDirection : arc.sweepDirection;
    const rawSweep = reverse
        ? (arc.startAngleD - arc.endAngleD) * direction
        : (arc.endAngleD - arc.startAngleD) * direction;
    const sweep = arc.isFullCircle ? 360 : ((rawSweep % 360) + 360) % 360;
    const radiansPerSegment = arc.radius <= CURVE_TOLERANCE_MM
        ? Math.PI / 12
        : 2 * Math.acos(Math.max(-1, 1 - CURVE_TOLERANCE_MM / arc.radius));
    const segmentCount = Math.max(1, Math.ceil(sweep * Math.PI / 180 / Math.min(Math.PI / 12, radiansPerSegment)));
    for (let index = 0; index <= segmentCount; index++) {
        const angle = (startAngle + direction * sweep * index / segmentCount) * Math.PI / 180;
        appendPoint(points, new Point2D(
            arc.center.x + arc.radius * Math.cos(angle),
            arc.center.y + arc.radius * Math.sin(angle)
        ));
    }
}

function distanceToLine(point: Point2D, start: Point2D, end: Point2D): number {
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    if (length <= 1e-12) return Math.hypot(point.x - start.x, point.y - start.y);
    return Math.abs((end.x - start.x) * (start.y - point.y) - (start.x - point.x) * (end.y - start.y)) / length;
}

export function sampleCubicBezier(curve: CubicBezier2D, points: Point2D[]): void {
    const subdivide = (
        start: Point2D,
        control1: Point2D,
        control2: Point2D,
        end: Point2D,
        depth: number
    ): void => {
        if (depth >= MAX_CURVE_DEPTH ||
            Math.max(distanceToLine(control1, start, end), distanceToLine(control2, start, end)) <= CURVE_TOLERANCE_MM) {
            appendPoint(points, end);
            return;
        }
        const midpoint = (first: Point2D, second: Point2D) =>
            new Point2D((first.x + second.x) / 2, (first.y + second.y) / 2);
        const firstMid = midpoint(start, control1);
        const secondMid = midpoint(control1, control2);
        const thirdMid = midpoint(control2, end);
        const leftMid = midpoint(firstMid, secondMid);
        const rightMid = midpoint(secondMid, thirdMid);
        const curveMid = midpoint(leftMid, rightMid);
        subdivide(start, firstMid, leftMid, curveMid, depth + 1);
        subdivide(curveMid, rightMid, thirdMid, end, depth + 1);
    };

    subdivide(curve.start, curve.control1, curve.control2, curve.end, 0);
}
