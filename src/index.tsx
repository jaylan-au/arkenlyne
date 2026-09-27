import { Component, render } from 'preact';

import './style.scss';
import { PatternEngine } from './model/engine';
import { ToolPalette, PropertyInspector, SidebarSection, ToastNotification, type ToastType } from './ui/ui-components';
import { DrawnDesignElement } from './model/model';
import { ValueExpression } from './model/value-expression';

class App extends Component<
    { patternEngine: PatternEngine },
    {
        selectedElement?: DrawnDesignElement;
        toast?: { message: string; type: ToastType };
        toolPalettePosition: { x: number; y: number };
        isToolPaletteDragging: boolean;
    }
> {
    private pendingParameterIds = new Set<string>();
    private toastTimeout?: ReturnType<typeof setTimeout>;
    private toolPaletteElement?: HTMLDivElement;
    private toolPaletteDrag?: { pointerId: number; offsetX: number; offsetY: number };

    constructor(props: { patternEngine: PatternEngine }) {
        super(props);
        this.state = {
            selectedElement: undefined,
            toolPalettePosition: { x: 16, y: 16 },
            isToolPaletteDragging: false,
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
        }
    }

    handleToolSelect = (tool: any) => {
        console.log('Tool selected:', tool.name);
        // TODO: Implement tool activation logic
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
            selectedElement.setInputParameterValue(paramId, value, false);
            this.pendingParameterIds.add(paramId);
            this.setState({ selectedElement });
        }
    };

    handleParameterCommit = () => {
        const { selectedElement } = this.state;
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
        if (failedExpression) {
            const parameter = selectedElement.drawingTool?.getToolParameters().find(item => item.id === failedExpression.id);
            const reason = failedExpression.value.errorMessage || 'Expression could not be evaluated.';
            this.showToast(`${parameter?.name || failedExpression.id}: ${reason}`, 'error');
        } else if (updateError) {
            const message = updateError instanceof Error ? updateError.message : 'The parameter update failed.';
            this.showToast(message, 'error');
        }

        this.setState({ selectedElement });
    };

    showToast = (message: string, type: ToastType = 'info') => {
        if (this.toastTimeout) clearTimeout(this.toastTimeout);
        this.setState({ toast: { message: message.replace(/\s+/g, ' ').slice(0, 140), type } });
        this.toastTimeout = setTimeout(() => this.setState({ toast: undefined }), 3500);
    };

    componentWillUnmount() {
        if (this.toastTimeout) clearTimeout(this.toastTimeout);
    }

    selectElement = (element: DrawnDesignElement) => {
        this.setState({ selectedElement: element });
    };

    render() {
        const { patternEngine } = this.props;
        const { selectedElement, toast, toolPalettePosition, isToolPaletteDragging } = this.state;

        return (
            <>
                <div class="sidebar-right">
                    <SidebarSection title="Property Inspector">
                        <PropertyInspector
                            selectedElement={selectedElement}
                            onParameterChange={this.handleParameterChange}
                            onParameterCommit={this.handleParameterCommit}
                        />
                    </SidebarSection>
                    <ToastNotification message={toast?.message} type={toast?.type} />
                </div>
                <div
                    ref={element => { this.toolPaletteElement = element ?? undefined; }}
                    class={`floating-tool-palette${isToolPaletteDragging ? ' is-dragging' : ''}`}
                    style={{ left: `${toolPalettePosition.x}px`, top: `${toolPalettePosition.y}px` }}
                >
                    <button
                        type="button"
                        class="floating-tool-palette-handle"
                        aria-label="Move tool palette"
                        onPointerDown={this.handleToolPalettePointerDown}
                        onPointerMove={this.handleToolPalettePointerMove}
                        onPointerUp={this.handleToolPalettePointerUp}
                        onPointerCancel={this.handleToolPalettePointerUp}
                        onKeyDown={this.handleToolPaletteKeyDown}
                    >
                        Tool Palette
                    </button>
                    <div class="floating-tool-palette-content">
                        <ToolPalette
                            tools={patternEngine.getToolLibrary()}
                            onToolSelect={this.handleToolSelect}
                            iconSize={24}
                        />
                    </div>
                </div>
            </>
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