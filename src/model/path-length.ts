import { GeometryUtils } from "./geometry";
import { Arc2D, CatmullRomSpline2D, CubicBezier2D, Line2D, Polyline2D, Shape2D, StitchingMarksPath2D } from "./shapes";

export const BEZIER_LENGTH_TOLERANCE_MM = 0.01;
const MAX_BEZIER_LENGTH_RECURSION_DEPTH = 12;

function getArcLength(arc: Arc2D): number {
    const sweepDegrees = arc.isFullCircle
        ? 360
        : GeometryUtils.normalizeDegrees((arc.endAngleD - arc.startAngleD) * arc.sweepDirection);
    return arc.radius * sweepDegrees * Math.PI / 180;
}

function getLineLength(line: Line2D): number {
    return Math.hypot(line.end.x - line.start.x, line.end.y - line.start.y);
}

function getBezierSpeed(curve: CubicBezier2D, t: number): number {
    const inverse = 1 - t;
    const dx = 3 * inverse ** 2 * (curve.control1.x - curve.start.x) +
        6 * inverse * t * (curve.control2.x - curve.control1.x) +
        3 * t ** 2 * (curve.end.x - curve.control2.x);
    const dy = 3 * inverse ** 2 * (curve.control1.y - curve.start.y) +
        6 * inverse * t * (curve.control2.y - curve.control1.y) +
        3 * t ** 2 * (curve.end.y - curve.control2.y);
    return Math.hypot(dx, dy);
}

function getCubicBezierLength(
    curve: CubicBezier2D,
    tolerance: number = BEZIER_LENGTH_TOLERANCE_MM
): number {
    const speed = (t: number) => getBezierSpeed(curve, t);
    const start = 0;
    const middle = 0.5;
    const end = 1;
    const startSpeed = speed(start);
    const middleSpeed = speed(middle);
    const endSpeed = speed(end);
    const estimate = (end - start) / 6 * (startSpeed + 4 * middleSpeed + endSpeed);
    if (!Number.isFinite(estimate)) return Number.NaN;

    const subdivide = (
        from: number,
        to: number,
        fromSpeed: number,
        middleSpeed: number,
        toSpeed: number,
        wholeEstimate: number,
        errorTolerance: number,
        remainingDepth: number
    ): number => {
        const middlePoint = (from + to) / 2;
        const leftMiddle = (from + middlePoint) / 2;
        const rightMiddle = (middlePoint + to) / 2;
        const leftMiddleSpeed = speed(leftMiddle);
        const rightMiddleSpeed = speed(rightMiddle);
        const leftEstimate = (middlePoint - from) / 6 * (fromSpeed + 4 * leftMiddleSpeed + middleSpeed);
        const rightEstimate = (to - middlePoint) / 6 * (middleSpeed + 4 * rightMiddleSpeed + toSpeed);
        const combinedEstimate = leftEstimate + rightEstimate;
        if (!Number.isFinite(combinedEstimate)) return Number.NaN;

        const estimateDelta = combinedEstimate - wholeEstimate;
        if (remainingDepth === 0 || Math.abs(estimateDelta) <= 15 * errorTolerance) {
            return Math.max(0, combinedEstimate + estimateDelta / 15);
        }

        return subdivide(
            from, middlePoint, fromSpeed, leftMiddleSpeed, middleSpeed,
            leftEstimate, errorTolerance / 2, remainingDepth - 1
        ) + subdivide(
            middlePoint, to, middleSpeed, rightMiddleSpeed, toSpeed,
            rightEstimate, errorTolerance / 2, remainingDepth - 1
        );
    };

    return subdivide(
        start, end, startSpeed, middleSpeed, endSpeed,
        estimate, tolerance, MAX_BEZIER_LENGTH_RECURSION_DEPTH
    );
}

function getPolylineLength(polyline: Polyline2D): number {
    return polyline.segments.reduce(
        (length, segment) => length + (segment instanceof Line2D ? getLineLength(segment) : getArcLength(segment)),
        0
    );
}

export function getPathLength(shape: Shape2D): number | undefined {
    if (shape instanceof StitchingMarksPath2D) return undefined;
    if (shape instanceof Line2D) return getLineLength(shape);
    if (shape instanceof Arc2D) return getArcLength(shape);
    if (shape instanceof Polyline2D) return getPolylineLength(shape);
    if (shape instanceof CubicBezier2D) return getCubicBezierLength(shape);
    if (shape instanceof CatmullRomSpline2D) {
        const segmentTolerance = BEZIER_LENGTH_TOLERANCE_MM / shape.segments.length;
        return shape.segments.reduce(
            (length, segment) => length + getCubicBezierLength(segment, segmentTolerance),
            0
        );
    }
    return undefined;
}
