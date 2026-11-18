import { DrawingTool, DrawingToolParameter, ToolInputParameterType, DrawnDesignElement } from "./model";
import { Shape2D, ReferencePoint2D, Line2D, ShapeGroup2D, Text2D } from "./shapes";
import { Point2D, Transform2D } from "./geometry";

export class ToolTextAtPoint extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.name = "Text at Point";
        this.description = "Creates rotated text at an offset from a reference point.";
        this.icon = "icon-text-at-point";
        this.category = "Markers";
        this.addReferencePointParameter("At", "Reference Point");
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "X",
            name: "X Offset",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Horizontal offset from the reference point"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Y",
            name: "Y Offset",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Vertical offset from the reference point"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Angle",
            name: "Rotation Angle",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Text rotation in degrees around the reference point"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Text",
            name: "Text",
            inputType: ToolInputParameterType.STRING,
            required: true,
            defaultValue: "",
            acceptsExpression: false,
            acceptsParameterTemplates: true,
            description: "Text to display, with optional design parameter substitutions."
        }));
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        const referencePoint = this.resolveInputParameterValue(inputParameters.At, "At", designElement.id);
        const deltaX = this.resolveInputParameterValue(inputParameters.X, "X", designElement.id);
        const deltaY = this.resolveInputParameterValue(inputParameters.Y, "Y", designElement.id);
        const angle = this.resolveInputParameterValue(inputParameters.Angle, "Angle", designElement.id);
        const text = this.resolveInputParameterValue(inputParameters.Text, "Text", designElement.id);
        if (
            !(referencePoint instanceof ReferencePoint2D) ||
            !Number.isFinite(deltaX) || !Number.isFinite(deltaY) || !Number.isFinite(angle) ||
            typeof text !== "string"
        ) {
            throw new Error("A reference point, finite X/Y offsets and angle, and text string are required.");
        }

        const pivot = Point2D.fromPoint2D(referencePoint.point);
        const position = Transform2D.rotationAround(pivot, angle).applyToPoint(
            new Point2D(pivot.x + deltaX, pivot.y + deltaY)
        );
        const output = new Text2D(position, text, angle, false, pivot);
        designElement.setReferencePoint(position);
        designElement.setOutputShape(output);
        return output;
    }
}

export class ToolPrintedMarkerPoint extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.name = "Printed Marker Point";
        this.description = "Creates a cross marker with a rotated label at an offset from a reference point.";
        this.icon = "icon-printed-marker-point";
        this.category = "Markers";
        this.addReferencePointParameter("At", "Reference Point");
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "MarkerSize",
            name: "Marker Size (mm)",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 5,
            description: "Overall width and height of the cross marker in millimeters"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Label",
            name: "Label",
            inputType: ToolInputParameterType.STRING,
            required: true,
            defaultValue: "",
            acceptsExpression: false,
            acceptsParameterTemplates: true,
            description: "Text to print beside the marker, with optional design parameter substitutions."
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "LabelAngle",
            name: "Label Angle (degrees)",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Rotation angle of the label in degrees"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "OffsetX",
            name: "Offset X (mm)",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Horizontal distance from the reference point in millimeters"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "OffsetY",
            name: "Offset Y (mm)",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Vertical distance from the reference point in millimeters"
        }));
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        const referencePoint = this.resolveInputParameterValue(inputParameters.At, "At", designElement.id);
        const markerSize = this.resolveInputParameterValue(inputParameters.MarkerSize, "MarkerSize", designElement.id);
        const labelAngle = this.resolveInputParameterValue(inputParameters.LabelAngle, "LabelAngle", designElement.id);
        const offsetX = this.resolveInputParameterValue(inputParameters.OffsetX, "OffsetX", designElement.id);
        const offsetY = this.resolveInputParameterValue(inputParameters.OffsetY, "OffsetY", designElement.id);
        const label = this.resolveInputParameterValue(inputParameters.Label, "Label", designElement.id);
        if (
            !(referencePoint instanceof ReferencePoint2D) ||
            !Number.isFinite(markerSize) || markerSize <= 0 ||
            !Number.isFinite(labelAngle) || !Number.isFinite(offsetX) || !Number.isFinite(offsetY) ||
            typeof label !== "string"
        ) {
            throw new Error("A reference point, positive marker size, label, finite label angle, and finite offsets are required.");
        }

        const center = new Point2D(referencePoint.point.x + offsetX, referencePoint.point.y + offsetY);
        const halfSize = markerSize / 2;
        const labelPosition = new Point2D(center.x + halfSize + 2, center.y - halfSize - 2);
        const output = new ShapeGroup2D(new Map<string, Shape2D>([
            ["Horizontal", new Line2D(new Point2D(center.x - halfSize, center.y), new Point2D(center.x + halfSize, center.y))],
            ["Vertical", new Line2D(new Point2D(center.x, center.y - halfSize), new Point2D(center.x, center.y + halfSize))],
            ["Label", new Text2D(labelPosition, label, labelAngle, false, center)]
        ]));

        designElement.setReferencePoint(center);
        designElement.setOutputShape(output);
        return output;
    }
}
