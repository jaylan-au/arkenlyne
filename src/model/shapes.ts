import { Point2D, BoundingBox2D, GeometryUtils, ArcTypeR2D, Transform2D } from "./geometry";
import { SVG, type G } from "@svgdotjs/svg.js";
import { appConfig } from "../app-config";

export type ShapeOutputStyle = {
    lineColor?: string;
    lineWidth?: number;
    dashStyle?: string;
    fontFamily?: string;
    fontSize?: number;
};

export type ReferencePointStandardStyle = {
    strokeColor: string;
    labelColor: string;
    strokeWidth: number;
};

export abstract class Shape2D {

    public abstract getBoundingBox(): BoundingBox2D;

    public abstract createSvgOutput(style?: ShapeOutputStyle): G;

    public abstract transformed(transform: Transform2D): Shape2D;
}

export function getShapeBoundingBox(shape: Shape2D, textFontSizeMm = 4): BoundingBox2D {
    if (shape instanceof Text2D) return shape.getBoundingBox(textFontSizeMm);
    if (shape instanceof ShapeGroup2D) {
        const bounds = Array.from(shape.shapes.values(), child => getShapeBoundingBox(child, textFontSizeMm));
        if (!bounds.length) return shape.getBoundingBox();
        return new BoundingBox2D(
            new Point2D(Math.min(...bounds.map(box => box.min.x)), Math.min(...bounds.map(box => box.min.y))),
            new Point2D(Math.max(...bounds.map(box => box.max.x)), Math.max(...bounds.map(box => box.max.y)))
        );
    }
    return shape.getBoundingBox();
}

export class Line2D extends Shape2D {
    start: Point2D;
    end: Point2D;

    constructor(start: Point2D, end: Point2D) {
        super();
        this.start = start;
        this.end = end;
    }

    public getBoundingBox(): BoundingBox2D {
        const minX = Math.min(this.start.x, this.end.x);
        const minY = Math.min(this.start.y, this.end.y);
        const maxX = Math.max(this.start.x, this.end.x);
        const maxY = Math.max(this.start.y, this.end.y);
        return new BoundingBox2D(new Point2D(minX, minY), new Point2D(maxX, maxY));
    }

    public createSvgOutput(style?: ShapeOutputStyle): G {
        const output = SVG().group();
        const line = output.line(this.start.x, this.start.y, this.end.x, this.end.y)
            .fill("none")
            .stroke({ color: style?.lineColor ?? "#000000", width: style?.lineWidth ?? 1 });
        if (style?.dashStyle) line.attr("stroke-dasharray", style.dashStyle);
        return output;
    }

    public transformed(transform: Transform2D): Line2D {
        assertRigidTransform(transform);
        return new Line2D(transform.applyToPoint(this.start), transform.applyToPoint(this.end));
    }
}

export class Polyline2D extends Shape2D {
    start: Point2D;
    end: Point2D;
    segments: (Line2D | Arc2D)[];
    pathString: string;

    constructor(start: Point2D, end: Point2D, segments: (Line2D | Arc2D)[]) {
        super();
        this.start = Point2D.fromPoint2D(start);
        this.end = Point2D.fromPoint2D(end);
        this.segments = segments;
        this.pathString = this.createPathString();
    }

    private createPathString(): string {
        const format = (value: number) => Number(value.toFixed(6)).toString();
        let path = `M ${format(this.start.x)} ${format(this.start.y)}`;
        for (const segment of this.segments) {
            if (segment instanceof Line2D) {
                path += ` L ${format(segment.end.x)} ${format(segment.end.y)}`;
                continue;
            }

            const startAngle = segment.startAngleD * Math.PI / 180;
            const endAngle = segment.endAngleD * Math.PI / 180;
            const segmentStart = new Point2D(
                segment.center.x + segment.radius * Math.cos(startAngle),
                segment.center.y + segment.radius * Math.sin(startAngle)
            );
            const segmentEnd = new Point2D(
                segment.center.x + segment.radius * Math.cos(endAngle),
                segment.center.y + segment.radius * Math.sin(endAngle)
            );
            if (Math.hypot(segmentStart.x - segmentEnd.x, segmentStart.y - segmentEnd.y) > 1e-8) {
                const sweep = GeometryUtils.normalizeDegrees(
                    (segment.endAngleD - segment.startAngleD) * segment.sweepDirection
                );
                path += ` A ${format(segment.radius)} ${format(segment.radius)} 0 ${sweep > 180 ? 1 : 0} ${segment.sweepDirection === 1 ? 1 : 0} ${format(segmentEnd.x)} ${format(segmentEnd.y)}`;
            } else if (segment.isFullCircle) {
                const middleAngle = startAngle + segment.sweepDirection * Math.PI;
                const middle = new Point2D(
                    segment.center.x + segment.radius * Math.cos(middleAngle),
                    segment.center.y + segment.radius * Math.sin(middleAngle)
                );
                const sweepFlag = segment.sweepDirection === 1 ? 1 : 0;
                path += ` A ${format(segment.radius)} ${format(segment.radius)} 0 0 ${sweepFlag} ${format(middle.x)} ${format(middle.y)}`;
                path += ` A ${format(segment.radius)} ${format(segment.radius)} 0 0 ${sweepFlag} ${format(segmentStart.x)} ${format(segmentStart.y)}`;
            }
        }
        return path;
    }

    public getBoundingBox(): BoundingBox2D {
        const boxes = this.segments.map(segment => segment.getBoundingBox());
        boxes.push(new BoundingBox2D(this.start, this.start), new BoundingBox2D(this.end, this.end));
        return new BoundingBox2D(
            new Point2D(Math.min(...boxes.map(box => box.min.x)), Math.min(...boxes.map(box => box.min.y))),
            new Point2D(Math.max(...boxes.map(box => box.max.x)), Math.max(...boxes.map(box => box.max.y)))
        );
    }

    public createSvgOutput(style?: ShapeOutputStyle): G {
        const output = SVG().group();
        const path = output.path(this.pathString)
            .fill("none")
            .stroke({ color: style?.lineColor ?? "#000000", width: style?.lineWidth ?? 1 });
        if (style?.dashStyle) path.attr("stroke-dasharray", style.dashStyle);
        return output;
    }

    public reversed(): Polyline2D {
        const reversedSegments = [...this.segments].reverse().map(segment => {
            if (segment instanceof Line2D) return new Line2D(segment.end, segment.start);
            return new Arc2D(segment.center, segment.radius, segment.endAngleD, segment.startAngleD,
                segment.sweepDirection === 1 ? -1 : 1, segment.isFullCircle);
        });
        return new Polyline2D(this.end, this.start, reversedSegments);
    }

    public transformed(transform: Transform2D): Polyline2D {
        assertRigidTransform(transform);
        return new Polyline2D(
            transform.applyToPoint(this.start),
            transform.applyToPoint(this.end),
            this.segments.map(segment => segment.transformed(transform))
        );
    }
}

export class StitchingMarksPath2D extends Polyline2D {
    markCenters: Point2D[];
    radius: number;
    pathLength?: number;

    constructor(markCenters: Point2D[], radius: number, pathLength?: number) {
        const centers = markCenters.map(Point2D.fromPoint2D);
        const start = centers[0] ?? new Point2D();
        const end = centers[centers.length - 1] ?? new Point2D();
        super(start, end, []);
        this.markCenters = centers;
        this.radius = radius;
        this.pathLength = pathLength;
        const format = (value: number) => Number(value.toFixed(6)).toString();
        this.pathString = centers.map(center => {
            const left = center.x - radius;
            const right = center.x + radius;
            return `M ${format(left)} ${format(center.y)} A ${format(radius)} ${format(radius)} 0 0 1 ${format(right)} ${format(center.y)} A ${format(radius)} ${format(radius)} 0 0 1 ${format(left)} ${format(center.y)} Z`;
        }).join(' ');
    }

    public getBoundingBox(): BoundingBox2D {
        if (!this.markCenters.length) return new BoundingBox2D(new Point2D(), new Point2D());
        return new BoundingBox2D(
            new Point2D(Math.min(...this.markCenters.map(center => center.x - this.radius)), Math.min(...this.markCenters.map(center => center.y - this.radius))),
            new Point2D(Math.max(...this.markCenters.map(center => center.x + this.radius)), Math.max(...this.markCenters.map(center => center.y + this.radius)))
        );
    }

    public reversed(): StitchingMarksPath2D {
        return new StitchingMarksPath2D([...this.markCenters].reverse(), this.radius, this.pathLength);
    }

    public transformed(transform: Transform2D): StitchingMarksPath2D {
        assertRigidTransform(transform);
        return new StitchingMarksPath2D(
            this.markCenters.map(center => transform.applyToPoint(center)),
            this.radius,
            this.pathLength
        );
    }
}

export class CubicBezier2D extends Shape2D {
    start: Point2D;
    control1: Point2D;
    control2: Point2D;
    end: Point2D;
    pathString: string;

    constructor(start: Point2D, control1: Point2D, control2: Point2D, end: Point2D) {
        super();
        this.start = Point2D.fromPoint2D(start);
        this.control1 = Point2D.fromPoint2D(control1);
        this.control2 = Point2D.fromPoint2D(control2);
        this.end = Point2D.fromPoint2D(end);
        this.pathString = this.createPathString();
    }

    private createPathString(): string {
        const format = (value: number) => Number(value.toFixed(6)).toString();
        return `M ${format(this.start.x)} ${format(this.start.y)} C ${format(this.control1.x)} ${format(this.control1.y)} ${format(this.control2.x)} ${format(this.control2.y)} ${format(this.end.x)} ${format(this.end.y)}`;
    }

    private getPointAt(t: number): Point2D {
        const inverse = 1 - t;
        return new Point2D(
            inverse ** 3 * this.start.x + 3 * inverse ** 2 * t * this.control1.x +
                3 * inverse * t ** 2 * this.control2.x + t ** 3 * this.end.x,
            inverse ** 3 * this.start.y + 3 * inverse ** 2 * t * this.control1.y +
                3 * inverse * t ** 2 * this.control2.y + t ** 3 * this.end.y
        );
    }

    private getExtremaParameters(start: number, control1: number, control2: number, end: number): number[] {
        const a = -start + 3 * control1 - 3 * control2 + end;
        const b = 2 * (start - 2 * control1 + control2);
        const c = control1 - start;
        if (Math.abs(a) < 1e-12) {
            if (Math.abs(b) < 1e-12) return [];
            const root = -c / b;
            return root > 0 && root < 1 ? [root] : [];
        }
        const discriminant = b * b - 4 * a * c;
        if (discriminant < 0) return [];
        const squareRoot = Math.sqrt(discriminant);
        return [(-b + squareRoot) / (2 * a), (-b - squareRoot) / (2 * a)]
            .filter(root => root > 0 && root < 1);
    }

    public getBoundingBox(): BoundingBox2D {
        const parameters = [
            0,
            1,
            ...this.getExtremaParameters(this.start.x, this.control1.x, this.control2.x, this.end.x),
            ...this.getExtremaParameters(this.start.y, this.control1.y, this.control2.y, this.end.y)
        ];
        const points = parameters.map(parameter => this.getPointAt(parameter));
        return new BoundingBox2D(
            new Point2D(Math.min(...points.map(point => point.x)), Math.min(...points.map(point => point.y))),
            new Point2D(Math.max(...points.map(point => point.x)), Math.max(...points.map(point => point.y)))
        );
    }

    public createSvgOutput(style?: ShapeOutputStyle): G {
        const output = SVG().group();
        const path = output.path(this.pathString)
            .fill("none")
            .stroke({ color: style?.lineColor ?? "#000000", width: style?.lineWidth ?? 1 });
        if (style?.dashStyle) path.attr("stroke-dasharray", style.dashStyle);
        return output;
    }

    public reversed(): CubicBezier2D {
        return new CubicBezier2D(this.end, this.control2, this.control1, this.start);
    }

    public transformed(transform: Transform2D): CubicBezier2D {
        assertRigidTransform(transform);
        return new CubicBezier2D(
            transform.applyToPoint(this.start),
            transform.applyToPoint(this.control1),
            transform.applyToPoint(this.control2),
            transform.applyToPoint(this.end)
        );
    }
}


export class CatmullRomSpline2D extends Shape2D {
    points: Point2D[];
    tension: number;
    segments: CubicBezier2D[];
    start: Point2D;
    end: Point2D;
    pathString: string;

    constructor(points: Point2D[], tension: number) {
        super();
        if (points.length < 2) throw new Error("A Catmull-Rom spline requires at least two points.");
        this.points = points.map(point => Point2D.fromPoint2D(point));
        this.tension = tension;
        this.segments = this.createSegments();
        this.start = this.points[0];
        this.end = this.points[this.points.length - 1];
        this.pathString = this.createPathString();
    }

    // Control points sit at tension/3 of the neighbour difference; tension 0.5 is the standard Catmull-Rom curve.
    private createSegments(): CubicBezier2D[] {
        const points = this.points;
        const lastIndex = points.length - 1;
        const scale = this.tension / 3;
        return points.slice(0, -1).map((p1, index) => {
            const p0 = points[Math.max(index - 1, 0)];
            const p2 = points[index + 1];
            const p3 = points[Math.min(index + 2, lastIndex)];
            return new CubicBezier2D(
                p1,
                new Point2D(p1.x + (p2.x - p0.x) * scale, p1.y + (p2.y - p0.y) * scale),
                new Point2D(p2.x - (p3.x - p1.x) * scale, p2.y - (p3.y - p1.y) * scale),
                p2
            );
        });
    }

    private createPathString(): string {
        const format = (value: number) => Number(value.toFixed(6)).toString();
        const formatPoint = (point: Point2D) => `${format(point.x)} ${format(point.y)}`;
        return `M ${formatPoint(this.start)}` + this.segments.map(segment =>
            ` C ${formatPoint(segment.control1)} ${formatPoint(segment.control2)} ${formatPoint(segment.end)}`
        ).join('');
    }

    public getBoundingBox(): BoundingBox2D {
        const boxes = this.segments.map(segment => segment.getBoundingBox());
        return new BoundingBox2D(
            new Point2D(Math.min(...boxes.map(box => box.min.x)), Math.min(...boxes.map(box => box.min.y))),
            new Point2D(Math.max(...boxes.map(box => box.max.x)), Math.max(...boxes.map(box => box.max.y)))
        );
    }

    public createSvgOutput(style?: ShapeOutputStyle): G {
        const output = SVG().group();
        const path = output.path(this.pathString)
            .fill("none")
            .stroke({ color: style?.lineColor ?? "#000000", width: style?.lineWidth ?? 1 });
        if (style?.dashStyle) path.attr("stroke-dasharray", style.dashStyle);
        return output;
    }

    public reversed(): CatmullRomSpline2D {
        return new CatmullRomSpline2D([...this.points].reverse(), this.tension);
    }

    public transformed(transform: Transform2D): CatmullRomSpline2D {
        assertRigidTransform(transform);
        return new CatmullRomSpline2D(
            this.points.map(point => transform.applyToPoint(point)),
            this.tension
        );
    }
}

/** True for path shapes that behave as the Bézier path kind (single cubic or Catmull-Rom spline). */
export function isBezierPathShape(shape: unknown): shape is CubicBezier2D | CatmullRomSpline2D {
    return shape instanceof CubicBezier2D || shape instanceof CatmullRomSpline2D;
}

/**
 * Represents a group of 2D shapes that can be treated as a single shape.
 * Not for users
 */
export class ShapeGroup2D extends Shape2D {
    shapes: Map<string, Shape2D>;

    constructor(shapes?: Map<string, Shape2D>) {
        super();
        if (shapes) {
            this.shapes = shapes;
        } else {
            this.shapes = new Map<string, Shape2D>();
        }
        
    }

    public addShape(key: string, shape: Shape2D): void {
        this.shapes.set(key, shape);
    }

    public getBoundingBox(): BoundingBox2D {
        if (this.shapes.size === 0) {
            const origin = new Point2D(0, 0);
            return new BoundingBox2D(origin, origin);
        }
        let bbox: BoundingBox2D | null = null;
        for (const shape of this.shapes.values()) {
            const shapeBBox = shape.getBoundingBox();
            if (!bbox) {
                bbox = shapeBBox;
            } else {
                const minX = Math.min(bbox.min.x, shapeBBox.min.x);
                const minY = Math.min(bbox.min.y, shapeBBox.min.y);
                const maxX = Math.max(bbox.max.x, shapeBBox.max.x);
                const maxY = Math.max(bbox.max.y, shapeBBox.max.y);
                bbox = new BoundingBox2D(new Point2D(minX, minY), new Point2D(maxX, maxY));
            }
        }
        return bbox!;
    }

    public createSvgOutput(style?: ShapeOutputStyle): G {
        const output = SVG().group();
        for (const shape of this.shapes.values()) output.add(shape.createSvgOutput(style));
        return output;
    }

    public transformed(transform: Transform2D): ShapeGroup2D {
        assertRigidTransform(transform);
        return new ShapeGroup2D(new Map(
            Array.from(this.shapes, ([key, shape]) => [key, shape.transformed(transform)])
        ));
    }
}

export class ImageReference2D extends Shape2D {
    constructor(
        public readonly dataUrl: string,
        public readonly intrinsicWidth: number,
        public readonly intrinsicHeight: number,
        public readonly x: number,
        public readonly y: number,
        public readonly scale: number,
        public readonly fade = 50,
        public readonly transform = new Transform2D(1, 0, 0, 1, 0, 0)
    ) {
        super();
    }

    public get opacity(): number {
        return 1 - this.fade / 100;
    }

    public getBoundingBox(): BoundingBox2D {
        const width = this.intrinsicWidth * this.scale;
        const height = this.intrinsicHeight * this.scale;
        const corners = [
            new Point2D(this.x, this.y),
            new Point2D(this.x + width, this.y),
            new Point2D(this.x, this.y + height),
            new Point2D(this.x + width, this.y + height)
        ].map(point => this.transform.applyToPoint(point));
        return new BoundingBox2D(
            new Point2D(Math.min(...corners.map(point => point.x)), Math.min(...corners.map(point => point.y))),
            new Point2D(Math.max(...corners.map(point => point.x)), Math.max(...corners.map(point => point.y)))
        );
    }

    public createSvgOutput(): G {
        const output = SVG().group();
        const image = output.image(this.dataUrl)
            .move(this.x, this.y)
            .size(this.intrinsicWidth * this.scale, this.intrinsicHeight * this.scale)
            .attr({
                opacity: this.opacity,
                "pointer-events": "all",
                "data-design-element-selection-target": "true"
            });
        if (this.transform.a !== 1 || this.transform.b !== 0 || this.transform.c !== 0 ||
            this.transform.d !== 1 || this.transform.e !== 0 || this.transform.f !== 0) {
            image.attr("transform", `matrix(${this.transform.a} ${this.transform.b} ${this.transform.c} ${this.transform.d} ${this.transform.e} ${this.transform.f})`);
        }
        return output;
    }

    public transformed(transform: Transform2D): ImageReference2D {
        assertRigidTransform(transform);
        return new ImageReference2D(
            this.dataUrl,
            this.intrinsicWidth,
            this.intrinsicHeight,
            this.x,
            this.y,
            this.scale,
            this.fade,
            this.transform.then(transform)
        );
    }
}

export class Circle2D extends Shape2D {
    center: Point2D;
    radius: number;

    constructor(center: Point2D, radius: number) {
        super();
        this.center = center;
        this.radius = radius;
    }

    public getBoundingBox(): BoundingBox2D {
        const minX = this.center.x - this.radius;
        const minY = this.center.y - this.radius;
        const maxX = this.center.x + this.radius;
        const maxY = this.center.y + this.radius;
        return new BoundingBox2D(new Point2D(minX, minY), new Point2D(maxX, maxY));
    }

    public createSvgOutput(style?: ShapeOutputStyle): G {
        const output = SVG().group();
        output.circle(this.radius * 2)
            .center(this.center.x, this.center.y)
            .fill("none")
            .stroke({ color: style?.lineColor ?? "#000000", width: style?.lineWidth ?? 1 });
        return output;
    }

    public transformed(transform: Transform2D): Circle2D {
        assertRigidTransform(transform);
        return new Circle2D(transform.applyToPoint(this.center), this.radius);
    }
}

export class Arc2D extends Shape2D {
    center: Point2D;
    radius: number;
    startAngleD: number;
    endAngleD: number;
    sweepDirection: 1 | -1;
    isFullCircle: boolean;

    constructor(
        center: Point2D,
        radius: number,
        startAngleD: number,
        endAngleD: number,
        sweepDirection: 1 | -1 = 1,
        isFullCircle = false
    ) {
        super();
        this.center = center;
        this.radius = Math.abs(radius);
        this.startAngleD = startAngleD;
        this.endAngleD = endAngleD;
        this.sweepDirection = sweepDirection;
        const angleDifference = endAngleD - startAngleD;
        this.isFullCircle = isFullCircle || (angleDifference !== 0 && angleDifference % 360 === 0);
    }

    public static fromArcTypeR2D(arc: ArcTypeR2D): Arc2D {
        const center = Point2D.fromPoint2D(arc.center);
        const radius = arc.radius;
        const startAngleD = arc.startAngleR * (180 / Math.PI);
        const endAngleD = arc.endAngleR * (180 / Math.PI);
        return new Arc2D(center, radius, startAngleD, endAngleD, arc.sweepDirection);
    }

    public getBoundingBox(): BoundingBox2D {
        return GeometryUtils.calculateArcBoundingBox(
            this.center,
            this.radius,
            this.startAngleD * (Math.PI / 180),
            this.endAngleD * (Math.PI / 180),
            this.sweepDirection,
            this.isFullCircle
        );
    }

    public getSVGPathData(): string {
        const startAngleR = this.startAngleD * (Math.PI / 180);
        const endAngleR = this.endAngleD * (Math.PI / 180);
        const startX = this.center.x + this.radius * Math.cos(startAngleR);
        const startY = this.center.y + this.radius * Math.sin(startAngleR);
        const endX = this.center.x + this.radius * Math.cos(endAngleR);
        const endY = this.center.y + this.radius * Math.sin(endAngleR);
        const rawSweepD = (this.endAngleD - this.startAngleD) * this.sweepDirection;
        const sweepD = this.isFullCircle ? 360 : ((rawSweepD % 360) + 360) % 360;
        const largeArcFlag = sweepD > 180 ? "1" : "0";
        const sweepFlag = this.sweepDirection === 1 ? "1" : "0";

        if (this.isFullCircle) {
            const middleX = this.center.x - this.radius * Math.cos(startAngleR);
            const middleY = this.center.y - this.radius * Math.sin(startAngleR);
            return `M ${startX} ${startY} A ${this.radius} ${this.radius} 0 0 ${sweepFlag} ${middleX} ${middleY} A ${this.radius} ${this.radius} 0 0 ${sweepFlag} ${startX} ${startY}`;
        }

        return `M ${startX} ${startY} A ${this.radius} ${this.radius} 0 ${largeArcFlag} ${sweepFlag} ${endX} ${endY}`;
    }

    public createSvgOutput(style?: ShapeOutputStyle): G {
        const output = SVG().group();
        const path = output.path(this.getSVGPathData())
            .fill("none")
            .stroke({ color: style?.lineColor ?? "#000000", width: style?.lineWidth ?? 1 });
        if (style?.dashStyle) path.attr("stroke-dasharray", style.dashStyle);
        return output;
    }

    public transformed(transform: Transform2D): Arc2D {
        assertRigidTransform(transform);
        const startAngleR = this.startAngleD * Math.PI / 180;
        const endAngleR = this.endAngleD * Math.PI / 180;
        const startPoint = transform.applyToPoint(new Point2D(
            this.center.x + this.radius * Math.cos(startAngleR),
            this.center.y + this.radius * Math.sin(startAngleR)
        ));
        const endPoint = transform.applyToPoint(new Point2D(
            this.center.x + this.radius * Math.cos(endAngleR),
            this.center.y + this.radius * Math.sin(endAngleR)
        ));
        const center = transform.applyToPoint(this.center);
        // Reflection reverses orientation, so reverse the sweep to preserve the transformed arc.
        const sweepDirection = (this.sweepDirection * Math.sign(transform.determinant)) as 1 | -1;
        return new Arc2D(
            center,
            this.radius,
            Math.atan2(startPoint.y - center.y, startPoint.x - center.x) * 180 / Math.PI,
            Math.atan2(endPoint.y - center.y, endPoint.x - center.x) * 180 / Math.PI,
            sweepDirection,
            this.isFullCircle
        );
    }
}

export function getArcEndpoints(arc: Arc2D): { start: Point2D; end: Point2D } {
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

export class Text2D extends Shape2D {
    position: Point2D;
    text: string;
    rotationD: number;
    mirrored: boolean;
    rotationPivot?: Point2D;

    constructor(position: Point2D, text: string, rotationD = 0, mirrored = false, rotationPivot?: Point2D) {
        super();
        this.position = position;
        this.text = text;
        this.rotationD = rotationD;
        this.mirrored = mirrored;
        this.rotationPivot = rotationPivot;
    }

    public getBoundingBox(fontSizeMm = 4): BoundingBox2D {
        const width = this.text.length * fontSizeMm * 0.6;
        const height = fontSizeMm;
        const radians = this.rotationD * Math.PI / 180;
        const corners = [
            new Point2D(0, 0),
            new Point2D(width, 0),
            new Point2D(width, height),
            new Point2D(0, height)
        ].map(point => new Point2D(
            this.position.x + point.x * Math.cos(radians) - point.y * Math.sin(radians),
            this.position.y + point.x * Math.sin(radians) + point.y * Math.cos(radians)
        ));
        return new BoundingBox2D(
            new Point2D(Math.min(...corners.map(point => point.x)), Math.min(...corners.map(point => point.y))),
            new Point2D(Math.max(...corners.map(point => point.x)), Math.max(...corners.map(point => point.y)))
        );
    }

    public createSvgOutput(style?: ShapeOutputStyle): G {
        const output = SVG().group();
        const text = output.text(this.text).move(this.position.x, this.position.y).fill(style?.lineColor ?? "#000000");
        if (style?.fontFamily || style?.fontSize !== undefined) {
            text.attr({
                "font-family": style.fontFamily,
                "font-size": style.fontSize
            });
        }
        if (this.rotationD !== 0 || this.mirrored) {
            const mirrorX = this.mirrored ? -1 : 1;
            text.attr("transform", `translate(${this.position.x} ${this.position.y}) rotate(${this.rotationD}) scale(${mirrorX} 1) translate(${-this.position.x} ${-this.position.y})`);
        }
        return output;
    }

    public transformed(transform: Transform2D): Text2D {
        assertRigidTransform(transform);
        const sourceAngleR = this.rotationD * Math.PI / 180 + (this.mirrored ? Math.PI : 0);
        const baseline = transform.applyToVector(new Point2D(Math.cos(sourceAngleR), Math.sin(sourceAngleR)));
        const mirrored = this.mirrored !== (transform.determinant < 0);
        const angleR = Math.atan2(baseline.y, baseline.x) - (mirrored ? Math.PI : 0);
        return new Text2D(
            transform.applyToPoint(this.position),
            this.text,
            angleR * 180 / Math.PI,
            mirrored,
            this.rotationPivot ? transform.applyToPoint(this.rotationPivot) : undefined
        );
    }
}

/**
 * Represents a reference point in 2D space with an optional label.
 */
export class ReferencePoint2D extends Shape2D {
    static standardStyle: ReferencePointStandardStyle = {
        strokeColor: "#27332f",
        labelColor: "#172321",
        strokeWidth: 1
    };

    point: Point2D;
    label: string | null = null;
    constructionShapes: Shape2D[] = [];
    pointRadius: number = 4;
    private labelColor?: string;
    private markerStrokeWidth?: number;

    constructor(point: Point2D, label: string | null = null) {
        super();
        this.point = point;
        this.label = label;
        this.pointRadius = 4;
    }

    public applyElementLabelStyle(
        sizeMm: number,
        color: string,
        markerDiameterRatio = 1.5,
        markerStrokeWidth?: number
    ): void {
        if (Number.isFinite(sizeMm) && sizeMm > 0 && Number.isFinite(markerDiameterRatio) && markerDiameterRatio > 0) {
            this.pointRadius = sizeMm * markerDiameterRatio / 2;
        }
        this.labelColor = color;
        this.markerStrokeWidth = markerStrokeWidth;
    }

    public static setStandardStyle(style: Partial<ReferencePointStandardStyle>): void {
        this.standardStyle = { ...this.standardStyle, ...style };
    }

    public addConstructionShape(shape: Shape2D): void {
        this.constructionShapes.push(shape);
    }

    public getBoundingBox(): BoundingBox2D {
        return new BoundingBox2D(
            new Point2D(this.point.x - this.pointRadius, this.point.y - this.pointRadius),
            new Point2D(this.point.x + this.pointRadius, this.point.y + this.pointRadius)
        );
    }

    public createSvgOutput(
        style?: ShapeOutputStyle,
        labelOffset = new Point2D(),
        labelOverride?: string,
        showLabel = true
    ): G {
        const output = SVG().group();
        const standardStyle = ReferencePoint2D.standardStyle;
        const useLabelOffset = appConfig.features.draggableReferencePointLabels;
        const offsetX = useLabelOffset ? labelOffset.x : 0;
        const offsetY = useLabelOffset ? labelOffset.y : 0;
        const lineColor = this.labelColor ?? standardStyle.strokeColor;
        output.circle(this.pointRadius * 2)
            .center(this.point.x, this.point.y)
            .fill("none")
            .stroke({ color: lineColor, width: this.markerStrokeWidth ?? standardStyle.strokeWidth })
            .attr("data-design-element-selection-target", "true");
        if (showLabel) {
            const label = output.text(labelOverride ?? this.label ?? "")
                .addClass("reference-point-label")
                .attr("data-design-element-selection-target", "true")
                .move(
                    this.point.x + this.pointRadius + 2 + offsetX,
                    this.point.y - this.pointRadius - 2 + offsetY
                );
            if (useLabelOffset) {
                label.attr("data-reference-point-label", "true");
            }
        }
        for (const shape of this.constructionShapes) {
            output.add(shape.createSvgOutput(style).attr("pointer-events", "none"));
        }
        return output;
    }

    public addLabelLeaderLine(output: G, lineWidth = 0.6): void {
        if (!appConfig.features.draggableReferencePointLabels) return;

        try {
            const label = output.findOne("[data-reference-point-label]");
            if (!label) return;
            // @ts-expect-error SVG.js provides bbox() on matched SVG elements, but types findOne() as Dom.
            const labelBounds = label.bbox();
            const labelX = Math.max(labelBounds.x, Math.min(this.point.x, labelBounds.x + labelBounds.width));
            const labelY = Math.max(labelBounds.y, Math.min(this.point.y, labelBounds.y + labelBounds.height));
            const deltaX = labelX - this.point.x;
            const deltaY = labelY - this.point.y;
            const distance = Math.hypot(deltaX, deltaY);
            if (distance <= this.pointRadius + 4) return;

            const startRatio = this.pointRadius / distance;
            const labelOverlap = 0.75;
            output.line(
                this.point.x + deltaX * startRatio,
                this.point.y + deltaY * startRatio,
                labelX + deltaX / distance * labelOverlap,
                labelY + deltaY / distance * labelOverlap
            ).addClass("reference-point-leader")
                .stroke({ color: this.labelColor ?? ReferencePoint2D.standardStyle.strokeColor, width: lineWidth })
                .attr("pointer-events", "none");
            label.front();
        } catch {
            // SVG text bounds are unavailable in non-browser rendering environments.
        }
    }

    public transformed(transform: Transform2D): ReferencePoint2D {
        assertRigidTransform(transform);
        const point = new ReferencePoint2D(transform.applyToPoint(this.point), this.label);
        point.pointRadius = this.pointRadius;
        point.labelColor = this.labelColor;
        point.constructionShapes = this.constructionShapes.map(shape => shape.transformed(transform));
        return point;
    }
}

export function isPrintedMarkerPointShape(shape: Shape2D | undefined): shape is ShapeGroup2D {
    return shape instanceof ShapeGroup2D &&
        shape.shapes.get("Horizontal") instanceof Line2D &&
        (shape.shapes.get("Vertical") instanceof Line2D || shape.shapes.get("ArrowUpper") instanceof Line2D) &&
        shape.shapes.get("Label") instanceof Text2D;
}

function assertRigidTransform(transform: Transform2D): void {
    if (!transform.isRigid()) {
        throw new Error("Only translations, rotations, and reflections are supported for shapes.");
    }
}