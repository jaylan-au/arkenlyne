import { DrawnDesignElement, DrawingTool, DrawingToolLocalError } from "./model";
import { Point2D } from "./geometry";
import { CubicBezier2D, ReferencePoint2D } from "./shapes";

export class ToolCubicBezier extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.name = "Cubic Bézier";
        this.description = "Creates a cubic Bézier path from four reference points.";
        this.icon = "icon-cubic-bezier";
        this.category = "Paths";
        this.addReferencePointParameter("Start", "Start Point");
        this.addReferencePointParameter("Control1", "Control Point 1");
        this.addReferencePointParameter("Control2", "Control Point 2");
        this.addReferencePointParameter("End", "End Point");
    }

    public validateCreationInputParameters(inputParameters: Record<string, any>): string | undefined {
        return ["Start", "Control1", "Control2", "End"].every(parameterId =>
            inputParameters[parameterId] !== undefined && inputParameters[parameterId] !== null
        ) ? undefined : "Four reference points are required to create a cubic Bézier curve.";
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): CubicBezier2D {
        const points = ["Start", "Control1", "Control2", "End"].map(parameterId =>
            this.resolveInputParameterValue(inputParameters[parameterId], parameterId, designElement.id)
        );
        if (!points.every((point): point is ReferencePoint2D => point instanceof ReferencePoint2D)) {
            throw new DrawingToolLocalError("Four reference points are required to create a cubic Bézier curve.");
        }
        if (!points.every(point => Number.isFinite(point.point.x) && Number.isFinite(point.point.y))) {
            throw new DrawingToolLocalError("Cubic Bézier reference point coordinates must be finite.");
        }

        const [start, control1, control2, end] = points.map(point => Point2D.fromPoint2D(point.point));
        const curve = new CubicBezier2D(start, control1, control2, end);
        designElement.setReferencePoint(start);
        designElement.setOutputShape(curve);
        return curve;
    }
}