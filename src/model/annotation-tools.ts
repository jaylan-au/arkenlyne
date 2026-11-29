import { DrawingTool, DrawingToolParameter, ToolInputParameterType, DrawnDesignElement, type SerializedToolInput } from "./model";
import type { DesignElement } from "./design-element";
import type { DesignServicesContainer } from "./design-services";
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
        this.description = "Creates a marker with a rotated label at an offset from a reference point.";
        this.icon = "icon-printed-marker-point";
        this.category = "Markers";
        this.addReferencePointParameter("At", "Reference Point");
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "MarkerSize",
            name: "Marker Size (mm)",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 5,
            description: "Size of the marker in millimeters"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "MarkerType",
            name: "Marker Type",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "0: cross, 1: arrow, 2: opposing arrows, 3: arrow to line"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "MarkerAngle",
            name: "Marker Angle (degrees)",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Rotation of the marker around its reference point in degrees"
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

    public deserializeInputParameters(
        inputs: SerializedToolInput[],
        elementsById: Map<string, DesignElement>,
        designServices: DesignServicesContainer
    ) {
        const restored = super.deserializeInputParameters(inputs, elementsById, designServices);
        for (const parameter of this.toolParameters.filter(p => p.id === "MarkerType" || p.id === "MarkerAngle")) {
            if (!restored.some(input => input.id === parameter.id)) {
                restored.push({ id: parameter.id, inputType: parameter.inputType, value: parameter.defaultValue });
            }
        }
        return restored;
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        const referencePoint = this.resolveInputParameterValue(inputParameters.At, "At", designElement.id);
        const markerSize = this.resolveInputParameterValue(inputParameters.MarkerSize, "MarkerSize", designElement.id);
        const markerType = this.resolveInputParameterValue(inputParameters.MarkerType === undefined ? 0 : inputParameters.MarkerType, "MarkerType", designElement.id);
        const markerAngle = this.resolveInputParameterValue(inputParameters.MarkerAngle === undefined ? 0 : inputParameters.MarkerAngle, "MarkerAngle", designElement.id);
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
        if (!Number.isInteger(markerType) || markerType < 0 || markerType > 3 || !Number.isFinite(markerAngle)) {
            throw new Error("Marker type must be an integer from 0 to 3 and marker angle must be finite.");
        }

        const center = new Point2D(referencePoint.point.x + offsetX, referencePoint.point.y + offsetY);
        const halfSize = markerSize / 2;
        const labelPosition = new Point2D(center.x + halfSize + 2, center.y - halfSize - 2);
        const rotation = Transform2D.rotationAround(center, markerAngle);
        const line = (x1: number, y1: number, x2: number, y2: number) => new Line2D(
            rotation.applyToPoint(new Point2D(center.x + x1, center.y + y1)),
            rotation.applyToPoint(new Point2D(center.x + x2, center.y + y2))
        );
        const shapes = new Map<string, Shape2D>();
        if (markerType === 0) {
            shapes.set("Horizontal", line(-halfSize, 0, halfSize, 0));
            shapes.set("Vertical", line(0, -halfSize, 0, halfSize));
        } else {
            const arrowSize = markerSize / 4;
            shapes.set("Horizontal", line(markerType === 2 ? -halfSize : -markerSize, 0, markerType === 2 ? halfSize : 0, 0));
            shapes.set("ArrowUpper", line(-arrowSize, -arrowSize, 0, 0));
            shapes.set("ArrowLower", line(-arrowSize, arrowSize, 0, 0));
            if (markerType === 2) {
                shapes.set("OpposingArrowUpper", line(arrowSize, -arrowSize, 0, 0));
                shapes.set("OpposingArrowLower", line(arrowSize, arrowSize, 0, 0));
            } else if (markerType === 3) {
                shapes.set("Vertical", line(0, -halfSize, 0, halfSize));
            }
        }
        shapes.set("Label", new Text2D(labelPosition, label, labelAngle, false, center));
        const output = new ShapeGroup2D(shapes);

        designElement.setReferencePoint(center);
        designElement.setOutputShape(output);
        return output;
    }
}
