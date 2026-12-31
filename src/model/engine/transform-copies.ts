import {
    DesignBoard, DesignElement, DesignFile, DesignServicesContainer, DrawingTool, DrawnDesignElement,
    LineStyleDescriptor, ToolInputParameterType
} from "../model";
import { ToolTranslatedCopy } from "../tools";
import { ValueExpression } from "../value-expression";

export interface TransformCopiesHost {
    designServices: DesignServicesContainer;
    currentDesignFile: DesignFile | undefined;
    currentDesignBoard: DesignBoard | undefined;
    addToolToLibrary(tool: DrawingTool): void;
    startNewDesignElement(withDrawingTool: DrawingTool, onBoard: DesignBoard | undefined): DesignElement;
    recordCreatedHistoryElement?(element: DesignElement, index: number): void;
    applyDataChange(updatedDesignElement: DesignElement): void;
}

export function createTransformedCopies(
    host: TransformCopiesHost,
    operationToolId: string,
    sources: DrawnDesignElement[],
    parameters: Record<string, number | boolean | string | ValueExpression>,
    referenceElements: DrawnDesignElement[] = []
): DrawnDesignElement[] {
    if (!host.currentDesignFile || !host.currentDesignBoard) {
        throw new Error("No current design board set.");
    }
    const transformTool = host.designServices.toolLibrary.find(tool => tool.id === operationToolId);
    if (!transformTool) throw new Error(`Transform tool "${operationToolId}" is not available.`);
    const parameterDefinitions = transformTool.getToolParameters();
    const defaultParameters = Object.fromEntries(
        parameterDefinitions
            .filter(parameter =>
                (parameter.inputType === ToolInputParameterType.NUMBER ||
                    parameter.inputType === ToolInputParameterType.BOOLEAN) &&
                parameter.defaultValue !== undefined
            )
            .map(parameter => [parameter.id, parameter.defaultValue])
    );
    const suppliedParameters = { ...defaultParameters, ...parameters };
    const effectiveParameters: Record<string, number | boolean | ValueExpression> = {};
    for (const [parameterId, value] of Object.entries(suppliedParameters)) {
        const definition = parameterDefinitions.find(parameter => parameter.id === parameterId);
        if (definition?.inputType === ToolInputParameterType.BOOLEAN) {
            if (typeof value !== "boolean") throw new Error(`Transform parameter "${parameterId}" must be a boolean.`);
            effectiveParameters[parameterId] = value;
            continue;
        }
        if (definition?.inputType === ToolInputParameterType.NUMBER) {
            if (value instanceof ValueExpression) {
                if (!definition.acceptsExpression) throw new Error(`Transform parameter "${parameterId}" does not accept expressions.`);
                value.designServices = host.designServices;
                effectiveParameters[parameterId] = value;
                continue;
            }
            if (typeof value === "string" && ValueExpression.isExpressionString(value)) {
                if (!definition.acceptsExpression) throw new Error(`Transform parameter "${parameterId}" does not accept expressions.`);
                effectiveParameters[parameterId] = ValueExpression.fromInputString(value, {
                    designServices: host.designServices
                });
                continue;
            }
            const numericValue = typeof value === "number"
                ? value
                : typeof value === "string" && value.trim() !== ""
                    ? Number(value)
                    : Number.NaN;
            if (!Number.isFinite(numericValue)) {
                throw new Error(`Transform parameter "${parameterId}" must be a finite number or expression.`);
            }
            effectiveParameters[parameterId] = numericValue;
            continue;
        }
        if (typeof value !== "boolean" && (typeof value !== "number" || !Number.isFinite(value))) {
            throw new Error("Transform parameters must be finite numbers, booleans, or expressions.");
        }
        effectiveParameters[parameterId] = value;
    }
    const referenceParameters = transformTool.getToolParameters()
        .filter(parameter => parameter.inputType === ToolInputParameterType.REFERENCEPOINT)
    const requiredReferenceCount = referenceParameters.filter(parameter => parameter.required).length;
    if (referenceElements.length < requiredReferenceCount || referenceElements.length > referenceParameters.length) {
        throw new Error(`Transform "${operationToolId}" requires between ${requiredReferenceCount} and ${referenceParameters.length} reference points.`);
    }
    if (operationToolId === "TROTATE" && referenceElements.length !== 1) {
        throw new Error("Select one rotation center reference point.");
    }
    if (operationToolId === "TREFLECT" && referenceElements.length !== 2) {
        throw new Error("Select two reference points to define the reflection line.");
    }
    if (!new Set(["TTRANSLATE", "TROTATE", "TTRANSLATEANDROTATE", "TREFLECT"]).has(operationToolId)) {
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
        effectiveParameters,
        host.currentDesignBoard,
        eligibleReferences,
        referenceParameters.slice(0, eligibleReferences.length).map(parameter => parameter.id)
    );
    host.recordCreatedHistoryElement?.(operation, host.currentDesignFile.designElements.length - 1);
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
