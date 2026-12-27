import type { Arc2D } from './shapes';

export class Point2D {
    x: number;
    y: number;

    constructor(x: number = 0, y: number = 0) {
        this.x = x;
        this.y = y;
    }

    public static fromPoint2D(point: Point2D): Point2D {
        return new Point2D(point.x, point.y);
    }

    public static fromArray(array: [number, number]): Point2D {
        return new Point2D(array[0], array[1]);
    }

    public toArray(): [number, number] {
        return [this.x, this.y];
    }
}

export class Transform2D {
    constructor(
        public readonly a: number,
        public readonly b: number,
        public readonly c: number,
        public readonly d: number,
        public readonly e: number,
        public readonly f: number
    ) {}

    public static translation(deltaX: number, deltaY: number): Transform2D {
        return new Transform2D(1, 0, 0, 1, deltaX, deltaY);
    }

    public static rotationAround(center: Point2D, angleD: number): Transform2D {
        const angleR = angleD * Math.PI / 180;
        const cosine = Math.cos(angleR);
        const sine = Math.sin(angleR);
        return new Transform2D(
            cosine,
            sine,
            -sine,
            cosine,
            center.x - cosine * center.x + sine * center.y,
            center.y - sine * center.x - cosine * center.y
        );
    }

    public static reflectionAcrossLine(start: Point2D, end: Point2D): Transform2D {
        const length = Math.hypot(end.x - start.x, end.y - start.y);
        if (length === 0) throw new Error("A reflection line requires two distinct points.");
        const unitX = (end.x - start.x) / length;
        const unitY = (end.y - start.y) / length;
        const a = 2 * unitX * unitX - 1;
        const b = 2 * unitX * unitY;
        const c = b;
        const d = 2 * unitY * unitY - 1;
        return new Transform2D(
            a,
            b,
            c,
            d,
            start.x - a * start.x - c * start.y,
            start.y - b * start.x - d * start.y
        );
    }

    public applyToPoint(point: Point2D): Point2D {
        return new Point2D(
            this.a * point.x + this.c * point.y + this.e,
            this.b * point.x + this.d * point.y + this.f
        );
    }

    public applyToVector(vector: Point2D): Point2D {
        return new Point2D(
            this.a * vector.x + this.c * vector.y,
            this.b * vector.x + this.d * vector.y
        );
    }

    // Points use column-vector affine form; chaining applies this transform first, then next.
    public then(next: Transform2D): Transform2D {
        return new Transform2D(
            next.a * this.a + next.c * this.b,
            next.b * this.a + next.d * this.b,
            next.a * this.c + next.c * this.d,
            next.b * this.c + next.d * this.d,
            next.a * this.e + next.c * this.f + next.e,
            next.b * this.e + next.d * this.f + next.f
        );
    }

    public get determinant(): number {
        return this.a * this.d - this.b * this.c;
    }

    public isRigid(tolerance = 1e-9): boolean {
        const firstLength = this.a * this.a + this.b * this.b;
        const secondLength = this.c * this.c + this.d * this.d;
        const dot = this.a * this.c + this.b * this.d;
        return Math.abs(firstLength - 1) <= tolerance &&
            Math.abs(secondLength - 1) <= tolerance &&
            Math.abs(dot) <= tolerance &&
            Math.abs(Math.abs(this.determinant) - 1) <= tolerance;
    }
}

export class LineType2D {
    start: Point2D;
    end: Point2D;

    constructor(start: Point2D, end: Point2D) {
        this.start = start;
        this.end = end;
    }

    public static fromPoints(start: Point2D, end: Point2D): LineType2D {
        return new LineType2D(start, end);
    }
}

export class BoundingBox2D {
    min: Point2D;
    max: Point2D;

    constructor(min: Point2D, max: Point2D) {
        this.min = min;
        this.max = max;
    }

    public static fromPoints(min: Point2D, max: Point2D): BoundingBox2D {
        return new BoundingBox2D(min, max);
    }

    
}

export class ArcTypeR2D {
    center: Point2D;
    radius: number;
    startAngleR: number;
    endAngleR: number;
    sweepDirection: 1 | -1;

    constructor(
        center: Point2D,
        radius: number,
        startAngleR: number,
        endAngleR: number,
        sweepDirection: 1 | -1 = 1
    ) {
        this.center = center;
        this.radius = radius;
        this.startAngleR = startAngleR;
        this.endAngleR = endAngleR;
        this.sweepDirection = sweepDirection;
    }

    public static fromArc2D(arc: ArcTypeR2D): ArcTypeR2D {
        return new ArcTypeR2D(
            Point2D.fromPoint2D(arc.center),
            arc.radius,
            arc.startAngleR,
            arc.endAngleR,
            arc.sweepDirection
        );
    }       

     public getSVGPathData(): string {
        const startAngleR = this.startAngleR;
        const endAngleR = this.endAngleR;
        const startX = this.center.x + this.radius * Math.cos(startAngleR);
        const startY = this.center.y + this.radius * Math.sin(startAngleR);
        const endX = this.center.x + this.radius * Math.cos(endAngleR);
        const endY = this.center.y + this.radius * Math.sin(endAngleR);
        const rawSweepD = (this.endAngleR - this.startAngleR) * (180 / Math.PI) * this.sweepDirection;
        const sweepD = ((rawSweepD % 360) + 360) % 360;
        const rawAngleDifferenceD = (this.endAngleR - this.startAngleR) * (180 / Math.PI);
        const isFullCircle = rawAngleDifferenceD !== 0 && rawAngleDifferenceD % 360 === 0;
        const largeArcFlag = sweepD > 180 ? "1" : "0";
        const sweepFlag = this.sweepDirection === 1 ? "1" : "0";

        if (isFullCircle) {
            const middleAngle = startAngleR + this.sweepDirection * Math.PI;
            const middleX = this.center.x + this.radius * Math.cos(middleAngle);
            const middleY = this.center.y + this.radius * Math.sin(middleAngle);
            return `M ${startX} ${startY} A ${this.radius} ${this.radius} 0 0 ${sweepFlag} ${middleX} ${middleY} A ${this.radius} ${this.radius} 0 0 ${sweepFlag} ${startX} ${startY}`;
        }

        return `M ${startX} ${startY} A ${this.radius} ${this.radius} 0 ${largeArcFlag} ${sweepFlag} ${endX} ${endY}`;
    }

}

export class GeometryUtils {
    private static readonly INTERSECTION_TOLERANCE = 1e-9;

    public static centroid(points: readonly Point2D[]): Point2D {
        if (points.length === 0 || !points.every(point => Number.isFinite(point.x) && Number.isFinite(point.y))) {
            throw new Error("A centroid requires at least one finite point.");
        }
        const sum = points.reduce(
            (total, point) => new Point2D(total.x + point.x, total.y + point.y),
            new Point2D()
        );
        return new Point2D(sum.x / points.length, sum.y / points.length);
    }

    public static normalizeDegrees(angle: number): number {
        return ((angle % 360) + 360) % 360;
    }

    public static arcTraversalAngleD(arc: Arc2D, point: Point2D): number {
        const pointAngle = Math.atan2(point.y - arc.center.y, point.x - arc.center.x) * 180 / Math.PI;
        return GeometryUtils.normalizeDegrees((pointAngle - arc.startAngleD) * arc.sweepDirection);
    }

    public static isPointOnArc(arc: Arc2D, point: Point2D): boolean {
        const distance = Math.hypot(point.x - arc.center.x, point.y - arc.center.y);
        if (Math.abs(distance - arc.radius) > GeometryUtils.INTERSECTION_TOLERANCE * Math.max(1, arc.radius)) return false;
        if (arc.isFullCircle) return true;

        const sweep = GeometryUtils.normalizeDegrees((arc.endAngleD - arc.startAngleD) * arc.sweepDirection);
        const traversed = GeometryUtils.arcTraversalAngleD(arc, point);
        return traversed <= sweep + GeometryUtils.INTERSECTION_TOLERANCE ||
            360 - traversed <= GeometryUtils.INTERSECTION_TOLERANCE;
    }

    public static arcIntersectionPoints(first: Arc2D, second: Arc2D): Point2D[] {
        const deltaX = second.center.x - first.center.x;
        const deltaY = second.center.y - first.center.y;
        const distance = Math.hypot(deltaX, deltaY);
        const scale = Math.max(1, first.radius, second.radius, distance);
        const tolerance = GeometryUtils.INTERSECTION_TOLERANCE * scale;
        if (distance <= tolerance) return [];
        if (distance > first.radius + second.radius + tolerance ||
            distance < Math.abs(first.radius - second.radius) - tolerance) return [];

        const along = (first.radius ** 2 - second.radius ** 2 + distance ** 2) / (2 * distance);
        const heightSquared = first.radius ** 2 - along ** 2;
        if (heightSquared < -tolerance * scale) return [];

        const unitX = deltaX / distance;
        const unitY = deltaY / distance;
        const base = new Point2D(first.center.x + along * unitX, first.center.y + along * unitY);
        const height = Math.sqrt(Math.max(0, heightSquared));
        const intersections = height <= tolerance
            ? [base]
            : [
                new Point2D(base.x - unitY * height, base.y + unitX * height),
                new Point2D(base.x + unitY * height, base.y - unitX * height)
            ];
        return intersections
            .filter(point => GeometryUtils.isPointOnArc(first, point) && GeometryUtils.isPointOnArc(second, point))
            .sort((pointA, pointB) =>
                GeometryUtils.arcTraversalAngleD(first, pointA) - GeometryUtils.arcTraversalAngleD(first, pointB)
            );
    }

    public static lineArcIntersectionPoints(
        arc: Arc2D,
        start: Point2D,
        end: Point2D
    ): Array<{ point: Point2D; ratio: number }> {
        const deltaX = end.x - start.x;
        const deltaY = end.y - start.y;
        const lengthSquared = deltaX ** 2 + deltaY ** 2;
        if (lengthSquared === 0) throw new Error('The line points must be distinct.');

        const centerOffsetX = arc.center.x - start.x;
        const centerOffsetY = arc.center.y - start.y;
        const centerRatio = (centerOffsetX * deltaX + centerOffsetY * deltaY) / lengthSquared;
        const closestX = start.x + centerRatio * deltaX;
        const closestY = start.y + centerRatio * deltaY;
        const distanceSquared = (arc.center.x - closestX) ** 2 + (arc.center.y - closestY) ** 2;
        const radiusSquared = arc.radius ** 2;
        const tolerance = GeometryUtils.INTERSECTION_TOLERANCE * Math.max(1, radiusSquared, distanceSquared);
        if (distanceSquared > radiusSquared + tolerance) return [];

        const ratioOffset = Math.sqrt(Math.max(0, radiusSquared - distanceSquared) / lengthSquared);
        const ratios = ratioOffset <= GeometryUtils.INTERSECTION_TOLERANCE
            ? [centerRatio]
            : [centerRatio - ratioOffset, centerRatio + ratioOffset];
        return ratios
            .map(ratio => ({
                ratio,
                point: new Point2D(start.x + ratio * deltaX, start.y + ratio * deltaY)
            }))
            .filter(candidate => GeometryUtils.isPointOnArc(arc, candidate.point))
            .sort((first, second) => first.ratio - second.ratio);
    }

    public static calculateArcBoundingBox(
        center: Point2D,
        radius: number,
        startAngle: number,
        endAngle: number,
        sweepDirection: 1 | -1 = 1,
        isFullCircle = false
    ): BoundingBox2D {
        const normalizedAngle = (angle: number) => (angle % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
        const sweep = isFullCircle
            ? 2 * Math.PI
            : normalizedAngle((endAngle - startAngle) * sweepDirection);
        const angles = [startAngle, endAngle];
        for (const cardinalAngle of [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2]) {
            const progress = normalizedAngle((cardinalAngle - startAngle) * sweepDirection);
            if (isFullCircle || progress <= sweep + 1e-10) angles.push(cardinalAngle);
        }
        const arcRadius = Math.abs(radius);
        const points = angles.map(angle => new Point2D(
            center.x + arcRadius * Math.cos(angle),
            center.y + arcRadius * Math.sin(angle)
        ));
        return new BoundingBox2D(
            new Point2D(Math.min(...points.map(point => point.x)), Math.min(...points.map(point => point.y))),
            new Point2D(Math.max(...points.map(point => point.x)), Math.max(...points.map(point => point.y)))
        );
    }

    /**
     * 
     * @param referencePoint The starting point from which the new point will be calculated.
     * @param angleD The angle in degrees from the reference point.
     * @param distance The distance from the reference point.
     * @returns The calculated point at the specified angle and distance from the reference point.
     */
    public static pointAtAngleDAndDistance(referencePoint: Point2D, angleD: number, distance: number): Point2D {
        const angle = angleD * (Math.PI / 180);
        return GeometryUtils.pointAtAngleRAndDistance(referencePoint, angle, distance);
    }

    public static pointAtAngleRAndDistance(referencePoint: Point2D, angleR: number, distance: number): Point2D {
        const x = referencePoint.x + distance * Math.cos(angleR);
        const y = referencePoint.y + distance * Math.sin(angleR);
        return new Point2D(x, y);
    }   

        public static arcEndPoint(center: Point2D, radius: number, endAngleD: number): Point2D {
            return GeometryUtils.pointAtAngleDAndDistance(center, endAngleD, Math.abs(radius));
        }

        public static arcEndTangentAngleD(endAngleD: number, sweepDirection: 1 | -1): number {
            return endAngleD + 90 * sweepDirection;
        }

    public static distanceBetweenPoints(pointA: Point2D, pointB: Point2D): number {
        const dx = pointB.x - pointA.x;
        const dy = pointB.y - pointA.y;
        return Math.sqrt(dx * dx + dy * dy);
    }

    public static angleRBetweenPoints(pointA: Point2D, pointB: Point2D): number {
        const dx = pointB.x - pointA.x;
        const dy = pointB.y - pointA.y;
        return Math.atan2(dy, dx);
    }

    public static angleDBetweenPoints(pointA: Point2D, pointB: Point2D): number {
        return GeometryUtils.angleRBetweenPoints(pointA, pointB) * (180 / Math.PI);
    }

    public static angleRBisector(pointA: Point2D, pointB: Point2D, pointC: Point2D): number {
        const vectorAX = pointA.x - pointB.x;
        const vectorAY = pointA.y - pointB.y;
        const vectorCX = pointC.x - pointB.x;
        const vectorCY = pointC.y - pointB.y;
        const lengthA = Math.hypot(vectorAX, vectorAY);
        const lengthC = Math.hypot(vectorCX, vectorCY);
        if (lengthA === 0 || lengthC === 0) {
            throw new Error("Point A and Point C must be distinct from Point B.");
        }

        const bisectorX = vectorAX / lengthA + vectorCX / lengthC;
        const bisectorY = vectorAY / lengthA + vectorCY / lengthC;
        if (Math.hypot(bisectorX, bisectorY) < Number.EPSILON) {
            throw new Error("The angle must not be a straight angle.");
        }

        return Math.atan2(bisectorY, bisectorX);
    }

    public static angleDBisector(pointA: Point2D, pointB: Point2D, pointC: Point2D): number {
        return GeometryUtils.angleRBisector(pointA, pointB, pointC) * (180 / Math.PI);
    }

    public static midpointBetweenPoints(pointA: Point2D, pointB: Point2D): Point2D {
        const midX = (pointA.x + pointB.x) / 2;
        const midY = (pointA.y + pointB.y) / 2;
        return new Point2D(midX, midY);
    }

    public static pointDistanceAlongLine(pointA: Point2D, pointB: Point2D, distance: number): Point2D {
        const totalDistance = GeometryUtils.distanceBetweenPoints(pointA, pointB);
        const ratio = distance / totalDistance;
        return GeometryUtils.pointAtRatioAlongLine(pointA, pointB, ratio);
    }

    public static pointAtRatioAlongLine(pointA: Point2D, pointB: Point2D, ratio: number): Point2D {
        const x = pointA.x + (pointB.x - pointA.x) * ratio;
        const y = pointA.y + (pointB.y - pointA.y) * ratio;
        return new Point2D(x, y);
    }

    public static pointAtAngleRAndDistanceFromLine(pointA: Point2D, pointB: Point2D, angleR: number, distance: number): Point2D {
        const lineAngle = GeometryUtils.angleRBetweenPoints(pointA, pointB);
        const totalAngle = lineAngle + angleR;
        const x = pointA.x + distance * Math.cos(totalAngle);
        const y = pointA.y + distance * Math.sin(totalAngle);
        return new Point2D(x, y);
    }

    public static pointAtAngleDAndDistanceFromLine(pointA: Point2D, pointB: Point2D, angleD: number, distance: number): Point2D {
        const angleR = angleD * (Math.PI / 180);
        return GeometryUtils.pointAtAngleRAndDistanceFromLine(pointA, pointB, angleR, distance);
    }

    public static arcFromCenterRadiusAnglesD(center: Point2D, radius: number, startAngleD: number, endAngleD: number): ArcTypeR2D {
        const startAngleR = startAngleD * (Math.PI / 180);
        const endAngleR = endAngleD * (Math.PI / 180);
        return new ArcTypeR2D(center, radius, startAngleR, endAngleR);
    }

    public static pointAtIntersectionOfLines(pointA1: Point2D, pointA2: Point2D, pointB1: Point2D, pointB2: Point2D): Point2D | null {
        const a1 = pointA2.y - pointA1.y;
        const b1 = pointA1.x - pointA2.x;
        const c1 = a1 * pointA1.x + b1 * pointA1.y;

        const a2 = pointB2.y - pointB1.y;
        const b2 = pointB1.x - pointB2.x;
        const c2 = a2 * pointB1.x + b2 * pointB1.y;

        const determinant = a1 * b2 - a2 * b1;

        if (determinant === 0) {
            return null; // Lines are parallel
        }

        const x = (b2 * c1 - b1 * c2) / determinant;
        const y = (a1 * c2 - a2 * c1) / determinant;
        return new Point2D(x, y);
    }


    /**
    * Creates an arc between two points with a signed height; negative heights put the arc on the opposite side of the chord.
     * @param pointA The starting point of the arc.
     * @param pointB The ending point of the arc.
    * @param height The signed height of the arc from the chord connecting pointA and pointB.
     * @returns An Arc2D object representing the arc between pointA and pointB with the specified height.
     */
    public static arcBetweenPointsWithHeight(pointA: Point2D, pointB: Point2D, height: number): ArcTypeR2D {
        if (!Number.isFinite(height) || height === 0) {
            throw new Error("Arc height must be a finite, non-zero number.");
        }
        const heightMagnitude = Math.abs(height);
        const side = (height < 0 ? -1 : 1) as 1 | -1;
        const midPoint = GeometryUtils.midpointBetweenPoints(pointA, pointB);
        const dx = pointB.x - pointA.x;
        const dy = pointB.y - pointA.y;
        const q = Math.sqrt(dx * dx + dy * dy);
        if (q === 0) throw new Error("Arc endpoints must be different points.");
        const r = (q * q) / (8 * heightMagnitude) + heightMagnitude / 2;
        const angle = Math.atan2(dy, dx);
        const centerX = midPoint.x - side * (r - heightMagnitude) * Math.sin(angle);
        const centerY = midPoint.y + side * (r - heightMagnitude) * Math.cos(angle);
        const center = new Point2D(centerX, centerY);
        const startAngle = Math.atan2(pointA.y - centerY, pointA.x - centerX);
        const endAngle = Math.atan2(pointB.y - centerY, pointB.x - centerX);
        return new ArcTypeR2D(center, r, startAngle, endAngle, side);
    }

    public static filletBetweenLines(pointA: Point2D, pointB: Point2D, pointC: Point2D, radius: number): ArcTypeR2D {
        if (!Number.isFinite(radius) || radius <= 0) {
            throw new Error("Fillet radius must be a positive finite number.");
        }

        const vectorA = new Point2D(pointA.x - pointB.x, pointA.y - pointB.y);
        const vectorC = new Point2D(pointC.x - pointB.x, pointC.y - pointB.y);
        const lengthA = Math.hypot(vectorA.x, vectorA.y);
        const lengthC = Math.hypot(vectorC.x, vectorC.y);
        if (lengthA === 0 || lengthC === 0) {
            throw new Error("Fillet points must define two non-zero line segments.");
        }

        const unitA = new Point2D(vectorA.x / lengthA, vectorA.y / lengthA);
        const unitC = new Point2D(vectorC.x / lengthC, vectorC.y / lengthC);
        const dot = Math.max(-1, Math.min(1, unitA.x * unitC.x + unitA.y * unitC.y));
        const halfAngle = Math.acos(dot) / 2;
        const tangent = Math.tan(halfAngle);
        const bisectorLength = Math.hypot(unitA.x + unitC.x, unitA.y + unitC.y);
        if (tangent === 0 || bisectorLength === 0) {
            throw new Error("Fillet cannot be constructed for collinear lines.");
        }

        const tangentDistance = radius / tangent;
        if (tangentDistance > lengthA || tangentDistance > lengthC) {
            throw new Error("Fillet radius is too large for the available line segments.");
        }

        const tangentA = new Point2D(
            pointB.x + unitA.x * tangentDistance,
            pointB.y + unitA.y * tangentDistance
        );
        const tangentC = new Point2D(
            pointB.x + unitC.x * tangentDistance,
            pointB.y + unitC.y * tangentDistance
        );
        const bisectorScale = radius / Math.sin(halfAngle) / bisectorLength;
        const center = new Point2D(
            pointB.x + (unitA.x + unitC.x) * bisectorScale,
            pointB.y + (unitA.y + unitC.y) * bisectorScale
        );

        const angleA = Math.atan2(tangentA.y - center.y, tangentA.x - center.x);
        const angleC = Math.atan2(tangentC.y - center.y, tangentC.x - center.x);
        const cross = unitA.x * unitC.y - unitA.y * unitC.x;
        return cross > 0
            ? new ArcTypeR2D(center, radius, angleC, angleA)
            : new ArcTypeR2D(center, radius, angleA, angleC);
    }

    public static chamferBetweenLines(pointA: Point2D, pointB: Point2D, pointC: Point2D, distance: number): LineType2D {
        // Calculate the direction vectors of the two lines
        const v1x = pointB.x - pointA.x;
        const v1y = pointB.y - pointA.y;
        const v2x = pointB.x - pointC.x;
        const v2y = pointB.y - pointC.y;

        // Normalize the direction vectors
        const magV1 = Math.sqrt(v1x * v1x + v1y * v1y);
        const magV2 = Math.sqrt(v2x * v2x + v2y * v2y);
        const nV1x = v1x / magV1;
        const nV1y = v1y / magV1;
        const nV2x = v2x / magV2;
        const nV2y = v2y / magV2;

        // Calculate the chamfer points
        const chamferPoint1X = pointB.x - nV1x * distance;
        const chamferPoint1Y = pointB.y - nV1y * distance;
        const chamferPoint2X = pointB.x - nV2x * distance;
        const chamferPoint2Y = pointB.y - nV2y * distance;

        const chamferPoint1 = new Point2D(chamferPoint1X, chamferPoint1Y);
        const chamferPoint2 = new Point2D(chamferPoint2X, chamferPoint2Y);

        return new LineType2D(chamferPoint1, chamferPoint2);
    
    }
}