import { DesignElement, DrawingTool, DrawingToolParameter, ToolInputParameterType, DesignInputParameter, DesignServicesContainer, DrawnDesignElement } from "./model";
import { Shape2D,ReferencePoint2D } from "./shapes";
import { Point2D, GeometryUtils } from "./geometry";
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
        designElement.outputShape = returnedShape;

        return returnedShape;
    }

    public createSvgOutput(designElement: DrawnDesignElement): G {
        const point = designElement.getReferencePoint();
        const output = SVG().group();
        output.circle(8).center(point.x, point.y).fill(designElement.localStyle.lineColor);
        output.text(designElement.id)
            .move(point.x + 6, point.y - 6)
            .fill(designElement.localStyle.lineColor);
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
            defaultValue: 0,
            description: "Angle from the reference point",
        }));

        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Distance",
            name: "Distance",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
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

        designElement.setReferencePoint(new Point2D(calculatedPoint.x, calculatedPoint.y));
        designElement.outputShape = returnedShape;

        return returnedShape;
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
        designElement.outputShape = returnedShape;

        return returnedShape;
    }
}

export const AvailableTools = [
    ToolPointAbsolute,
    ToolPointAtAngleAndDistance,
    ToolPointDistanceAlongLine
]