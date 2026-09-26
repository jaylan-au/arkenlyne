export class Point2D {
    x: number;
    y: number;

    constructor(x: number, y: number) {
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

export class Arc2D {
    center: Point2D;
    radius: number;
    startAngle: number;
    endAngle: number;

    constructor(center: Point2D, radius: number, startAngle: number, endAngle: number) {
        this.center = center;
        this.radius = radius;
        this.startAngle = startAngle;
        this.endAngle = endAngle;
    }
}

export class GeometryUtils {

    //Properly calculate the bounding box of the arc factoring in the start and end angles and radius.
    public static calculateArcBoundingBox(center: Point2D, radius: number, startAngle: number, endAngle: number): BoundingBox2D {
        // TODO Calculate the actual bounding box for the arc, considering the start and end angles.
        // Placeholder implementation: return the bounding box of the full circle
        const minX = center.x - radius;
        const minY = center.y - radius;
        const maxX = center.x + radius;
        const maxY = center.y + radius;
        return new BoundingBox2D(new Point2D(minX, minY), new Point2D(maxX, maxY)); 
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
}