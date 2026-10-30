import {
    DesignBoard, DesignElement, DesignFile, DesignServicesContainer, DrawingTool, DrawnDesignElement,
    LineStyleDescriptor, ToolInputParameterType
} from "../model";
import { ToolTranslatedCopy } from "../tools";

export interface TransformCopiesHost {
    designServices: DesignServicesContainer;
    currentDesignFile: DesignFile | undefined;
    currentDesignBoard: DesignBoard | undefined;
    addToolToLibrary(tool: DrawingTool): void;
    startNewDesignElement(withDrawingTool: DrawingTool, onBoard: DesignBoard | undefined): DesignElement;
    applyDataChange(updatedDesignElement: DesignElement): void;
}

export function createTransformedCopies(
    host: TransformCopiesHost,
    operationToolId: string,
    sources: DrawnDesignElement[],
    parameters: Record<string, number>,
    referenceElements: DrawnDesignElement[] = []
): DrawnDesignElement[] {
    if (!host.currentDesignFile || !host.currentDesignBoard) {
        throw new Error("No current design board set.");
    }
    if (!Object.values(parameters).every(Number.isFinite)) {
        throw new Error("Transform parameters must be finite numbers.");
    }
    const transformTool = host.designServices.toolLibrary.find(tool => tool.id === operationToolId);
    if (!transformTool) throw new Error(`Transform tool "${operationToolId}" is not available.`);
    const referenceParameterIds = transformTool.getToolParameters()
        .filter(parameter => parameter.inputType === ToolInputParameterType.REFERENCEPOINT)
        .map(parameter => parameter.id);
    if (referenceElements.length !== referenceParameterIds.length) {
        throw new Error(`Transform "${operationToolId}" requires ${referenceParameterIds.length} reference points.`);
    }
    if (operationToolId === "TROTATE" && referenceElements.length !== 1) {
        throw new Error("Select one rotation center reference point.");
    }
    if (operationToolId === "TREFLECT" && referenceElements.length !== 2) {
        throw new Error("Select two reference points to define the reflection line.");
    }
    if (!new Set(["TTRANSLATE", "TROTATE", "TREFLECT"]).has(operationToolId)) {
        throw new Error(`Unsupported transform operation "${operationToolId}".`);
    }

    const eligibleSources = host.designServices.designElements.filter(element =>
        element instanceof DrawnDesignElement &&
        element.outputShape &&
        element.hasReferencePoint() &&
        (!element.designBoard || element.designBoard === host.currentDesignBoard)
    );
    const uniqueSources = [...new Map(sources.map(source => [source.id, source])).values()];
    if (!uniqueSources.length || uniqueSources.some(source => !eligibleSources.includes(source))) {
        throw new Error("Select design elements in scope that expose a reference point.");
    }
    const eligibleReferences = [...new Set(referenceElements)];
    if (eligibleReferences.length !== referenceElements.length || eligibleReferences.some(reference =>
        !eligibleSources.includes(reference)
    )) {
        throw new Error("Select valid reference points in scope for the transform operation.");
    }
    if (operationToolId === "TREFLECT") {
        const [pointA, pointB] = eligibleReferences.map(element => element.getReferencePoint());
        if (pointA.x === pointB.x && pointA.y === pointB.y) {
            throw new Error("The reflection line requires two distinct reference points.");
        }
    }

    let copyTool = host.designServices.toolLibrary.find(
        tool => tool instanceof ToolTranslatedCopy
    ) as ToolTranslatedCopy | undefined;
    if (!copyTool) {
        copyTool = new ToolTranslatedCopy("TTRANSLATED", { designServices: host.designServices });
        host.addToolToLibrary(copyTool);
    }

    const operation = host.currentDesignFile.addTransformOperationElement(
        operationToolId,
        uniqueSources,
        parameters,
        host.currentDesignBoard,
        eligibleReferences,
        referenceParameterIds
    );
    const copies: DrawnDesignElement[] = [];
    for (const source of uniqueSources) {
        const copy = host.startNewDesignElement(copyTool, host.currentDesignBoard) as DrawnDesignElement;
        copy.designStyle = source.designStyle;
        copy.localStyle = new LineStyleDescriptor(source.localStyle);
        copy.setInputParameterValue("Source", source, false);
        copy.setInputParameterValue("Operation", operation, false);
        host.applyDataChange(copy);
        copies.push(copy);
    }
    return copies;
}
