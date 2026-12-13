import { DrawingTool, DrawingToolParameter, ToolInputParameterType, DrawnDesignElement, LineStyleDescriptor, TransformOperationElement } from "./model";
import { Shape2D, ReferencePoint2D } from "./shapes";
import { GeometryUtils, Point2D, Transform2D } from "./geometry";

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

export class ToolTranslateAndRotate extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.name = "Translate And Rotate";
        this.description = "Creates associative copies translated by distance and angle, then rotated at the destination.";
        this.icon = "icon-translate-and-rotate";
        this.category = "Transform";
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Center",
            name: "Rotation Center",
            inputType: ToolInputParameterType.REFERENCEPOINT,
            required: false,
            description: "Optional rotation center; defaults to the centroid of the source reference points"
        }));
        this.addDesignElementsParameter("Sources", "Design elements");
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Distance",
            name: "Translation Distance",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Translation distance"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "TranslationAngle",
            name: "Translation Angle",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Translation direction in degrees"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "RotationAngle",
            name: "Rotation Angle",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Rotation angle in degrees"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "TranslateRotationReferencePoint",
            name: "Translate Rotation Center",
            inputType: ToolInputParameterType.BOOLEAN,
            required: true,
            defaultValue: true,
            description: "Apply the translation to the rotation center before rotating"
        }));
    }

    public execute(): Shape2D {
        throw new Error("Translate And Rotate creates one associative design element per source.");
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
            const deltaX = operation.getResolvedParameterValue("DeltaX");
            const deltaY = operation.getResolvedParameterValue("DeltaY");
            if (typeof deltaX !== "number" || !Number.isFinite(deltaX) ||
                typeof deltaY !== "number" || !Number.isFinite(deltaY)) {
                throw new Error("Translation values must be finite numbers.");
            }
            transform = Transform2D.translation(deltaX, deltaY);
        } else if (operation.operationToolId === "TROTATE") {
            const center = operation.referenceElements[0]?.getReferencePoint();
            const angle = operation.getResolvedParameterValue("Angle");
            if (!center || typeof angle !== "number" || !Number.isFinite(angle)) {
                throw new Error("A rotation center and finite angle are required.");
            }
            transform = Transform2D.rotationAround(center, angle);
        } else if (operation.operationToolId === "TTRANSLATEANDROTATE") {
            const distance = operation.getResolvedParameterValue("Distance");
            const translationAngle = operation.getResolvedParameterValue("TranslationAngle");
            const rotationAngle = operation.getResolvedParameterValue("RotationAngle");
            const translateCenter = operation.getResolvedParameterValue("TranslateRotationReferencePoint");
            if (typeof distance !== "number" || !Number.isFinite(distance) ||
                typeof translationAngle !== "number" || !Number.isFinite(translationAngle) ||
                typeof rotationAngle !== "number" || !Number.isFinite(rotationAngle) ||
                typeof translateCenter !== "boolean") {
                throw new Error("Finite translation and rotation values, and a valid center option, are required.");
            }

            const translation = GeometryUtils.pointAtAngleDAndDistance(
                new Point2D(),
                translationAngle,
                distance
            );
            const sourceElements = operation.sourceElements;
            const sourceCenter = operation.referenceElements[0]?.getReferencePoint() ??
                GeometryUtils.centroid(sourceElements.map(element => element.getReferencePoint()));
            const rotationCenter = translateCenter
                ? new Point2D(sourceCenter.x + translation.x, sourceCenter.y + translation.y)
                : sourceCenter;
            transform = Transform2D.translation(translation.x, translation.y)
                .then(Transform2D.rotationAround(rotationCenter, rotationAngle));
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

    public getNumericExpressionOutputs(_outputShape: Shape2D): [] {
        return [];
    }
}
