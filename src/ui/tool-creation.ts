import { DesignAreaSelectMode, PatternEngine, type DesignAreaSelection } from '../model/engine';
import { acceptsOutputShapeType, DrawnDesignElement, DrawingTool, DrawingToolParameter, DesignStyle, ToolInputParameterType } from '../model/model';
import { ReferencePoint2D } from '../model/shapes';
import { ToolPointAbsolute, ToolReflectCopy, ToolRotateCopy, ToolTranslateAndRotate, ToolTranslateCopy } from '../model/tools';
import { REFERENCE_IMAGE_LAYER_NAME, ToolImageReference } from '../model/image-reference-tool';
import { importImageReferenceFile } from './image-reference-import';

export type ToolCreationSession = {
    tool: DrawingTool;
    referenceParameters: DrawingToolParameter[];
    referenceSelections: (DesignAreaSelection | undefined)[];
    singleElementParameters: DrawingToolParameter[];
    singleElementSelections: DrawnDesignElement[];
    singleElementSelectionIndex: number;
    elementParameters: DrawingToolParameter[];
    elementSelections: DrawnDesignElement[][];
    elementSelectionIndex: number;
    creationValueParameters?: DrawingToolParameter[];
    creationValues?: Record<string, any>;
};

export function isAggregateTransformTool(tool: DrawingTool): tool is ToolTranslateCopy | ToolRotateCopy | ToolTranslateAndRotate | ToolReflectCopy {
    return tool instanceof ToolTranslateCopy || tool instanceof ToolRotateCopy ||
        tool instanceof ToolTranslateAndRotate || tool instanceof ToolReflectCopy;
}

type ToolCreationCallbacks = {
    getSession: () => ToolCreationSession | undefined;
    setSession: (session: ToolCreationSession | undefined, callback?: () => void) => void;
    getDefaultStyleName: () => string;
    getDefaultLayerName: () => string;
    onCreated: (element?: DrawnDesignElement) => void;
    onError: (message: string) => void;
};

export class ToolCreationController {
    constructor(private engine: PatternEngine, private callbacks: ToolCreationCallbacks) {}

    start = (tool: DrawingTool) => {
        this.engine.cancelDesignAreaSelection();
        if (tool instanceof ToolImageReference) {
            this.callbacks.setSession(undefined);
            this.selectImageFile(tool);
            return;
        }
        const referenceParameters = tool.getToolParameters().filter(
            parameter => parameter.inputType === ToolInputParameterType.REFERENCEPOINT
        );
        const singleElementParameters = tool.getToolParameters().filter(
            parameter => parameter.inputType === ToolInputParameterType.DESIGN_ELEMENT
        );
        const elementParameters = tool.getToolParameters().filter(
            parameter => parameter.inputType === ToolInputParameterType.DESIGN_ELEMENTS
        );
        const creationValueParameters = isAggregateTransformTool(tool)
            ? tool.getToolParameters().filter(parameter =>
                parameter.inputType === ToolInputParameterType.NUMBER ||
                parameter.inputType === ToolInputParameterType.BOOLEAN
            )
            : undefined;
        const creationValues = creationValueParameters
            ? Object.fromEntries(creationValueParameters.map(parameter => [parameter.id, parameter.defaultValue ?? '']))
            : undefined;
        const session: ToolCreationSession = {
            tool,
            referenceParameters,
            referenceSelections: [],
            singleElementParameters,
            singleElementSelections: [],
            singleElementSelectionIndex: 0,
            elementParameters,
            elementSelections: [],
            elementSelectionIndex: 0,
            creationValueParameters,
            creationValues
        };

        if (referenceParameters.length === 0 && singleElementParameters.length === 0 && elementParameters.length === 0) {
            this.createElement(session);
            return;
        }

        this.callbacks.setSession(session, referenceParameters.length
            ? this.beginNextReferenceSelection
            : singleElementParameters.length
                ? this.beginNextSingleElementSelection
                : this.beginNextDesignElementsSelection);
    };

    private selectImageFile(tool: ToolImageReference): void {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*,.svg,.bmp';
        input.onchange = () => {
            const file = input.files?.[0];
            if (file) void this.createImageReference(tool, file);
        };
        input.click();
    }

    private async createImageReference(tool: ToolImageReference, file: File): Promise<void> {
        try {
            const imported = await importImageReferenceFile(file);
            const element = this.engine.startNewDesignElement(
                tool,
                this.engine.currentDesignBoard
            ) as DrawnDesignElement;
            const rawName = imported.name.replace(/\.[^.]+$/, '').trim() || 'Image Reference';
            const fileName = /^[A-Z]-\d+$/i.test(rawName) ? `Image ${rawName}` : rawName;
            let elementName = fileName;
            let suffix = 2;
            while (this.engine.currentDesignFile?.designElements.some(candidate =>
                candidate instanceof DrawnDesignElement &&
                candidate.name?.trim().toLowerCase() === elementName.toLowerCase()
            )) {
                elementName = `${fileName} (${suffix++})`;
            }
            this.engine.setDrawnDesignElementName(element.id, elementName);
            element.setInputParameterValue('ImageData', imported.dataUrl, false);
            element.setInputParameterValue('ImageWidth', imported.widthMm, false);
            element.setInputParameterValue('ImageHeight', imported.heightMm, false);
            if (!this.engine.currentDesignFile?.layers.some(layer => layer.layerName === REFERENCE_IMAGE_LAYER_NAME)) {
                this.engine.saveDesignLayer(REFERENCE_IMAGE_LAYER_NAME);
            }
            this.engine.assignDesignLayer(element, REFERENCE_IMAGE_LAYER_NAME);
            this.engine.applyDataChange(element);
            this.callbacks.onCreated(element);
        } catch (error) {
            this.callbacks.onError(error instanceof Error ? error.message : 'Could not add the image reference.');
        }
    }

    updateCreationParameter = (paramId: string, value: any) => {
        const session = this.callbacks.getSession();
        if (!session) return;
        this.callbacks.setSession({
            ...session,
            creationValues: { ...session.creationValues, [paramId]: value }
        });
    };

    private beginNextReferenceSelection = () => {
        const session = this.callbacks.getSession();
        if (!session) return;
        const requiresReferencePoint = session.tool instanceof ToolRotateCopy ||
            session.tool instanceof ToolTranslateAndRotate || session.tool instanceof ToolReflectCopy;
        this.engine.beginDesignAreaSelection(
            requiresReferencePoint ? DesignAreaSelectMode.REFERENCE_POINT : DesignAreaSelectMode.REFERENCE_POINT_OR_LOCATION,
            this.handleReferencePointSelected
        );
    };

    private handleReferencePointSelected = (selection: DesignAreaSelection) => {
        const session = this.callbacks.getSession();
        if (!session) return;
        const updatedSession = { ...session, referenceSelections: [...session.referenceSelections, selection] };
        this.continueAfterReferenceSelection(updatedSession);
    };

    skipOptionalReferenceSelection = () => {
        const session = this.callbacks.getSession();
        const parameter = session?.referenceParameters[session.referenceSelections.length];
        if (!session || !parameter || parameter.required) return;
        this.engine.cancelDesignAreaSelection();
        const updatedSession = { ...session, referenceSelections: [...session.referenceSelections, undefined] };
        this.continueAfterReferenceSelection(updatedSession);
    };

    private continueAfterReferenceSelection = (updatedSession: ToolCreationSession) => {
        const session = updatedSession;
        if (updatedSession.referenceSelections.length === session.referenceParameters.length) {
            if (session.singleElementParameters.length) {
                this.callbacks.setSession(updatedSession, this.beginNextSingleElementSelection);
            } else if (session.elementParameters.length) {
                this.callbacks.setSession(updatedSession, this.beginNextDesignElementsSelection);
            } else {
                this.createElement(updatedSession);
            }
        } else {
            this.callbacks.setSession(updatedSession, this.beginNextReferenceSelection);
        }
    };

    private beginNextSingleElementSelection = () => {
        const session = this.callbacks.getSession();
        const parameter = session?.singleElementParameters[session.singleElementSelectionIndex];
        if (!session || !parameter) return;
        const hasAcceptedOutputShapeTypes = !!(
            parameter.acceptedOutputShapeType || parameter.acceptedOutputShapeTypes?.length
        );
        const scope = hasAcceptedOutputShapeTypes
            ? this.engine.designServices.designElements.filter(
                (element): element is DrawnDesignElement => element instanceof DrawnDesignElement &&
                    acceptsOutputShapeType(parameter, element.outputShapeType)
            )
            : undefined;
        this.engine.beginDesignAreaSelection(
            DesignAreaSelectMode.DESIGN_ELEMENTS,
            this.handleSingleDesignElementSelected,
            scope
        );
    };

    private handleSingleDesignElementSelected = (selection: DesignAreaSelection) => {
        const session = this.callbacks.getSession();
        if (!session || !(selection instanceof DrawnDesignElement)) return;
        const singleElementSelections = [...session.singleElementSelections, selection];
        const singleElementSelectionIndex = session.singleElementSelectionIndex + 1;
        const updatedSession = { ...session, singleElementSelections, singleElementSelectionIndex };
        if (singleElementSelectionIndex < session.singleElementParameters.length) {
            this.callbacks.setSession(updatedSession, this.beginNextSingleElementSelection);
        } else if (session.elementParameters.length) {
            this.callbacks.setSession(updatedSession, this.beginNextDesignElementsSelection);
        } else {
            this.createElement(updatedSession);
        }
    };

    private beginNextDesignElementsSelection = () => {
        const session = this.callbacks.getSession();
        const parameter = session?.elementParameters[session.elementSelectionIndex];
        if (!session || !parameter) return;
        const scope = isAggregateTransformTool(session.tool)
            ? this.engine.designServices.designElements.filter(element =>
                !element.designBoard || element.designBoard === this.engine.currentDesignBoard
            )
            : undefined;
        const hasAcceptedOutputShapeTypes = !!(
            parameter.acceptedOutputShapeType || parameter.acceptedOutputShapeTypes?.length
        );
        const selectionScope = hasAcceptedOutputShapeTypes
            ? (scope ?? this.engine.designServices.designElements).filter(
                (element): element is DrawnDesignElement => element instanceof DrawnDesignElement &&
                    acceptsOutputShapeType(parameter, element.outputShapeType)
            )
            : scope;
        this.engine.beginDesignElementsSelection(
            this.handleDesignElementsSelected,
            session.elementSelections[session.elementSelectionIndex] ?? [],
            selectionScope
        );
    };

    private handleDesignElementsSelected = (elements: DrawnDesignElement[]) => {
        const session = this.callbacks.getSession();
        if (!session) return;
        if (elements.length === 0) {
            this.callbacks.onError('Select at least one design element to continue.');
            this.beginNextDesignElementsSelection();
            return;
        }
        const elementSelections = [...session.elementSelections];
        elementSelections[session.elementSelectionIndex] = elements;
        const nextIndex = session.elementSelectionIndex + 1;
        const updatedSession = { ...session, elementSelections, elementSelectionIndex: nextIndex };
        if (nextIndex < session.elementParameters.length) {
            this.callbacks.setSession(updatedSession, this.beginNextDesignElementsSelection);
        } else {
            this.createElement(updatedSession);
        }
    };

    private applyDefaultStyle(element: DrawnDesignElement): void {
        const style = this.engine.currentDesignFile?.styles.find(
            item => item.styleName === this.callbacks.getDefaultStyleName()
        );
        if (style) element.designStyle = style;
    }

    private applyDefaultLayer(element: DrawnDesignElement): void {
        if (element.drawingTool instanceof ToolImageReference) {
            if (!this.engine.currentDesignFile?.layers.some(layer => layer.layerName === REFERENCE_IMAGE_LAYER_NAME)) {
                this.engine.saveDesignLayer(REFERENCE_IMAGE_LAYER_NAME);
            }
            this.engine.assignDesignLayer(element, REFERENCE_IMAGE_LAYER_NAME);
            return;
        }
        const layer = this.engine.currentDesignFile?.layers.find(
            item => item.layerName === this.callbacks.getDefaultLayerName()
        );
        if (layer) this.engine.assignDesignLayer(element, layer.layerName);
    }

    private createElement = (session: ToolCreationSession) => {
        try {
            const inputParameters = Object.fromEntries([
                ...session.referenceParameters.map((parameter, index) => [
                    parameter.id,
                    session.referenceSelections[index]
                ]),
                ...session.singleElementParameters.map((parameter, index) => [
                    parameter.id,
                    session.singleElementSelections[index]
                ]),
                ...session.elementParameters.map((parameter, index) => [
                    parameter.id,
                    session.elementSelections[index] ?? []
                ]),
                ...Object.entries(session.creationValues ?? {})
            ]);
            if (session.elementParameters.length > 0) {
                const validationError = session.tool.validateCreationInputParameters(inputParameters);
                if (validationError) throw new Error(validationError);
            }

            const referenceValues = session.referenceSelections.map(selection => {
                if (!selection) return undefined;
                if (selection instanceof DrawnDesignElement) return selection;
                if (selection instanceof ReferencePoint2D) {
                    const owner = this.engine.designServices.designElements.find(
                        element => element instanceof DrawnDesignElement &&
                            (element.outputShape === selection || element.id === selection.label)
                    );
                    if (!(owner instanceof DrawnDesignElement)) {
                        throw new Error('The selected reference point has no owning design element.');
                    }
                    return owner;
                }

                const pointTool = this.engine.getToolLibrary().find(tool => tool instanceof ToolPointAbsolute);
                if (!pointTool) throw new Error('The absolute point tool is unavailable.');
                const pointElement = this.engine.startNewDesignElement(pointTool, this.engine.currentDesignBoard) as DrawnDesignElement;
                this.applyDefaultStyle(pointElement);
                this.applyDefaultLayer(pointElement);
                pointElement.setInputParameterValue('X', selection.x, false);
                pointElement.setInputParameterValue('Y', selection.y, false);
                this.engine.applyDataChange(pointElement);
                if (!(pointElement.outputShape instanceof ReferencePoint2D)) {
                    throw new Error('Could not create a reference point at that location.');
                }
                return pointElement;
            });

            if (isAggregateTransformTool(session.tool)) {
                const parameters = Object.fromEntries(
                    (session.creationValueParameters ?? []).map(parameter => [
                        parameter.id,
                        parameter.inputType === ToolInputParameterType.BOOLEAN
                            ? session.creationValues?.[parameter.id] === true
                            : session.creationValues?.[parameter.id]
                    ])
                );
                const controlElements = referenceValues.filter(
                    (element): element is DrawnDesignElement => element instanceof DrawnDesignElement
                );
                const copies = this.engine.createTransformedCopies(
                    session.tool.id,
                    session.elementSelections[0] ?? [],
                    parameters,
                    controlElements
                );
                for (const copy of copies) this.applyDefaultLayer(copy);
                this.callbacks.onCreated(copies[0]);
                return;
            }

            const designElement = this.engine.startNewDesignElement(
                session.tool,
                this.engine.currentDesignBoard
            ) as DrawnDesignElement;
            this.applyDefaultStyle(designElement);
            this.applyDefaultLayer(designElement);
            session.referenceParameters.forEach((parameter, index) => {
                designElement.setInputParameterValue(parameter.id, referenceValues[index], false);
            });
            session.singleElementParameters.forEach((parameter, index) => {
                designElement.setInputParameterValue(parameter.id, session.singleElementSelections[index], false);
            });
            session.elementParameters.forEach((parameter, index) => {
                designElement.setInputParameterValue(parameter.id, session.elementSelections[index] ?? [], false);
            });
            this.engine.applyDataChange(designElement);
            this.callbacks.onCreated(designElement);
        } catch (error) {
            this.engine.cancelDesignAreaSelection();
            this.callbacks.setSession(undefined);
            this.callbacks.onError(error instanceof Error ? error.message : 'Could not create the design element.');
        }
    };
}