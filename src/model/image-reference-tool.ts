import { DrawingTool, DrawingToolParameter, ToolInputParameterType, DrawnDesignElement } from "./model";
import { ImageReference2D, Shape2D } from "./shapes";
import { Point2D } from "./geometry";

export const REFERENCE_IMAGE_LAYER_NAME = "Reference Images";

export class ToolImageReference extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.name = "Image Reference";
        this.description = "Adds an image reference beneath the design.";
        this.icon = "icon-image-reference";
        this.category = "Images";
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "X",
            name: "X Position (mm)",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Horizontal position of the image's top-left corner"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Y",
            name: "Y Position (mm)",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Vertical position of the image's top-left corner"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Scale",
            name: "Scale",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 1,
            description: "Uniform image scale; 1 preserves the image's imported size"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Fade",
            name: "Fade (%)",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 50,
            description: "0 shows the original image; 100 makes it fully transparent"
        }));
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        const x = this.resolveInputParameterValue(inputParameters.X, "X", designElement.id);
        const y = this.resolveInputParameterValue(inputParameters.Y, "Y", designElement.id);
        const scale = this.resolveInputParameterValue(inputParameters.Scale, "Scale", designElement.id);
        const fade = this.resolveInputParameterValue(inputParameters.Fade ?? 50, "Fade", designElement.id);
        const previous = designElement.outputShape instanceof ImageReference2D
            ? designElement.outputShape
            : undefined;
        const dataUrl = typeof inputParameters.ImageData === "string" && inputParameters.ImageData
            ? inputParameters.ImageData
            : previous?.dataUrl ?? "";
        const intrinsicWidth = inputParameters.ImageWidth ?? previous?.intrinsicWidth ?? 1;
        const intrinsicHeight = inputParameters.ImageHeight ?? previous?.intrinsicHeight ?? 1;

        if (![x, y, scale, fade, intrinsicWidth, intrinsicHeight].every(Number.isFinite) ||
            scale <= 0 || fade < 0 || fade > 100 || intrinsicWidth <= 0 || intrinsicHeight <= 0) {
            throw new Error("Image position and dimensions must be finite, scale and dimensions positive, and fade between 0 and 100.");
        }

        const output = new ImageReference2D(dataUrl, intrinsicWidth, intrinsicHeight, x, y, scale, fade);
        designElement.setReferencePoint(new Point2D(x, y));
        designElement.setOutputShape(output);
        return output;
    }
}
