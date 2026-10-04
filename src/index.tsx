import { Component, render } from 'preact';
import { createPortal } from 'preact/compat';
import Router, { Link, route } from 'preact-router';

import './style.scss';
import { appConfig } from './app-config';
import { DesignAreaSelectMode, PatternEngine, type DesignAreaSelection } from './model/engine';
import { ToolPalette, PropertyInspector, SidebarSection, ElementSearch, ZoomToFitButton, ToastNotification, ModalDialog, type ToastType } from './ui/ui-components';
import { DesignParametersPage } from './ui/design-parameters-page';
import { DesignSetupPage, syncElementLabelCss } from './ui/design-setup-page';
import { applyUiTheme, loadUiTheme, type UiTheme } from './ui/theme';
import { PatternPiecesPage } from './ui/pattern-pieces-page';
import { PatternPrintPage } from './ui/pattern-print-page';
import { DrawnDesignElement, DrawingTool, DrawingToolParameter, ToolInputParameterType, DesignStyle, LineStyleDescriptor, TransformOperationElement } from './model/model';
import { ValueExpression } from './model/value-expression';
import { Point2D } from './model/geometry';
import { ReferencePoint2D } from './model/shapes';
import { ToolPointAbsolute, ToolReflectCopy, ToolRotateCopy, ToolTranslateCopy, ToolTranslatedCopy } from './model/tools';
import { BROWSER_AGENT_API_CHANGE_EVENT, createBrowserAgentApi, shouldEnableBrowserAgentApi } from './model/browser-agent-api';

declare global {
    interface Window {
        patternCad?: ReturnType<typeof createBrowserAgentApi>;
    }
}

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
    focusExpressionParameterRequest: number;
    designStyles: DesignStyle[];
    toolPalettePosition: { x: number; y: number };
    isToolPaletteDragging: boolean;
    controlToolbarPosition: { x: number; y: number };
    isControlToolbarDragging: boolean;
    isControlToolbarCollapsed: boolean;
    defaultDesignStyleName: string;
    creationSession?: ToolCreationSession;
    toolPaletteRef: (element: HTMLDivElement | null) => void;
    controlToolbarRef: (element: HTMLDivElement | null) => void;
    onToolSelect: (tool: DrawingTool) => void;
    onDefaultDesignStyleChange: (styleName: string) => void;
    onControlToolbarToggle: () => void;
    onParameterChange: (paramId: string, value: any) => void;
    onParameterCommit: () => void;
    onDesignElementsSelect: (paramId: string, value: any, append?: boolean) => void;
    onCreationParameterChange: (paramId: string, value: any) => void;
    onStyleChange: (designStyle: DesignStyle | undefined, localStyle: LineStyleDescriptor) => void;
    onElementDelete: (element: DrawnDesignElement) => void;
    onZoomToFit: () => void;
    onToolPalettePointerDown: (event: PointerEvent) => void;
    onToolPalettePointerMove: (event: PointerEvent) => void;
    onToolPalettePointerUp: (event: PointerEvent) => void;
    onToolPaletteKeyDown: (event: KeyboardEvent) => void;
    onControlToolbarPointerDown: (event: PointerEvent) => void;
    onControlToolbarPointerMove: (event: PointerEvent) => void;
    onControlToolbarPointerUp: (event: PointerEvent) => void;
    onControlToolbarKeyDown: (event: KeyboardEvent) => void;
};

function DesignWorkspace(props: DesignWorkspaceProps) {
    const {
        patternEngine,
        selectedElement,
        toolPalettePosition,
        isToolPaletteDragging,
        controlToolbarPosition,
        isControlToolbarDragging,
        isControlToolbarCollapsed,
        creationSession
    } = props;
    const designAreaBounds = patternEngine.displayElement.getBoundingClientRect();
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
                        focusExpressionParameterRequest={props.focusExpressionParameterRequest}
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
            {createPortal(
                <div
                ref={props.controlToolbarRef}
                class={`design-control-toolbar${isControlToolbarDragging ? ' is-dragging' : ''}${isControlToolbarCollapsed ? ' is-collapsed' : ''}`}
                role="toolbar"
                aria-label="Design toolbar"
                style={{
                    left: `${controlToolbarPosition.x}px`,
                    top: `${controlToolbarPosition.y}px`,
                    maxWidth: `${Math.max(0, designAreaBounds.width - 24)}px`
                }}
            >
                {isControlToolbarCollapsed ? (
                    <button
                        type="button"
                        class="design-control-toolbar-icon"
                        aria-label="Expand design toolbar"
                        title="Expand design toolbar"
                        aria-expanded="false"
                        onClick={props.onControlToolbarToggle}
                        onPointerDown={props.onControlToolbarPointerDown}
                        onPointerMove={props.onControlToolbarPointerMove}
                        onPointerUp={props.onControlToolbarPointerUp}
                        onPointerCancel={props.onControlToolbarPointerUp}
                        onKeyDown={props.onControlToolbarKeyDown}
                    >
                        <svg viewBox="0 0 20 20" aria-hidden="true">
                            <path d="M3 5h14M3 10h14M3 15h14" />
                        </svg>
                    </button>
                ) : (
                    <>
                        <button
                            type="button"
                            class="design-control-toolbar-icon design-control-toolbar-handle"
                            aria-label="Move design toolbar"
                            title="Move design toolbar"
                            onPointerDown={props.onControlToolbarPointerDown}
                            onPointerMove={props.onControlToolbarPointerMove}
                            onPointerUp={props.onControlToolbarPointerUp}
                            onPointerCancel={props.onControlToolbarPointerUp}
                            onKeyDown={props.onControlToolbarKeyDown}
                        >
                            <svg viewBox="0 0 20 20" aria-hidden="true">
                                <circle cx="7" cy="5" r="1" /><circle cx="13" cy="5" r="1" />
                                <circle cx="7" cy="10" r="1" /><circle cx="13" cy="10" r="1" />
                                <circle cx="7" cy="15" r="1" /><circle cx="13" cy="15" r="1" />
                            </svg>
                        </button>
                        <label class="design-control-toolbar-style">
                            <span>New element style</span>
                            <select
                                aria-label="Default style for new design elements"
                                value={props.defaultDesignStyleName}
                                onChange={event => props.onDefaultDesignStyleChange((event.currentTarget as HTMLSelectElement).value)}
                            >
                                <option value="">Local style</option>
                                {props.designStyles.map(style => (
                                    <option key={style.styleName} value={style.styleName}>{style.styleName}</option>
                                ))}
                            </select>
                        </label>
                        <button
                            type="button"
                            class="design-control-toolbar-icon"
                            aria-label="Collapse design toolbar"
                            title="Collapse design toolbar"
                            aria-expanded="true"
                            onClick={props.onControlToolbarToggle}
                        >
                            <svg viewBox="0 0 20 20" aria-hidden="true">
                                <path d="m5 12 5-5 5 5" />
                            </svg>
                        </button>
                    </>
                )}
                </div>,
                document.body
            )}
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

type SplashScreenProps = {
    templateAvailable: boolean;
    guideUrl?: string;
    error?: string;
    onStartNew: () => void;
    onLoadDesign: () => void;
    onStartTemplate: () => void;
};

function SplashScreen(props: SplashScreenProps) {
    return (
        <main class="splash-screen" aria-labelledby="splash-title">
            <header class="splash-brand">
                <span class="splash-logomark" aria-hidden="true"><i /><i /></span>
                <span>Pattern CAD</span>
                <span class="splash-brand-divider" aria-hidden="true" />
                <span class="splash-brand-note">PATTERN WORKSPACE</span>
            </header>
            <div class="splash-layout">
                <section class="splash-intro">
                    <p class="splash-eyebrow"><span /> MEASURED DESIGN, MADE FLEXIBLE</p>
                    <h1 id="splash-title">Make it fit.<br /><em>Make it yours.</em></h1>
                    <p class="splash-description">
                        A 2D Fully Parametric Pattern and CAD Workspace
                    </p>
                    <p class="splash-description">
                        Draft connected geometry, shape it into pattern pieces, and prepare accurate output.
                    </p>
                    
                    <div class="splash-actions" aria-label="Start a design">
                        <button type="button" class="splash-action splash-action-primary" onClick={props.onStartNew}>
                            <span class="splash-action-index">01</span>
                            <span class="splash-action-label">Start a new design</span>
                            <span class="splash-action-arrow" aria-hidden="true">&#8599;</span>
                        </button>
                        <button type="button" class="splash-action" onClick={props.onLoadDesign}>
                            <span class="splash-action-index">02</span>
                            <span class="splash-action-label">Load a design</span>
                            <span class="splash-action-arrow" aria-hidden="true">&#8599;</span>
                        </button>
                        {props.templateAvailable && (
                            <button type="button" class="splash-action" onClick={props.onStartTemplate}>
                                <span class="splash-action-index">03</span>
                                <span class="splash-action-label">Start with a template</span>
                                <span class="splash-action-arrow" aria-hidden="true">&#8599;</span>
                            </button>
                        )}
                    </div>
                    {props.error && <p class="splash-error" role="alert">{props.error}</p>}
                    {props.guideUrl && (
                        <a class="splash-guide-link" href={props.guideUrl} target="_blank" rel="noreferrer">
                            Open the online guide <span aria-hidden="true">&#8594;</span>
                        </a>
                    )}
                    <p class="splash-footnote">Design files stay in your hands. Download a JSON copy to save your work.</p>
                </section>
                <aside class="splash-specimen" aria-hidden="true">
                    <div class="splash-specimen-meta"><span>FORM STUDY</span><span>01 / 01</span></div>
                    <svg viewBox="0 0 520 560" role="presentation">
                        <defs>
                            <pattern id="splash-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                                <path d="M 24 0 L 0 0 0 24" fill="none" stroke="currentColor" stroke-opacity=".1" stroke-width=".7" />
                            </pattern>
                        </defs>
                        <rect width="520" height="560" fill="url(#splash-grid)" />
                        <path class="splash-drawing-shadow" d="M155 92 Q260 35 365 92 L409 164 L382 438 Q260 493 138 438 L111 164 Z" />
                        <path class="splash-drawing-outline" d="M155 92 Q260 35 365 92 L409 164 L382 438 Q260 493 138 438 L111 164 Z" />
                        <path class="splash-drawing-detail" d="M170 111 Q260 66 350 111 L386 170 L361 418 Q260 456 159 418 L134 170 Z" />
                        <path class="splash-drawing-detail" d="M111 164 Q260 205 409 164 M138 438 Q260 394 382 438" />
                        <path class="splash-drawing-mark" d="M226 100 Q260 119 294 100 M260 119 L260 165" />
                        <circle class="splash-drawing-node" cx="260" cy="165" r="5" />
                        <circle class="splash-drawing-node" cx="111" cy="164" r="4" />
                        <circle class="splash-drawing-node" cx="409" cy="164" r="4" />
                        <path class="splash-dimension" d="M91 164 V438 M84 164 H101 M84 438 H101 M111 468 H409 M111 461 V475 M409 461 V475" />
                        <text x="66" y="304" transform="rotate(-90 66 304)">H · PARAMETRIC</text>
                        <text x="230" y="495">W · ADJUSTABLE</text>
                    </svg>
                    <div class="splash-specimen-caption"><span>01</span><span>One source. Many possibilities.</span></div>
                </aside>
            </div>
            <footer class="splash-footer"><span>2D PATTERN DESIGN</span><span>MM · VECTOR · PRINT</span></footer>
        </main>
    );
}

class App extends Component<
    { patternEngine: PatternEngine },
    {
        selectedElement?: DrawnDesignElement;
        focusExpressionParameterRequest: number;
        toast?: { message: string; type: ToastType };
        toolPalettePosition: { x: number; y: number };
        isToolPaletteDragging: boolean;
        controlToolbarPosition: { x: number; y: number };
        isControlToolbarDragging: boolean;
        isControlToolbarCollapsed: boolean;
        defaultDesignStyleName: string;
        controlToolbarCorner?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
        creationSession?: ToolCreationSession;
        currentPath: string;
        isFileMenuOpen: boolean;
        isLoadModalOpen: boolean;
        isFileDropActive: boolean;
        showSplash: boolean;
        agentApiEnabled: boolean;
        uiTheme: UiTheme;
        designRevision: number;
        splashError?: string;
    }
> {
    private pendingParameterIds = new Set<string>();
    private pendingTransformOperation?: TransformOperationElement;
    private toastTimeout?: ReturnType<typeof setTimeout>;
    private toolPaletteElement?: HTMLDivElement;
    private toolPaletteDrag?: { pointerId: number; offsetX: number; offsetY: number };
    private controlToolbarElement?: HTMLDivElement;
    private controlToolbarDrag?: {
        pointerId: number;
        offsetX: number;
        offsetY: number;
        startClientX: number;
        startClientY: number;
        moved: boolean;
    };
    private suppressControlToolbarClick = false;
    private jsonFileInput?: HTMLInputElement;
    private browserAgentApi: ReturnType<typeof createBrowserAgentApi>;

    constructor(props: { patternEngine: PatternEngine }) {
        super(props);
        this.browserAgentApi = createBrowserAgentApi(props.patternEngine);
        const uiTheme = loadUiTheme();
        applyUiTheme(uiTheme);
        this.state = {
            selectedElement: undefined,
            focusExpressionParameterRequest: 0,
            toolPalettePosition: { x: 16, y: 16 },
            isToolPaletteDragging: false,
            controlToolbarPosition: { x: 0, y: 0 },
            isControlToolbarDragging: false,
            isControlToolbarCollapsed: true,
            controlToolbarCorner: 'bottom-left',
            defaultDesignStyleName: '',
            currentPath: window.location.pathname,
            isFileMenuOpen: false,
            isLoadModalOpen: false,
            isFileDropActive: false,
            agentApiEnabled: shouldEnableBrowserAgentApi(window.location.search),
            uiTheme,
            designRevision: 0,
            showSplash: (window.location.pathname === '/' || window.location.pathname === '/design') &&
                new URLSearchParams(window.location.search).get('nosplash') !== '1',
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
        const parameter = session?.singleElementParameters[session.singleElementSelectionIndex];
        if (!session || !parameter) return;
        const scope = parameter.acceptedOutputShapeType
            ? this.props.patternEngine.designServices.designElements.filter(
                (element): element is DrawnDesignElement => element instanceof DrawnDesignElement &&
                    element.outputShapeType === parameter.acceptedOutputShapeType
            )
            : undefined;
        this.props.patternEngine.beginDesignAreaSelection(
            DesignAreaSelectMode.DESIGN_ELEMENTS,
            this.handleSingleDesignElementSelected,
            scope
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
        const acceptedOutputShapeType = parameter.acceptedOutputShapeType;
        const selectionScope = acceptedOutputShapeType
            ? (scope ?? this.props.patternEngine.designServices.designElements).filter(
                (element): element is DrawnDesignElement => element instanceof DrawnDesignElement &&
                    element.outputShapeType === acceptedOutputShapeType
            )
            : scope;
        this.props.patternEngine.beginDesignElementsSelection(
            this.handleDesignElementsSelected,
            session.elementSelections[session.elementSelectionIndex] ?? [],
            selectionScope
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

    private applyDefaultDesignStyle(element: DrawnDesignElement): void {
        const style = this.props.patternEngine.currentDesignFile?.styles.find(
            item => item.styleName === this.state.defaultDesignStyleName
        );
        if (style) element.designStyle = style;
    }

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
                this.applyDefaultDesignStyle(pointElement);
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
                this.selectCreatedElement(copies[0]);
                return;
            }

            const designElement = patternEngine.startNewDesignElement(
                session.tool,
                patternEngine.currentDesignBoard
            ) as DrawnDesignElement;
            this.applyDefaultDesignStyle(designElement);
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
            this.selectCreatedElement(designElement);
        } catch (error) {
            patternEngine.cancelDesignAreaSelection();
            this.setState({ creationSession: undefined });
            const message = error instanceof Error ? error.message : 'Could not create the design element.';
            this.showToast(message, 'error');
        }
    };

    private selectCreatedElement(element?: DrawnDesignElement): void {
        if (!element || !this.props.patternEngine.selectDesignElement(element)) {
            this.setState({ creationSession: undefined });
            return;
        }
        this.setState(state => ({
            selectedElement: element,
            creationSession: undefined,
            focusExpressionParameterRequest: state.focusExpressionParameterRequest + 1
        }));
    }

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
            offsetY: event.clientY - this.state.toolPalettePosition.y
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

    handleControlToolbarPointerDown = (event: PointerEvent) => {
        if (event.button !== 0) return;
        event.preventDefault();
        this.controlToolbarDrag = {
            pointerId: event.pointerId,
            offsetX: event.clientX - this.state.controlToolbarPosition.x,
            offsetY: event.clientY - this.state.controlToolbarPosition.y,
            startClientX: event.clientX,
            startClientY: event.clientY,
            moved: false,
        };
        (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
        this.setState({ isControlToolbarDragging: true });
    };

    handleControlToolbarPointerMove = (event: PointerEvent) => {
        const drag = this.controlToolbarDrag;
        if (!drag || drag.pointerId !== event.pointerId) return;
        if (Math.hypot(event.clientX - drag.startClientX, event.clientY - drag.startClientY) > 4) {
            drag.moved = true;
        }
        this.setState({
            controlToolbarPosition: this.clampControlToolbarPosition({
                x: event.clientX - drag.offsetX,
                y: event.clientY - drag.offsetY
            })
        });
    };

    handleControlToolbarPointerUp = (event: PointerEvent) => {
        if (this.controlToolbarDrag?.pointerId !== event.pointerId) return;
        const { moved } = this.controlToolbarDrag;
        this.controlToolbarDrag = undefined;
        if (moved) {
            const { corner, position } = this.getNearestControlToolbarCorner(this.state.controlToolbarPosition);
            this.suppressControlToolbarClick = true;
            window.setTimeout(() => { this.suppressControlToolbarClick = false; }, 0);
            this.setState({ isControlToolbarDragging: false, controlToolbarCorner: corner, controlToolbarPosition: position });
        } else {
            this.setState({ isControlToolbarDragging: false });
        }
    };

    private clampControlToolbarPosition(position: { x: number; y: number }): { x: number; y: number } {
        const bounds = this.props.patternEngine.displayElement.getBoundingClientRect();
        const width = this.controlToolbarElement?.offsetWidth ?? 0;
        const height = this.controlToolbarElement?.offsetHeight ?? 0;
        const inset = 12;
        const minX = bounds.left + inset;
        const minY = bounds.top + inset;
        const maxX = Math.max(minX, bounds.right - width - inset);
        const maxY = Math.max(minY, bounds.bottom - height - inset);
        return {
            x: Math.min(maxX, Math.max(minX, position.x)),
            y: Math.min(maxY, Math.max(minY, position.y))
        };
    }

    private getControlToolbarCornerPosition(corner: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right') {
        const bounds = this.props.patternEngine.displayElement.getBoundingClientRect();
        const width = this.controlToolbarElement?.offsetWidth ?? 0;
        const height = this.controlToolbarElement?.offsetHeight ?? 0;
        const inset = 12;
        return this.clampControlToolbarPosition({
            x: corner.endsWith('right') ? bounds.right - width - inset : bounds.left + inset,
            y: corner.startsWith('bottom') ? bounds.bottom - height - inset : bounds.top + inset
        });
    }

    private getNearestControlToolbarCorner(position: { x: number; y: number }) {
        const corners = (['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const)
            .map(corner => ({ corner, position: this.getControlToolbarCornerPosition(corner) }))
            .sort((left, right) =>
                Math.hypot(left.position.x - position.x, left.position.y - position.y) -
                Math.hypot(right.position.x - position.x, right.position.y - position.y)
            );
        return corners[0];
    }

    handleControlToolbarToggle = () => {
        if (this.suppressControlToolbarClick) return;
        this.setState(state => ({ isControlToolbarCollapsed: !state.isControlToolbarCollapsed }), () => {
            const corner = this.state.controlToolbarCorner;
            this.setState({
                controlToolbarPosition: corner
                    ? this.getControlToolbarCornerPosition(corner)
                    : this.clampControlToolbarPosition(this.state.controlToolbarPosition)
            });
        });
    };

    handleDefaultDesignStyleChange = (styleName: string) => {
        this.setState({ defaultDesignStyleName: styleName });
    };

    handleControlToolbarResize = () => {
        const corner = this.state.controlToolbarCorner;
        this.setState({
            controlToolbarPosition: corner
                ? this.getControlToolbarCornerPosition(corner)
                : this.clampControlToolbarPosition(this.state.controlToolbarPosition)
        });
    };

    handleControlToolbarKeyDown = (event: KeyboardEvent) => {
        const offsets: Record<string, { x: number; y: number }> = {
            ArrowUp: { x: 0, y: -10 },
            ArrowDown: { x: 0, y: 10 },
            ArrowLeft: { x: -10, y: 0 },
            ArrowRight: { x: 10, y: 0 },
        };
        const offset = offsets[event.key];
        if (!offset) return;

        event.preventDefault();
        const { x, y } = this.state.controlToolbarPosition;
        this.setState({
            controlToolbarCorner: undefined,
            controlToolbarPosition: this.clampControlToolbarPosition({ x: x + offset.x, y: y + offset.y }),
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

    handleDesignElementsParameterSelect = (paramId: string, currentValue: any, append = false) => {
        const selectedElement = this.state.selectedElement;
        if (!selectedElement) return;
        this.handleParameterCommit();
        const initialElements = Array.isArray(currentValue)
            ? currentValue.filter((element): element is DrawnDesignElement => element instanceof DrawnDesignElement)
            : [];
        const parameter = selectedElement.drawingTool?.getToolParameters().find(item => item.id === paramId);
        const scope = selectedElement.designServices?.getElementsInScopeForElementId(selectedElement.id);
        const selectionScope = parameter?.acceptedOutputShapeType
            ? (scope ?? []).filter((element): element is DrawnDesignElement =>
                element instanceof DrawnDesignElement && element.outputShapeType === parameter.acceptedOutputShapeType
            )
            : scope;
        const compatibleInitialElements = parameter?.acceptedOutputShapeType
            ? initialElements.filter(element => element.outputShapeType === parameter.acceptedOutputShapeType)
            : initialElements;
        this.props.patternEngine.beginDesignElementsSelection(elements => {
            if (elements.length === 0) {
                this.setState({ selectedElement });
                this.showToast('Select at least one design element.', 'error');
                return;
            }
            const updatedElements = append
                ? [...compatibleInitialElements, ...elements.filter(element =>
                    !compatibleInitialElements.some(existing => existing.id === element.id)
                )]
                : elements;
            selectedElement.setInputParameterValue(paramId, updatedElements, false);
            this.pendingParameterIds.add(paramId);
            this.setState({ selectedElement }, this.handleParameterCommit);
        }, append ? [] : compatibleInitialElements, selectionScope);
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

    handleStartNewDesign = () => {
        this.props.patternEngine.newDesignFile();
        this.pendingParameterIds.clear();
        this.setState(
            { selectedElement: undefined, creationSession: undefined, showSplash: false },
            () => route('/design', true)
        );
    };

    handleLoadFromSplash = () => {
        this.setState({ showSplash: false, isLoadModalOpen: true, splashError: undefined });
    };

    handleStartTemplate = () => {
        const templateJson = appConfig.splash.templateDesignJson;
        if (!templateJson) return;
        try {
            const missingTools = this.activateDesignFromJSON(templateJson);
            if (missingTools.length) {
                this.showToast(`Loaded template with unavailable tools preserved: ${missingTools.join(', ')}`, 'error');
            }
        } catch (error) {
            this.setState({ splashError: error instanceof Error ? error.message : 'Could not load the template design.' });
        }
    };

    activateDesignFromJSON = (json: string): string[] => {
        const designFile = this.props.patternEngine.loadDesignFileFromJSON(json);
        syncElementLabelCss(this.props.patternEngine);
        this.pendingParameterIds.clear();
        this.setState({
            selectedElement: undefined,
            creationSession: undefined,
            showSplash: false,
            splashError: undefined,
            isLoadModalOpen: false,
            isFileMenuOpen: false,
            isFileDropActive: false
        }, () => route('/design', true));
        return designFile.missingDrawingToolIds;
    };

    handleJSONFileLoad = async (file?: File) => {
        if (!file) return;
        try {
            const json = await file.text();
            const missingTools = this.activateDesignFromJSON(json);
            this.showToast(
                missingTools.length
                    ? `Loaded ${file.name}; unavailable tools preserved: ${missingTools.join(', ')}`
                    : `Loaded ${file.name}`,
                missingTools.length ? 'error' : 'success'
            );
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
        window.removeEventListener('resize', this.handleControlToolbarResize);
        window.removeEventListener(BROWSER_AGENT_API_CHANGE_EVENT, this.handleBrowserAgentApiChange);
        if (window.patternCad === this.browserAgentApi) delete window.patternCad;
    }

    componentDidMount() {
        window.addEventListener('keydown', this.handleWindowKeyDown);
        window.addEventListener('resize', this.handleControlToolbarResize);
        window.addEventListener(BROWSER_AGENT_API_CHANGE_EVENT, this.handleBrowserAgentApiChange);
        this.setRouteClass(window.location.pathname);
        this.syncBrowserAgentApi();
        this.handleControlToolbarResize();
    }

    componentDidUpdate(_previousProps: { patternEngine: PatternEngine }, previousState: typeof this.state) {
        if (previousState.agentApiEnabled !== this.state.agentApiEnabled) this.syncBrowserAgentApi();
        if (previousState.showSplash && !this.state.showSplash) this.handleControlToolbarResize();
    }

    private syncBrowserAgentApi = () => {
        if (this.state.agentApiEnabled) window.patternCad = this.browserAgentApi;
        else if (window.patternCad === this.browserAgentApi) delete window.patternCad;
    };

    private handleBrowserAgentApiChange = () => {
        this.setState(state => ({ designRevision: state.designRevision + 1 }));
    };

    private setBrowserAgentApiEnabled = (agentApiEnabled: boolean) => {
        this.setState({ agentApiEnabled });
    }

    private setUiTheme = (uiTheme: UiTheme) => {
        applyUiTheme(uiTheme);
        this.setState({ uiTheme });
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
            controlToolbarPosition,
            isControlToolbarDragging,
            isControlToolbarCollapsed,
            creationSession,
            currentPath,
            isFileMenuOpen,
            isLoadModalOpen,
            isFileDropActive,
            showSplash,
            splashError
        } = this.state;

        if (showSplash) {
            return (
                <SplashScreen
                    templateAvailable={!!appConfig.splash.templateDesignJson}
                    guideUrl={appConfig.splash.guideUrl}
                    error={splashError}
                    onStartNew={this.handleStartNewDesign}
                    onLoadDesign={this.handleLoadFromSplash}
                    onStartTemplate={this.handleStartTemplate}
                />
            );
        }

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
                                <a
                                    href={appConfig.splash.guideUrl}
                                    role="menuitem"
                                    target="_blank"
                                    rel="noreferrer"
                                >
                                    User Guide
                                </a>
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
                            focusExpressionParameterRequest={this.state.focusExpressionParameterRequest}
                            designStyles={patternEngine.currentDesignFile?.styles ?? []}
                            toolPalettePosition={toolPalettePosition}
                            isToolPaletteDragging={isToolPaletteDragging}
                            controlToolbarPosition={controlToolbarPosition}
                            isControlToolbarDragging={isControlToolbarDragging}
                            isControlToolbarCollapsed={isControlToolbarCollapsed}
                            defaultDesignStyleName={this.state.defaultDesignStyleName}
                            creationSession={creationSession}
                            toolPaletteRef={element => { this.toolPaletteElement = element ?? undefined; }}
                            controlToolbarRef={element => { this.controlToolbarElement = element ?? undefined; }}
                            onToolSelect={this.handleToolSelect}
                            onDefaultDesignStyleChange={this.handleDefaultDesignStyleChange}
                            onControlToolbarToggle={this.handleControlToolbarToggle}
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
                            onControlToolbarPointerDown={this.handleControlToolbarPointerDown}
                            onControlToolbarPointerMove={this.handleControlToolbarPointerMove}
                            onControlToolbarPointerUp={this.handleControlToolbarPointerUp}
                            onControlToolbarKeyDown={this.handleControlToolbarKeyDown}
                        />
                        <DesignWorkspace
                            path="/design"
                            patternEngine={patternEngine}
                            selectedElement={selectedElement}
                            focusExpressionParameterRequest={this.state.focusExpressionParameterRequest}
                            designStyles={patternEngine.currentDesignFile?.styles ?? []}
                            toolPalettePosition={toolPalettePosition}
                            isToolPaletteDragging={isToolPaletteDragging}
                            controlToolbarPosition={controlToolbarPosition}
                            isControlToolbarDragging={isControlToolbarDragging}
                            isControlToolbarCollapsed={isControlToolbarCollapsed}
                            defaultDesignStyleName={this.state.defaultDesignStyleName}
                            creationSession={creationSession}
                            toolPaletteRef={element => { this.toolPaletteElement = element ?? undefined; }}
                            controlToolbarRef={element => { this.controlToolbarElement = element ?? undefined; }}
                            onToolSelect={this.handleToolSelect}
                            onDefaultDesignStyleChange={this.handleDefaultDesignStyleChange}
                            onControlToolbarToggle={this.handleControlToolbarToggle}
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
                            onControlToolbarPointerDown={this.handleControlToolbarPointerDown}
                            onControlToolbarPointerMove={this.handleControlToolbarPointerMove}
                            onControlToolbarPointerUp={this.handleControlToolbarPointerUp}
                            onControlToolbarKeyDown={this.handleControlToolbarKeyDown}
                        />
                        <DesignParametersPage path="/parameters" patternEngine={patternEngine} />
                        <DesignSetupPage
                            path="/setup"
                            patternEngine={patternEngine}
                            agentApiEnabled={this.state.agentApiEnabled}
                            onAgentApiEnabledChange={this.setBrowserAgentApiEnabled}
                            uiTheme={this.state.uiTheme}
                            onUiThemeChange={this.setUiTheme}
                        />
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