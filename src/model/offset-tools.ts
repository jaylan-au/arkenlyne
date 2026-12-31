import { DrawingTool, DrawingToolLocalError, DrawingToolParameter, ToolInputParameterType, DrawnDesignElement } from "./model";
import { appendPoint, sampleCubicBezier } from "./path-approximation";
import {
    Shape2D,
    ReferencePoint2D,
    Arc2D,
    Line2D,
    Polyline2D,
    CubicBezier2D,
    CatmullRomSpline2D,
    StitchingMarksPath2D,
    isBezierPathShape
} from "./shapes";
import { Point2D } from "./geometry";

type CurvePath2D = CubicBezier2D | CatmullRomSpline2D;

function getSourceShape(source: unknown): unknown {
    return source instanceof DrawnDesignElement ? source.outputShape : source;
}

function isCurvePath(shape: unknown): shape is CurvePath2D {
    return isBezierPathShape(shape);
}

function isPolylinePath(shape: unknown): shape is Polyline2D {
    return shape instanceof Polyline2D && !(shape instanceof StitchingMarksPath2D);
}

function sampleCurvePath(shape: CurvePath2D): Point2D[] {
    const points: Point2D[] = [];
    appendPoint(points, shape.start);
    if (shape instanceof CubicBezier2D) {
        sampleCubicBezier(shape, points);
    } else {
        shape.segments.forEach(segment => sampleCubicBezier(segment, points));
    }
    return points;
}

function isFinitePolylinePath(shape: Polyline2D): boolean {
    const finitePoint = (point: Point2D) => Number.isFinite(point.x) && Number.isFinite(point.y);
    return finitePoint(shape.start) && finitePoint(shape.end) && shape.segments.length > 0 &&
        shape.segments.every(segment => segment instanceof Line2D
            ? finitePoint(segment.start) && finitePoint(segment.end)
            : finitePoint(segment.center) && Number.isFinite(segment.radius) &&
                Number.isFinite(segment.startAngleD) && Number.isFinite(segment.endAngleD));
}

export function validatePolylineSources(sources: unknown): string | undefined {
    if (!Array.isArray(sources)) return "Ordered base points, arcs, or paths are required.";
    const points: Point2D[] = [];
    let hasArc = false;
    let hasPath = false;
    for (const source of sources) {
        const shape = getSourceShape(source);
        if (shape instanceof ReferencePoint2D) {
            if (!Number.isFinite(shape.point.x) || !Number.isFinite(shape.point.y)) {
                return "Base reference point coordinates must be finite.";
            }
            points.push(shape.point);
        } else if (shape instanceof Arc2D && !shape.isFullCircle) {
            hasArc = true;
        } else if (isPolylinePath(shape)) {
            if (!isFinitePolylinePath(shape)) return "Base polyline coordinates must be finite and contain at least one segment.";
            hasPath = true;
        } else if (isCurvePath(shape)) {
            const sampledPoints = sampleCurvePath(shape);
            if (sampledPoints.length < 2 || sampledPoints.some(point =>
                !Number.isFinite(point.x) || !Number.isFinite(point.y)
            )) {
                return "Base curve coordinates must be finite and contain at least one segment.";
            }
            hasPath = true;
        } else {
            return "Base elements must be reference points, non-full-circle arcs, polylines, or Bézier paths.";
        }
    }
    if (hasArc || hasPath) return undefined;
    const hasDistinctPoints = points.some((point, index) =>
        points.slice(index + 1).some(other => Math.hypot(point.x - other.x, point.y - other.y) > 1e-8)
    );
    return hasDistinctPoints ? undefined : "At least two distinct base points or one arc are required.";
}

export class ToolOffsetPolyLine extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.name = "Offset Polyline";
        this.description = "Creates an offset path from ordered reference points, arcs, polylines, and Bézier paths.";
        this.icon = "icon-offset-polyline";
        this.category = "Paths";
        this.addDesignElementsParameter("Sources", "Base Points, Arcs, and Paths");
        this.addReferencePointParameter("Centroid", "Offset Direction Point");
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Offset",
            name: "Offset",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Signed distance; positive offsets toward the direction point"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "StartOffset",
            name: "Start Offset",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Distance to trim from the start along the path"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "EndOffset",
            name: "End Offset",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Distance to trim from the end along the path"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "CornerRadius",
            name: "Corner Radius",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Radius for corners; zero creates sharp intersections"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Closed",
            name: "Closed Polygon",
            inputType: ToolInputParameterType.BOOLEAN,
            required: true,
            defaultValue: true,
            description: "Connect the end of the offset path back to its start"
        }));
    }

    public validateCreationInputParameters(inputParameters: Record<string, any>): string | undefined {
        return validatePolylineSources(inputParameters.Sources);
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        const sources = this.resolveInputParameterValue(inputParameters.Sources, "Sources", designElement.id);
        const centroid = this.resolveInputParameterValue(inputParameters.Centroid, "Centroid", designElement.id);
        const offset = this.resolveInputParameterValue(inputParameters.Offset, "Offset", designElement.id);
        const startOffset = this.resolveInputParameterValue(inputParameters.StartOffset, "StartOffset", designElement.id);
        const endOffset = this.resolveInputParameterValue(inputParameters.EndOffset, "EndOffset", designElement.id);
        const cornerRadius = this.resolveInputParameterValue(inputParameters.CornerRadius, "CornerRadius", designElement.id);
        const closed = inputParameters.Closed === undefined
            ? true
            : this.resolveInputParameterValue(inputParameters.Closed, "Closed", designElement.id);
        const sourceError = validatePolylineSources(sources);
        if (sourceError) throw new DrawingToolLocalError(sourceError);
        if (!Array.isArray(sources) || sources.length < 1 || !(centroid instanceof ReferencePoint2D) ||
            !Number.isFinite(offset) || !Number.isFinite(startOffset) || !Number.isFinite(endOffset) ||
            !Number.isFinite(cornerRadius) || typeof closed !== "boolean" ||
            startOffset < 0 || endOffset < 0 || cornerRadius < 0) {
            throw new DrawingToolLocalError("Ordered base points or arcs, a centroid reference point, and finite offsets are required.");
        }

        const baseSegments: (Line2D | Arc2D)[] = [];
        const baseSegmentKinds: ('point-line' | 'connector' | 'arc' | 'sampled-curve')[] = [];
        const baseSegmentGroups: (number | undefined)[] = [];
        let currentPoint: Point2D | undefined;
        let currentPointFromReferencePoint = false;
        let nextCurveGroup = 0;
        const arcEndpoints = (arc: Arc2D) => {
            const startRadians = arc.startAngleD * Math.PI / 180;
            const endRadians = arc.endAngleD * Math.PI / 180;
            return {
                start: new Point2D(arc.center.x + arc.radius * Math.cos(startRadians), arc.center.y + arc.radius * Math.sin(startRadians)),
                end: new Point2D(arc.center.x + arc.radius * Math.cos(endRadians), arc.center.y + arc.radius * Math.sin(endRadians))
            };
        };

        for (const source of sources) {
            const shape = source instanceof DrawnDesignElement ? source.outputShape : source;
            if (shape instanceof ReferencePoint2D) {
                const point = shape.point;
                if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
                    throw new Error("Base reference point coordinates must be finite.");
                }
                if (!currentPoint) {
                    currentPoint = Point2D.fromPoint2D(point);
                } else if (Math.hypot(point.x - currentPoint.x, point.y - currentPoint.y) > 1e-8) {
                    baseSegments.push(new Line2D(Point2D.fromPoint2D(currentPoint), Point2D.fromPoint2D(point)));
                    baseSegmentKinds.push(currentPointFromReferencePoint ? 'point-line' : 'connector');
                    baseSegmentGroups.push(undefined);
                    currentPoint = Point2D.fromPoint2D(point);
                }
                currentPointFromReferencePoint = true;
                continue;
            }
            if (shape instanceof Arc2D && !shape.isFullCircle) {
                const endpoints = arcEndpoints(shape);
                const reverse = currentPoint !== undefined &&
                    Math.hypot(currentPoint.x - endpoints.end.x, currentPoint.y - endpoints.end.y) <
                    Math.hypot(currentPoint.x - endpoints.start.x, currentPoint.y - endpoints.start.y);
                const orientedArc = reverse
                    ? new Arc2D(shape.center, shape.radius, shape.endAngleD, shape.startAngleD, shape.sweepDirection === 1 ? -1 : 1)
                    : new Arc2D(shape.center, shape.radius, shape.startAngleD, shape.endAngleD, shape.sweepDirection);
                const orientedEndpoints = reverse
                    ? { start: endpoints.end, end: endpoints.start }
                    : endpoints;
                if (currentPoint && Math.hypot(currentPoint.x - orientedEndpoints.start.x, currentPoint.y - orientedEndpoints.start.y) > 1e-8) {
                    baseSegments.push(new Line2D(Point2D.fromPoint2D(currentPoint), orientedEndpoints.start));
                    baseSegmentKinds.push('connector');
                    baseSegmentGroups.push(undefined);
                }
                baseSegments.push(orientedArc);
                baseSegmentKinds.push('arc');
                baseSegmentGroups.push(undefined);
                currentPoint = orientedEndpoints.end;
                currentPointFromReferencePoint = false;
                continue;
            }

            if (isPolylinePath(shape)) {
                const reverse = currentPoint !== undefined &&
                    Math.hypot(currentPoint.x - shape.end.x, currentPoint.y - shape.end.y) <
                    Math.hypot(currentPoint.x - shape.start.x, currentPoint.y - shape.start.y);
                const orientedPath = reverse ? shape.reversed() : shape;
                for (const segment of orientedPath.segments) {
                    const start = segment instanceof Line2D ? segment.start : arcEndpoints(segment).start;
                    const end = segment instanceof Line2D ? segment.end : arcEndpoints(segment).end;
                    if (currentPoint && Math.hypot(currentPoint.x - start.x, currentPoint.y - start.y) > 1e-8) {
                        baseSegments.push(new Line2D(Point2D.fromPoint2D(currentPoint), Point2D.fromPoint2D(start)));
                        baseSegmentKinds.push('connector');
                        baseSegmentGroups.push(undefined);
                    }
                    baseSegments.push(segment);
                    baseSegmentKinds.push(segment instanceof Line2D ? 'point-line' : 'arc');
                    baseSegmentGroups.push(undefined);
                    currentPoint = Point2D.fromPoint2D(end);
                }
                currentPointFromReferencePoint = false;
                continue;
            }

            if (isCurvePath(shape)) {
                const reverse = currentPoint !== undefined &&
                    Math.hypot(currentPoint.x - shape.end.x, currentPoint.y - shape.end.y) <
                    Math.hypot(currentPoint.x - shape.start.x, currentPoint.y - shape.start.y);
                const orientedPath = reverse ? shape.reversed() : shape;
                const points = sampleCurvePath(orientedPath);
                if (currentPoint && Math.hypot(currentPoint.x - points[0].x, currentPoint.y - points[0].y) > 1e-8) {
                    baseSegments.push(new Line2D(Point2D.fromPoint2D(currentPoint), Point2D.fromPoint2D(points[0])));
                    baseSegmentKinds.push('connector');
                    baseSegmentGroups.push(undefined);
                } else if (!currentPoint) {
                    currentPoint = Point2D.fromPoint2D(points[0]);
                }
                const group = nextCurveGroup++;
                for (let index = 1; index < points.length; index++) {
                    baseSegments.push(new Line2D(points[index - 1], points[index]));
                    baseSegmentKinds.push('sampled-curve');
                    baseSegmentGroups.push(group);
                }
                currentPoint = Point2D.fromPoint2D(points[points.length - 1]);
                currentPointFromReferencePoint = false;
                continue;
            }
            throw new Error("Base elements must be reference points, non-full-circle arcs, polylines, or Bézier paths.");
        }

        if (baseSegments.length === 0) {
            throw new DrawingToolLocalError("At least two distinct base points or one arc are required.");
        }
        const basePointAt = (segment: Line2D | Arc2D, atEnd: boolean): Point2D => {
            if (segment instanceof Line2D) return atEnd ? segment.end : segment.start;
            const angle = (atEnd ? segment.endAngleD : segment.startAngleD) * Math.PI / 180;
            return new Point2D(segment.center.x + segment.radius * Math.cos(angle), segment.center.y + segment.radius * Math.sin(angle));
        };
        if (closed) {
            const first = basePointAt(baseSegments[0], false);
            const last = basePointAt(baseSegments[baseSegments.length - 1], true);
            if (Math.hypot(first.x - last.x, first.y - last.y) > 1e-8) {
                baseSegments.push(new Line2D(last, first));
                baseSegmentKinds.push('connector');
                baseSegmentGroups.push(undefined);
            }
        }

        const segmentMidpointAndTangent = (segment: Line2D | Arc2D) => {
            if (segment instanceof Line2D) {
                const dx = segment.end.x - segment.start.x;
                const dy = segment.end.y - segment.start.y;
                const length = Math.hypot(dx, dy);
                if (length === 0) throw new Error("Base points must be distinct.");
                return {
                    midpoint: new Point2D((segment.start.x + segment.end.x) / 2, (segment.start.y + segment.end.y) / 2),
                    tangent: new Point2D(dx / length, dy / length)
                };
            }
            const rawSweep = (segment.endAngleD - segment.startAngleD) * segment.sweepDirection;
            const sweep = ((rawSweep % 360) + 360) % 360;
            const middleAngle = (segment.startAngleD + segment.sweepDirection * sweep / 2) * Math.PI / 180;
            return {
                midpoint: new Point2D(
                    segment.center.x + segment.radius * Math.cos(middleAngle),
                    segment.center.y + segment.radius * Math.sin(middleAngle)
                ),
                tangent: new Point2D(-segment.sweepDirection * Math.sin(middleAngle), segment.sweepDirection * Math.cos(middleAngle))
            };
        };

        const sideSigns = baseSegments.map(segment => {
            const { midpoint, tangent } = segmentMidpointAndTangent(segment);
            const cross = tangent.x * (centroid.point.y - midpoint.y) - tangent.y * (centroid.point.x - midpoint.x);
            return cross > 1e-10 ? 1 : cross < -1e-10 ? -1 : 0;
        });
        const fallbackSide = sideSigns.find(side => side !== 0) ?? 1;
        const offsetSegments = baseSegments.map((segment, index): Line2D | Arc2D => {
            const signedOffset = offset * (sideSigns[index] || fallbackSide);
            if (segment instanceof Line2D) {
                const dx = segment.end.x - segment.start.x;
                const dy = segment.end.y - segment.start.y;
                const length = Math.hypot(dx, dy);
                const normalX = -dy / length;
                const normalY = dx / length;
                return new Line2D(
                    new Point2D(segment.start.x + normalX * signedOffset, segment.start.y + normalY * signedOffset),
                    new Point2D(segment.end.x + normalX * signedOffset, segment.end.y + normalY * signedOffset)
                );
            }
            const radius = segment.radius - signedOffset * segment.sweepDirection;
            if (!Number.isFinite(radius) || radius <= 1e-8) {
                throw new Error("The requested offset collapses an arc.");
            }
            return new Arc2D(segment.center, radius, segment.startAngleD, segment.endAngleD, segment.sweepDirection);
        });

        const trimSegmentStart = (segment: Line2D | Arc2D, distance: number): Line2D | Arc2D => {
            if (!distance) return segment;
            if (segment instanceof Line2D) {
                const dx = segment.end.x - segment.start.x;
                const dy = segment.end.y - segment.start.y;
                const length = Math.hypot(dx, dy);
                if (distance >= length) throw new Error("Start offset must be shorter than the first path segment.");
                return new Line2D(new Point2D(segment.start.x + dx / length * distance, segment.start.y + dy / length * distance), segment.end);
            }
            const sweepDegrees = ((segment.endAngleD - segment.startAngleD) * segment.sweepDirection % 360 + 360) % 360;
            if (distance >= segment.radius * sweepDegrees * Math.PI / 180) throw new Error("Start offset must be shorter than the first path segment.");
            return new Arc2D(segment.center, segment.radius,
                segment.startAngleD + segment.sweepDirection * distance / segment.radius * 180 / Math.PI,
                segment.endAngleD, segment.sweepDirection);
        };
        const trimSegmentEnd = (segment: Line2D | Arc2D, distance: number): Line2D | Arc2D => {
            if (!distance) return segment;
            if (segment instanceof Line2D) {
                const dx = segment.end.x - segment.start.x;
                const dy = segment.end.y - segment.start.y;
                const length = Math.hypot(dx, dy);
                if (distance >= length) throw new Error("End offset must be shorter than the last path segment.");
                return new Line2D(segment.start, new Point2D(segment.end.x - dx / length * distance, segment.end.y - dy / length * distance));
            }
            const sweepDegrees = ((segment.endAngleD - segment.startAngleD) * segment.sweepDirection % 360 + 360) % 360;
            if (distance >= segment.radius * sweepDegrees * Math.PI / 180) throw new Error("End offset must be shorter than the last path segment.");
            return new Arc2D(segment.center, segment.radius, segment.startAngleD,
                segment.endAngleD - segment.sweepDirection * distance / segment.radius * 180 / Math.PI,
                segment.sweepDirection);
        };

        const lastIndex = offsetSegments.length - 1;
        if (!closed) {
            offsetSegments[0] = trimSegmentStart(offsetSegments[0], startOffset);
            offsetSegments[lastIndex] = trimSegmentEnd(offsetSegments[lastIndex], endOffset);
        }
        const segmentStart = (segment: Line2D | Arc2D): Point2D => segment instanceof Line2D
            ? segment.start
            : new Point2D(segment.center.x + segment.radius * Math.cos(segment.startAngleD * Math.PI / 180), segment.center.y + segment.radius * Math.sin(segment.startAngleD * Math.PI / 180));
        const segmentEnd = (segment: Line2D | Arc2D): Point2D => segment instanceof Line2D
            ? segment.end
            : new Point2D(segment.center.x + segment.radius * Math.cos(segment.endAngleD * Math.PI / 180), segment.center.y + segment.radius * Math.sin(segment.endAngleD * Math.PI / 180));

        const lineDirection = (line: Line2D) => {
            const dx = line.end.x - line.start.x;
            const dy = line.end.y - line.start.y;
            const length = Math.hypot(dx, dy);
            if (length <= 1e-10) throw new Error("Offset line segments must have non-zero length.");
            return new Point2D(dx / length, dy / length);
        };
        const intersectionOfLines = (first: Line2D, second: Line2D): Point2D | undefined => {
            const firstDirection = lineDirection(first);
            const secondDirection = lineDirection(second);
            const cross = firstDirection.x * secondDirection.y - firstDirection.y * secondDirection.x;
            if (Math.abs(cross) <= 1e-10) return undefined;
            const deltaX = second.start.x - first.start.x;
            const deltaY = second.start.y - first.start.y;
            const distance = (deltaX * secondDirection.y - deltaY * secondDirection.x) / cross;
            return new Point2D(
                first.start.x + firstDirection.x * distance,
                first.start.y + firstDirection.y * distance
            );
        };

        type CornerGeometry = {
            incomingPoint: Point2D;
            outgoingPoint: Point2D;
            arc?: Arc2D;
            incomingCut: number;
            outgoingCut: number;
        };
        type Corner = { radius: number; build: (radius: number) => CornerGeometry | undefined; geometry: CornerGeometry };
        const arcSweep = (arc: Arc2D) => ((arc.endAngleD - arc.startAngleD) * arc.sweepDirection % 360 + 360) % 360;
        const angleOf = (center: Point2D, point: Point2D) => Math.atan2(point.y - center.y, point.x - center.x) * 180 / Math.PI;
        const arcTangent = (arc: Arc2D, point: Point2D) => {
            const angle = angleOf(arc.center, point) * Math.PI / 180;
            return new Point2D(-arc.sweepDirection * Math.sin(angle), arc.sweepDirection * Math.cos(angle));
        };
        const makeLineLineCorner = (first: Line2D, second: Line2D, radius: number): CornerGeometry | undefined => {
            const incoming = lineDirection(first);
            const outgoing = lineDirection(second);
            const turn = Math.atan2(
                incoming.x * outgoing.y - incoming.y * outgoing.x,
                incoming.x * outgoing.x + incoming.y * outgoing.y
            );
            const vertex = intersectionOfLines(first, second);
            if (!vertex || Math.abs(turn) <= 1e-10 || Math.abs(Math.abs(turn) - Math.PI) <= 1e-10) return undefined;
            const tangentDistance = radius * Math.tan(Math.abs(turn) / 2);
            if (radius <= 1e-10) {
                return { incomingPoint: vertex, outgoingPoint: vertex, incomingCut: 0, outgoingCut: 0 };
            }
            const incomingPoint = new Point2D(vertex.x - incoming.x * tangentDistance, vertex.y - incoming.y * tangentDistance);
            const outgoingPoint = new Point2D(vertex.x + outgoing.x * tangentDistance, vertex.y + outgoing.y * tangentDistance);
            const sign = Math.sign(turn);
            const center = new Point2D(
                incomingPoint.x - incoming.y * sign * radius,
                incomingPoint.y + incoming.x * sign * radius
            );
            const arc = new Arc2D(center, radius, angleOf(center, incomingPoint), angleOf(center, outgoingPoint), sign as 1 | -1);
            return { incomingPoint, outgoingPoint, arc, incomingCut: tangentDistance, outgoingCut: tangentDistance };
        };
        const makeLineArcCorner = (line: Line2D, arc: Arc2D, lineIsIncoming: boolean, radius: number): CornerGeometry | undefined => {
            const direction = lineDirection(line);
            const normal = new Point2D(-direction.y, direction.x);
            const lineLength = Math.hypot(line.end.x - line.start.x, line.end.y - line.start.y);
            const sweep = arcSweep(arc);
            const candidates: { geometry: CornerGeometry; cutSum: number }[] = [];
            const signedArcPosition = (point: Point2D) => {
                const raw = (angleOf(arc.center, point) - arc.startAngleD) * arc.sweepDirection;
                const normalized = ((raw % 360) + 360) % 360;
                return normalized > 180 ? normalized - 360 : normalized;
            };

            if (radius <= 1e-10) {
                const toCenter = new Point2D(arc.center.x - line.start.x, arc.center.y - line.start.y);
                const along = toCenter.x * direction.x + toCenter.y * direction.y;
                const perpendicular = toCenter.x * normal.x + toCenter.y * normal.y;
                const heightSquared = arc.radius * arc.radius - perpendicular * perpendicular;
                if (heightSquared < -1e-8) return undefined;
                const height = Math.sqrt(Math.max(0, heightSquared));
                for (const alongSign of [-1, 1]) {
                    const position = along + alongSign * height;
                    const point = new Point2D(line.start.x + direction.x * position, line.start.y + direction.y * position);
                    const arcPosition = signedArcPosition(point);
                    const lineCut = lineIsIncoming ? lineLength - position : position;
                    const arcCut = (lineIsIncoming ? arcPosition : sweep - arcPosition) * Math.PI / 180 * arc.radius;
                    const geometry: CornerGeometry = {
                        incomingPoint: point,
                        outgoingPoint: point,
                        incomingCut: lineIsIncoming ? lineCut : arcCut,
                        outgoingCut: lineIsIncoming ? arcCut : lineCut
                    };
                    candidates.push({ geometry, cutSum: Math.abs(geometry.incomingCut) + Math.abs(geometry.outgoingCut) });
                }
                return candidates.sort((a, b) => a.cutSum - b.cutSum)[0]?.geometry;
            }

            for (const side of [-1, 1]) {
                const shiftedStart = new Point2D(line.start.x + normal.x * side * radius, line.start.y + normal.y * side * radius);
                const toCenter = new Point2D(arc.center.x - shiftedStart.x, arc.center.y - shiftedStart.y);
                const along = toCenter.x * direction.x + toCenter.y * direction.y;
                const perpendicular = toCenter.x * normal.x + toCenter.y * normal.y;
                for (const circleDistance of [arc.radius + radius, Math.abs(arc.radius - radius)]) {
                    if (circleDistance <= 1e-10) continue;
                    const heightSquared = circleDistance * circleDistance - perpendicular * perpendicular;
                    if (heightSquared < -1e-8) continue;
                    const height = Math.sqrt(Math.max(0, heightSquared));
                    for (const alongSign of [-1, 1]) {
                        const center = new Point2D(
                            shiftedStart.x + direction.x * (along + alongSign * height),
                            shiftedStart.y + direction.y * (along + alongSign * height)
                        );
                        const linePoint = new Point2D(center.x - normal.x * side * radius, center.y - normal.y * side * radius);
                        const centerDistance = Math.hypot(center.x - arc.center.x, center.y - arc.center.y);
                        if (centerDistance <= 1e-10) continue;
                        const arcPoint = new Point2D(
                            arc.center.x + (center.x - arc.center.x) * arc.radius / centerDistance,
                            arc.center.y + (center.y - arc.center.y) * arc.radius / centerDistance
                        );
                        const linePosition = (linePoint.x - line.start.x) * direction.x + (linePoint.y - line.start.y) * direction.y;
                        const arcPosition = signedArcPosition(arcPoint);

                        const incomingPoint = lineIsIncoming ? linePoint : arcPoint;
                        const outgoingPoint = lineIsIncoming ? arcPoint : linePoint;
                        const incomingTangent = lineIsIncoming ? direction : arcTangent(arc, arcPoint);
                        const outgoingTangent = lineIsIncoming ? arcTangent(arc, arcPoint) : direction;
                        for (const sweepDirection of [1, -1] as const) {
                            const startAngle = angleOf(center, incomingPoint);
                            const endAngle = angleOf(center, outgoingPoint);
                            const filletSweep = ((endAngle - startAngle) * sweepDirection % 360 + 360) % 360;
                            if (filletSweep > 180 + 1e-7) continue;
                            const startRadians = startAngle * Math.PI / 180;
                            const endRadians = endAngle * Math.PI / 180;
                            const filletStartTangent = new Point2D(-sweepDirection * Math.sin(startRadians), sweepDirection * Math.cos(startRadians));
                            const filletEndTangent = new Point2D(-sweepDirection * Math.sin(endRadians), sweepDirection * Math.cos(endRadians));
                            const startDot = filletStartTangent.x * incomingTangent.x + filletStartTangent.y * incomingTangent.y;
                            const endDot = filletEndTangent.x * outgoingTangent.x + filletEndTangent.y * outgoingTangent.y;
                            if (startDot < 0.999 || endDot < 0.999) continue;

                            const arcCut = (lineIsIncoming ? arcPosition : sweep - arcPosition) * Math.PI / 180 * arc.radius;
                            const lineCut = lineIsIncoming ? lineLength - linePosition : linePosition;
                            const geometry: CornerGeometry = {
                                incomingPoint,
                                outgoingPoint,
                                arc: new Arc2D(center, radius, startAngle, endAngle, sweepDirection),
                                incomingCut: lineIsIncoming ? lineCut : arcCut,
                                outgoingCut: lineIsIncoming ? arcCut : lineCut
                            };
                            candidates.push({ geometry, cutSum: Math.abs(geometry.incomingCut) + Math.abs(geometry.outgoingCut) });
                        }
                    }
                }
            }
            return candidates.sort((a, b) => a.cutSum - b.cutSum)[0]?.geometry;
        };

        const joinCount = closed ? offsetSegments.length : offsetSegments.length - 1;
        const corners: (Corner | undefined)[] = Array.from({ length: joinCount }, (_, index) => {
            const nextIndex = (index + 1) % offsetSegments.length;
            if (Math.hypot(basePointAt(baseSegments[index], true).x - basePointAt(baseSegments[nextIndex], false).x,
                basePointAt(baseSegments[index], true).y - basePointAt(baseSegments[nextIndex], false).y) > 1e-8) return undefined;
            const first = offsetSegments[index];
            const second = offsetSegments[nextIndex];
            const firstKind = baseSegmentKinds[index];
            const secondKind = baseSegmentKinds[nextIndex];
            const sameSampledCurve = firstKind === 'sampled-curve' && secondKind === 'sampled-curve' &&
                baseSegmentGroups[index] === baseSegmentGroups[nextIndex];
            const pointSideJoin = (firstKind === 'connector' && secondKind === 'point-line') ||
                (firstKind === 'point-line' && secondKind === 'connector');
            let build: (radius: number) => CornerGeometry | undefined;
            if (first instanceof Line2D && second instanceof Line2D &&
                !sameSampledCurve &&
                ((firstKind === 'point-line' && secondKind === 'point-line') || pointSideJoin || closed ||
                    firstKind === 'sampled-curve' || secondKind === 'sampled-curve')) {
                build = radius => makeLineLineCorner(first, second, radius);
            } else if (first instanceof Line2D && second instanceof Arc2D) {
                build = radius => makeLineArcCorner(first, second, true, radius);
            } else if (first instanceof Arc2D && second instanceof Line2D) {
                build = radius => makeLineArcCorner(second, first, false, radius);
            } else {
                return undefined;
            }
            const geometry = build(cornerRadius);
            return geometry ? { radius: cornerRadius, build, geometry } : undefined;
        });
        if (cornerRadius > 0) {
            for (let index = 0; index < offsetSegments.length; index++) {
                const previousIndex = (index - 1 + joinCount) % joinCount;
                const previousCorner = closed || index > 0 ? corners[previousIndex] : undefined;
                const nextCorner = index < joinCount ? corners[index] : undefined;
                const previousCut = previousCorner?.geometry.outgoingCut ?? 0;
                const nextCut = nextCorner?.geometry.incomingCut ?? 0;
                const segment = offsetSegments[index];
                const length = segment instanceof Line2D
                    ? Math.hypot(segment.end.x - segment.start.x, segment.end.y - segment.start.y)
                    : segment.radius * arcSweep(segment) * Math.PI / 180;
                if (previousCut + nextCut > length && previousCut + nextCut > 0) {
                    const scale = length / (previousCut + nextCut);
                    for (const corner of [previousCorner, nextCorner]) {
                        if (!corner) continue;
                        corner.radius *= scale;
                        const updated = corner.build(corner.radius);
                        if (updated) corner.geometry = updated;
                    }
                }
            }
        }

        const trimmedSegments = offsetSegments.map((segment, index) => {
            const previousIndex = (index - 1 + joinCount) % joinCount;
            const previousCorner = closed || index > 0 ? corners[previousIndex] : undefined;
            const nextCorner = index < joinCount ? corners[index] : undefined;
            const start = previousCorner?.geometry.outgoingPoint ?? segmentStart(segment);
            const end = nextCorner?.geometry.incomingPoint ?? segmentEnd(segment);
            if (segment instanceof Line2D) return new Line2D(start, end);
            return new Arc2D(segment.center, segment.radius, angleOf(segment.center, start), angleOf(segment.center, end), segment.sweepDirection);
        });

        const outputSegments: (Line2D | Arc2D)[] = [];
        for (let index = 0; index < trimmedSegments.length; index++) {
            const segment = trimmedSegments[index];
            outputSegments.push(segment);
            const nextIndex = (index + 1) % trimmedSegments.length;
            const corner = corners[index];
            if (corner?.geometry.arc) {
                outputSegments.push(corner.geometry.arc);
            } else if (index + 1 < trimmedSegments.length || closed) {
                const end = segmentEnd(segment);
                const start = segmentStart(trimmedSegments[nextIndex]);
                if (Math.hypot(end.x - start.x, end.y - start.y) > 1e-8) outputSegments.push(new Line2D(end, start));
            }
        }

        const start = segmentStart(outputSegments[0]);
        const end = segmentEnd(outputSegments[outputSegments.length - 1]);
        const polyline = new Polyline2D(start, end, outputSegments);
        designElement.setReferencePoint(start);
        designElement.setOutputShape(polyline);
        return polyline;
    }
}
