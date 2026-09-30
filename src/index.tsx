import { Component, render } from 'preact';
import Router, { Link } from 'preact-router';

import './style.scss';
import { DesignAreaSelectMode, PatternEngine, type DesignAreaSelection } from './model/engine';
import { ToolPalette, PropertyInspector, SidebarSection, ElementSearch, ZoomToFitButton, ToastNotification, ModalDialog, type ToastType } from './ui/ui-components';
import { DesignParametersPage } from './ui/design-parameters-page';
import { DesignSetupPage, syncElementLabelCss } from './ui/design-setup-page';
import { PatternPiecesPage } from './ui/pattern-pieces-page';
import { PatternPrintPage } from './ui/pattern-print-page';
import { DrawnDesignElement, DrawingTool, DrawingToolParameter, ToolInputParameterType, DesignStyle, LineStyleDescriptor, TransformOperationElement } from './model/model';
import { ValueExpression } from './model/value-expression';
import { Point2D } from './model/geometry';
import { ReferencePoint2D } from './model/shapes';
import { ToolPointAbsolute, ToolReflectCopy, ToolRotateCopy, ToolTranslateCopy, ToolTranslatedCopy } from './model/tools';

type ToolCreationSession = {
    tool: DrawingTool;
    referenceParameters: DrawingToolParameter[];
    referenceSelections: DesignAreaSelection[];
    singleElementParameters: DrawingToolParameter[];
    singleElementSelections: DrawnDesignElement[];
    singleElementSelectionIndex: number;
    elementParameters: DrawingToolParameter[];
    elementSelections: DrawnDesignElement[][];
    elementSelectionIndex: number;
    creationValueParameters?: DrawingToolParameter[];
    creationValues?: Record<string, any>;
};

function isAggregateTransformTool(tool: DrawingTool): tool is ToolTranslateCopy | ToolRotateCopy | ToolReflectCopy {
    return tool instanceof ToolTranslateCopy || tool instanceof ToolRotateCopy || tool instanceof ToolReflectCopy;
}

type DesignWorkspaceProps = {
    path?: string;
    patternEngine: PatternEngine;
    selectedElement?: DrawnDesignElement;
    designStyles: DesignStyle[];
    toolPalettePosition: { x: number; y: number };
    isToolPaletteDragging: boolean;
    creationSession?: ToolCreationSession;
    toolPaletteRef: (element: HTMLDivElement | null) => void;
    onToolSelect: (tool: DrawingTool) => void;
    onParameterChange: (paramId: string, value: any) => void;
    onParameterCommit: () => void;
    onDesignElementsSelect: (paramId: string, value: any) => void;
    onCreationParameterChange: (paramId: string, value: any) => void;
    onStyleChange: (designStyle: DesignStyle | undefined, localStyle: LineStyleDescriptor) => void;
    onElementDelete: (element: DrawnDesignElement) => void;
    onZoomToFit: () => void;
    onToolPalettePointerDown: (event: PointerEvent) => void;
    onToolPalettePointerMove: (event: PointerEvent) => void;
    onToolPalettePointerUp: (event: PointerEvent) => void;
    onToolPaletteKeyDown: (event: KeyboardEvent) => void;
};

function DesignWorkspace(props: DesignWorkspaceProps) {
    const {
        patternEngine,
        selectedElement,
        toolPalettePosition,
        isToolPaletteDragging,
        creationSession
    } = props;
    const nextReferenceParameter = creationSession?.referenceParameters[creationSession.referenceSelections.length];
    const nextSingleElementParameter = creationSession && !nextReferenceParameter
        ? creationSession.singleElementParameters[creationSession.singleElementSelectionIndex]
        : undefined;
    const nextDesignElementsParameter = creationSession && !nextReferenceParameter && !nextSingleElementParameter
        ? creationSession.elementParameters[creationSession.elementSelectionIndex]
        : undefined;

    return (
        <>
            <div class="sidebar-right">
                <SidebarSection title="Property Inspector">
                    <PropertyInspector
                        selectedElement={selectedElement}
                        designStyles={props.designStyles}
                        onParameterChange={props.onParameterChange}
                        onParameterCommit={props.onParameterCommit}
                        onDesignElementsSelect={props.onDesignElementsSelect}
                        onStyleChange={props.onStyleChange}
                        onElementDelete={props.onElementDelete}
                        getExpressionBuilderContext={elementId => patternEngine.getExpressionBuilderContextForElementId(elementId)}
                    />
                </SidebarSection>
                <SidebarSection title="Find Element" initiallyOpen={false}>
                    <div class="element-search-controls">
                        <ElementSearch
                            elements={patternEngine.designServices.designElements.filter(
                                (element): element is DrawnDesignElement =>
                                    element instanceof DrawnDesignElement && !!element.outputShape
                            )}
                            onZoomToElement={elementId => patternEngine.zoomToDesignElements([elementId])}
                        />
                        <ZoomToFitButton onZoomToFit={props.onZoomToFit} />
                    </div>
                </SidebarSection>
            </div>
            <div
                ref={props.toolPaletteRef}
                class={`floating-tool-palette${isToolPaletteDragging ? ' is-dragging' : ''}`}
                style={{ left: `${toolPalettePosition.x}px`, top: `${toolPalettePosition.y}px` }}
            >
                <button
                    type="button"
                    class="floating-tool-palette-handle"
                    aria-label="Move tool palette"
                    onPointerDown={props.onToolPalettePointerDown}
                    onPointerMove={props.onToolPalettePointerMove}
                    onPointerUp={props.onToolPalettePointerUp}
                    onPointerCancel={props.onToolPalettePointerUp}
                    onKeyDown={props.onToolPaletteKeyDown}
                >
                    Tool Palette
                </button>
                <div class="floating-tool-palette-content">
                    {nextReferenceParameter && (
                        <div class="tool-creation-prompt" role="status">
                            Select {nextReferenceParameter.name} from a reference point, or hold Shift and click a canvas location. Press Esc to cancel.
                        </div>
                    )}
                    {nextDesignElementsParameter && (
                        <div class="tool-creation-prompt" role="status">
                            {creationSession?.creationValueParameters?.map(parameter => (
                                <label class="tool-creation-value" key={parameter.id}>
                                    <span>{parameter.name}</span>
                                    <input
                                        type="number"
                                        value={creationSession.creationValues?.[parameter.id] ?? ''}
                                        step="any"
                                        onInput={event => props.onCreationParameterChange(
                                            parameter.id,
                                            (event.currentTarget as HTMLInputElement).value
                                        )}
                                    />
                                </label>
                            ))}
                            Select {nextDesignElementsParameter.name} by clicking or dragging over design elements. Press Enter to finish, or Esc to cancel.
                        </div>
                    )}
                    {nextSingleElementParameter && (
                        <div class="tool-creation-prompt" role="status">
                            Select {nextSingleElementParameter.name} by clicking a design element. Press Esc to cancel.
                        </div>
                    )}
                    <ToolPalette
                        tools={patternEngine.getToolLibrary()}
                        onToolSelect={props.onToolSelect}
                        buttonSize={32}
                    />
                </div>
            </div>
        </>
    );
}

class App extends Component<
    { patternEngine: PatternEngine },
    {
        selectedElement?: DrawnDesignElement;
        toast?: { message: string; type: ToastType };
        toolPalettePosition: { x: number; y: number };
        isToolPaletteDragging: boolean;
        creationSession?: ToolCreationSession;
        currentPath: string;
        isFileMenuOpen: boolean;
        isLoadModalOpen: boolean;
        isFileDropActive: boolean;
    }
> {
    private pendingParameterIds = new Set<string>();
    private pendingTransformOperation?: TransformOperationElement;
    private toastTimeout?: ReturnType<typeof setTimeout>;
    private toolPaletteElement?: HTMLDivElement;
    private toolPaletteDrag?: { pointerId: number; offsetX: number; offsetY: number };
    private jsonFileInput?: HTMLInputElement;

    constructor(props: { patternEngine: PatternEngine }) {
        super(props);
        this.state = {
            selectedElement: undefined,
            toolPalettePosition: { x: 16, y: 16 },
            isToolPaletteDragging: false,
            currentPath: window.location.pathname,
            isFileMenuOpen: false,
            isLoadModalOpen: false,
            isFileDropActive: false,
        };
        this.setupEventListeners();
    }

    setupEventListeners() {
        const { designServices } = this.props.patternEngine;
        if (designServices?.emitter) {
            designServices.emitter.on('User:ElementClicked', ({ designElement }) => {
                this.handleParameterCommit();
                this.setState({ selectedElement: designElement });
            });
            designServices.emitter.on('User:ElementsSelected', ({ designElements }) => {
                this.handleParameterCommit();
                this.setState({ selectedElement: designElements.length === 1 ? designElements[0] : undefined });
            });
            designServices.emitter.on('DesignElement:Deleted', designElement => {
                if (this.state.selectedElement?.id === designElement.id) {
                    this.setState({ selectedElement: undefined });
                }
            });
        }
    }

    handleElementDelete = (designElement: DrawnDesignElement) => {
        if (!this.props.patternEngine.deleteDesignElement(designElement)) {
            this.showToast('This element cannot be deleted while other elements depend on it.', 'error');
        }
    };

    handleToolSelect = (tool: DrawingTool) => {
        this.props.patternEngine.cancelDesignAreaSelection();
        const referenceParameters = tool.getToolParameters().filter(
            (parameter: DrawingToolParameter) => parameter.inputType === ToolInputParameterType.REFERENCEPOINT
        );
        const singleElementParameters = tool.getToolParameters().filter(
            (parameter: DrawingToolParameter) => parameter.inputType === ToolInputParameterType.DESIGN_ELEMENT
        );
        const elementParameters = tool.getToolParameters().filter(
            (parameter: DrawingToolParameter) => parameter.inputType === ToolInputParameterType.DESIGN_ELEMENTS
        );
        const creationValueParameters = isAggregateTransformTool(tool)
            ? tool.getToolParameters().filter(parameter => parameter.inputType === ToolInputParameterType.NUMBER)
            : undefined;
        const creationValues = creationValueParameters
            ? Object.fromEntries(creationValueParameters.map(parameter => [parameter.id, parameter.defaultValue ?? '']))
            : undefined;
        if (referenceParameters.length === 0 && singleElementParameters.length === 0 && elementParameters.length === 0) {
            this.createToolElement({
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
            });
            return;
        }

        this.setState({
            creationSession: {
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
            }
        }, referenceParameters.length
            ? this.beginNextReferenceSelection
            : singleElementParameters.length
                ? this.beginNextSingleElementSelection
                : this.beginNextDesignElementsSelection);
    };

    beginNextReferenceSelection = () => {
        const session = this.state.creationSession;
        if (!session) return;
        const requiresReferencePoint = session.tool instanceof ToolRotateCopy || session.tool instanceof ToolReflectCopy;
        this.props.patternEngine.beginDesignAreaSelection(
            requiresReferencePoint ? DesignAreaSelectMode.REFERENCE_POINT : DesignAreaSelectMode.REFERENCE_POINT_OR_LOCATION,
            this.handleReferencePointSelected
        );
    };

    handleReferencePointSelected = (selection: DesignAreaSelection) => {
        const session = this.state.creationSession;
        if (!session) return;

        const referenceSelections = [...session.referenceSelections, selection];
        const updatedSession = { ...session, referenceSelections };
        if (referenceSelections.length === session.referenceParameters.length) {
            if (session.singleElementParameters.length) {
                this.setState({ creationSession: updatedSession }, this.beginNextSingleElementSelection);
            } else if (session.elementParameters.length) {
                this.setState({ creationSession: updatedSession }, this.beginNextDesignElementsSelection);
            } else {
                this.createToolElement(updatedSession);
            }
        } else {
            this.setState({ creationSession: updatedSession }, this.beginNextReferenceSelection);
        }
    };

    beginNextSingleElementSelection = () => {
        const session = this.state.creationSession;
        if (!session?.singleElementParameters[session.singleElementSelectionIndex]) return;
        this.props.patternEngine.beginDesignAreaSelection(
            DesignAreaSelectMode.DESIGN_ELEMENTS,
            this.handleSingleDesignElementSelected
        );
    };

    handleSingleDesignElementSelected = (selection: DesignAreaSelection) => {
        const session = this.state.creationSession;
        if (!session || !(selection instanceof DrawnDesignElement)) return;

        const singleElementSelections = [...session.singleElementSelections, selection];
        const singleElementSelectionIndex = session.singleElementSelectionIndex + 1;
        const updatedSession = { ...session, singleElementSelections, singleElementSelectionIndex };
        if (singleElementSelectionIndex < session.singleElementParameters.length) {
            this.setState({ creationSession: updatedSession }, this.beginNextSingleElementSelection);
        } else if (session.elementParameters.length) {
            this.setState({ creationSession: updatedSession }, this.beginNextDesignElementsSelection);
        } else {
            this.createToolElement(updatedSession);
        }
    };

    beginNextDesignElementsSelection = () => {
        const session = this.state.creationSession;
        const parameter = session?.elementParameters[session.elementSelectionIndex];
        if (!session || !parameter) return;
        const scope = isAggregateTransformTool(session.tool)
            ? this.props.patternEngine.designServices.designElements.filter(element =>
                !element.designBoard || element.designBoard === this.props.patternEngine.currentDesignBoard
            )
            : undefined;
        this.props.patternEngine.beginDesignElementsSelection(
            this.handleDesignElementsSelected,
            session.elementSelections[session.elementSelectionIndex] ?? [],
            scope
        );
    };

    handleDesignElementsSelected = (elements: DrawnDesignElement[]) => {
        const session = this.state.creationSession;
        if (!session) return;
        if (elements.length === 0) {
            this.showToast('Select at least one design element to continue.', 'error');
            this.beginNextDesignElementsSelection();
            return;
        }

        const elementSelections = [...session.elementSelections];
        elementSelections[session.elementSelectionIndex] = elements;
        const nextIndex = session.elementSelectionIndex + 1;
        const updatedSession = { ...session, elementSelections, elementSelectionIndex: nextIndex };
        if (nextIndex < session.elementParameters.length) {
            this.setState({ creationSession: updatedSession }, this.beginNextDesignElementsSelection);
        } else {
            this.createToolElement(updatedSession);
        }
    };

    createToolElement = (session: ToolCreationSession) => {
        const { patternEngine } = this.props;
        try {
            const referenceValues = session.referenceSelections.map(selection => {
                if (selection instanceof ReferencePoint2D) {
                    const owner = patternEngine.designServices.designElements.find(
                        element => element instanceof DrawnDesignElement &&
                            (element.outputShape === selection || element.id === selection.label)
                    );
                    if (!(owner instanceof DrawnDesignElement)) {
                        throw new Error('The selected reference point has no owning design element.');
                    }
                    return owner;
                }

                const pointTool = patternEngine.getToolLibrary().find(tool => tool instanceof ToolPointAbsolute);
                if (!pointTool) throw new Error('The absolute point tool is unavailable.');

                const pointElement = patternEngine.startNewDesignElement(pointTool, patternEngine.currentDesignBoard) as DrawnDesignElement;
                pointElement.setInputParameterValue('X', selection.x, false);
                pointElement.setInputParameterValue('Y', selection.y, false);
                patternEngine.applyDataChange(pointElement);
                if (!(pointElement.outputShape instanceof ReferencePoint2D)) {
                    throw new Error('Could not create a reference point at that location.');
                }
                return pointElement;
            });

            if (isAggregateTransformTool(session.tool)) {
                const parameters = Object.fromEntries(
                    (session.creationValueParameters ?? []).map(parameter => [
                        parameter.id,
                        Number(session.creationValues?.[parameter.id])
                    ])
                );
                const controlElements = referenceValues.filter(
                    (element): element is DrawnDesignElement => element instanceof DrawnDesignElement
                );
                const copies = patternEngine.createTransformedCopies(
                    session.tool.id,
                    session.elementSelections[0] ?? [],
                    parameters,
                    controlElements
                );
                this.setState({ selectedElement: copies[0], creationSession: undefined });
                return;
            }

            const designElement = patternEngine.startNewDesignElement(
                session.tool,
                patternEngine.currentDesignBoard
            ) as DrawnDesignElement;
            session.referenceParameters.forEach((parameter, index) => {
                designElement.setInputParameterValue(parameter.id, referenceValues[index], false);
            });
            session.singleElementParameters.forEach((parameter, index) => {
                designElement.setInputParameterValue(parameter.id, session.singleElementSelections[index], false);
            });
            session.elementParameters.forEach((parameter, index) => {
                designElement.setInputParameterValue(parameter.id, session.elementSelections[index] ?? [], false);
            });
            patternEngine.applyDataChange(designElement);
            this.setState({ selectedElement: designElement, creationSession: undefined });
        } catch (error) {
            patternEngine.cancelDesignAreaSelection();
            this.setState({ creationSession: undefined });
            const message = error instanceof Error ? error.message : 'Could not create the design element.';
            this.showToast(message, 'error');
        }
    };

    handleCreationParameterChange = (paramId: string, value: any) => {
        const session = this.state.creationSession;
        if (!session) return;
        this.setState({
            creationSession: {
                ...session,
                creationValues: { ...session.creationValues, [paramId]: value }
            }
        });
    };

    handleWindowKeyDown = (event: KeyboardEvent) => {
        const isMac = /Mac|iPhone|iPad|iPod/.test(navigator.platform);
        const isSaveShortcut = event.key.toLowerCase() === 's' && !event.altKey && !event.shiftKey &&
            (isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey);
        if (isSaveShortcut) {
            event.preventDefault();
            this.handleFileDownload();
            return;
        }
        if (event.key === 'Enter' && !(event.target instanceof HTMLInputElement) &&
            this.props.patternEngine.completeDesignElementsSelection()) {
            event.preventDefault();
            return;
        }
        if (event.key !== 'Escape') return;
        if (this.state.creationSession) {
            event.preventDefault();
            this.props.patternEngine.cancelDesignAreaSelection();
            this.setState({ creationSession: undefined });
        } else if (this.props.patternEngine.cancelDesignElementsSelection()) {
            event.preventDefault();
        }
    };

    handleToolPalettePointerDown = (event: PointerEvent) => {
        if (event.button !== 0) return;
        event.preventDefault();
        this.toolPaletteDrag = {
            pointerId: event.pointerId,
            offsetX: event.clientX - this.state.toolPalettePosition.x,
            offsetY: event.clientY - this.state.toolPalettePosition.y,
        };
        (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
        this.setState({ isToolPaletteDragging: true });
    };

    handleToolPalettePointerMove = (event: PointerEvent) => {
        const drag = this.toolPaletteDrag;
        if (!drag || drag.pointerId !== event.pointerId) return;

        const maxX = Math.max(0, window.innerWidth - (this.toolPaletteElement?.offsetWidth ?? 0));
        const maxY = Math.max(0, window.innerHeight - (this.toolPaletteElement?.offsetHeight ?? 0));
        const x = Math.min(maxX, Math.max(0, event.clientX - drag.offsetX));
        const y = Math.min(maxY, Math.max(0, event.clientY - drag.offsetY));
        this.setState({ toolPalettePosition: { x, y } });
    };

    handleToolPalettePointerUp = (event: PointerEvent) => {
        if (this.toolPaletteDrag?.pointerId !== event.pointerId) return;
        this.toolPaletteDrag = undefined;
        this.setState({ isToolPaletteDragging: false });
    };

    handleToolPaletteKeyDown = (event: KeyboardEvent) => {
        const offsets: Record<string, { x: number; y: number }> = {
            ArrowUp: { x: 0, y: -10 },
            ArrowDown: { x: 0, y: 10 },
            ArrowLeft: { x: -10, y: 0 },
            ArrowRight: { x: 10, y: 0 },
        };
        const offset = offsets[event.key];
        if (!offset) return;

        event.preventDefault();
        const maxX = Math.max(0, window.innerWidth - (this.toolPaletteElement?.offsetWidth ?? 0));
        const maxY = Math.max(0, window.innerHeight - (this.toolPaletteElement?.offsetHeight ?? 0));
        const { x, y } = this.state.toolPalettePosition;
        this.setState({
            toolPalettePosition: {
                x: Math.min(maxX, Math.max(0, x + offset.x)),
                y: Math.min(maxY, Math.max(0, y + offset.y)),
            },
        });
    };

    handleParameterChange = (paramId: string, value: any) => {
        const { selectedElement } = this.state;
        if (selectedElement) {
            if (selectedElement.drawingTool instanceof ToolTranslatedCopy) {
                const operation = selectedElement.inputParameters.find(input => input.id === 'Operation')?.value;
                if (operation instanceof TransformOperationElement && (
                    paramId in operation.parameters || operation.referenceElementParameterIds.includes(paramId)
                )) {
                    try {
                        if (operation.referenceElementParameterIds.includes(paramId)) {
                            const referenceElement = value instanceof DrawnDesignElement
                                ? value
                                : selectedElement.designServices?.designElements.find(element =>
                                    element instanceof DrawnDesignElement &&
                                    (element.id === (value as ReferencePoint2D)?.label || element.outputShape === value)
                                );
                            if (!(referenceElement instanceof DrawnDesignElement)) {
                                throw new Error('Select a valid reference point.');
                            }
                            operation.setReferenceElement(paramId, referenceElement);
                        } else {
                            operation.setParameterValue(paramId, value);
                        }
                        this.pendingTransformOperation = operation;
                        this.setState({ selectedElement });
                    } catch (error) {
                        this.showToast(error instanceof Error ? error.message : 'Could not update the transform.');
                    }
                    return;
                }
            }
            selectedElement.setInputParameterValue(paramId, value, false);
            this.pendingParameterIds.add(paramId);
            this.setState({ selectedElement });
        }
    };

    handleParameterCommit = () => {
        const { selectedElement } = this.state;
        if (this.pendingTransformOperation) {
            const operation = this.pendingTransformOperation;
            this.pendingTransformOperation = undefined;
            try {
                this.props.patternEngine.applyDataChange(operation);
                this.setState({ selectedElement });
            } catch (error) {
                this.showToast(error instanceof Error ? error.message : 'Could not update the transform.');
            }
            return;
        }
        if (!selectedElement || this.pendingParameterIds.size === 0) return;

        const changedParameterIds = this.pendingParameterIds;
        this.pendingParameterIds = new Set<string>();
        let updateError: unknown;
        try {
            this.props.patternEngine.applyDataChange(selectedElement);
        } catch (error) {
            updateError = error;
        }

        const failedExpression = selectedElement.inputParameters.find(input =>
            changedParameterIds.has(input.id) &&
            input.value instanceof ValueExpression &&
            !input.value.isExpressionValid()
        );
        const failedExpressionValue = failedExpression?.value;
        if (failedExpression && failedExpressionValue instanceof ValueExpression) {
            const parameter = selectedElement.drawingTool?.getToolParameters().find(item => item.id === failedExpression.id);
            const reason = failedExpressionValue.errorMessage || 'Expression could not be evaluated.';
            this.showToast(`${parameter?.name || failedExpression.id}: ${reason}`, 'error');
        } else if (updateError) {
            const message = updateError instanceof Error ? updateError.message : 'The parameter update failed.';
            this.showToast(message, 'error');
        }

        this.setState({ selectedElement });
    };

    handleDesignElementsParameterSelect = (paramId: string, currentValue: any) => {
        const selectedElement = this.state.selectedElement;
        if (!selectedElement) return;
        this.handleParameterCommit();
        const initialElements = Array.isArray(currentValue)
            ? currentValue.filter((element): element is DrawnDesignElement => element instanceof DrawnDesignElement)
            : [];
        const scope = selectedElement.designServices?.getElementsInScopeForElementId(selectedElement.id);
        this.props.patternEngine.beginDesignElementsSelection(elements => {
            if (elements.length === 0) {
                this.setState({ selectedElement });
                this.showToast('Select at least one design element.', 'error');
                return;
            }
            selectedElement.setInputParameterValue(paramId, elements, false);
            this.pendingParameterIds.add(paramId);
            this.setState({ selectedElement }, this.handleParameterCommit);
        }, initialElements, scope);
    };

    handleElementStyleChange = (designStyle: DesignStyle | undefined, localStyle: LineStyleDescriptor) => {
        const { selectedElement } = this.state;
        if (!selectedElement) return;

        selectedElement.designStyle = designStyle;
        selectedElement.localStyle = localStyle;
        try {
            this.props.patternEngine.applyDataChange(selectedElement);
            this.setState({ selectedElement });
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Could not update the element style.';
            this.showToast(message, 'error');
        }
    };

    showToast = (message: string, type: ToastType = 'info') => {
        if (this.toastTimeout) clearTimeout(this.toastTimeout);
        this.setState({ toast: { message: message.replace(/\s+/g, ' ').slice(0, 140), type } });
        this.toastTimeout = setTimeout(() => this.setState({ toast: undefined }), 3500);
    };

    handleFileDownload = () => {
        try {
            const json = this.props.patternEngine.saveDesignFileToJSON();
            const filename = (this.props.patternEngine.currentDesignFile?.designName || 'pattern-design')
                .replace(/[^a-z0-9_-]+/gi, '-') + '.json';
            const downloadUrl = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
            const link = document.createElement('a');
            link.href = downloadUrl;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            link.remove();
            URL.revokeObjectURL(downloadUrl);
            this.setState({ isFileMenuOpen: false });
        } catch (error) {
            this.showToast(error instanceof Error ? error.message : 'Could not save the design file.', 'error');
        }
    };

    handleJSONFileLoad = async (file?: File) => {
        if (!file) return;
        try {
            const json = await file.text();
            this.props.patternEngine.loadDesignFileFromJSON(json);
            syncElementLabelCss(this.props.patternEngine);
            this.pendingParameterIds.clear();
            this.setState({
                selectedElement: undefined,
                isLoadModalOpen: false,
                isFileMenuOpen: false,
                isFileDropActive: false
            });
            this.showToast(`Loaded ${file.name}`, 'success');
        } catch (error) {
            this.setState({ isFileDropActive: false });
            this.showToast(error instanceof Error ? error.message : 'Could not load the design file.', 'error');
        }
    };

    handleFileDrop = (event: DragEvent) => {
        event.preventDefault();
        this.setState({ isFileDropActive: false });
        void this.handleJSONFileLoad(event.dataTransfer?.files[0]);
    };

    componentWillUnmount() {
        if (this.toastTimeout) clearTimeout(this.toastTimeout);
        window.removeEventListener('keydown', this.handleWindowKeyDown);
    }

    componentDidMount() {
        window.addEventListener('keydown', this.handleWindowKeyDown);
        this.setRouteClass(window.location.pathname);
    }

    setRouteClass = (path: string) => {
        document.body.classList.toggle('parameters-page-active', path === '/parameters');
        document.body.classList.toggle('design-setup-page-active', path === '/setup');
        document.body.classList.toggle('pattern-pieces-page-active', path === '/pieces');
        document.body.classList.toggle('pattern-print-page-active', path === '/print');
    };

    handleRouteChange = ({ url }: { url: string }) => {
        this.setRouteClass(url);
        this.setState({ currentPath: url });
    };

    selectElement = (element: DrawnDesignElement) => {
        this.setState({ selectedElement: element });
    };

    render() {
        const { patternEngine } = this.props;
        const {
            selectedElement,
            toast,
            toolPalettePosition,
            isToolPaletteDragging,
            creationSession,
            currentPath,
            isFileMenuOpen,
            isLoadModalOpen,
            isFileDropActive
        } = this.state;

        return (
            <div class="app-shell">
                <nav class="app-navigation" aria-label="Main navigation">
                    <Link href="/design" class={currentPath === '/parameters' || currentPath === '/setup' || currentPath === '/pieces' || currentPath === '/print' ? '' : 'active'}>Design</Link>
                    <Link href="/parameters" class={currentPath === '/parameters' ? 'active' : ''}>Parameters</Link>
                    <Link href="/setup" class={currentPath === '/setup' ? 'active' : ''}>Setup</Link>
                    <Link href="/pieces" class={currentPath === '/pieces' ? 'active' : ''}>Pieces</Link>
                    <Link href="/print" class={currentPath === '/print' ? 'active' : ''}>Print</Link>
                    <div
                        class="file-menu"
                        onBlur={event => {
                            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                                this.setState({ isFileMenuOpen: false });
                            }
                        }}
                    >
                        <button
                            type="button"
                            class="file-menu-trigger"
                            aria-label="File menu"
                            aria-haspopup="menu"
                            aria-expanded={isFileMenuOpen}
                            onClick={() => this.setState({ isFileMenuOpen: !isFileMenuOpen })}
                        >
                            <span />
                            <span />
                            <span />
                        </button>
                        {isFileMenuOpen && (
                            <div class="file-menu-popup" role="menu">
                                <button type="button" role="menuitem" onClick={this.handleFileDownload}>
                                    Download JSON
                                </button>
                                <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => this.setState({ isFileMenuOpen: false, isLoadModalOpen: true })}
                                >
                                    Load JSON file
                                </button>
                            </div>
                        )}
                    </div>
                </nav>
                <div class="app-route-content">
                    <Router onChange={this.handleRouteChange}>
                        <DesignWorkspace
                            path="/"
                            patternEngine={patternEngine}
                            selectedElement={selectedElement}
                            designStyles={patternEngine.currentDesignFile?.styles ?? []}
                            toolPalettePosition={toolPalettePosition}
                            isToolPaletteDragging={isToolPaletteDragging}
                            creationSession={creationSession}
                            toolPaletteRef={element => { this.toolPaletteElement = element ?? undefined; }}
                            onToolSelect={this.handleToolSelect}
                            onParameterChange={this.handleParameterChange}
                            onParameterCommit={this.handleParameterCommit}
                            onDesignElementsSelect={this.handleDesignElementsParameterSelect}
                            onCreationParameterChange={this.handleCreationParameterChange}
                            onStyleChange={this.handleElementStyleChange}
                            onElementDelete={this.handleElementDelete}
                            onZoomToFit={() => patternEngine.zoomToFitAll()}
                            onToolPalettePointerDown={this.handleToolPalettePointerDown}
                            onToolPalettePointerMove={this.handleToolPalettePointerMove}
                            onToolPalettePointerUp={this.handleToolPalettePointerUp}
                            onToolPaletteKeyDown={this.handleToolPaletteKeyDown}
                        />
                        <DesignWorkspace
                            path="/design"
                            patternEngine={patternEngine}
                            selectedElement={selectedElement}
                            designStyles={patternEngine.currentDesignFile?.styles ?? []}
                            toolPalettePosition={toolPalettePosition}
                            isToolPaletteDragging={isToolPaletteDragging}
                            creationSession={creationSession}
                            toolPaletteRef={element => { this.toolPaletteElement = element ?? undefined; }}
                            onToolSelect={this.handleToolSelect}
                            onParameterChange={this.handleParameterChange}
                            onParameterCommit={this.handleParameterCommit}
                            onDesignElementsSelect={this.handleDesignElementsParameterSelect}
                            onCreationParameterChange={this.handleCreationParameterChange}
                            onStyleChange={this.handleElementStyleChange}
                            onElementDelete={this.handleElementDelete}
                            onZoomToFit={() => patternEngine.zoomToFitAll()}
                            onToolPalettePointerDown={this.handleToolPalettePointerDown}
                            onToolPalettePointerMove={this.handleToolPalettePointerMove}
                            onToolPalettePointerUp={this.handleToolPalettePointerUp}
                            onToolPaletteKeyDown={this.handleToolPaletteKeyDown}
                        />
                        <DesignParametersPage path="/parameters" patternEngine={patternEngine} />
                        <DesignSetupPage path="/setup" patternEngine={patternEngine} />
                        <PatternPiecesPage path="/pieces" patternEngine={patternEngine} />
                        <PatternPrintPage path="/print" patternEngine={patternEngine} />
                    </Router>
                </div>
                <ToastNotification message={toast?.message} type={toast?.type} />
                <ModalDialog
                    isOpen={isLoadModalOpen}
                    title="Load design from JSON"
                    onClose={() => this.setState({ isLoadModalOpen: false, isFileDropActive: false })}
                    size="medium"
                >
                    <div
                        class={`json-file-dropzone${isFileDropActive ? ' is-active' : ''}`}
                        onDragOver={event => {
                            event.preventDefault();
                            this.setState({ isFileDropActive: true });
                        }}
                        onDragLeave={event => {
                            if (event.currentTarget === event.target) this.setState({ isFileDropActive: false });
                        }}
                        onDrop={this.handleFileDrop}
                    >
                        <p>Drop a design JSON file here</p>
                        <span>or</span>
                        <button type="button" class="json-file-picker" onClick={() => this.jsonFileInput?.click()}>
                            Choose JSON file
                        </button>
                        <input
                            ref={element => { this.jsonFileInput = element ?? undefined; }}
                            class="json-file-input"
                            type="file"
                            accept=".json,application/json"
                            aria-label="Choose a JSON design file"
                            onChange={event => {
                                const input = event.currentTarget as HTMLInputElement;
                                void this.handleJSONFileLoad(input.files?.[0]);
                                input.value = '';
                            }}
                        />
                    </div>
                </ModalDialog>
            </div>
        );
    }
}



let patternEngine = new PatternEngine('render-view');
patternEngine.loadTools();
console.log(patternEngine);
patternEngine.newDesignFile();
console.log('Pattern engine initialized');
globalThis.patternEngine = patternEngine;
render(<App patternEngine={patternEngine} />, document.getElementById('app'));