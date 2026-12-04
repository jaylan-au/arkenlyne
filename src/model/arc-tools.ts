import { DrawingTool, DrawingToolLocalError, DrawingToolParameter, ToolInputParameterType, DrawnDesignElement } from "./model";
import { Shape2D, ReferencePoint2D, Arc2D, Polyline2D } from "./shapes";
import { Point2D, GeometryUtils } from "./geometry";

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
            description: "Shared angle where the arcs meet the start-to-end line (1 to 90 degrees; negative values flip the arcs to the opposite side, and reversing Start and End flips the arc sides relative to the line)"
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
        const angleMagnitude = Math.abs(crossingAngle);
        if (angleMagnitude < 1 || angleMagnitude > 90) {
            throw new Error("Crossing angle must be between 1 and 90 degrees in either direction.");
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
        const lineDirectionSign = deltaX < 0 || (deltaX === 0 && deltaY < 0) ? -1 : 1;
        const angleSign = Math.sign(crossingAngle) * lineDirectionSign;
        const angleRadians = angleMagnitude * Math.PI / 180;
        const tangentOffset = 1 / Math.tan(angleRadians);
        const firstHeight = angleSign * crossingDistance * tangentOffset / 2;
        const secondHeight = angleSign * remainingDistance * tangentOffset / 2;
        const firstCenter = new Point2D(
            startPoint.x + unitX * crossingDistance / 2 - normalX * firstHeight,
            startPoint.y + unitY * crossingDistance / 2 - normalY * firstHeight
        );
        const secondCenter = new Point2D(
            crossingPoint.x + unitX * remainingDistance / 2 + normalX * secondHeight,
            crossingPoint.y + unitY * remainingDistance / 2 + normalY * secondHeight
        );
        const baselineAngle = Math.atan2(unitY, unitX) * 180 / Math.PI;
        const firstStartAngle = angleSign > 0
            ? baselineAngle + 90 + angleMagnitude
            : baselineAngle + 270 - angleMagnitude;
        const firstEndAngle = angleSign > 0
            ? baselineAngle + 90 - angleMagnitude
            : baselineAngle + 270 + angleMagnitude;
        const secondStartAngle = angleSign > 0
            ? baselineAngle + 270 - angleMagnitude
            : baselineAngle + 90 + angleMagnitude;
        const secondEndAngle = angleSign > 0
            ? baselineAngle + 270 + angleMagnitude
            : baselineAngle + 90 - angleMagnitude;
        const firstArc = new Arc2D(
            firstCenter,
            Math.hypot(crossingDistance / 2, firstHeight),
            firstStartAngle,
            firstEndAngle,
            angleSign > 0 ? -1 : 1
        );
        const secondArc = new Arc2D(
            secondCenter,
            Math.hypot(remainingDistance / 2, secondHeight),
            secondStartAngle,
            secondEndAngle,
            angleSign > 0 ? 1 : -1
        );
        const output = new Polyline2D(startPoint, endPoint, [firstArc, secondArc]);

        designElement.setReferencePoint(endPoint);
        designElement.setOutputShape(output);
        return output;
    }
}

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

        let arc: Arc2D;
        try {
            arc = Arc2D.fromArcTypeR2D(
                GeometryUtils.filletBetweenLines(pointA.point, corner.point, pointC.point, radius)
            );
        } catch (error) {
            throw new DrawingToolLocalError(error instanceof Error ? error.message : "Could not create the fillet.");
        }
        designElement.setReferencePoint(arc.center);
        designElement.setOutputShape(arc);
        return arc;
    }
}
