import { DrawnDesignElement, DrawingTool, DrawingToolLocalError, DrawingToolParameter, ToolInputParameterType } from "./model";
import { Point2D } from "./geometry";
import { CatmullRomSpline2D } from "./shapes";

export class ToolCatmullRomSpline extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.name = "Catmull-Rom Spline";
        this.description = "Creates a smooth spline through an ordered list of reference points with adjustable tension.";
        this.icon = "icon-catmull-rom-spline";
        this.category = "Paths";
        this.addDesignElementsParameter("Points", "Reference Points");
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Tension",
            name: "Tension",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0.5,
            description: "Tangent scale; 0 gives straight segments, 0.5 is the standard Catmull-Rom curve"
        }));
    }

    public validateCreationInputParameters(inputParameters: Record<string, any>): string | undefined {
        const elements = inputParameters.Points;
        if (!Array.isArray(elements) || elements.length < 2 ||
            !elements.every(element => element instanceof DrawnDesignElement && element.hasReferencePoint())) {
            return "At least two design elements with reference points are required to create a Catmull-Rom spline.";
        }
        return undefined;
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): CatmullRomSpline2D {
        const elements = this.resolveInputParameterValue(inputParameters.Points, "Points", designElement.id);
        const tension = this.resolveInputParameterValue(inputParameters.Tension, "Tension", designElement.id);
        if (!Array.isArray(elements) || elements.length < 2 ||
            !elements.every(element => element instanceof DrawnDesignElement && element.hasReferencePoint())) {
            throw new DrawingToolLocalError("At least two design elements with reference points are required to create a Catmull-Rom spline.");
        }
        if (!Number.isFinite(tension) || tension < 0) {
            throw new DrawingToolLocalError("Catmull-Rom spline tension must be a finite number that is zero or greater.");
        }

        const points = elements.map((element: DrawnDesignElement) => Point2D.fromPoint2D(element.getReferencePoint()));
        if (!points.every(point => Number.isFinite(point.x) && Number.isFinite(point.y))) {
            throw new DrawingToolLocalError("Catmull-Rom spline reference point coordinates must be finite.");
        }

        const spline = new CatmullRomSpline2D(points, tension);
        designElement.setReferencePoint(spline.start);
        designElement.setOutputShape(spline);
        return spline;
    }
}
