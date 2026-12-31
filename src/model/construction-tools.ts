import { Point2D, Transform2D } from "./geometry";
import {
    DrawingTool,
    DrawingToolLocalError,
    DrawingToolParameter,
    ToolInputParameterType,
    DrawnDesignElement
} from "./model";
import { Arc2D, Line2D, Polyline2D, ReferencePoint2D, Shape2D } from "./shapes";

const constructionTypes = ["Slot", "Tab", "English Point", "V Notch"] as const;
type ConstructionType = typeof constructionTypes[number];

type RoundedCorner = {
    before: Point2D;
    after: Point2D;
    center: Point2D;
    radius: number;
    startAngle: number;
    endAngle: number;
    sweepDirection: 1 | -1;
};

function distance(left: Point2D, right: Point2D): number {
    return Math.hypot(right.x - left.x, right.y - left.y);
}

function interpolate(point: Point2D, direction: Point2D, amount: number): Point2D {
    return new Point2D(point.x + direction.x * amount, point.y + direction.y * amount);
}

function createConstructionPolyline(
    points: Point2D[],
    closed: boolean,
    cornerRadius: number
): Polyline2D {
    const corners: (RoundedCorner | undefined)[] = points.map(() => undefined);
    const factors = points.map(() => 0);
    const turns = points.map(() => 0);

    for (let index = 0; index < points.length; index++) {
        if (!closed && (index === 0 || index === points.length - 1)) continue;
        const previous = points[(index - 1 + points.length) % points.length];
        const current = points[index];
        const next = points[(index + 1) % points.length];
        const incomingLength = distance(previous, current);
        const outgoingLength = distance(current, next);
        const incoming = new Point2D(
            (current.x - previous.x) / incomingLength,
            (current.y - previous.y) / incomingLength
        );
        const outgoing = new Point2D(
            (next.x - current.x) / outgoingLength,
            (next.y - current.y) / outgoingLength
        );
        const cross = incoming.x * outgoing.y - incoming.y * outgoing.x;
        const dot = incoming.x * outgoing.x + incoming.y * outgoing.y;
        const turn = Math.atan2(cross, dot);
        turns[index] = turn;
        factors[index] = Math.tan(Math.abs(turn) / 2);
    }

    let radius = cornerRadius;
    for (let index = 0; index < points.length; index++) {
        const nextIndex = (index + 1) % points.length;
        if (!closed && nextIndex === points.length - 1) break;
        const factorSum = factors[index] + factors[nextIndex];
        if (factorSum > 0) {
            radius = Math.min(radius, distance(points[index], points[nextIndex]) / factorSum);
        }
    }

    for (let index = 0; index < points.length; index++) {
        if (factors[index] === 0 || radius === 0) continue;
        const previous = points[(index - 1 + points.length) % points.length];
        const current = points[index];
        const next = points[(index + 1) % points.length];
        const incomingLength = distance(previous, current);
        const outgoingLength = distance(current, next);
        const incoming = new Point2D(
            (current.x - previous.x) / incomingLength,
            (current.y - previous.y) / incomingLength
        );
        const outgoing = new Point2D(
            (next.x - current.x) / outgoingLength,
            (next.y - current.y) / outgoingLength
        );
        const tangentDistance = radius * factors[index];
        const before = interpolate(current, incoming, -tangentDistance);
        const after = interpolate(current, outgoing, tangentDistance);
        const sweepDirection = Math.sign(turns[index]) as 1 | -1;
        const normal = new Point2D(-incoming.y * sweepDirection, incoming.x * sweepDirection);
        const center = interpolate(before, normal, radius);
        corners[index] = {
            before,
            after,
            center,
            radius,
            startAngle: Math.atan2(before.y - center.y, before.x - center.x) * 180 / Math.PI,
            endAngle: Math.atan2(after.y - center.y, after.x - center.x) * 180 / Math.PI,
            sweepDirection
        };
    }

    const segments: (Line2D | Arc2D)[] = [];
    const appendLine = (start: Point2D, end: Point2D) => {
        if (distance(start, end) > 1e-10) segments.push(new Line2D(start, end));
    };
    const appendCorner = (corner: RoundedCorner | undefined) => {
        if (!corner) return;
        segments.push(new Arc2D(
            corner.center,
            corner.radius,
            corner.startAngle,
            corner.endAngle,
            corner.sweepDirection
        ));
    };

    if (closed) {
        const first = corners[0]?.after ?? points[0];
        let cursor = first;
        for (let step = 1; step <= points.length; step++) {
            const index = step % points.length;
            const corner = corners[index];
            const before = corner?.before ?? points[index];
            appendLine(cursor, before);
            appendCorner(corner);
            cursor = corner?.after ?? points[index];
        }
        return new Polyline2D(first, first, segments);
    }

    const start = points[0];
    let cursor = start;
    for (let index = 1; index < points.length - 1; index++) {
        const corner = corners[index];
        const before = corner?.before ?? points[index];
        appendLine(cursor, before);
        appendCorner(corner);
        cursor = corner?.after ?? points[index];
    }
    const end = points[points.length - 1];
    appendLine(cursor, end);
    return new Polyline2D(start, end, segments);
}

export class ToolStandardConstructionShape extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.name = "Standard Construction Shape";
        this.description = "Creates a slot, tab, English Point, or V Notch as a polyline.";
        this.icon = "icon-standard-construction-shape";
        this.category = "Paths";
        this.addReferencePointParameter("At", "At");
        for (const [id, name, defaultValue, description] of [
            ["Width", "Width", 10, "Overall width of the shape"],
            ["Height", "Height", 20, "Overall height for Slot and Tab; apex height for V Notch; ignored for English Point"],
            ["CornerRadius", "Corner Radius", 0, "Corner rounding for Slot, Tab, and V Notch; ignored for English Point"],
            ["Rotation", "Rotation", 0, "Rotation in degrees, following the app's rotation convention"]
        ] as const) {
            this.addDrawingToolParameter(new DrawingToolParameter({
                id,
                name,
                inputType: ToolInputParameterType.NUMBER,
                required: true,
                defaultValue,
                description
            }));
        }
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Type",
            name: "Type",
            inputType: ToolInputParameterType.SELECT,
            required: true,
            defaultValue: "Slot",
            options: [...constructionTypes],
            acceptsExpression: false,
            description: "Construction outline to create"
        }));
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        const at = this.resolveInputParameterValue(inputParameters.At, "At", designElement.id);
        const width = this.resolveInputParameterValue(inputParameters.Width, "Width", designElement.id);
        const height = this.resolveInputParameterValue(inputParameters.Height, "Height", designElement.id);
        const cornerRadius = this.resolveInputParameterValue(
            inputParameters.CornerRadius,
            "CornerRadius",
            designElement.id
        );
        const rotation = this.resolveInputParameterValue(inputParameters.Rotation, "Rotation", designElement.id);
        const type = this.resolveInputParameterValue(inputParameters.Type, "Type", designElement.id) as ConstructionType;

        if (!(at instanceof ReferencePoint2D)) {
            throw new DrawingToolLocalError("A reference point is required.");
        }
        if (!constructionTypes.includes(type)) {
            throw new DrawingToolLocalError(`Type must be one of: ${constructionTypes.join(", ")}.`);
        }
        if (![at.point.x, at.point.y, width, rotation].every(Number.isFinite) || width <= 0 ||
            (type !== "English Point" &&
                (!Number.isFinite(height) || !Number.isFinite(cornerRadius) || height <= 0 || cornerRadius < 0))) {
            throw new DrawingToolLocalError(
                "The reference point and rotation must be finite; width must be positive, and Slot/Tab/V Notch require a positive height and non-negative corner radius."
            );
        }

        const halfWidth = width / 2;
        let localShape: Polyline2D;
        switch (type) {
            case "Slot": {
                const halfHeight = height / 2;
                const radius = Math.min(cornerRadius, Math.min(halfWidth, halfHeight));
                localShape = createConstructionPolyline([
                    new Point2D(-halfWidth, -halfHeight),
                    new Point2D(halfWidth, -halfHeight),
                    new Point2D(halfWidth, halfHeight),
                    new Point2D(-halfWidth, halfHeight)
                ], true, radius);
                break;
            }
            case "Tab": {
                const radius = Math.min(cornerRadius, Math.min(halfWidth, height / 2));
                localShape = createConstructionPolyline([
                    new Point2D(-halfWidth, 0),
                    new Point2D(-halfWidth, -height),
                    new Point2D(halfWidth, -height),
                    new Point2D(halfWidth, 0)
                ], false, radius);
                break;
            }
            case "English Point": {
                const left = new Point2D(-halfWidth, 0);
                const right = new Point2D(halfWidth, 0);
                localShape = new Polyline2D(left, right, [
                    new Arc2D(right, width, 180, 240),
                    new Arc2D(left, width, -60, 0)
                ]);
                break;
            }
            case "V Notch": {
                localShape = createConstructionPolyline([
                    new Point2D(-halfWidth, 0),
                    new Point2D(0, -height),
                    new Point2D(halfWidth, 0)
                ], false, cornerRadius);
                break;
            }
        }

        const transform = Transform2D.rotationAround(new Point2D(0, 0), rotation)
            .then(Transform2D.translation(at.point.x, at.point.y));
        const output = localShape.transformed(transform);
        designElement.setReferencePoint(Point2D.fromPoint2D(at.point));
        designElement.setOutputShape(output);
        return output;
    }
}
