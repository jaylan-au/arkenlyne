import { Point2D, BoundingBox2D, GeometryUtils, ArcTypeR2D } from "./geometry";
import { SVG, type G } from "@svgdotjs/svg.js";

export type ShapeOutputStyle = {
    lineColor?: string;
    lineWidth?: number;
    dashStyle?: string;
};

export type ReferencePointStandardStyle = {
    fillColor: string;
    strokeColor: string;
    labelColor: string;
    strokeWidth: number;
};

export abstract class Shape2D {

    public abstract getBoundingBox(): BoundingBox2D;

    public abstract createSvgOutput(style?: ShapeOutputStyle): G;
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
}

export class Arc2D extends Shape2D {
    center: Point2D;
    radius: number;
    startAngleD: number;
    endAngleD: number;

    constructor(center: Point2D, radius: number, startAngleD: number, endAngleD: number) {
        super();
        this.center = center;
        this.radius = Math.abs(radius);
        this.startAngleD = startAngleD;
        this.endAngleD = endAngleD;
    }

    public static fromArcTypeR2D(arc: ArcTypeR2D): Arc2D {
        const center = Point2D.fromPoint2D(arc.center);
        const radius = arc.radius;
        const startAngleD = arc.startAngleR * (180 / Math.PI);
        const endAngleD = arc.endAngleR * (180 / Math.PI);
        return new Arc2D(center, radius, startAngleD, endAngleD);
    }

    public getBoundingBox(): BoundingBox2D {
        // TODO Calculate the actual bounding box for the arc, considering the start and end angles.
        // For now, return the bounding box of the full circle as a placeholder
        return GeometryUtils.calculateArcBoundingBox(
            this.center,
            this.radius,
            this.startAngleD * (Math.PI / 180),
            this.endAngleD * (Math.PI / 180)
        );
    }

    public getSVGPathData(): string {
        const startAngleR = this.startAngleD * (Math.PI / 180);
        const endAngleR = this.endAngleD * (Math.PI / 180);
        const startX = this.center.x + this.radius * Math.cos(startAngleR);
        const startY = this.center.y + this.radius * Math.sin(startAngleR);
        const endX = this.center.x + this.radius * Math.cos(endAngleR);
        const endY = this.center.y + this.radius * Math.sin(endAngleR);
        const rawSweepD = this.endAngleD - this.startAngleD;
        const sweepD = ((rawSweepD % 360) + 360) % 360;
        const isFullCircle = rawSweepD !== 0 && sweepD === 0;
        const largeArcFlag = sweepD > 180 ? "1" : "0";
        const sweepFlag = "1";

        if (isFullCircle) {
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
}

export class Text2D extends Shape2D {
    position: Point2D;
    text: string;

    constructor(position: Point2D, text: string) {
        super();
        this.position = position;
        this.text = text;
    }

    public getBoundingBox(): BoundingBox2D {
        // For simplicity, treat the text as a point for the bounding box
        return new BoundingBox2D(this.position, this.position);
    }

    public createSvgOutput(style?: ShapeOutputStyle): G {
        const output = SVG().group();
        output.text(this.text).move(this.position.x, this.position.y).fill(style?.lineColor ?? "#000000");
        return output;
    }
}

/**
 * Represents a reference point in 2D space with an optional label.
 */
export class ReferencePoint2D extends Shape2D {
    static standardStyle: ReferencePointStandardStyle = {
        fillColor: "#f4f7f6",
        strokeColor: "#27332f",
        labelColor: "#172321",
        strokeWidth: 1
    };

    point: Point2D;
    label: string | null = null;
    constructionShapes: Shape2D[] = [];

    // TODO Consider how to handle the size of the reference point
    pointRadius: number =  4;

    constructor(point: Point2D, label: string | null = null) {
        super();
        this.point = point;
        this.label = label;
        this.pointRadius = 4;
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

    public createSvgOutput(style?: ShapeOutputStyle): G {
        const output = SVG().group();
        const standardStyle = ReferencePoint2D.standardStyle;
        output.circle(this.pointRadius * 2)
            .center(this.point.x, this.point.y)
            .fill(standardStyle.fillColor)
            .stroke({ color: standardStyle.strokeColor, width: standardStyle.strokeWidth });
        output.text(this.label ?? "")
            .move(this.point.x + this.pointRadius + 2, this.point.y - this.pointRadius - 2)
            .fill(standardStyle.labelColor);
        for (const shape of this.constructionShapes) output.add(shape.createSvgOutput(style));
        return output;
    }
}   