import { DrawingTool, DrawingToolParameter, DrawingToolLocalError, DrawnDesignElement, ToolInputParameterType } from "./model";
import { Point2D, GeometryUtils } from "./geometry";
import { Arc2D, Circle2D, DesignNote2D, Line2D, ReferencePoint2D, Shape2D, Text2D } from "./shapes";

const LABEL_FONT_SIZE_MM = 4;
const DIMENSION_OFFSET_MM = 4;
const ARROW_LENGTH_MM = 2.5;

function addArrowHead(shapes: Map<string, Shape2D>, name: string, tip: Point2D, inward: Point2D): void {
    const length = ARROW_LENGTH_MM;
    const halfWidth = length * 0.45;
    const base = new Point2D(tip.x + inward.x * length, tip.y + inward.y * length);
    const perpendicular = new Point2D(-inward.y * halfWidth, inward.x * halfWidth);
    shapes.set(`${name}A`, new Line2D(tip, new Point2D(base.x + perpendicular.x, base.y + perpendicular.y)));
    shapes.set(`${name}B`, new Line2D(tip, new Point2D(base.x - perpendicular.x, base.y - perpendicular.y)));
}

function addLineArrow(
    shapes: Map<string, Shape2D>,
    name: string,
    start: Point2D,
    end: Point2D
): void {
    const distance = Math.hypot(end.x - start.x, end.y - start.y);
    if (!Number.isFinite(distance) || distance <= 0) {
        throw new DrawingToolLocalError("A dimension requires distinct finite points.");
    }
    const direction = new Point2D((end.x - start.x) / distance, (end.y - start.y) / distance);
    shapes.set(name, new Line2D(start, end));
    addArrowHead(shapes, `${name}StartArrow`, start, direction);
    addArrowHead(shapes, `${name}EndArrow`, end, new Point2D(-direction.x, -direction.y));
}

abstract class DesignNoteTool extends DrawingTool {
    protected addTextParameter(): void {
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Text",
            name: "Text",
            inputType: ToolInputParameterType.STRING,
            required: false,
            defaultValue: "",
            acceptsExpression: false,
            description: "Optional label override. Leave empty to show the measured value."
        }));
    }

    protected resolveText(designElement: DrawnDesignElement, inputParameters: Record<string, any>): string {
        const text = this.resolveInputParameterValue(inputParameters.Text ?? "", "Text", designElement.id);
        if (typeof text !== "string") throw new DrawingToolLocalError("Note text must be a string.");
        return text;
    }

    protected labelOffset(designElement: DrawnDesignElement): Point2D {
        const offset = designElement.designNoteLabelOffset;
        return new Point2D(
            Number.isFinite(offset?.x) ? offset.x : 0,
            Number.isFinite(offset?.y) ? offset.y : 0
        );
    }

    protected finish(designElement: DrawnDesignElement, shapes: Map<string, Shape2D>, referencePoint: Point2D): DesignNote2D {
        const note = new DesignNote2D(shapes);
        designElement.setReferencePoint(referencePoint);
        return note;
    }

    protected addLabel(shapes: Map<string, Shape2D>, text: string, position: Point2D): void {
        shapes.set("Label", new Text2D(position, text));
    }
}

export class ToolLinearDimension extends DesignNoteTool {
    constructor(id: string) {
        super(id);
        this.name = "Linear Dimension";
        this.description = "Adds an editable length dimension between two reference points.";
        this.icon = "icon-linear-dimension";
        this.category = "Design Notes";
        this.addReferencePointParameter("Start", "Start Point");
        this.addReferencePointParameter("End", "End Point");
        this.addTextParameter();
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        const start = this.resolveInputParameterValue(inputParameters.Start, "Start", designElement.id);
        const end = this.resolveInputParameterValue(inputParameters.End, "End", designElement.id);
        if (!(start instanceof ReferencePoint2D) || !(end instanceof ReferencePoint2D)) {
            throw new DrawingToolLocalError("Two reference points are required for a linear dimension.");
        }
        const startPoint = Point2D.fromPoint2D(start.point);
        const endPoint = Point2D.fromPoint2D(end.point);
        const distance = Math.hypot(endPoint.x - startPoint.x, endPoint.y - startPoint.y);
        if (!Number.isFinite(distance) || distance <= 0) {
            throw new DrawingToolLocalError("A linear dimension requires distinct finite points.");
        }
        const midpoint = new Point2D((startPoint.x + endPoint.x) / 2, (startPoint.y + endPoint.y) / 2);
        const normal = new Point2D(
            -(endPoint.y - startPoint.y) / distance,
            (endPoint.x - startPoint.x) / distance
        );
        const text = this.resolveText(designElement, inputParameters) || `${distance.toFixed(1)} mm`;
        const offset = this.labelOffset(designElement);
        const labelPosition = new Point2D(
            midpoint.x - text.length * LABEL_FONT_SIZE_MM * 0.3 +
                normal.x * DIMENSION_OFFSET_MM + offset.x,
            midpoint.y - LABEL_FONT_SIZE_MM / 2 + normal.y * DIMENSION_OFFSET_MM + offset.y
        );
        const shapes = new Map<string, Shape2D>();
        addLineArrow(shapes, "DimensionLine", startPoint, endPoint);
        this.addLabel(shapes, text, labelPosition);
        return this.finish(designElement, shapes, midpoint);
    }
}

export class ToolAngularDimension extends DesignNoteTool {
    constructor(id: string) {
        super(id);
        this.name = "Angular Dimension";
        this.description = "Adds an editable angle dimension from three reference points.";
        this.icon = "icon-angular-dimension";
        this.category = "Design Notes";
        this.addReferencePointParameter("Start", "First Point");
        this.addReferencePointParameter("Vertex", "Corner Point");
        this.addReferencePointParameter("End", "Second Point");
        this.addTextParameter();
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        const start = this.resolveInputParameterValue(inputParameters.Start, "Start", designElement.id);
        const vertex = this.resolveInputParameterValue(inputParameters.Vertex, "Vertex", designElement.id);
        const end = this.resolveInputParameterValue(inputParameters.End, "End", designElement.id);
        if (!(start instanceof ReferencePoint2D) || !(vertex instanceof ReferencePoint2D) ||
            !(end instanceof ReferencePoint2D)) {
            throw new DrawingToolLocalError("Three reference points are required for an angular dimension.");
        }
        const startAngle = Math.atan2(start.point.y - vertex.point.y, start.point.x - vertex.point.x) * 180 / Math.PI;
        const endAngle = Math.atan2(end.point.y - vertex.point.y, end.point.x - vertex.point.x) * 180 / Math.PI;
        const startRadius = Math.hypot(start.point.x - vertex.point.x, start.point.y - vertex.point.y);
        const endRadius = Math.hypot(end.point.x - vertex.point.x, end.point.y - vertex.point.y);
        if (![startAngle, endAngle, startRadius, endRadius].every(Number.isFinite) || startRadius === 0 || endRadius === 0) {
            throw new DrawingToolLocalError("An angular dimension requires distinct finite points.");
        }
        const signedSweep = ((endAngle - startAngle + 540) % 360) - 180;
        const sweepDirection = signedSweep < 0 ? -1 : 1;
        const sweep = Math.abs(signedSweep);
        const radius = Math.max(10, Math.min(startRadius, endRadius) * 0.35);
        const arc = new Arc2D(vertex.point, radius, startAngle, endAngle, sweepDirection);
        const startTip = new Point2D(
            vertex.point.x + radius * Math.cos(startAngle * Math.PI / 180),
            vertex.point.y + radius * Math.sin(startAngle * Math.PI / 180)
        );
        const endTip = new Point2D(
            vertex.point.x + radius * Math.cos(endAngle * Math.PI / 180),
            vertex.point.y + radius * Math.sin(endAngle * Math.PI / 180)
        );
        const startTangent = new Point2D(
            -Math.sin(startAngle * Math.PI / 180) * sweepDirection,
            Math.cos(startAngle * Math.PI / 180) * sweepDirection
        );
        const endTangent = new Point2D(
            Math.sin(endAngle * Math.PI / 180) * sweepDirection,
            -Math.cos(endAngle * Math.PI / 180) * sweepDirection
        );
        const midpointAngle = (startAngle + signedSweep / 2) * Math.PI / 180;
        const midpoint = new Point2D(
            vertex.point.x + radius * Math.cos(midpointAngle),
            vertex.point.y + radius * Math.sin(midpointAngle)
        );
        const label = this.resolveText(designElement, inputParameters) || `${sweep.toFixed(1)}°`;
        const offset = this.labelOffset(designElement);
        const labelRadius = radius + DIMENSION_OFFSET_MM;
        const labelPosition = new Point2D(
            vertex.point.x + labelRadius * Math.cos(midpointAngle) -
                label.length * LABEL_FONT_SIZE_MM * 0.3 + offset.x,
            vertex.point.y + labelRadius * Math.sin(midpointAngle) -
                LABEL_FONT_SIZE_MM / 2 + offset.y
        );
        const shapes = new Map<string, Shape2D>();
        shapes.set("DimensionArc", arc);
        addArrowHead(shapes, "StartArrow", startTip, startTangent);
        addArrowHead(shapes, "EndArrow", endTip, endTangent);
        this.addLabel(shapes, label, labelPosition);
        return this.finish(designElement, shapes, Point2D.fromPoint2D(vertex.point));
    }
}

export class ToolRadialDimension extends DesignNoteTool {
    constructor(id: string) {
        super(id);
        this.name = "Radial Dimension";
        this.description = "Adds an editable radius dimension to a circle or arc.";
        this.icon = "icon-radial-dimension";
        this.category = "Design Notes";
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Shape",
            name: "Circle or Arc",
            inputType: ToolInputParameterType.DESIGN_ELEMENT,
            required: true,
            acceptedOutputShapeTypes: ["Circle", "Arc"]
        }));
        this.addTextParameter();
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        const source = inputParameters.Shape;
        const shape = source instanceof DrawnDesignElement ? source.outputShape : undefined;
        if (!(shape instanceof Circle2D) && !(shape instanceof Arc2D)) {
            throw new DrawingToolLocalError("Select a circle or arc for a radial dimension.");
        }
        if (!Number.isFinite(shape.radius) || shape.radius <= 0) {
            throw new DrawingToolLocalError("A radial dimension requires a circle or arc with a positive radius.");
        }
        const angle = shape instanceof Arc2D && !shape.isFullCircle
            ? (shape.startAngleD + GeometryUtils.normalizeDegrees(
                (shape.endAngleD - shape.startAngleD) * shape.sweepDirection
            ) * shape.sweepDirection / 2) * Math.PI / 180
            : Math.PI / 4;
        const unit = new Point2D(Math.cos(angle), Math.sin(angle));
        const center = Point2D.fromPoint2D(shape.center);
        const edge = new Point2D(center.x + unit.x * shape.radius, center.y + unit.y * shape.radius);
        const labelAnchor = new Point2D(
            center.x + unit.x * shape.radius * 0.55 - unit.y * DIMENSION_OFFSET_MM,
            center.y + unit.y * shape.radius * 0.55 + unit.x * DIMENSION_OFFSET_MM
        );
        const label = this.resolveText(designElement, inputParameters) || `R ${shape.radius.toFixed(1)} mm`;
        const offset = this.labelOffset(designElement);
        const labelPosition = new Point2D(
            labelAnchor.x - label.length * LABEL_FONT_SIZE_MM * 0.3 + offset.x,
            labelAnchor.y - LABEL_FONT_SIZE_MM / 2 + offset.y
        );
        const shapes = new Map<string, Shape2D>();
        shapes.set("RadiusLine", new Line2D(center, edge));
        addArrowHead(shapes, "RadiusArrow", edge, new Point2D(-unit.x, -unit.y));
        this.addLabel(shapes, label, labelPosition);
        return this.finish(designElement, shapes, center);
    }
}

export class ToolPointNote extends DesignNoteTool {
    constructor(id: string) {
        super(id);
        this.name = "Point Note";
        this.description = "Adds editable text with an arrow leader to a reference point.";
        this.icon = "icon-point-note";
        this.category = "Design Notes";
        this.addReferencePointParameter("At", "Arrow Point");
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Text",
            name: "Text",
            inputType: ToolInputParameterType.STRING,
            required: false,
            defaultValue: "",
            acceptsExpression: false,
            description: "Text to display beside the reference point."
        }));
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        const referencePoint = this.resolveInputParameterValue(inputParameters.At, "At", designElement.id);
        if (!(referencePoint instanceof ReferencePoint2D)) {
            throw new DrawingToolLocalError("A reference point is required for a point note.");
        }
        const text = this.resolveText(designElement, inputParameters);
        const offset = this.labelOffset(designElement);
        const point = Point2D.fromPoint2D(referencePoint.point);
        const labelPosition = new Point2D(point.x + 16 + offset.x, point.y - LABEL_FONT_SIZE_MM / 2 + offset.y);
        const lineDistance = Math.hypot(labelPosition.x - point.x, labelPosition.y - point.y);
        if (!Number.isFinite(lineDistance) || lineDistance <= 0) {
            throw new DrawingToolLocalError("The point-note leader must have a finite length.");
        }
        const towardLabel = new Point2D(
            (labelPosition.x - point.x) / lineDistance,
            (labelPosition.y - point.y) / lineDistance
        );
        const shapes = new Map<string, Shape2D>();
        shapes.set("Leader", new Line2D(point, labelPosition));
        addArrowHead(shapes, "Arrow", point, towardLabel);
        this.addLabel(shapes, text, labelPosition);
        return this.finish(designElement, shapes, point);
    }
}
