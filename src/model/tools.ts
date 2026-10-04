import { DesignElement, DrawingTool, DrawingToolParameter, ToolInputParameterType, DesignInputParameter, DesignServicesContainer, DrawnDesignElement, LineStyleDescriptor, TransformOperationElement } from "./model";
import { Shape2D, ReferencePoint2D, Arc2D, Line2D, Polyline2D, ShapeGroup2D, Text2D } from "./shapes";
import { Point2D, GeometryUtils, Transform2D } from "./geometry";
import { SVG, type G } from "@svgdotjs/svg.js";


/**
 * Represents a drawing tool that creates a point at an absolute position within the design environment.
 */
export class ToolPointAbsolute extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.name = "Point Absolute";
        this.description = "Creates a point at an absolute position.";
        this.icon = "icon-point-absolute";
        this.category = "Point";
        
        //Initialize tool parameters
        this.initializeToolParameters();
    }

    initializeToolParameters() {
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "X",
            name: "X",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "X coordinate of the point",
        }));

        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Y",
            name: "Y",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Y coordinate of the point",
        }));
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        // TODO Check if the design element already has an output shape and update it if possible instead of creating a new one

        // TODO Find a faster way to resolve input parameter values, possibly by caching or pre-processing them 
        // TODO Find a faster way to find the tool parameter by id, possibly by indexing them in a map for quick lookup
        // TODO fix this to account for parameters not being specified (check the rquired tool parameters, and update to default values)

        // TODO fix this so instead of redrawing the shapes every time we just update the shape array on the designElement
        let x = this.resolveInputParameterValue(inputParameters["X"], "X", designElement.id);
        let y = this.resolveInputParameterValue(inputParameters["Y"], "Y", designElement.id);

        if (x === undefined || y === undefined) {
            throw new Error("Required input parameters X and Y must be specified.");
        }
        let returnedShape = new ReferencePoint2D(new Point2D(x, y), designElement.id);

        designElement.setReferencePoint(new Point2D(x, y));
        designElement.setOutputShape(returnedShape);

        return returnedShape;
    }

}

export class ToolPointAtCentroid extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.name = "Point at Centroid";
        this.description = "Creates a reference point at the centroid of selected design-element reference points.";
        this.icon = "icon-point-centroid";
        this.category = "Point";
        this.addDesignElementsParameter("Points", "Design Elements");
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        const elements = this.resolveInputParameterValue(inputParameters.Points, "Points", designElement.id);
        if (!Array.isArray(elements) || elements.length === 0 ||
            !elements.every(element => element instanceof DrawnDesignElement && element.hasReferencePoint())) {
            throw new Error("At least one design element with a finite reference point is required.");
        }

        const centroid = elements.reduce((sum: Point2D, element: DrawnDesignElement) => {
            const referencePoint = element.getReferencePoint();
            return new Point2D(sum.x + referencePoint.x, sum.y + referencePoint.y);
        }, new Point2D(0, 0));
        centroid.x /= elements.length;
        centroid.y /= elements.length;

        const output = new ReferencePoint2D(centroid, designElement.id);
        designElement.setReferencePoint(centroid);
        designElement.setOutputShape(output);
        return output;
    }
}

export class ToolPointDeltaXY extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.name = "Point Delta X/Y";
        this.description = "Creates a point offset by X and Y from a reference point.";
        this.icon = "icon-point-delta-xy";
        this.category = "Point";
        this.initializeParameters();
    }

    private initializeParameters(): void {
        this.addReferencePointParameter("From", "From Point");
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "DeltaX",
            name: "Delta X",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Horizontal offset from the reference point"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "DeltaY",
            name: "Delta Y",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Vertical offset from the reference point"
        }));
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        const from = this.resolveInputParameterValue(inputParameters.From, "From", designElement.id);
        const deltaX = this.resolveInputParameterValue(inputParameters.DeltaX, "DeltaX", designElement.id);
        const deltaY = this.resolveInputParameterValue(inputParameters.DeltaY, "DeltaY", designElement.id);
        if (!from || deltaX === undefined || deltaY === undefined ||
            !Number.isFinite(deltaX) || !Number.isFinite(deltaY)) {
            throw new Error("A reference point and finite X/Y offsets are required.");
        }

        const point = new Point2D(from.point.x + deltaX, from.point.y + deltaY);
        const output = new ReferencePoint2D(point, designElement.id);
        output.addConstructionShape(new Line2D(from.point, point));
        designElement.setReferencePoint(point);
        designElement.setOutputShape(output);
        return output;
    }
}

export class ToolTextAtPoint extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.name = "Text at Point";
        this.description = "Creates rotated text at an offset from a reference point.";
        this.icon = "icon-text-at-point";
        this.category = "Text";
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
            description: "Text to display"
        }));
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        const referencePoint = this.resolveInputParameterValue(inputParameters.At, "At", designElement.id);
        const deltaX = this.resolveInputParameterValue(inputParameters.X, "X", designElement.id);
        const deltaY = this.resolveInputParameterValue(inputParameters.Y, "Y", designElement.id);
        const angle = this.resolveInputParameterValue(inputParameters.Angle, "Angle", designElement.id);
        const text = inputParameters.Text;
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
        this.category = "Point";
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
            description: "Text to print beside the marker"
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
        const label = inputParameters.Label;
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

/**
 * Tool for creating an associative translated copy of selected design elements. (this is a shell - the actual work is done by ToolTranslatedCopy)
 *
 * This tool does not perform the actual translation itself; it delegates the work to ToolTranslatedCopy.
 */
export class ToolTranslateCopy extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.name = "Translate Copy";
        this.description = "Creates an associative translated copy of each selected design element.";
        this.icon = "icon-translate-copy";
        this.category = "Transform";
        this.initializeParameters();
    }

    private initializeParameters(): void {
        this.addDesignElementsParameter("Sources", "Design elements");
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "DeltaX",
            name: "Delta X",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Horizontal translation"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "DeltaY",
            name: "Delta Y",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Vertical translation"
        }));
    }

    public execute(): Shape2D {
        throw new Error("Translate Copy creates one associative design element per source.");
    }
}

/**
 * Tool for creating an associative rotated copy of selected design elements. (this is a shell - the actual work is done by ToolRotatedCopy)
 *
 * This tool does not perform the actual rotation itself; it delegates the work to ToolRotatedCopy.
 */
export class ToolRotateCopy extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.name = "Rotate Copy";
        this.description = "Creates an associative copy rotated around a reference point.";
        this.icon = "icon-rotate-copy";
        this.category = "Transform";
        this.addReferencePointParameter("Center", "Center Point");
        this.addDesignElementsParameter("Sources", "Design elements");
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Angle",
            name: "Angle",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 90,
            description: "Rotation angle in degrees"
        }));
    }

    public execute(): Shape2D {
        throw new Error("Rotate Copy creates one associative design element per source.");
    }
}

/**
 * Tool for creating an associative reflected copy of selected design elements. (this is a shell - the actual work is done by ToolReflectedCopy)
 *
 * This tool does not perform the actual reflection itself; it delegates the work to ToolReflectedCopy.
 */
export class ToolReflectCopy extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.name = "Reflect Copy";
        this.description = "Creates an associative copy reflected over a line through two reference points.";
        this.icon = "icon-reflect-copy";
        this.category = "Transform";
        this.addReferencePointParameter("LinePointA", "Reflection Line Point A");
        this.addReferencePointParameter("LinePointB", "Reflection Line Point B");
        this.addDesignElementsParameter("Sources", "Design elements");
    }

    public execute(): Shape2D {
        throw new Error("Reflect Copy creates one associative design element per source.");
    }
}


export class ToolTranslatedCopy extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.name = "Translated Copy";
        this.description = "Internal tool for associative translated elements.";
        this.icon = "icon-translate-copy";
        this.category = "Internal";
        this.isPaletteVisible = false;
        this.styleSourceParameterId = "Source";
        this.addDesignElementParameter("Source", "Source");
        this.addDesignElementParameter("Operation", "Operation");
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        const source = inputParameters.Source;
        const operation = inputParameters.Operation;
        if (!(source instanceof DrawnDesignElement) || !source.outputShape) {
            throw new Error("A source design element with an output shape is required.");
        }
        if (!source.hasReferencePoint()) throw new Error("The source design element has no reference point.");
        if (!(operation instanceof TransformOperationElement) || !operation.sourceElements.includes(source)) {
            throw new Error("A matching transform operation is required.");
        }
        // The persisted operation kind and its parameters select the shared geometric transform.
        let transform: Transform2D;
        if (operation.operationToolId === "TTRANSLATE") {
            const deltaX = operation.parameters.DeltaX;
            const deltaY = operation.parameters.DeltaY;
            if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY)) {
                throw new Error("Translation values must be finite numbers.");
            }
            transform = Transform2D.translation(deltaX, deltaY);
        } else if (operation.operationToolId === "TROTATE") {
            const center = operation.referenceElements[0]?.getReferencePoint();
            const angle = operation.parameters.Angle;
            if (!center || !Number.isFinite(angle)) throw new Error("A rotation center and finite angle are required.");
            transform = Transform2D.rotationAround(center, angle);
        } else if (operation.operationToolId === "TREFLECT") {
            const [linePointA, linePointB] = operation.referenceElements;
            if (!linePointA?.hasReferencePoint() || !linePointB?.hasReferencePoint()) {
                throw new Error("Two distinct reference points are required to define the reflection line.");
            }
            transform = Transform2D.reflectionAcrossLine(
                linePointA.getReferencePoint(),
                linePointB.getReferencePoint()
            );
        } else {
            throw new Error(`Unsupported transform operation "${operation.operationToolId}".`);
        }

        const outputShape = source.outputShape.transformed(transform);
        designElement.name = `${designElement.id} [${operation.id}, ${source.id}]`;
        if (outputShape instanceof ReferencePoint2D) outputShape.label = designElement.name;
        designElement.designStyle = source.designStyle;
        designElement.localStyle = new LineStyleDescriptor(source.localStyle);
        designElement.setReferencePoint(transform.applyToPoint(source.getReferencePoint()));
        designElement.setOutputShape(outputShape);
        return outputShape;
    }
}

/**
 * Represents a drawing tool that creates a point at a specified angle and distance from a reference point within the design environment.
 */
export class ToolPointAtAngleAndDistance extends DrawingTool {

    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id,init);
        this.name = "Point at Angle and Distance";
        this.description = "Creates a point at a specified angle and distance from a reference point.";
        this.icon = "icon-point-angle-distance";
        this.category = "Point";

        //Initialize tool parameters
        this.initializeParameters();

    }

    initializeParameters() {
        this.addReferencePointParameter("From","From");

        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Angle",
            name: "Angle",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 45,
            description: "Angle from the reference point",
        }));

        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Distance",
            name: "Distance",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 50,
            description: "Distance from the reference point",
        }));
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        // TODO Get the current output shape of the design element if it exists and update it instead of re-creating

        // TODO Find a faster way to resolve input parameter values, possibly by caching or pre-processing them 
        // TODO Find a faster way to find the tool parameter by id, possibly by indexing them in a map for quick lookup
        // TODO fix this to account for parameters not being specified (check the rquired tool parameters, and update to default values)
        let referencePoint: ReferencePoint2D = this.resolveInputParameterValue(inputParameters["From"], "From", designElement.id);
        let angle = this.resolveInputParameterValue(inputParameters["Angle"], "Angle", designElement.id);
        let distance = this.resolveInputParameterValue(inputParameters["Distance"], "Distance", designElement.id);

        if (referencePoint === undefined || angle === undefined || distance === undefined) {
            throw new Error("Required input parameters 'from', 'Angle', and 'Distance' must be specified.");
        }

        let calculatedPoint = GeometryUtils.pointAtAngleDAndDistance(referencePoint.point, angle, distance);
        let returnedShape = new ReferencePoint2D(calculatedPoint, designElement.id);
        returnedShape.addConstructionShape(new Line2D(referencePoint.point, calculatedPoint));

        designElement.setReferencePoint(new Point2D(calculatedPoint.x, calculatedPoint.y));
        designElement.setOutputShape(returnedShape);

        return returnedShape;
    }
}

export class ToolPointTangentToArcEnd extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.name = "Point Tangent to Arc End";
        this.description = "Creates a point from an arc endpoint using its end tangent as the angle baseline.";
        this.icon = "icon-point-tangent-arc-end";
        this.category = "Point";
        this.addDesignElementParameter("Arc", "Arc", "Arc");
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Angle",
            name: "Angle from Tangent",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Angle offset from the tangent direction at the arc end"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Distance",
            name: "Distance",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 10,
            description: "Distance from the arc endpoint"
        }));
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        const arcElement = this.resolveInputParameterValue(inputParameters.Arc, "Arc", designElement.id);
        const angle = this.resolveInputParameterValue(inputParameters.Angle, "Angle", designElement.id);
        const distance = this.resolveInputParameterValue(inputParameters.Distance, "Distance", designElement.id);
        if (!(arcElement instanceof DrawnDesignElement) || !(arcElement.outputShape instanceof Arc2D)) {
            throw new Error("A design element containing an arc is required.");
        }
        if (!Number.isFinite(angle) || !Number.isFinite(distance)) {
            throw new Error("A finite angle and distance are required.");
        }

        const arc = arcElement.outputShape;
        const endPoint = GeometryUtils.arcEndPoint(arc.center, arc.radius, arc.endAngleD);
        const tangentAngle = GeometryUtils.arcEndTangentAngleD(arc.endAngleD, arc.sweepDirection);
        const point = GeometryUtils.pointAtAngleDAndDistance(endPoint, tangentAngle + angle, distance);
        const output = new ReferencePoint2D(point, designElement.id);
        output.addConstructionShape(new Line2D(endPoint, point));
        designElement.setReferencePoint(point);
        designElement.setOutputShape(output);
        return output;
    }
}


/**
 * Represents a drawing tool that creates a point at a specified distance along a line defined by two reference points within the design environment.
 */
export class ToolPointDistanceAlongLine extends DrawingTool {

    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id,init);
        this.name = "Point Distance Along Line";
        this.description = "Creates a point at a specified distance along a line defined by two reference points.";
        this.icon = "icon-point-distance-along-line";
        this.category = "Point";

        //Initialize tool parameters
        this.initializeParameters();
    }

    initializeParameters() {
        this.addReferencePointParameter("PointA","Point A");
        this.addReferencePointParameter("PointB","Point B");

        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Distance",
            name: "Distance",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Distance from Point A along the line to Point B",
        }));
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        // TODO Get the current output shape of the design element if it exists and update it instead of re-creating

        // TODO Find a faster way to resolve input parameter values, possibly by caching or pre-processing them 
        // TODO Find a faster way to find the tool parameter by id, possibly by indexing them in a map for quick lookup
        // TODO fix this to account for parameters not being specified (check the rquired tool parameters, and update to default values)
        let pointA: ReferencePoint2D = this.resolveInputParameterValue(inputParameters["PointA"], "PointA", designElement.id);
        let pointB: ReferencePoint2D = this.resolveInputParameterValue(inputParameters["PointB"], "PointB", designElement.id);
        let distance = this.resolveInputParameterValue(inputParameters["Distance"], "Distance", designElement.id);

        if (pointA === undefined || pointB === undefined || distance === undefined) {
            throw new Error("Required input parameters 'PointA', 'PointB', and 'Distance' must be specified.");
        }

        let calculatedPoint = GeometryUtils.pointDistanceAlongLine(pointA.point, pointB.point, distance);
        let returnedShape = new ReferencePoint2D(calculatedPoint, designElement.id);

        designElement.setReferencePoint(new Point2D(calculatedPoint.x, calculatedPoint.y));
        designElement.setOutputShape(returnedShape);

        return returnedShape;
    }
}

export class ToolPointFractionOfLine extends DrawingTool {

    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id,init);
        this.name = "Point Fraction of Line";
        this.description = "Creates a point at a specified fraction along a line defined by two reference points.";
        this.icon = "icon-point-fraction-of-line";
        this.category = "Point";

        //Initialize tool parameters
        this.initializeParameters();
    }

    initializeParameters() {
        this.addReferencePointParameter("PointA","Point A");
        this.addReferencePointParameter("PointB","Point B");

        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Fraction",
            name: "Fraction",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0.5,
            description: "Fraction along the line from Point A to Point B",
        }));
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        let pointA: ReferencePoint2D = this.resolveInputParameterValue(inputParameters["PointA"], "PointA", designElement.id);
        let pointB: ReferencePoint2D = this.resolveInputParameterValue(inputParameters["PointB"], "PointB", designElement.id);
        let fraction = this.resolveInputParameterValue(inputParameters["Fraction"], "Fraction", designElement.id);

        if (pointA === undefined || pointB === undefined || fraction === undefined) {
            throw new Error("Required input parameters 'PointA', 'PointB', and 'Fraction' must be specified.");
        }

        let calculatedPoint = GeometryUtils.pointAtRatioAlongLine(pointA.point, pointB.point, fraction);
        let returnedShape = new ReferencePoint2D(calculatedPoint, designElement.id);

        designElement.setReferencePoint(new Point2D(calculatedPoint.x, calculatedPoint.y));
        designElement.setOutputShape(returnedShape);

        return returnedShape;
    }
}   

export class ToolPointBisector extends DrawingTool {

    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id,init);
        this.name = "Point Bisector";
        this.description = "Creates a point at the bisector of the angle formed by three reference points.";
        this.icon = "icon-point-bisector";
        this.category = "Point";

        //Initialize tool parameters
        this.initializeParameters();
    }

    initializeParameters() {
        this.addReferencePointParameter("PointA","Point A");
        this.addReferencePointParameter("PointB","Point B");
        this.addReferencePointParameter("PointC","Point C");
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        let pointA: ReferencePoint2D = this.resolveInputParameterValue(inputParameters["PointA"], "PointA", designElement.id);
        let pointB: ReferencePoint2D = this.resolveInputParameterValue(inputParameters["PointB"], "PointB", designElement.id);
        let pointC: ReferencePoint2D = this.resolveInputParameterValue(inputParameters["PointC"], "PointC", designElement.id);

        if (pointA === undefined || pointB === undefined || pointC === undefined) {
            throw new Error("Required input parameters 'PointA', 'PointB', and 'PointC' must be specified.");
        }

        let calculatedAngle = GeometryUtils.angleDBisector(pointA.point, pointB.point, pointC.point);
        // Calculate the point on the bisector line at a default distance (e.g., 1 unit) from pointB
        let calculatedPoint = GeometryUtils.pointAtAngleDAndDistance(pointB.point, calculatedAngle, 1); 
        let returnedShape = new ReferencePoint2D(calculatedPoint, designElement.id);
        returnedShape.addConstructionShape(new Line2D(pointB.point, calculatedPoint));

        designElement.setReferencePoint(new Point2D(calculatedPoint.x, calculatedPoint.y));
        designElement.setOutputShape(returnedShape);

        return returnedShape;
    }
}

export class ToolPointAtAngleAndDistanceFromLine extends DrawingTool {

    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id,init);
        this.name = "Point At Angle And Distance From Line";
        this.description = "Creates a point at a specified angle and distance from a reference line defined by two points.";
        this.icon = "icon-point-angle-distance-line";
        this.category = "Point";

        //Initialize tool parameters
        this.initializeParameters();
    }

    initializeParameters() {
        this.addReferencePointParameter("PointA","Point A");
        this.addReferencePointParameter("PointB","Point B");

        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "AngleD",
            name: "Angle (Degrees)",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 90,
            description: "Angle in degrees from the reference line defined by Point A and Point B",
        }));

        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Distance",
            name: "Distance",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 50,
            description: "Distance from the reference line defined by Point A and Point B",
        }));
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        let pointA: ReferencePoint2D = this.resolveInputParameterValue(inputParameters["PointA"], "PointA", designElement.id);
        let pointB: ReferencePoint2D = this.resolveInputParameterValue(inputParameters["PointB"], "PointB", designElement.id);

        let angleD = this.resolveInputParameterValue(inputParameters["AngleD"], "AngleD", designElement.id);
        let distance: number = this.resolveInputParameterValue(inputParameters["Distance"], "Distance", designElement.id);

        if (pointA === undefined || pointB === undefined || angleD === undefined || distance === undefined) {
            throw new Error("Required input parameters 'PointA', 'PointB', 'AngleD', and 'Distance' must be specified.");
        }

        let calculatedPoint = GeometryUtils.pointAtAngleDAndDistanceFromLine(pointA.point, pointB.point, angleD, distance);
        let returnedShape = new ReferencePoint2D(calculatedPoint, designElement.id);
        returnedShape.addConstructionShape(new Line2D(pointA.point, calculatedPoint));

        designElement.setReferencePoint(new Point2D(calculatedPoint.x, calculatedPoint.y));
        designElement.setOutputShape(returnedShape);

        return returnedShape;
    }
}


export class ToolPointIntersectionXY extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id,init);
        

        this.name = "Point Intersection XY";
        this.description = "Creates a point at the intersection of the X and Y coordinates of two reference points.";
        this.icon = "icon-point-intersection-xy";
        this.category = "Point";

        this.initializeParameters();
    }

    initializeParameters() {
        this.addReferencePointParameter("PointX","Point X");
        this.addReferencePointParameter("PointY","Point Y");
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        let pointX: ReferencePoint2D = this.resolveInputParameterValue(inputParameters["PointX"], "PointX", designElement.id);
        let pointY: ReferencePoint2D = this.resolveInputParameterValue(inputParameters["PointY"], "PointY", designElement.id);

        if (pointX === undefined || pointY === undefined) {
            throw new Error("Required input parameters 'PointX' and 'PointY' must be specified.");
        }

        let intersectionPoint = new Point2D(pointX.point.x, pointY.point.y);
        let returnedShape = new ReferencePoint2D(intersectionPoint, designElement.id);
        returnedShape.addConstructionShape(new Line2D(pointX.point, intersectionPoint));
        returnedShape.addConstructionShape(new Line2D(pointY.point, intersectionPoint));

        designElement.setReferencePoint(new Point2D(intersectionPoint.x, intersectionPoint.y));
        designElement.setOutputShape(returnedShape);

        return returnedShape;
    }
}

//TODO create at ool that create a point at intersection of two lines
export class ToolPointIntersectionOfLines extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);

        this.name = "Point Intersection of Lines";
        this.description = "Creates a point at the intersection of two lines defined by four reference points.";
        this.icon = "icon-point-intersection-lines";
        this.category = "Point";

        this.initializeParameters();
    }

    initializeParameters() {
        this.addReferencePointParameter("Line1Point1", "Line 1 Point 1");
        this.addReferencePointParameter("Line1Point2", "Line 1 Point 2");
        this.addReferencePointParameter("Line2Point1", "Line 2 Point 1");
        this.addReferencePointParameter("Line2Point2", "Line 2 Point 2");
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        let line1Point1: ReferencePoint2D = this.resolveInputParameterValue(inputParameters["Line1Point1"], "Line1Point1", designElement.id);
        let line1Point2: ReferencePoint2D = this.resolveInputParameterValue(inputParameters["Line1Point2"], "Line1Point2", designElement.id);
        let line2Point1: ReferencePoint2D = this.resolveInputParameterValue(inputParameters["Line2Point1"], "Line2Point1", designElement.id);
        let line2Point2: ReferencePoint2D = this.resolveInputParameterValue(inputParameters["Line2Point2"], "Line2Point2", designElement.id);

        if (!line1Point1 || !line1Point2 || !line2Point1 || !line2Point2) {
            throw new Error("Required input parameters for the lines must be specified.");
        }

        let intersectionPoint = GeometryUtils.pointAtIntersectionOfLines(
            line1Point1.point,
            line1Point2.point,
            line2Point1.point,
            line2Point2.point
        );

        if (!intersectionPoint) {
            throw new Error("The lines are parallel and do not intersect.");
        }

        let returnedShape = new ReferencePoint2D(intersectionPoint, designElement.id);
        returnedShape.addConstructionShape(new Line2D(line1Point1.point, line1Point2.point));
        returnedShape.addConstructionShape(new Line2D(line2Point1.point, line2Point2.point));

        designElement.setReferencePoint(new Point2D(intersectionPoint.x, intersectionPoint.y));
        designElement.setOutputShape(returnedShape);

        return returnedShape;
    }
}

function resolveArcInput(tool: DrawingTool, value: unknown, parameterId: string, elementId: string): Arc2D | undefined {
    const resolved = tool.resolveInputParameterValue(value, parameterId, elementId);
    if (resolved instanceof Arc2D) return resolved;
    return resolved instanceof DrawnDesignElement && resolved.outputShape instanceof Arc2D
        ? resolved.outputShape
        : undefined;
}

export class ToolPointAtArcIntersection extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.name = "Point at Arc Intersection";
        this.description = "Creates a reference point at the first intersection of two arcs.";
        this.icon = "icon-point-arc-intersection";
        this.category = "Point";
        this.addDesignElementParameter("ArcA", "First Arc", "Arc");
        this.addDesignElementParameter("ArcB", "Second Arc", "Arc");
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        const arcA = resolveArcInput(this, inputParameters.ArcA, "ArcA", designElement.id);
        const arcB = resolveArcInput(this, inputParameters.ArcB, "ArcB", designElement.id);
        if (!arcA || !arcB) throw new Error("Two design elements containing arcs are required.");

        const intersection = GeometryUtils.arcIntersectionPoints(arcA, arcB)[0];
        if (!intersection) throw new Error("The arcs do not intersect.");

        const output = new ReferencePoint2D(intersection, designElement.id);
        designElement.setReferencePoint(intersection);
        designElement.setOutputShape(output);
        return output;
    }
}

export class ToolPointAtLineArcIntersection extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.name = "Point at Line/Arc Intersection";
        this.description = "Creates a reference point at the first intersection of a line and an arc.";
        this.icon = "icon-point-line-arc-intersection";
        this.category = "Point";
        this.addDesignElementParameter("Arc", "Arc", "Arc");
        this.addReferencePointParameter("LinePointA", "Line Point A");
        this.addReferencePointParameter("LinePointB", "Line Point B");
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        const arc = resolveArcInput(this, inputParameters.Arc, "Arc", designElement.id);
        const linePointA: ReferencePoint2D = this.resolveInputParameterValue(inputParameters.LinePointA, "LinePointA", designElement.id);
        const linePointB: ReferencePoint2D = this.resolveInputParameterValue(inputParameters.LinePointB, "LinePointB", designElement.id);
        if (!arc || !(linePointA instanceof ReferencePoint2D) || !(linePointB instanceof ReferencePoint2D)) {
            throw new Error("An arc and two line reference points are required.");
        }

        const intersection = GeometryUtils.lineArcIntersectionPoints(arc, linePointA.point, linePointB.point)[0]?.point;
        if (!intersection) throw new Error("The line and arc do not intersect.");

        const output = new ReferencePoint2D(intersection, designElement.id);
        output.addConstructionShape(arc);
        output.addConstructionShape(new Line2D(linePointA.point, linePointB.point));
        designElement.setReferencePoint(intersection);
        designElement.setOutputShape(output);
        return output;
    }
}

//TODO create a tool that creates an arc using center, radius and start/end angles 
export class ToolArcFromCenterRadiusAngles extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {    
        super(id, init);
        this.name = "Arc from Center, Radius, and Angles";
        this.description = "Creates an arc using a center point, radius, and start/end angles.";
        this.icon = "icon-arc-center-radius-angles";
        this.category = "Arc";

        this.initializeParameters();
    }

    initializeParameters() {
        this.addReferencePointParameter("Center", "Center Point");
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Radius",
            name: "Radius",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 90,
            description: "Radius of the arc",
        }));

        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "StartAngle",
            name: "Start Angle",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Start angle of the arc in degrees",
        }));

        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "EndAngle",
            name: "End Angle",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 90,
            description: "End angle of the arc in degrees",
        }));
    
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        const center: ReferencePoint2D = this.resolveInputParameterValue(inputParameters["Center"], "Center", designElement.id);
        const radius = this.resolveInputParameterValue(inputParameters["Radius"], "Radius", designElement.id);
        const startAngle = this.resolveInputParameterValue(inputParameters["StartAngle"], "StartAngle", designElement.id);
        const endAngle = this.resolveInputParameterValue(inputParameters["EndAngle"], "EndAngle", designElement.id);

        if (center === undefined || radius === undefined || startAngle === undefined || endAngle === undefined) {
            throw new Error("Missing required input parameters.");
        }
        if (!Number.isFinite(radius) || radius <= 0 || !Number.isFinite(startAngle) || !Number.isFinite(endAngle)) {
            throw new Error("Arc radius and angles must resolve to finite numbers, with a positive radius.");
        }

        const arc = new Arc2D(center.point, radius, startAngle, endAngle);
        designElement.setReferencePoint(new Point2D(center.point.x, center.point.y));
        designElement.setOutputShape(arc);

        return arc;
    }
}

export class ToolArcFrom3Points extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.name = "Arc from 3 Points";
        this.description = "Creates an arc that passes through three reference points.";
        this.icon = "icon-arc-from-3-points";
        this.category = "Arc";
        this.addReferencePointParameter("PointA", "Start Point");
        this.addReferencePointParameter("PointB", "Through Point");
        this.addReferencePointParameter("PointC", "End Point");
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        const pointA = this.resolveInputParameterValue(inputParameters.PointA, "PointA", designElement.id);
        const pointB = this.resolveInputParameterValue(inputParameters.PointB, "PointB", designElement.id);
        const pointC = this.resolveInputParameterValue(inputParameters.PointC, "PointC", designElement.id);
        if (!(pointA instanceof ReferencePoint2D) || !(pointB instanceof ReferencePoint2D) ||
            !(pointC instanceof ReferencePoint2D)) {
            throw new Error("Three reference points are required to create an arc.");
        }

        const a = pointA.point;
        const b = pointB.point;
        const c = pointC.point;
        if (![a.x, a.y, b.x, b.y, c.x, c.y].every(Number.isFinite)) {
            throw new Error("Arc reference point coordinates must be finite.");
        }

        const scale = Math.max(
            Math.abs(b.x - a.x), Math.abs(b.y - a.y),
            Math.abs(c.x - a.x), Math.abs(c.y - a.y),
            Math.abs(c.x - b.x), Math.abs(c.y - b.y)
        );
        if (scale === 0 || !Number.isFinite(scale)) {
            throw new Error("The three arc points must be distinct and not co-linear.");
        }

        const abX = (b.x - a.x) / scale;
        const abY = (b.y - a.y) / scale;
        const acX = (c.x - a.x) / scale;
        const acY = (c.y - a.y) / scale;
        const bcX = (c.x - b.x) / scale;
        const bcY = (c.y - b.y) / scale;
        const cross = abX * acY - abY * acX;
        const largestEdgeSquared = Math.max(
            abX * abX + abY * abY,
            acX * acX + acY * acY,
            bcX * bcX + bcY * bcY
        );
        if (Math.abs(cross) <= 1e-6 * largestEdgeSquared) {
            throw new Error("The three arc points must not be co-linear or nearly co-linear.");
        }

        const determinant = 2 * cross;
        const abSquared = abX * abX + abY * abY;
        const acSquared = acX * acX + acY * acY;
        const center = new Point2D(
            a.x + scale * (abSquared * acY - acSquared * abY) / determinant,
            a.y + scale * (abX * acSquared - acX * abSquared) / determinant
        );
        const startAngle = Math.atan2(a.y - center.y, a.x - center.x) * 180 / Math.PI;
        const throughAngle = Math.atan2(b.y - center.y, b.x - center.x) * 180 / Math.PI;
        const endAngle = Math.atan2(c.y - center.y, c.x - center.x) * 180 / Math.PI;
        const ccwThroughSweep = ((throughAngle - startAngle) % 360 + 360) % 360;
        const ccwEndSweep = ((endAngle - startAngle) % 360 + 360) % 360;
        const arc = new Arc2D(center, Math.hypot(a.x - center.x, a.y - center.y), startAngle, endAngle,
            ccwThroughSweep <= ccwEndSweep ? 1 : -1);

        designElement.setReferencePoint(center);
        designElement.setOutputShape(arc);
        return arc;
    }
}

export class ToolOffsetPolyLine extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.name = "Offset Polyline";
        this.description = "Creates an offset path from ordered reference points and arcs.";
        this.icon = "icon-offset-polyline";
        this.category = "Line";
        this.addDesignElementsParameter("Sources", "Base Points and Arcs");
        this.addReferencePointParameter("Centroid", "Offset Direction Point");
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Offset",
            name: "Offset",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 5,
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
        if (!Array.isArray(sources) || sources.length < 1 || !(centroid instanceof ReferencePoint2D) ||
            !Number.isFinite(offset) || !Number.isFinite(startOffset) || !Number.isFinite(endOffset) ||
            !Number.isFinite(cornerRadius) || typeof closed !== "boolean" ||
            startOffset < 0 || endOffset < 0 || cornerRadius < 0) {
            throw new Error("Ordered base points or arcs, a centroid reference point, and finite offsets are required.");
        }

        const baseSegments: (Line2D | Arc2D)[] = [];
        const baseSegmentKinds: ('point-line' | 'connector' | 'arc')[] = [];
        let currentPoint: Point2D | undefined;
        let currentPointFromReferencePoint = false;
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
                    currentPoint = Point2D.fromPoint2D(point);
                }
                currentPointFromReferencePoint = true;
                continue;
            }
            if (!(shape instanceof Arc2D) || shape.isFullCircle) {
                throw new Error("Base elements must be reference points or non-full-circle arcs.");
            }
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
            }
            baseSegments.push(orientedArc);
            baseSegmentKinds.push('arc');
            currentPoint = orientedEndpoints.end;
            currentPointFromReferencePoint = false;
        }

        if (baseSegments.length === 0) throw new Error("At least two distinct base points or one arc are required.");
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
            const pointSideJoin = (firstKind === 'connector' && secondKind === 'point-line') ||
                (firstKind === 'point-line' && secondKind === 'connector');
            let build: (radius: number) => CornerGeometry | undefined;
            if (first instanceof Line2D && second instanceof Line2D &&
                ((firstKind === 'point-line' && secondKind === 'point-line') || pointSideJoin || closed)) {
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

//TODO create a tool that creates an arc using two points and a specified height
export class ToolArcBetweenPointsWithHeight extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.name = "Arc Between Points with Height";
        this.description = "Creates an arc between two reference points; negative height puts it on the opposite side of the chord.";
        this.icon = "icon-arc-between-points-height";
        this.category = "Arc";
        this.initializeParameters();
    }

    initializeParameters(): void {
        this.addReferencePointParameter("PointA", "Start Point");
        this.addReferencePointParameter("PointB", "End Point");
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Height",
            name: "Height",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 10,
            description: "Signed distance from the chord; negative values put the arc on the opposite side"
        }));
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        const pointA: ReferencePoint2D = this.resolveInputParameterValue(inputParameters["PointA"], "PointA", designElement.id);
        const pointB: ReferencePoint2D = this.resolveInputParameterValue(inputParameters["PointB"], "PointB", designElement.id);
        const height = this.resolveInputParameterValue(inputParameters["Height"], "Height", designElement.id);
        if (!pointA || !pointB || height === undefined) {
            throw new Error("Start point, end point, and arc height are required.");
        }

        const arc = Arc2D.fromArcTypeR2D(
            GeometryUtils.arcBetweenPointsWithHeight(pointA.point, pointB.point, height)
        );
        designElement.setReferencePoint(arc.center);
        designElement.setOutputShape(arc);
        return arc;
    }
}

export class ToolArcWaveBetweenPoints extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.name = "Arc Wave Between Points";
        this.description = "Creates two opposing arcs that meet the start-to-end line at a shared crossing angle.";
        this.icon = "icon-arc-wave-between-points";
        this.category = "Arc";
        this.initializeParameters();
    }

    initializeParameters(): void {
        this.addReferencePointParameter("Start", "Start Point");
        this.addReferencePointParameter("End", "End Point");
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "LineCrossingRatio",
            name: "Line Crossing Ratio",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0.5,
            description: "Position of the crossing along the start-to-end line (greater than 0 and less than 1)"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "CrossingAngle",
            name: "Crossing Angle (Degrees)",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 45,
            description: "Shared angle where the arcs meet the start-to-end line (1 to 90 degrees)"
        }));
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        const start: ReferencePoint2D = this.resolveInputParameterValue(inputParameters.Start, "Start", designElement.id);
        const end: ReferencePoint2D = this.resolveInputParameterValue(inputParameters.End, "End", designElement.id);
        const crossingRatio = this.resolveInputParameterValue(inputParameters.LineCrossingRatio, "LineCrossingRatio", designElement.id);
        const crossingAngle = this.resolveInputParameterValue(inputParameters.CrossingAngle, "CrossingAngle", designElement.id);
        if (!(start instanceof ReferencePoint2D) || !(end instanceof ReferencePoint2D) ||
            !Number.isFinite(crossingRatio) || !Number.isFinite(crossingAngle)) {
            throw new Error("Start and end reference points, a finite crossing ratio, and a finite crossing angle are required.");
        }
        if (crossingRatio <= 0 || crossingRatio >= 1) {
            throw new Error("Line crossing ratio must be greater than 0 and less than 1.");
        }
        if (crossingAngle < 1 || crossingAngle > 90) {
            throw new Error("Crossing angle must be between 1 and 90 degrees.");
        }

        const startPoint = start.point;
        const endPoint = end.point;
        const deltaX = endPoint.x - startPoint.x;
        const deltaY = endPoint.y - startPoint.y;
        const length = Math.hypot(deltaX, deltaY);
        if (length === 0) throw new Error("Start and end points must be distinct.");

        const unitX = deltaX / length;
        const unitY = deltaY / length;
        const normalX = -unitY;
        const normalY = unitX;
        const crossingDistance = length * crossingRatio;
        const remainingDistance = length - crossingDistance;
        const crossingPoint = new Point2D(
            startPoint.x + unitX * crossingDistance,
            startPoint.y + unitY * crossingDistance
        );
        const angleRadians = crossingAngle * Math.PI / 180;
        const tangentOffset = 1 / Math.tan(angleRadians);
        const firstHeight = crossingDistance * tangentOffset / 2;
        const secondHeight = remainingDistance * tangentOffset / 2;
        const firstCenter = new Point2D(
            startPoint.x + unitX * crossingDistance / 2 - normalX * firstHeight,
            startPoint.y + unitY * crossingDistance / 2 - normalY * firstHeight
        );
        const secondCenter = new Point2D(
            crossingPoint.x + unitX * remainingDistance / 2 + normalX * secondHeight,
            crossingPoint.y + unitY * remainingDistance / 2 + normalY * secondHeight
        );
        const baselineAngle = Math.atan2(unitY, unitX) * 180 / Math.PI;
        const firstArc = new Arc2D(
            firstCenter,
            Math.hypot(crossingDistance / 2, firstHeight),
            baselineAngle + 90 + crossingAngle,
            baselineAngle + 90 - crossingAngle,
            -1
        );
        const secondArc = new Arc2D(
            secondCenter,
            Math.hypot(remainingDistance / 2, secondHeight),
            baselineAngle + 270 - crossingAngle,
            baselineAngle + 270 + crossingAngle,
            1
        );
        const output = new ShapeGroup2D(new Map([
            ["StartArc", firstArc],
            ["EndArc", secondArc]
        ]));

        designElement.setReferencePoint(endPoint);
        designElement.setOutputShape(output);
        return output;
    }
}


//TODO create a tool that creates a fillet between two lines
export class ToolFilletBetweenLines extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.name = "Fillet Between Lines";
        this.description = "Creates a tangent fillet arc between two lines meeting at a point.";
        this.icon = "icon-arc-fillet-between-lines";
        this.category = "Arc";
        this.initializeParameters();
    }

    initializeParameters(): void {
        this.addReferencePointParameter("PointA", "First Line Point");
        this.addReferencePointParameter("Corner", "Corner Point");
        this.addReferencePointParameter("PointC", "Second Line Point");
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Radius",
            name: "Radius",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 10,
            description: "Radius of the tangent fillet"
        }));
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        const pointA: ReferencePoint2D = this.resolveInputParameterValue(inputParameters["PointA"], "PointA", designElement.id);
        const corner: ReferencePoint2D = this.resolveInputParameterValue(inputParameters["Corner"], "Corner", designElement.id);
        const pointC: ReferencePoint2D = this.resolveInputParameterValue(inputParameters["PointC"], "PointC", designElement.id);
        const radius = this.resolveInputParameterValue(inputParameters["Radius"], "Radius", designElement.id);
        if (!pointA || !corner || !pointC || radius === undefined) {
            throw new Error("Both line points, the corner point, and fillet radius are required.");
        }

        const arc = Arc2D.fromArcTypeR2D(
            GeometryUtils.filletBetweenLines(pointA.point, corner.point, pointC.point, radius)
        );
        designElement.setReferencePoint(arc.center);
        designElement.setOutputShape(arc);
        return arc;
    }
}


// export const AvailableTools = [
//     ToolPointAbsolute,
//     ToolPointAtAngleAndDistance,
//     ToolPointDistanceAlongLine
// ]