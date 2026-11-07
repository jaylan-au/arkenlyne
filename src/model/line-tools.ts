import { DrawingTool, DrawnDesignElement } from "./model";
import { Point2D } from "./geometry";
import { Line2D, Polyline2D, ReferencePoint2D, Shape2D } from "./shapes";

export class ToolLineSegment extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.version = 2;
        this.name = "Line Segment";
        this.description = "Creates a line segment between two reference points.";
        this.icon = "icon-line-segment";
        this.category = "Paths";
        this.addReferencePointParameter("Start", "Start Point");
        this.addReferencePointParameter("End", "End Point");
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        const start = this.resolveInputParameterValue(inputParameters.Start, "Start", designElement.id);
        const end = this.resolveInputParameterValue(inputParameters.End, "End", designElement.id);
        if (!(start instanceof ReferencePoint2D) || !(end instanceof ReferencePoint2D)) {
            throw new Error("Start and end reference points are required to create a line segment.");
        }

        const { x: startX, y: startY } = start.point;
        const { x: endX, y: endY } = end.point;
        if (![startX, startY, endX, endY].every(Number.isFinite)) {
            throw new Error("Line segment coordinates must be finite.");
        }
        if (startX === endX && startY === endY) {
            throw new Error("The start and end points must be distinct.");
        }

        const startPoint = new Point2D(startX, startY);
        const endPoint = new Point2D(endX, endY);
        const line = new Polyline2D(startPoint, endPoint, [new Line2D(startPoint, endPoint)]);
        designElement.setReferencePoint(new Point2D(startX / 2 + endX / 2, startY / 2 + endY / 2));
        designElement.setOutputShape(line);
        return line;
    }
}
