import { DrawingTool, DrawingToolParameter, ToolInputParameterType, DrawnDesignElement } from "./model";
import { Shape2D, ReferencePoint2D, Arc2D, Line2D } from "./shapes";
import { Point2D, GeometryUtils } from "./geometry";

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

        const centroid = GeometryUtils.centroid(elements.map(element => element.getReferencePoint()));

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
        this.version = 2;
        this.name = "Point Bisector";
        this.description = "Creates a point along the bisector of the angle formed by three reference points.";
        this.icon = "icon-point-bisector";
        this.category = "Point";

        //Initialize tool parameters
        this.initializeParameters();
    }

    initializeParameters() {
        this.addReferencePointParameter("PointA","Point A");
        this.addReferencePointParameter("PointB","Point B");
        this.addReferencePointParameter("PointC","Point C");
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Length",
            name: "Length",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 50,
            description: "Signed distance from Point B; positive points inside the angle and negative points outside"
        }));
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        let pointA: ReferencePoint2D = this.resolveInputParameterValue(inputParameters["PointA"], "PointA", designElement.id);
        let pointB: ReferencePoint2D = this.resolveInputParameterValue(inputParameters["PointB"], "PointB", designElement.id);
        let pointC: ReferencePoint2D = this.resolveInputParameterValue(inputParameters["PointC"], "PointC", designElement.id);
        let length = this.resolveInputParameterValue(inputParameters["Length"], "Length", designElement.id);

        if (pointA === undefined || pointB === undefined || pointC === undefined || !Number.isFinite(length)) {
            throw new Error("Reference points 'PointA', 'PointB', and 'PointC' and a finite Length must be specified.");
        }

        let calculatedAngle = GeometryUtils.angleDBisector(pointA.point, pointB.point, pointC.point);
        let calculatedPoint = GeometryUtils.pointAtAngleDAndDistance(pointB.point, calculatedAngle, length);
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
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "ShowLines",
            name: "Show Lines",
            inputType: ToolInputParameterType.BOOLEAN,
            required: true,
            defaultValue: true,
            description: "Show the lines between the supplied points"
        }));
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
        const showLines = inputParameters["ShowLines"] === undefined
            ? true
            : this.resolveInputParameterValue(inputParameters["ShowLines"], "ShowLines", designElement.id);
        if (showLines) {
            returnedShape.addConstructionShape(new Line2D(line1Point1.point, line1Point2.point));
            returnedShape.addConstructionShape(new Line2D(line2Point1.point, line2Point2.point));
        }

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
