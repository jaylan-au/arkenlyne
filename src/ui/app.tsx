import { Component, type ComponentType, type JSX, type VNode } from 'preact';
import Router, { Link, route } from 'preact-router';

// preact-router's Link declaration omits its href prop, though the component uses it at runtime.
const RouterLink = Link as unknown as (props: JSX.HTMLAttributes<HTMLAnchorElement> & { href: string }) => VNode;

import { appConfig } from '../app-config';
import { createShortDesignName, PatternEngine } from '../model/engine';
import { ToastNotification, ModalDialog, type ToastType } from './ui-components';
import { DesignParametersPage } from './design-parameters-page';
import { AutosaveScheduler } from './app-support/autosave-scheduler';
import { DesignSetupPage, syncElementLabelCss } from './design-setup-page';
import { applyUiTheme, loadUiTheme, type UiTheme } from './theme';
import { PatternPiecesPage } from './pattern-pieces-page';
import { PatternPrintPage } from './pattern-print-page';
import { AssemblyInstructionsPage } from './assembly-instructions-page';
import { SplashScreen } from './splash-screen';
import { DesignWorkspace } from './design-workspace';
import { DrawnDesignElement, DrawingTool, DesignLayer, DesignStyle, LineStyleDescriptor, ToolInputParameterType, TransformOperationElement } from '../model/model';
import { ValueExpression } from '../model/value-expression';
import { ReferencePoint2D } from '../model/shapes';
import { ToolTranslatedCopy } from '../model/tools';
import { ToolCreationController, type ToolCreationSession } from './tool-creation';
import { BROWSER_AGENT_API_CHANGE_EVENT, createBrowserAgentApi, shouldEnableBrowserAgentApi } from '../model/browser-agent-api';
import { DesignAutosaveStore, type AutosaveEntry } from '../services/design-autosave-store';
import { loadAutosavePreference, saveAutosavePreference } from './app-support/autosave-preference';
import { downloadDesignFile, getFilenameWithoutExtension } from './app-support/design-file-download';

export { loadAutosavePreference } from './app-support/autosave-preference';

export const RECOVERABLE_ERROR_EVENT = 'arkenlyne:recoverable-error';

type CommandLinePanelProps = {
    patternEngine: PatternEngine;
    defaultStyleName: string;
    defaultLayerName: string;
    onClose: () => void;
};

type DesignActivationResult = {
    missingTools: string[];
    elementErrors: { id: string; name?: string; drawingToolId: string; message: string }[];
};

declare global {
    interface Window {
        arkenlyne?: ReturnType<typeof createBrowserAgentApi>;
    }
}

export class App extends Component<
    { patternEngine: PatternEngine },
    {
        selectedElement?: DrawnDesignElement;
        focusExpressionParameterRequest: number;
        toast?: { message: string; type: ToastType };
        toolPalettePosition: { x: number; y: number };
        isToolPaletteDragging: boolean;
        defaultDesignStyleName: string;
        defaultDesignLayerName: string;
        creationSession?: ToolCreationSession;
        currentPath: string;
        isFileMenuOpen: boolean;
        isLoadModalOpen: boolean;
        isFileDropActive: boolean;
        showSplash: boolean;
        agentApiEnabled: boolean;
        uiTheme: UiTheme;
        designRevision: number;
        deviceAutosaveEnabled: boolean;
        isAutosaveManagerOpen: boolean;
        autosaveEntries: AutosaveEntry[];
        restoreCandidate?: AutosaveEntry;
        isClearAutosavesConfirming: boolean;
        autosaveManagerError?: string;
        splashError?: string;
        commandLineOpen: boolean;
        commandLinePanel?: ComponentType<CommandLinePanelProps>;
    }
> {
    private pendingParameterIds = new Set<string>();
    private pendingTransformOperation?: TransformOperationElement;
    private toastTimeout?: ReturnType<typeof setTimeout>;
    private toolPaletteElement?: HTMLDivElement;
    private toolPaletteDrag?: { pointerId: number; offsetX: number; offsetY: number };
    private jsonFileInput?: HTMLInputElement;
    private browserAgentApi: ReturnType<typeof createBrowserAgentApi>;
    private toolCreationController: ToolCreationController;
    private autosaveStore = new DesignAutosaveStore();
    private autosaveScheduler: AutosaveScheduler;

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
            defaultDesignStyleName: '',
            defaultDesignLayerName: '',
            currentPath: window.location.pathname,
            isFileMenuOpen: false,
            isLoadModalOpen: false,
            isFileDropActive: false,
            agentApiEnabled: shouldEnableBrowserAgentApi(window.location.search),
            uiTheme,
            designRevision: 0,
            deviceAutosaveEnabled: loadAutosavePreference(),
            isAutosaveManagerOpen: false,
            autosaveEntries: [],
            isClearAutosavesConfirming: false,
            commandLineOpen: false,
            showSplash: (window.location.pathname === '/' || window.location.pathname === '/design') &&
                new URLSearchParams(window.location.search).get('nosplash') !== '1',
        };
        this.toolCreationController = new ToolCreationController(props.patternEngine, {
            getSession: () => this.state.creationSession,
            setSession: (creationSession, callback) => this.setState({ creationSession }, callback),
            getDefaultStyleName: () => this.state.defaultDesignStyleName,
            getDefaultLayerName: () => this.state.defaultDesignLayerName,
            onCreated: element => this.selectCreatedElement(element),
            onError: message => this.showToast(message, 'error')
        });
        this.setupEventListeners();
        this.autosaveScheduler = new AutosaveScheduler({
            getDesignFile: () => this.props.patternEngine.currentDesignFile,
            isEnabled: () => this.state.deviceAutosaveEnabled,
            serializeDesign: () => this.props.patternEngine.saveDesignFileToJSON(),
            store: this.autosaveStore,
            showToast: (message, type) => this.showToast(message, type)
        });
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
            designServices.emitter.on('UndoRedo:StateChanged', () => {
                this.setState(state => ({ designRevision: state.designRevision + 1 }));
            });
            designServices.emitter.on('UndoRedo:HistoryInvalidated', ({ reason }) => {
                this.showToast(`${reason} Undo and redo history was cleared.`, 'info');
            });
            designServices.emitter.on('UndoRedo:ActionFailed', ({ reason }) => {
                this.showToast(reason, 'error');
            });
        }
    }

    handleElementDelete = (designElement: DrawnDesignElement) => {
        try {
            if (!this.props.patternEngine.deleteDesignElementUndoably(designElement)) {
                this.showToast('This element cannot be deleted while other elements depend on it.', 'error');
            }
        } catch (error) {
            this.showToast(error instanceof Error ? error.message : 'Could not delete the element.', 'error');
        }
    };

    handleTransformOperationDelete = (operation: TransformOperationElement) => {
        try {
            if (!this.props.patternEngine.deleteTransformOperationUndoably(operation)) {
                this.showToast(
                    'This transformation cannot be deleted while its generated elements have dependants.',
                    'error'
                );
            }
        } catch (error) {
            this.showToast(error instanceof Error ? error.message : 'Could not delete the transformation.', 'error');
        }
    };

    handleToolSelect = (tool: DrawingTool) => this.toolCreationController.start(tool);

    private selectCreatedElement(element?: DrawnDesignElement): void {
        if (!element) {
            this.setState({ creationSession: undefined });
            return;
        }
        const selectedOnCanvas = this.props.patternEngine.selectDesignElement(element);
        if (!selectedOnCanvas && !element.localError) {
            this.setState({ creationSession: undefined });
            return;
        }
        if (element.localError) this.showToast(element.localError, 'error');
        this.setState(state => ({
            selectedElement: element,
            creationSession: undefined,
            focusExpressionParameterRequest: state.focusExpressionParameterRequest + 1
        }));
    }

    handleCreationParameterChange = (paramId: string, value: any) =>
        this.toolCreationController.updateCreationParameter(paramId, value);

    handleSkipOptionalReference = () => this.toolCreationController.skipOptionalReferenceSelection();

    handleWindowKeyDown = (event: KeyboardEvent) => {
        const isMac = /Mac|iPhone|iPad|iPod/.test(navigator.platform);
        const isUndoRedoShortcut = appConfig.features.undoRedo.enabled &&
            (this.state.currentPath === '/' || this.state.currentPath === '/design') &&
            !this.state.showSplash && !this.state.commandLineOpen &&
            (event.key.toLowerCase() === 'z' || (!isMac && event.key.toLowerCase() === 'y')) &&
            (isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey) &&
            !event.altKey && !event.repeat && !this.isEditableTarget(event.target) &&
            !this.isUndoRedoInteractionActive();
        if (isUndoRedoShortcut) {
            const isRedo = event.key.toLowerCase() === 'y' ||
                (event.key.toLowerCase() === 'z' && event.shiftKey);
            const state = this.props.patternEngine.getUndoRedoState();
            if (isRedo ? state.redoAvailable : state.undoAvailable) {
                event.preventDefault();
                this.runUndoRedo(isRedo);
            }
            return;
        }
        const isCommandLineShortcut = appConfig.features.commandLine.enabled &&
            !event.repeat && event.code === 'Backslash' && !event.altKey && !event.shiftKey &&
            (isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey);
        if (isCommandLineShortcut) {
            if (!this.state.commandLineOpen &&
                (this.state.showSplash || this.isEditableTarget(event.target))) return;
            event.preventDefault();
            if (this.state.commandLineOpen) this.closeCommandLine();
            else this.openCommandLine();
            return;
        }
        if (event.key === 'Escape' && this.state.commandLineOpen) {
            event.preventDefault();
            this.closeCommandLine();
            return;
        }
        const isSaveShortcut = event.key.toLowerCase() === 's' && !event.altKey && !event.shiftKey &&
            (isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey);
        if (isSaveShortcut) {
            event.preventDefault();
            this.handleFileDownload();
            return;
        }
        if (event.key === 'Delete' && this.state.currentPath === '/design' &&
            !this.state.showSplash && !this.state.commandLineOpen &&
            this.state.selectedElement && !this.isEditableTarget(event.target)) {
            event.preventDefault();
            this.handleElementDelete(this.state.selectedElement);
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
            this.setState(state => ({ designRevision: state.designRevision + 1 }));
        }
    };

    private isEditableTarget(target: EventTarget | null): boolean {
        return typeof HTMLElement !== 'undefined' && target instanceof HTMLElement &&
            (target.isContentEditable || target.matches('input, textarea, select, [contenteditable]:not([contenteditable="false"])'));
    }

    private isUndoRedoInteractionActive(): boolean {
        return !!this.state.creationSession ||
            (this.props.patternEngine.hasActiveDesignAreaSelection?.() ?? false);
    }

    private runUndoRedo = (redo: boolean) => {
        if (this.isUndoRedoInteractionActive()) return;
        const changed = redo ? this.props.patternEngine.redo() : this.props.patternEngine.undo();
        if (!changed && !this.props.patternEngine.getUndoRedoState().undoAvailable &&
            !this.props.patternEngine.getUndoRedoState().redoAvailable) {
            this.setState(state => ({ designRevision: state.designRevision + 1 }));
        }
    };

    private openCommandLine = () => {
        if (!appConfig.features.commandLine.enabled || this.state.showSplash) return;
        this.setState({ commandLineOpen: true });
        if (this.state.commandLinePanel) return;
        void import('./command-line/terminal-panel').then(({ CommandLinePanel }) => {
            this.setState({ commandLinePanel: CommandLinePanel });
        }).catch(error => {
            this.setState({ commandLineOpen: false });
            this.showToast(error instanceof Error ? error.message : 'Could not load the command line.', 'error');
        });
    };

    private closeCommandLine = () => {
        this.setState({ commandLineOpen: false });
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

    handleDefaultDesignStyleChange = (styleName: string) => {
        this.setState({ defaultDesignStyleName: styleName });
    };

    handleDefaultDesignLayerChange = (layerName: string) => {
        this.setState({ defaultDesignLayerName: layerName });
    };

    private handleElementLayerChange = (layer: DesignLayer | undefined) => {
        const { selectedElement } = this.state;
        if (!selectedElement) return;
        try {
            this.props.patternEngine.assignDesignLayer(selectedElement, layer?.layerName);
            this.setState({ selectedElement });
            this.handleDesignFileSettingsChange();
        } catch (error) {
            this.showToast(error instanceof Error ? error.message : 'Could not update the element layer.', 'error');
        }
    };

    private handleElementNameChange = (name: string): string | undefined => {
        const { selectedElement } = this.state;
        if (!selectedElement) return;
        try {
            this.props.patternEngine.setDrawnDesignElementName(selectedElement.id, name);
            this.setState({ selectedElement });
            this.handleDesignFileSettingsChange();
            return undefined;
        } catch (error) {
            return error instanceof Error ? error.message : 'Could not update the element name.';
        }
    };

    private handleDesignLayerRenamed = (oldName: string, newName: string) => {
        if (this.state.defaultDesignLayerName === oldName) {
            this.setState({ defaultDesignLayerName: newName });
        }
    };

    private handleDesignLayerDeleted = (layerName: string) => {
        if (this.state.defaultDesignLayerName === layerName) {
            this.setState({ defaultDesignLayerName: '' });
        }
    };

    handleCurrentBoardIdPrefixChange = (idPrefix: string) => {
        this.props.patternEngine.setCurrentDesignBoardIdPrefix(idPrefix);
        this.setState(state => ({ designRevision: state.designRevision + 1 }));
    };

    handleParameterChange = (paramId: string, value: any) => {
        const { selectedElement } = this.state;
        if (selectedElement) {
            if (selectedElement.drawingTool instanceof ToolTranslatedCopy) {
                const operation = selectedElement.inputParameters.find(input => input.id === 'Operation')?.value;
                const operationParameter = operation instanceof TransformOperationElement
                    ? selectedElement.designServices?.toolLibrary
                        .find(tool => tool.id === operation.operationToolId)
                        ?.getToolParameters()
                        .find(parameter => parameter.id === paramId)
                    : undefined;
                if (operation instanceof TransformOperationElement && (
                    paramId in operation.parameters || operation.referenceElementParameterIds.includes(paramId)
                    || operationParameter?.inputType === ToolInputParameterType.REFERENCEPOINT
                )) {
                    try {
                        if (operationParameter?.inputType === ToolInputParameterType.REFERENCEPOINT) {
                            if (value === undefined || value === null || value === '') {
                                operation.removeReferenceElement(paramId);
                            } else {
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
                            }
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
        this.setState(state => ({ designRevision: state.designRevision + 1 }));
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
            downloadDesignFile(json, this.props.patternEngine.currentDesignFile?.designName);
            this.setState({ isFileMenuOpen: false });
        } catch (error) {
            this.showToast(error instanceof Error ? error.message : 'Could not save the design file.', 'error');
        }
    };

    private resetAutosaveTimer() {
        this.autosaveScheduler.reset();
    }

    private setDeviceAutosaveEnabled = (deviceAutosaveEnabled: boolean) => {
        const preferenceSaved = saveAutosavePreference(deviceAutosaveEnabled);
        this.setState({ deviceAutosaveEnabled }, () => {
            this.resetAutosaveTimer();
            if (!preferenceSaved) this.showToast('Could not save the autosave privacy preference in this browser.', 'error');
        });
    };

    private handleDesignFileSettingsChange = () => this.resetAutosaveTimer();

    private openAutosaveManager = () => {
        this.setState({
            isAutosaveManagerOpen: true,
            restoreCandidate: undefined,
            isClearAutosavesConfirming: false,
            autosaveManagerError: undefined
        }, () => { void this.refreshAutosaveEntries(); });
    };

    private refreshAutosaveEntries = async () => {
        try {
            const autosaveEntries = await this.autosaveStore.list();
            this.setState({ autosaveEntries, autosaveManagerError: undefined });
        } catch {
            const message = 'Saved designs are unavailable because browser storage could not be accessed.';
            this.setState({ autosaveEntries: [], autosaveManagerError: message });
            this.showToast(message, 'error');
        }
    };

    private deleteAutosave = async (key: string) => {
        try {
            await this.autosaveStore.delete(key);
            await this.refreshAutosaveEntries();
        } catch (error) {
            this.showToast(error instanceof Error ? `Could not delete saved design: ${error.message}` : 'Could not delete saved design.', 'error');
        }
    };

    private confirmRestoreAutosave = async () => {
        const candidate = this.state.restoreCandidate;
        if (!candidate) return;
        try {
            const json = await this.autosaveStore.load(candidate.key);
            if (!json) throw new Error('This saved design is no longer available.');
            const result = this.activateDesignFromJSON(json);
            this.setState({ isAutosaveManagerOpen: false, restoreCandidate: undefined });
            if (!this.showDesignLoadWarnings(`Restored ${candidate.designName}`, result)) {
                this.showToast(`Restored ${candidate.designName}.`, 'success');
            }
        } catch (error) {
            this.showToast(error instanceof Error ? `Could not restore saved design: ${error.message}` : 'Could not restore saved design.', 'error');
        }
    };

    private clearAutosaves = async () => {
        try {
            await this.autosaveStore.clear();
            this.setState({ isClearAutosavesConfirming: false, restoreCandidate: undefined });
            await this.refreshAutosaveEntries();
        } catch (error) {
            this.showToast(error instanceof Error ? `Could not clear saved designs: ${error.message}` : 'Could not clear saved designs.', 'error');
        }
    };

    handleStartNewDesign = () => {
        this.props.patternEngine.cancelDesignAreaSelection();
        this.props.patternEngine.newDesignFile();
        syncElementLabelCss(this.props.patternEngine);
        this.pendingParameterIds.clear();
        this.pendingTransformOperation = undefined;
        this.setState(
            {
                selectedElement: undefined,
                creationSession: undefined,
                defaultDesignStyleName: '',
                defaultDesignLayerName: '',
                isFileMenuOpen: false,
                showSplash: false,
                splashError: undefined
            },
            () => {
                this.resetAutosaveTimer();
                route('/design', true);
            }
        );
    };

    handleLoadFromSplash = () => {
        this.setState({ showSplash: false, isLoadModalOpen: true, splashError: undefined });
    };

    handleStartTemplate = () => {
        const templateJson = appConfig.splash.templateDesignJson;
        if (!templateJson) return;
        try {
            const result = this.activateDesignFromJSON(templateJson, appConfig.splash.templateDesignName);
            this.showDesignLoadWarnings('Loaded template', result);
        } catch (error) {
            this.setState({ splashError: error instanceof Error ? error.message : 'Could not load the template design.' });
        }
    };

    activateDesignFromJSON = (json: string, fallbackDesignName?: string): DesignActivationResult => {
        const designFile = this.props.patternEngine.loadDesignFileFromJSON(json);
        if (!designFile.designName?.trim()) {
            designFile.designName = fallbackDesignName?.trim() || createShortDesignName();
        }
        const elementErrors = designFile.designElements
            .filter((element): element is DrawnDesignElement =>
                element instanceof DrawnDesignElement && !!element.localError
            )
            .map(element => ({
                id: element.id,
                name: element.name,
                drawingToolId: element.drawingToolId,
                message: element.localError!
            }));
        if (elementErrors.length) {
            console.error(`Design "${designFile.designName}" loaded with element errors.`, elementErrors);
        }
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
        }, () => {
            this.resetAutosaveTimer();
            route('/design', true);
        });
        return { missingTools: designFile.missingDrawingToolIds, elementErrors };
    };

    private showDesignLoadWarnings(label: string, result: DesignActivationResult): boolean {
        const warnings = [];
        if (result.elementErrors.length) warnings.push(`${result.elementErrors.length} design element error(s)`);
        if (result.missingTools.length) {
            warnings.push(`unavailable tools preserved: ${result.missingTools.join(', ')}`);
        }
        if (!warnings.length) return false;
        const consoleHint = result.elementErrors.length ? '; see console for details' : '';
        this.showToast(`${label}; ${warnings.join('; ')}${consoleHint}.`, 'error');
        return true;
    }

    handleJSONFileLoad = async (file?: File) => {
        if (!file) return;
        try {
            const json = await file.text();
            const result = this.activateDesignFromJSON(json, getFilenameWithoutExtension(file.name));
            if (!this.showDesignLoadWarnings(`Loaded ${file.name}`, result)) {
                this.showToast(`Loaded ${file.name}`, 'success');
            }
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
        this.autosaveScheduler.cancel();
        window.removeEventListener('keydown', this.handleWindowKeyDown);
        window.removeEventListener(BROWSER_AGENT_API_CHANGE_EVENT, this.handleBrowserAgentApiChange);
        window.removeEventListener(RECOVERABLE_ERROR_EVENT, this.handleRecoverableError);
        if (window.arkenlyne === this.browserAgentApi) delete window.arkenlyne;
    }

    componentDidMount() {
        window.addEventListener('keydown', this.handleWindowKeyDown);
        window.addEventListener(BROWSER_AGENT_API_CHANGE_EVENT, this.handleBrowserAgentApiChange);
        window.addEventListener(RECOVERABLE_ERROR_EVENT, this.handleRecoverableError);
        this.setRouteClass(window.location.pathname);
        this.syncBrowserAgentApi();
        this.resetAutosaveTimer();
    }

    componentDidUpdate(_previousProps: { patternEngine: PatternEngine }, previousState: typeof this.state) {
        if (previousState.agentApiEnabled !== this.state.agentApiEnabled) this.syncBrowserAgentApi();
    }

    private syncBrowserAgentApi = () => {
        if (this.state.agentApiEnabled) window.arkenlyne = this.browserAgentApi;
        else if (window.arkenlyne === this.browserAgentApi) delete window.arkenlyne;
    };

    private handleBrowserAgentApiChange = () => {
        this.setState(state => ({ designRevision: state.designRevision + 1 }));
    };

    private handleRecoverableError = (event: Event) => {
        const { message } = (event as CustomEvent<{ message: string }>).detail;
        this.showToast(`The operation failed: ${message}`, 'error');
    };

    private setBrowserAgentApiEnabled = (agentApiEnabled: boolean) => {
        this.setState({ agentApiEnabled });
    }

    private setUiTheme = (uiTheme: UiTheme) => {
        applyUiTheme(uiTheme);
        this.setState({ uiTheme });
    }

    private setRouteClass(path: string): void {
        document.body.classList.toggle('parameters-page-active', path === '/parameters');
        document.body.classList.toggle('design-setup-page-active', path === '/setup');
        document.body.classList.toggle('pattern-pieces-page-active', path === '/pieces');
        document.body.classList.toggle('pattern-print-page-active', path === '/print');
        document.body.classList.toggle('assembly-instructions-page-active', path === '/assembly');
        if (path === '/' || path === '/design') {
            this.props.patternEngine.refreshDesignElementRendering();
        }
    }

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
            isFileDropActive,
            showSplash,
            splashError,
            deviceAutosaveEnabled,
            isAutosaveManagerOpen,
            autosaveEntries,
            restoreCandidate,
            isClearAutosavesConfirming,
            autosaveManagerError,
            commandLineOpen
        } = this.state;
        const CommandLinePanel = this.state.commandLinePanel;
        const undoRedoInteractionActive = this.isUndoRedoInteractionActive();
        const undoRedoState = patternEngine.getUndoRedoState();

        if (showSplash) {
            return (
                <SplashScreen
                    templateAvailable={!!appConfig.splash.templateDesignJson}
                    guideUrl={appConfig.splash.guideUrl}
                    legalPageEnabled={appConfig.legal.enabled}
                    deviceAutosaveEnabled={deviceAutosaveEnabled}
                    error={splashError}
                    onStartNew={this.handleStartNewDesign}
                    onLoadDesign={this.handleLoadFromSplash}
                    onStartTemplate={this.handleStartTemplate}
                    onDeviceAutosaveEnabledChange={this.setDeviceAutosaveEnabled}
                />
            );
        }

        return (
            <div class="app-shell">
                <nav class="app-navigation" aria-label="Main navigation">
                    <RouterLink href="/setup" class={currentPath === '/setup' ? 'active' : ''}>Setup</RouterLink>
                    <RouterLink href="/parameters" class={currentPath === '/parameters' ? 'active' : ''}>Parameters</RouterLink>
                    <RouterLink href="/design" class={currentPath === '/parameters' || currentPath === '/setup' || currentPath === '/pieces' || currentPath === '/print' || currentPath === '/assembly' ? '' : 'active'}>Design</RouterLink>
                    <RouterLink href="/pieces" class={currentPath === '/pieces' ? 'active' : ''}>Pieces</RouterLink>
                    <RouterLink href="/print" class={currentPath === '/print' ? 'active' : ''}>Print</RouterLink>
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
                            <svg viewBox="0 0 20 20" aria-hidden="true">
                                <path d="M3 5h14M3 10h14M3 15h14" />
                            </svg>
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
                                <RouterLink
                                    href="/assembly"
                                    role="menuitem"
                                    onClick={() => this.setState({ isFileMenuOpen: false })}
                                >
                                    Assembly instructions
                                </RouterLink>
                                {appConfig.legal.enabled && (
                                    <a href="./legal.html" role="menuitem" target="_blank" rel="noreferrer">
                                        License, privacy &amp; terms
                                    </a>
                                )}
                                <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => {
                                        this.setState({ isFileMenuOpen: false });
                                        this.openAutosaveManager();
                                    }}
                                >
                                    Restore/Manage Auto-Saves
                                </button>
                                <button type="button" role="menuitem" onClick={this.handleStartNewDesign}>
                                    New File
                                </button>
                                <button type="button" role="menuitem" onClick={this.handleFileDownload}>
                                    Save File (JSON)
                                </button>
                                <button
                                    type="button"
                                    role="menuitem"
                                    onClick={() => this.setState({ isFileMenuOpen: false, isLoadModalOpen: true })}
                                >
                                    Load File (JSON)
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
                            designLayers={patternEngine.currentDesignFile?.layers ?? []}
                            toolPalettePosition={toolPalettePosition}
                            isToolPaletteDragging={isToolPaletteDragging}
                            defaultDesignStyleName={this.state.defaultDesignStyleName}
                            defaultDesignLayerName={this.state.defaultDesignLayerName}
                            creationSession={creationSession}
                            toolPaletteRef={element => { this.toolPaletteElement = element ?? undefined; }}
                            onToolSelect={this.handleToolSelect}
                            onDefaultDesignStyleChange={this.handleDefaultDesignStyleChange}
                            onDefaultDesignLayerChange={this.handleDefaultDesignLayerChange}
                            onCurrentBoardIdPrefixChange={this.handleCurrentBoardIdPrefixChange}
                            undoRedoEnabled={appConfig.features.undoRedo.enabled}
                            undoAvailable={undoRedoState.undoAvailable && !undoRedoInteractionActive}
                            redoAvailable={undoRedoState.redoAvailable && !undoRedoInteractionActive}
                            undoRedoDisabledReason={undoRedoInteractionActive
                                ? 'Finish or cancel the active operation before using history.'
                                : undefined}
                            onUndo={() => this.runUndoRedo(false)}
                            onRedo={() => this.runUndoRedo(true)}
                            onParameterChange={this.handleParameterChange}
                            onParameterCommit={this.handleParameterCommit}
                            onElementNameChange={this.handleElementNameChange}
                            onDesignElementsSelect={this.handleDesignElementsParameterSelect}
                            onCreationParameterChange={this.handleCreationParameterChange}
                            onSkipOptionalReference={this.handleSkipOptionalReference}
                            onStyleChange={this.handleElementStyleChange}
                            onLayerChange={this.handleElementLayerChange}
                            onDesignFileSettingsChange={this.handleDesignFileSettingsChange}
                            onElementDelete={this.handleElementDelete}
                            onOpenElementInInspector={this.selectElement}
                            canDeleteTransformOperation={operation =>
                                patternEngine.canDeleteTransformOperation(operation)}
                            onTransformOperationDelete={this.handleTransformOperationDelete}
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
                            focusExpressionParameterRequest={this.state.focusExpressionParameterRequest}
                            designStyles={patternEngine.currentDesignFile?.styles ?? []}
                            designLayers={patternEngine.currentDesignFile?.layers ?? []}
                            toolPalettePosition={toolPalettePosition}
                            isToolPaletteDragging={isToolPaletteDragging}
                            defaultDesignStyleName={this.state.defaultDesignStyleName}
                            defaultDesignLayerName={this.state.defaultDesignLayerName}
                            creationSession={creationSession}
                            toolPaletteRef={element => { this.toolPaletteElement = element ?? undefined; }}
                            onToolSelect={this.handleToolSelect}
                            onDefaultDesignStyleChange={this.handleDefaultDesignStyleChange}
                            onDefaultDesignLayerChange={this.handleDefaultDesignLayerChange}
                            onCurrentBoardIdPrefixChange={this.handleCurrentBoardIdPrefixChange}
                            undoRedoEnabled={appConfig.features.undoRedo.enabled}
                            undoAvailable={undoRedoState.undoAvailable && !undoRedoInteractionActive}
                            redoAvailable={undoRedoState.redoAvailable && !undoRedoInteractionActive}
                            undoRedoDisabledReason={undoRedoInteractionActive
                                ? 'Finish or cancel the active operation before using history.'
                                : undefined}
                            onUndo={() => this.runUndoRedo(false)}
                            onRedo={() => this.runUndoRedo(true)}
                            onParameterChange={this.handleParameterChange}
                            onParameterCommit={this.handleParameterCommit}
                            onElementNameChange={this.handleElementNameChange}
                            onDesignElementsSelect={this.handleDesignElementsParameterSelect}
                            onCreationParameterChange={this.handleCreationParameterChange}
                            onSkipOptionalReference={this.handleSkipOptionalReference}
                            onStyleChange={this.handleElementStyleChange}
                            onLayerChange={this.handleElementLayerChange}
                            onDesignFileSettingsChange={this.handleDesignFileSettingsChange}
                            onElementDelete={this.handleElementDelete}
                            onOpenElementInInspector={this.selectElement}
                            canDeleteTransformOperation={operation =>
                                patternEngine.canDeleteTransformOperation(operation)}
                            onTransformOperationDelete={this.handleTransformOperationDelete}
                            onZoomToFit={() => patternEngine.zoomToFitAll()}
                            onToolPalettePointerDown={this.handleToolPalettePointerDown}
                            onToolPalettePointerMove={this.handleToolPalettePointerMove}
                            onToolPalettePointerUp={this.handleToolPalettePointerUp}
                            onToolPaletteKeyDown={this.handleToolPaletteKeyDown}
                        />
                        <DesignParametersPage path="/parameters" patternEngine={patternEngine} />
                        <DesignSetupPage
                            path="/setup"
                            patternEngine={patternEngine}
                            agentApiEnabled={this.state.agentApiEnabled}
                            onAgentApiEnabledChange={this.setBrowserAgentApiEnabled}
                            deviceAutosaveEnabled={deviceAutosaveEnabled}
                            onDeviceAutosaveEnabledChange={this.setDeviceAutosaveEnabled}
                            onDesignFileSettingsChange={this.handleDesignFileSettingsChange}
                            onDesignLayerRenamed={this.handleDesignLayerRenamed}
                            onDesignLayerDeleted={this.handleDesignLayerDeleted}
                            uiTheme={this.state.uiTheme}
                            onUiThemeChange={this.setUiTheme}
                        />
                        <PatternPiecesPage
                            path="/pieces"
                            patternEngine={patternEngine}
                            onDesignFileSettingsChange={this.handleDesignFileSettingsChange}
                        />
                        <PatternPrintPage path="/print" patternEngine={patternEngine} />
                        <AssemblyInstructionsPage path="/assembly" patternEngine={patternEngine} />
                    </Router>
                </div>
                <ToastNotification message={toast?.message} type={toast?.type} />
                {appConfig.features.commandLine.enabled && commandLineOpen && CommandLinePanel && (
                    <CommandLinePanel
                        patternEngine={patternEngine}
                        defaultStyleName={this.state.defaultDesignStyleName}
                        defaultLayerName={this.state.defaultDesignLayerName}
                        onClose={this.closeCommandLine}
                    />
                )}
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
                <ModalDialog
                    isOpen={isAutosaveManagerOpen}
                    title="Restore/Manage Auto-Saves"
                    onClose={() => this.setState({
                        isAutosaveManagerOpen: false,
                        restoreCandidate: undefined,
                        isClearAutosavesConfirming: false
                    })}
                    size="large"
                >
                    <div class="autosave-manager">
                        <p class="autosave-manager-intro">Saved designs are stored in this browser only.</p>
                        {autosaveManagerError && <p class="autosave-manager-error" role="alert">{autosaveManagerError}</p>}
                        {!autosaveManagerError && autosaveEntries.length === 0 && (
                            <p class="autosave-manager-empty">No saved designs.</p>
                        )}
                        {autosaveEntries.map(entry => (
                            <div class="autosave-manager-row" key={entry.key}>
                                <div class="autosave-manager-details">
                                    <strong>{entry.designName}</strong>
                                    <span>{new Date(entry.savedAt).toLocaleString()} · {entry.sizeBytes < 1024
                                        ? `${entry.sizeBytes} B`
                                        : `${(entry.sizeBytes / 1024).toFixed(1)} KB`}</span>
                                </div>
                                <div class="autosave-manager-actions">
                                    <button
                                        type="button"
                                        onClick={() => this.setState({ restoreCandidate: entry, isClearAutosavesConfirming: false })}
                                    >
                                        Restore
                                    </button>
                                    <button type="button" onClick={() => void this.deleteAutosave(entry.key)}>Delete</button>
                                </div>
                            </div>
                        ))}
                        {restoreCandidate && (
                            <div class="autosave-manager-confirm" role="alertdialog" aria-label="Confirm restore">
                                <p>Restore “{restoreCandidate.designName}”? This will replace the design currently open.</p>
                                <button type="button" onClick={() => void this.confirmRestoreAutosave()}>Replace and restore</button>
                                <button type="button" onClick={() => this.setState({ restoreCandidate: undefined })}>Cancel</button>
                            </div>
                        )}
                        {isClearAutosavesConfirming ? (
                            <div class="autosave-manager-confirm" role="alertdialog" aria-label="Confirm clear saved designs">
                                <p>Delete all saved designs from this browser? This cannot be undone.</p>
                                <button type="button" onClick={() => void this.clearAutosaves()}>Delete all</button>
                                <button type="button" onClick={() => this.setState({ isClearAutosavesConfirming: false })}>Cancel</button>
                            </div>
                        ) : (
                            <button
                                class="autosave-manager-clear"
                                type="button"
                                disabled={autosaveEntries.length === 0}
                                onClick={() => this.setState({ isClearAutosavesConfirming: true, restoreCandidate: undefined })}
                            >
                                Clear all saved designs
                            </button>
                        )}
                    </div>
                </ModalDialog>
            </div>
        );
    }
}
