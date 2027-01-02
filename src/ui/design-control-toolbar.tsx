import { Component, h } from 'preact';
import { createPortal } from 'preact/compat';
import { DesignLayer, DesignStyle } from '../model/model';

type ToolbarCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

type DesignControlToolbarProps = {
    designElement: HTMLElement;
    designStyles: DesignStyle[];
    designLayers: DesignLayer[];
    defaultDesignStyleName: string;
    defaultDesignLayerName: string;
    currentBoardIdPrefix: string;
    occupiedBoardIdPrefixes: string[];
    onDefaultDesignStyleChange: (styleName: string) => void;
    onDefaultDesignLayerChange: (layerName: string) => void;
    onCurrentBoardIdPrefixChange: (idPrefix: string) => void;
    undoRedoEnabled: boolean;
    undoAvailable: boolean;
    redoAvailable: boolean;
    pointLabelsVisible: boolean;
    undoRedoDisabledReason?: string;
    onUndo: () => void;
    onRedo: () => void;
    onPointLabelsVisibilityChange: (visible: boolean) => void;
};

type ToolbarPosition = { x: number; y: number };

const BOARD_ID_PREFIXES = Array.from({ length: 26 }, (_, index) => String.fromCharCode(65 + index));

export class DesignControlToolbar extends Component<DesignControlToolbarProps, {
    position: ToolbarPosition;
    isDragging: boolean;
    isCollapsed: boolean;
    pointLabelsVisible: boolean;
    corner?: ToolbarCorner;
}> {
    private toolbarElement?: HTMLDivElement;
    private drag?: {
        pointerId: number;
        offsetX: number;
        offsetY: number;
        startClientX: number;
        startClientY: number;
        moved: boolean;
    };
    private suppressToggleClick = false;

    constructor(props: DesignControlToolbarProps) {
        super(props);
        this.state = {
            position: { x: 0, y: 0 },
            isDragging: false,
            isCollapsed: true,
            pointLabelsVisible: props.pointLabelsVisible,
            corner: 'bottom-left'
        };
    }

    componentDidMount() {
        window.addEventListener('resize', this.handleResize);
        this.handleResize();
    }

    componentWillUnmount() {
        window.removeEventListener('resize', this.handleResize);
    }

    private clampPosition(position: ToolbarPosition): ToolbarPosition {
        const bounds = this.props.designElement.getBoundingClientRect();
        const width = this.toolbarElement?.offsetWidth ?? 0;
        const height = this.toolbarElement?.offsetHeight ?? 0;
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

    private getCornerPosition(corner: ToolbarCorner): ToolbarPosition {
        const bounds = this.props.designElement.getBoundingClientRect();
        const width = this.toolbarElement?.offsetWidth ?? 0;
        const height = this.toolbarElement?.offsetHeight ?? 0;
        const inset = 12;
        return this.clampPosition({
            x: corner.endsWith('right') ? bounds.right - width - inset : bounds.left + inset,
            y: corner.startsWith('bottom') ? bounds.bottom - height - inset : bounds.top + inset
        });
    }

    private getNearestCorner(position: ToolbarPosition): { corner: ToolbarCorner; position: ToolbarPosition } {
        return (['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const)
            .map(corner => ({ corner, position: this.getCornerPosition(corner) }))
            .sort((left, right) =>
                Math.hypot(left.position.x - position.x, left.position.y - position.y) -
                Math.hypot(right.position.x - position.x, right.position.y - position.y)
            )[0];
    }

    private handleResize = () => {
        const { corner, position } = this.state;
        this.setState({
            position: corner ? this.getCornerPosition(corner) : this.clampPosition(position)
        });
    };

    private handlePointerDown = (event: PointerEvent) => {
        if (event.button !== 0) return;
        event.preventDefault();
        this.drag = {
            pointerId: event.pointerId,
            offsetX: event.clientX - this.state.position.x,
            offsetY: event.clientY - this.state.position.y,
            startClientX: event.clientX,
            startClientY: event.clientY,
            moved: false
        };
        (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
        this.setState({ isDragging: true });
    };

    private handlePointerMove = (event: PointerEvent) => {
        const drag = this.drag;
        if (!drag || drag.pointerId !== event.pointerId) return;
        if (Math.hypot(event.clientX - drag.startClientX, event.clientY - drag.startClientY) > 4) {
            drag.moved = true;
        }
        this.setState({
            position: this.clampPosition({
                x: event.clientX - drag.offsetX,
                y: event.clientY - drag.offsetY
            })
        });
    };

    private handlePointerUp = (event: PointerEvent) => {
        if (this.drag?.pointerId !== event.pointerId) return;
        const { moved } = this.drag;
        this.drag = undefined;
        if (moved) {
            const nearest = this.getNearestCorner(this.state.position);
            this.suppressToggleClick = true;
            window.setTimeout(() => { this.suppressToggleClick = false; }, 0);
            this.setState({ isDragging: false, corner: nearest.corner, position: nearest.position });
        } else {
            this.setState({ isDragging: false });
        }
    };

    private handleToggle = () => {
        if (this.suppressToggleClick) return;
        this.setState(state => ({ isCollapsed: !state.isCollapsed }), () => {
            this.setState({
                position: this.state.corner
                    ? this.getCornerPosition(this.state.corner)
                    : this.clampPosition(this.state.position)
            });
        });
    };

    private handlePointLabelsToggle = () => {
        const visible = !this.state.pointLabelsVisible;
        this.props.onPointLabelsVisibilityChange(visible);
        this.setState({ pointLabelsVisible: visible });
    };

    private handleKeyDown = (event: KeyboardEvent) => {
        const offsets: Record<string, ToolbarPosition> = {
            ArrowUp: { x: 0, y: -10 },
            ArrowDown: { x: 0, y: 10 },
            ArrowLeft: { x: -10, y: 0 },
            ArrowRight: { x: 10, y: 0 }
        };
        const offset = offsets[event.key];
        if (!offset) return;
        event.preventDefault();
        this.setState(state => ({
            corner: undefined,
            position: this.clampPosition({
                x: state.position.x + offset.x,
                y: state.position.y + offset.y
            })
        }));
    };

    render() {
        const bounds = this.props.designElement.getBoundingClientRect();
        const { position, isDragging, isCollapsed, pointLabelsVisible } = this.state;
        return createPortal(
            <div
                ref={element => { this.toolbarElement = element ?? undefined; }}
                class={`design-control-toolbar${isDragging ? ' is-dragging' : ''}${isCollapsed ? ' is-collapsed' : ''}`}
                role="toolbar"
                aria-label="Design toolbar"
                style={{
                    left: `${position.x}px`,
                    top: `${position.y}px`,
                    maxWidth: `${Math.max(0, bounds.width - 24)}px`
                }}
            >
                {isCollapsed ? (
                    <button
                        type="button"
                        class="design-control-toolbar-icon design-control-toolbar-handle"
                        aria-label="Expand design toolbar"
                        title="Expand design toolbar"
                        aria-expanded="false"
                        onClick={this.handleToggle}
                        onPointerDown={this.handlePointerDown}
                        onPointerMove={this.handlePointerMove}
                        onPointerUp={this.handlePointerUp}
                        onPointerCancel={this.handlePointerUp}
                        onKeyDown={this.handleKeyDown}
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
                            onPointerDown={this.handlePointerDown}
                            onPointerMove={this.handlePointerMove}
                            onPointerUp={this.handlePointerUp}
                            onPointerCancel={this.handlePointerUp}
                            onKeyDown={this.handleKeyDown}
                        >
                            <svg viewBox="0 0 20 20" aria-hidden="true">
                                <circle cx="7" cy="5" r="1" /><circle cx="13" cy="5" r="1" />
                                <circle cx="7" cy="10" r="1" /><circle cx="13" cy="10" r="1" />
                                <circle cx="7" cy="15" r="1" /><circle cx="13" cy="15" r="1" />
                            </svg>
                        </button>
                        <div class="design-control-toolbar-preset" role="group" aria-label="Preset for next element">
                            <span class="design-control-toolbar-preset-label">Preset for next element</span>
                            <label class="design-control-toolbar-setting design-control-toolbar-board-prefix">
                                <span class="design-control-toolbar-setting-icon" title="Board ID prefix" aria-hidden="true">
                                    <svg viewBox="0 0 20 20">
                                        <path d="M3 4h8l6 6-6 6H3z" />
                                        <circle cx="7" cy="10" r="1" />
                                    </svg>
                                </span>
                                <select
                                    aria-label="ID prefix for current board"
                                    title="Board ID prefix"
                                    value={this.props.currentBoardIdPrefix}
                                    disabled={!this.props.currentBoardIdPrefix}
                                    onChange={event => this.props.onCurrentBoardIdPrefixChange(
                                        (event.currentTarget as HTMLSelectElement).value
                                    )}
                                >
                                    {!BOARD_ID_PREFIXES.includes(this.props.currentBoardIdPrefix) && (
                                        <option value={this.props.currentBoardIdPrefix}>
                                            {this.props.currentBoardIdPrefix}
                                        </option>
                                    )}
                                    {BOARD_ID_PREFIXES.map(idPrefix => (
                                        <option
                                            key={idPrefix}
                                            value={idPrefix}
                                            disabled={idPrefix !== this.props.currentBoardIdPrefix &&
                                                this.props.occupiedBoardIdPrefixes.includes(idPrefix)}
                                        >
                                            {idPrefix}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label class="design-control-toolbar-setting">
                                <span class="design-control-toolbar-setting-icon" title="New element style" aria-hidden="true">
                                    <svg viewBox="0 0 20 20">
                                        <path d="m4 14 9-9 3 3-9 9-4 1z" />
                                        <path d="m11 7 3 3M5 14l2 2" />
                                    </svg>
                                </span>
                                <select
                                    aria-label="Default style for new design elements"
                                    title="New element style"
                                    value={this.props.defaultDesignStyleName}
                                    onChange={event => this.props.onDefaultDesignStyleChange((event.currentTarget as HTMLSelectElement).value)}
                                >
                                    <option value="">Local style</option>
                                    {this.props.designStyles.map(style => (
                                        <option key={style.styleName} value={style.styleName}>{style.styleName}</option>
                                    ))}
                                </select>
                            </label>
                            <label class="design-control-toolbar-setting">
                                <span class="design-control-toolbar-setting-icon" title="New element layer" aria-hidden="true">
                                    <svg viewBox="0 0 20 20">
                                        <path d="m10 3 7 4-7 4-7-4zM3 10l7 4 7-4M3 13l7 4 7-4" />
                                    </svg>
                                </span>
                                <select
                                    aria-label="Default layer for new design elements"
                                    title="New element layer"
                                    value={this.props.defaultDesignLayerName}
                                    onChange={event => this.props.onDefaultDesignLayerChange((event.currentTarget as HTMLSelectElement).value)}
                                >
                                    <option value="">No layer</option>
                                    {this.props.designLayers.map(layer => (
                                        <option key={layer.layerName} value={layer.layerName}>{layer.layerName}</option>
                                    ))}
                                </select>
                            </label>
                        </div>
                        <button
                            type="button"
                            class="design-control-toolbar-history-button"
                            aria-label={pointLabelsVisible ? 'Hide point labels' : 'Show point labels'}
                            title={pointLabelsVisible ? 'Hide point labels' : 'Show point labels'}
                            aria-pressed={pointLabelsVisible}
                            onClick={this.handlePointLabelsToggle}
                        >
                            <svg class="design-control-toolbar-action-icon" viewBox="0 0 20 20" aria-hidden="true">
                                <path d="M2 10s3-6 8-6 8 6 8 6-3 6-8 6-8-6-8-6z" />
                                <circle cx="10" cy="10" r="2.5" />
                                {!pointLabelsVisible && <path d="m3 3 14 14" />}
                            </svg>
                        </button>
                        {this.props.undoRedoEnabled && (
                            <div class="design-control-toolbar-history" role="group" aria-label="Undo and redo">
                                <button
                                    type="button"
                                    class="design-control-toolbar-history-button"
                                    aria-label="Undo"
                                    title={this.props.undoRedoDisabledReason ?? 'Undo (Ctrl+Z / Cmd+Z)'}
                                    disabled={!this.props.undoAvailable}
                                    onClick={this.props.onUndo}
                                >
                                    <svg class="design-control-toolbar-action-icon" viewBox="0 0 20 20" aria-hidden="true">
                                        <path d="M7 5 3 9l4 4M3 9h8a5 5 0 0 1 0 10h-2" />
                                    </svg>
                                </button>
                                <button
                                    type="button"
                                    class="design-control-toolbar-history-button"
                                    aria-label="Redo"
                                    title={this.props.undoRedoDisabledReason ?? 'Redo (Ctrl+Y / Cmd+Y)'}
                                    disabled={!this.props.redoAvailable}
                                    onClick={this.props.onRedo}
                                >
                                    <svg class="design-control-toolbar-action-icon" viewBox="0 0 20 20" aria-hidden="true">
                                        <path d="m13 5 4 4-4 4m4-4H9a5 5 0 0 0 0 10h2" />
                                    </svg>
                                </button>
                            </div>
                        )}
                        <button
                            type="button"
                            class="design-control-toolbar-icon"
                            aria-label="Collapse design toolbar"
                            title="Collapse design toolbar"
                            aria-expanded="true"
                            onClick={this.handleToggle}
                        >
                            <svg viewBox="0 0 20 20" aria-hidden="true">
                                <path d="m5 12 5-5 5 5" />
                            </svg>
                        </button>
                    </>
                )}
            </div>,
            document.body
        );
    }
}