import { Component, h, type ComponentChildren } from 'preact';
import { DrawingTool, DrawingToolParameter, ToolInputParameterType, DrawnDesignElement, DesignElement, DesignStyle, LineStyleDescriptor, TransformOperationElement } from '../model/model';
import { ValueExpression } from '../model/value-expression';
import type { ExpressionBuilderContext } from '../model/engine';
import type { ExpressionScopeItem } from '../model/expression-functions';
import { ReferencePoint2D } from '../model/shapes';
import pointAbsoluteIcon from '../assets/icon-point-absolute.svg';
import pointCentroidIcon from '../assets/icon-point-centroid.svg';
import textAtPointIcon from '../assets/icon-text-at-point.svg';
import pointDeltaXYIcon from '../assets/icon-point-delta-xy.svg';
import pointAngleDistanceIcon from '../assets/icon-point-angle-distance.svg';
import pointDistanceAlongLineIcon from '../assets/icon-point-distance-along-line.svg';
import pointFractionOfLineIcon from '../assets/icon-point-fraction-of-line.svg';
import pointBisectorIcon from '../assets/icon-point-bisector.svg';
import pointAngleDistanceFromLineIcon from '../assets/icon-point-angle-distance-line.svg';
import pointIntersectionXYIcon from '../assets/icon-point-intersection-xy.svg';
import pointIntersectionOfLinesIcon from '../assets/icon-point-intersection-lines.svg';
import pointArcIntersectionIcon from '../assets/icon-point-arc-intersection.svg';
import pointLineArcIntersectionIcon from '../assets/icon-point-line-arc-intersection.svg';
import pointTangentToArcEndIcon from '../assets/icon-point-tangent-arc-end.svg';
import arcCenterRadiusAnglesIcon from '../assets/icon-arc-center-radius-angles.svg';
import arcFrom3PointsIcon from '../assets/icon-arc-from-3-points.svg';
import cubicBezierIcon from '../assets/icon-cubic-bezier.svg';
import offsetPolylineIcon from '../assets/icon-offset-polyline.svg';
import arcBetweenPointsHeightIcon from '../assets/icon-arc-between-points-height.svg';
import arcWaveBetweenPointsIcon from '../assets/icon-arc-wave-between-points.svg';
import arcFilletBetweenLinesIcon from '../assets/icon-arc-fillet-between-lines.svg';
import translateCopyIcon from '../assets/icon-translate-copy.svg';
import rotateCopyIcon from '../assets/icon-rotate-copy.svg';
import reflectCopyIcon from '../assets/icon-reflect-copy.svg';
import printedMarkerPointIcon from '../assets/icon-printed-marker-point.svg';
import zoomToFitIcon from '../assets/icon-zoom-to-fit.svg';
import { ToolTranslatedCopy } from '../model/tools';

export type ToastType = 'info' | 'success' | 'error';

export class SidebarSection extends Component<{
    title: string;
    initiallyOpen?: boolean;
    children: ComponentChildren;
}> {
    render() {
        const { title, initiallyOpen = true, children } = this.props;
        return (
            <details class="sidebar-section panel" open={initiallyOpen}>
                <summary>{title}</summary>
                <div class="sidebar-section-content">{children}</div>
            </details>
        );
    }
}

export const ZoomToFitButton = ({ onZoomToFit }: { onZoomToFit?: () => void }) => (
    <button
        type="button"
        class="zoom-to-fit-button"
        aria-label="Zoom to fit all"
        title="Zoom to fit all design geometry"
        onClick={onZoomToFit}
    >
        <img src={zoomToFitIcon} alt="" />
        <span>Zoom to fit all</span>
    </button>
);

export class ElementSearch extends Component<{
    elements: DrawnDesignElement[];
    onZoomToElement: (elementId: string) => void;
}, { query: string }> {
    constructor(props: ElementSearch['props']) {
        super(props);
        this.state = { query: '' };
    }

    render() {
        const query = this.state.query.trim().toLowerCase();
        const results = query
            ? this.props.elements.filter(element =>
                `${element.id} ${element.name ?? ''}`.toLowerCase().includes(query)
            )
            : [];

        return (
            <div class="element-search">
                <label class="element-search-field">
                    <span>Search</span>
                    <input
                        type="search"
                        aria-label="Search elements by ID or name"
                        placeholder="ID or name"
                        value={this.state.query}
                        onInput={event => this.setState({ query: (event.currentTarget as HTMLInputElement).value })}
                    />
                </label>
                {query && (
                    results.length ? (
                        <ul class="element-search-results">
                            {results.map(element => (
                                <li key={element.id}>
                                    <button type="button" onClick={() => this.props.onZoomToElement(element.id)}>
                                        <span>{element.name || element.id}</span>
                                        {element.name && element.name !== element.id && <code>{element.id}</code>}
                                    </button>
                                </li>
                            ))}
                        </ul>
                    ) : <p class="element-search-empty">No elements found</p>
                )}
            </div>
        );
    }
}

const toolIcons: Record<string, string> = {
    'icon-point-absolute': pointAbsoluteIcon,
    'icon-point-centroid': pointCentroidIcon,
    'icon-text-at-point': textAtPointIcon,
    'icon-point-delta-xy': pointDeltaXYIcon,
    'icon-point-angle-distance': pointAngleDistanceIcon,
    'icon-point-distance-along-line': pointDistanceAlongLineIcon,
    'icon-point-fraction-of-line': pointFractionOfLineIcon,
    'icon-point-bisector': pointBisectorIcon,
    'icon-point-angle-distance-line': pointAngleDistanceFromLineIcon,
    'icon-point-intersection-xy': pointIntersectionXYIcon,
    'icon-point-intersection-lines': pointIntersectionOfLinesIcon,
    'icon-point-arc-intersection': pointArcIntersectionIcon,
    'icon-point-line-arc-intersection': pointLineArcIntersectionIcon,
    'icon-point-tangent-arc-end': pointTangentToArcEndIcon,
    'icon-arc-center-radius-angles': arcCenterRadiusAnglesIcon,
    'icon-arc-from-3-points': arcFrom3PointsIcon,
    'icon-cubic-bezier': cubicBezierIcon,
    'icon-offset-polyline': offsetPolylineIcon,
    'icon-arc-between-points-height': arcBetweenPointsHeightIcon,
    'icon-arc-wave-between-points': arcWaveBetweenPointsIcon,
    'icon-arc-fillet-between-lines': arcFilletBetweenLinesIcon,
    'icon-translate-copy': translateCopyIcon,
    'icon-rotate-copy': rotateCopyIcon,
    'icon-reflect-copy': reflectCopyIcon,
    'icon-printed-marker-point': printedMarkerPointIcon,
};

/**
 * ToolPalette component displays available drawing tools from the PatternEngine's tool library,
 * organized into collapsible categories with icon-only tool buttons.
 */
export class ToolPalette extends Component<{
    tools: DrawingTool[];
    onToolSelect?: (tool: DrawingTool) => void;
    buttonSize?: number;
}> {
    groupToolsByCategory() {
        const grouped: Record<string, DrawingTool[]> = {};
        for (const tool of this.props.tools) {
            if (!tool.isPaletteVisible) continue;
            if (!grouped[tool.category]) {
                grouped[tool.category] = [];
            }
            grouped[tool.category].push(tool);
        }
        return grouped;
    }

    render() {
        const grouped = this.groupToolsByCategory();
        const categories = Object.keys(grouped).sort();
        const buttonSize = this.props.buttonSize ?? 32;

        return (
            <div class="tool-palette-root">
                {categories.map(category => (
                    <details key={category} class="tool-category" open>
                        <summary class="category-header">{category}</summary>
                        <div
                            class="tools-in-category"
                            style={{ gridTemplateColumns: `repeat(auto-fill, ${buttonSize}px)` }}
                        >
                            {grouped[category].map(tool => (
                                <button
                                    key={tool.id}
                                    class="tool-card"
                                    onClick={() => this.props.onToolSelect?.(tool)}
                                    title={tool.description ? `${tool.name}: ${tool.description}` : tool.name}
                                    aria-label={tool.description ? `${tool.name}: ${tool.description}` : tool.name}
                                    style={{ width: buttonSize, height: buttonSize }}
                                >
                                    <img
                                        class="tool-icon"
                                        src={toolIcons[tool.icon]}
                                        alt=""
                                        style={{
                                            width: Math.max(0, Math.min(buttonSize - 8, 32)),
                                            height: Math.max(0, Math.min(buttonSize - 8, 32))
                                        }}
                                    />
                                </button>
                            ))}
                        </div>
                    </details>
                ))}
            </div>
        );
    }
}

export class ModalDialog extends Component<{
    isOpen: boolean;
    title: string;
    onClose: () => void;
    children: ComponentChildren;
    size?: 'small' | 'medium' | 'large';
}> {
    private dialogElement?: HTMLDivElement;
    private previouslyFocusedElement?: HTMLElement;

    componentDidMount() {
        if (this.props.isOpen) this.activate();
    }

    componentDidUpdate(previousProps: Readonly<typeof this.props>) {
        if (previousProps.isOpen === this.props.isOpen) return;
        if (this.props.isOpen) this.activate();
        else this.deactivate();
    }

    componentWillUnmount() {
        this.deactivate();
    }

    private activate = () => {
        this.previouslyFocusedElement = document.activeElement instanceof HTMLElement
            ? document.activeElement
            : undefined;
        document.addEventListener('keydown', this.handleKeyDown);
        this.dialogElement?.focus();
    };

    private deactivate = () => {
        document.removeEventListener('keydown', this.handleKeyDown);
        this.previouslyFocusedElement?.focus();
        this.previouslyFocusedElement = undefined;
    };

    private handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            this.props.onClose();
            return;
        }
        if (event.key !== 'Tab' || !this.dialogElement) return;

        const focusableElements = Array.from(this.dialogElement.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        ));
        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];
        if (!firstElement || !lastElement) {
            event.preventDefault();
            this.dialogElement.focus();
        } else if (event.shiftKey && (document.activeElement === firstElement || document.activeElement === this.dialogElement)) {
            event.preventDefault();
            lastElement.focus();
        } else if (!event.shiftKey && document.activeElement === lastElement) {
            event.preventDefault();
            firstElement.focus();
        }
    };

    private handleBackdropClick = (event: MouseEvent) => {
        if (event.target === event.currentTarget) this.props.onClose();
    };

    render() {
        if (!this.props.isOpen) return null;
        const size = this.props.size ?? 'medium';

        return (
            <div class="modal-backdrop" onClick={this.handleBackdropClick}>
                <div
                    ref={element => { this.dialogElement = element ?? undefined; }}
                    class={`modal-dialog modal-${size}`}
                    role="dialog"
                    aria-modal="true"
                    aria-label={this.props.title}
                    tabIndex={-1}
                >
                    <header class="modal-dialog-header">
                        <h2>{this.props.title}</h2>
                        <button type="button" onClick={this.props.onClose}>Close</button>
                    </header>
                    <div class="modal-dialog-body">{this.props.children}</div>
                </div>
            </div>
        );
    }
}

type ExpressionBuilderModalProps = {
    context: ExpressionBuilderContext;
    initialExpression: string;
    onSave: (expression: string) => void;
    onClose: () => void;
};

export class ExpressionBuilderModal extends Component<
    ExpressionBuilderModalProps,
    { expression: string; search: string }
> {
    private textarea?: HTMLTextAreaElement;
    private selectionStart = 0;
    private selectionEnd = 0;

    constructor(props: ExpressionBuilderModalProps) {
        super(props);
        this.state = {
            expression: ValueExpression.isExpressionString(props.initialExpression)
                ? props.initialExpression.slice(ValueExpression.getExpressionIdentifier().length)
                : props.initialExpression,
            search: ''
        };
    }

    componentDidMount(): void {
        const cursor = this.state.expression.length;
        this.textarea?.focus();
        this.textarea?.setSelectionRange(cursor, cursor);
        this.selectionStart = cursor;
        this.selectionEnd = cursor;
    }

    private updateExpression = (event: Event) => {
        const textarea = event.currentTarget as HTMLTextAreaElement;
        this.selectionStart = textarea.selectionStart;
        this.selectionEnd = textarea.selectionEnd;
        this.setState({ expression: textarea.value });
    };

    private rememberSelection = (event: Event) => {
        const textarea = event.currentTarget as HTMLTextAreaElement;
        this.selectionStart = textarea.selectionStart;
        this.selectionEnd = textarea.selectionEnd;
    };

    private insertItem = (item: ExpressionScopeItem) => {
        const start = this.textarea?.selectionStart ?? this.selectionStart;
        const end = this.textarea?.selectionEnd ?? this.selectionEnd;
        const expression = `${this.state.expression.slice(0, start)}${item.expression}${this.state.expression.slice(end)}`;
        const cursor = start + item.expression.length;
        this.setState({ expression }, () => {
            this.textarea?.focus();
            this.textarea?.setSelectionRange(cursor, cursor);
            this.selectionStart = cursor;
            this.selectionEnd = cursor;
        });
    };

    private getVisibleItems(): ExpressionScopeItem[] {
        const query = this.state.search.trim().toLowerCase();
        if (!query) return this.props.context.items;
        return this.props.context.items.filter(item =>
            [item.displayName, item.path, item.description, item.signature, item.expression]
                .some(value => value?.toLowerCase().includes(query))
        );
    }

    render() {
        const visibleItems = this.getVisibleItems();
        const groups: Array<{ kind: ExpressionScopeItem['kind']; title: string }> = [
            { kind: 'parameter', title: 'Design parameters' },
            { kind: 'element-output', title: 'Element outputs' },
            { kind: 'function', title: 'Functions' }
        ];
        const previewExpression = this.state.expression.trim()
            ? new ValueExpression(this.state.expression)
            : undefined;
        const previewValue = previewExpression?.evaluate(this.props.context.scope);
        const isPreviewValid = previewExpression?.isExpressionValid() ?? false;

        return (
            <ModalDialog isOpen title="Expression Builder" onClose={this.props.onClose} size="large">
                <div class="expression-builder">
                    <label class="expression-builder-search">
                        <span>Search scope</span>
                        <input
                            type="search"
                            value={this.state.search}
                            onInput={event => this.setState({ search: (event.currentTarget as HTMLInputElement).value })}
                        />
                    </label>
                    <div class="expression-builder-workspace">
                        <aside class="expression-builder-items" aria-label="Available expression items">
                            {groups.map(group => {
                                const items = visibleItems.filter(item => item.kind === group.kind);
                                return (
                                    <section class="expression-builder-group" key={group.kind}>
                                        <h3>{group.title}</h3>
                                        {items.length ? items.map(item => (
                                            <button
                                                type="button"
                                                class="expression-builder-item"
                                                key={`${item.kind}:${item.path}`}
                                                onMouseDown={event => event.preventDefault()}
                                                onClick={() => this.insertItem(item)}
                                            >
                                                <span>{item.displayName}</span>
                                                <code>{item.kind === 'function'
                                                    ? `${item.expression}${item.signature?.slice(item.signature.indexOf('(') + 1) ?? ')'}`
                                                    : item.expression}</code>
                                            </button>
                                        )) : <p class="expression-builder-empty">No matches</p>}
                                    </section>
                                );
                            })}
                        </aside>
                        <section class="expression-builder-editor">
                            <label class="expression-builder-expression">
                                <span>Expression</span>
                                <textarea
                                    ref={element => { this.textarea = element ?? undefined; }}
                                    value={this.state.expression}
                                    rows={8}
                                    onInput={this.updateExpression}
                                    onSelect={this.rememberSelection}
                                />
                            </label>
                            <div class={`expression-builder-preview${isPreviewValid ? ' is-valid' : previewExpression ? ' is-invalid' : ''}`} role="status">
                                <span>Preview</span>
                                <strong>{isPreviewValid ? previewValue : previewExpression?.errorMessage || 'Enter an expression'}</strong>
                            </div>
                        </section>
                    </div>
                    <footer class="expression-builder-actions">
                        <button type="button" class="expression-builder-cancel" onClick={this.props.onClose}>Cancel</button>
                        <button
                            type="button"
                            class="expression-builder-save"
                            disabled={!this.state.expression.trim()}
                            onClick={() => this.props.onSave(this.state.expression)}
                        >
                            Save
                        </button>
                    </footer>
                </div>
            </ModalDialog>
        );
    }
}

/**
 * PropertyInspector component displays properties of the currently selected drawn design element,
 * including input parameters that can be edited.
 */
export class PropertyInspector extends Component<{
    selectedElement?: DrawnDesignElement;
    focusExpressionParameterRequest?: number;
    designStyles?: DesignStyle[];
    onParameterChange?: (paramId: string, value: any) => void;
    onParameterCommit?: () => void;
    onDesignElementsSelect?: (paramId: string, value: any, append?: boolean) => void;
    onStyleChange?: (designStyle: DesignStyle | undefined, localStyle: LineStyleDescriptor) => void;
    onElementDelete?: (element: DrawnDesignElement) => void;
    getExpressionBuilderContext?: (elementId: string) => ExpressionBuilderContext | undefined;
}, {
    isDependencyDialogOpen: boolean;
    expressionBuilder?: { parameterId: string; context: ExpressionBuilderContext; initialExpression: string };
}> {
    private inspectorRoot?: HTMLDivElement;

    constructor(props: PropertyInspector['props']) {
        super(props);
        this.state = { isDependencyDialogOpen: false };
    }

    componentDidUpdate(previousProps: PropertyInspector['props']): void {
        if (this.props.focusExpressionParameterRequest === previousProps.focusExpressionParameterRequest) return;
        this.inspectorRoot?.querySelector<HTMLInputElement>('[data-expression-input="true"]')?.focus();
    }

    handleParameterInput = (paramId: string, value: any) => {
        this.props.onParameterChange?.(paramId, value);
    };

    handleParameterCommit = () => {
        this.props.onParameterCommit?.();
    };

    private updateDesignElementsValue = (paramId: string, elements: DrawnDesignElement[]) => {
        this.handleParameterInput(paramId, elements);
        this.handleParameterCommit();
    };

    private moveDesignElement = (paramId: string, elements: DrawnDesignElement[], index: number, offset: number) => {
        const destination = index + offset;
        if (destination < 0 || destination >= elements.length) return;
        const updated = [...elements];
        [updated[index], updated[destination]] = [updated[destination], updated[index]];
        this.updateDesignElementsValue(paramId, updated);
    };

    private removeDesignElement = (paramId: string, elements: DrawnDesignElement[], index: number) => {
        this.updateDesignElementsValue(paramId, elements.filter((_, itemIndex) => itemIndex !== index));
    };

    private openExpressionBuilder = (paramId: string, currentValue: any) => {
        const selectedElement = this.props.selectedElement;
        const context = selectedElement && this.props.getExpressionBuilderContext?.(selectedElement.id);
        if (!context) return;
        const initialExpression = currentValue instanceof ValueExpression
            ? currentValue.getExpressionString()
            : String(currentValue ?? '');
        this.setState({ expressionBuilder: { parameterId: paramId, context, initialExpression } });
    };

    private saveBuiltExpression = (expression: string) => {
        const builder = this.state.expressionBuilder;
        if (!builder) return;
        this.props.onParameterChange?.(
            builder.parameterId,
            `${ValueExpression.getExpressionIdentifier()}${expression}`
        );
        this.props.onParameterCommit?.();
        this.setState({ expressionBuilder: undefined });
    };

    private getParameterError(param: DrawingToolParameter, currentValue?: any): string | undefined {
        const value = currentValue ?? param.defaultValue;
        if (value === undefined || value === null || value === '') {
            return param.required ? 'A value is required.' : undefined;
        }

        if (value instanceof ValueExpression) {
            if (param.inputType !== ToolInputParameterType.NUMBER || !param.acceptsExpression) {
                return 'Expressions are not supported for this parameter.';
            }
            return value.isExpressionValid() ? undefined : value.errorMessage || 'Expression could not be evaluated.';
        }

        switch (param.inputType) {
            case ToolInputParameterType.NUMBER:
                if (typeof value === 'string' && ValueExpression.isExpressionString(value)) {
                    return param.acceptsExpression ? undefined : 'Expressions are not supported for this parameter.';
                }
                if (typeof value === 'number' && Number.isFinite(value)) return undefined;
                if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return undefined;
                return 'Enter a valid number.';
            case ToolInputParameterType.STRING:
                return typeof value === 'string' ? undefined : 'Enter text.';
            case ToolInputParameterType.BOOLEAN:
                return typeof value === 'boolean' ? undefined : 'Choose true or false.';
            case ToolInputParameterType.SELECT:
                return param.options?.some(option => option === value) ? undefined : 'Choose a valid option.';
            case ToolInputParameterType.REFERENCEPOINT:
                return value instanceof ReferencePoint2D ||
                    (value instanceof DrawnDesignElement && value.hasReferencePoint())
                    ? undefined
                    : 'Select a valid reference point.';
            case ToolInputParameterType.DESIGN_ELEMENT:
                return (value instanceof DrawnDesignElement && !!value.outputShape &&
                    (!param.acceptedOutputShapeType || value.outputShapeType === param.acceptedOutputShapeType)) ||
                    (!param.acceptedOutputShapeType && value instanceof TransformOperationElement)
                    ? undefined : 'Select a valid design element.';
            case ToolInputParameterType.DESIGN_ELEMENTS:
                return Array.isArray(value) && value.length > 0 && value.every(
                    element => element instanceof DrawnDesignElement && !!element.outputShape &&
                        (!param.acceptedOutputShapeType || element.outputShapeType === param.acceptedOutputShapeType)
                ) ? undefined : 'Select at least one design element.';
            default:
                return undefined;
        }
    }

    private renderErrorIcon(error: string) {
        const shortError = error.replace(/\s+/g, ' ').slice(0, 100);
        return (
            <span
                class="param-error-icon"
                role="img"
                aria-label={`Invalid input: ${shortError}`}
                title={shortError}
            >!
            </span>
        );
    }

    renderParameterInput(param: DrawingToolParameter, currentValue?: any, error?: string) {
        const value = currentValue ?? param.defaultValue ?? '';

        switch (param.inputType) {
            case ToolInputParameterType.NUMBER:
                const expression = currentValue instanceof ValueExpression ? currentValue : undefined;
                const inputValue = expression?.getExpressionString() ?? value;
                return (
                    <div class="number-expression-control">
                        <div class="expression-input-row">
                            <input
                                type="text"
                                inputMode="decimal"
                                value={inputValue}
                                data-expression-input={param.acceptsExpression ? 'true' : undefined}
                                class={error ? 'input-error' : ''}
                                aria-invalid={!!error}
                                onInput={(e) => this.handleParameterInput(param.id, (e.target as HTMLInputElement).value)}
                                onBlur={this.handleParameterCommit}
                                placeholder={param.description || 'Enter number or expression'}
                            />
                            {error ? this.renderErrorIcon(error) : expression && (
                                <div class="expression-result">
                                    Value: {expression.getValue() ?? 'Not evaluated'}
                                </div>
                            )}
                        </div>
                        {param.acceptsExpression && this.props.getExpressionBuilderContext && (
                            <button
                                type="button"
                                class="expression-builder-trigger"
                                onClick={() => this.openExpressionBuilder(param.id, inputValue)}
                            >
                                Build expression
                            </button>
                        )}
                    </div>
                );
            case ToolInputParameterType.STRING:
                return (
                    <div class="param-control-row">
                        <input
                            type="text"
                            value={value instanceof ValueExpression ? value.getExpressionString() : value}
                            class={error ? 'input-error' : ''}
                            aria-invalid={!!error}
                            onInput={(e) => this.handleParameterInput(param.id, (e.target as HTMLInputElement).value)}
                            onBlur={this.handleParameterCommit}
                            placeholder={param.description || 'Enter text'}
                        />
                        {error && this.renderErrorIcon(error)}
                    </div>
                );
            case ToolInputParameterType.BOOLEAN:
                return (
                    <div class="boolean-parameter-control">
                        <input
                            type="checkbox"
                            checked={value === true}
                            aria-label={param.name}
                            onChange={event => this.handleParameterInput(param.id, (event.currentTarget as HTMLInputElement).checked)}
                            onBlur={this.handleParameterCommit}
                        />
                        {error && this.renderErrorIcon(error)}
                    </div>
                );
            case ToolInputParameterType.SELECT:
                return (
                    <div class="param-control-row">
                        <select
                            value={value}
                            class={error ? 'input-error' : ''}
                            aria-invalid={!!error}
                            onChange={(e) => this.handleParameterInput(param.id, (e.target as HTMLSelectElement).value)}
                            onBlur={this.handleParameterCommit}
                        >
                            <option value="">Select an option</option>
                            {param.options?.map((opt: any) => (
                                <option key={opt} value={opt}>
                                    {opt}
                                </option>
                            ))}
                        </select>
                        {error && this.renderErrorIcon(error)}
                    </div>
                );
            case ToolInputParameterType.REFERENCEPOINT:
                const currentReferencePointOwner = value instanceof DrawnDesignElement
                    ? value
                    : this.props.selectedElement?.designServices?.designElements.find(
                    element => element instanceof DrawnDesignElement &&
                        (element.outputShape === value || (value instanceof ReferencePoint2D && element.id === value.label))
                ) as DrawnDesignElement | undefined;
                const linkedOperation = this.props.selectedElement?.drawingTool instanceof ToolTranslatedCopy
                    ? this.props.selectedElement.inputParameters.find(input => input.id === 'Operation')?.value
                    : undefined;
                const referenceScopeElementId = linkedOperation instanceof TransformOperationElement
                    ? linkedOperation.id
                    : this.props.selectedElement?.id;
                const referencePoints = referenceScopeElementId
                    ? this.props.selectedElement?.designServices?.getReferencePointsInScopeForElementId(referenceScopeElementId) ?? []
                    : [];
                return (
                    <div class="param-control-row">
                        <details class={`reference-point-picker ${error ? 'input-error' : ''}`} aria-invalid={!!error}>
                            <summary class="reference-point-picker-button">
                                <span>{currentReferencePointOwner?.name || currentReferencePointOwner?.id || 'Select reference point'}</span>
                            </summary>
                            <div class="reference-point-picker-options" role="listbox" aria-label={`${param.name} reference points`}>
                                {referencePoints.length === 0 ? (
                                    <div class="reference-point-picker-empty">No reference points in scope</div>
                                ) : referencePoints.map(owner => (
                                    <button
                                        key={owner.id}
                                        type="button"
                                        role="option"
                                        aria-selected={owner === value || owner.outputShape === value}
                                        onClick={event => {
                                            const picker = (event.currentTarget as HTMLElement).closest('details');
                                            if (picker) picker.open = false;
                                            this.handleParameterInput(param.id, owner);
                                            this.handleParameterCommit();
                                        }}
                                    >
                                        {owner.name || owner.id}
                                    </button>
                                ))}
                            </div>
                        </details>
                        {error && this.renderErrorIcon(error)}
                    </div>
                );
            case ToolInputParameterType.DESIGN_ELEMENT: {
                const sourceDesignElement = value instanceof DesignElement ? value : undefined;
                const candidates = this.props.selectedElement?.designServices
                    ?.getElementsInScopeForElementId(this.props.selectedElement.id)
                    .filter((element): element is DrawnDesignElement | TransformOperationElement =>
                        (element instanceof DrawnDesignElement && !!element.outputShape &&
                            (!param.acceptedOutputShapeType || element.outputShapeType === param.acceptedOutputShapeType)) ||
                        (!param.acceptedOutputShapeType && element instanceof TransformOperationElement)
                    ) ?? [];
                if (sourceDesignElement && !candidates.some(element => element.id === sourceDesignElement.id) &&
                    (!param.acceptedOutputShapeType || sourceDesignElement.outputShapeType === param.acceptedOutputShapeType)) {
                    candidates.unshift(sourceDesignElement as DrawnDesignElement | TransformOperationElement);
                }
                return (
                    <div class="design-element-parameter-control">
                        <select
                            aria-label={param.name}
                            value={sourceDesignElement?.id ?? ''}
                            onChange={event => {
                                const selectedId = (event.currentTarget as HTMLSelectElement).value;
                                const selected = candidates.find(element => element.id === selectedId);
                                this.handleParameterInput(param.id, selected);
                                this.handleParameterCommit();
                            }}
                        >
                            <option value="">Select a design element</option>
                            {candidates.map(element => (
                                <option key={element.id} value={element.id}>
                                    {element.name || element.id}
                                </option>
                            ))}
                        </select>
                        {error && this.renderErrorIcon(error)}
                    </div>
                );
            }
            case ToolInputParameterType.DESIGN_ELEMENTS:
                const selectedDesignElements = Array.isArray(value)
                    ? value.filter((element): element is DrawnDesignElement => element instanceof DrawnDesignElement &&
                        (!param.acceptedOutputShapeType || element.outputShapeType === param.acceptedOutputShapeType))
                    : [];
                return (
                    <div class="design-elements-parameter-control">
                        {selectedDesignElements.length ? (
                            <ul class="design-elements-parameter-list">
                                {selectedDesignElements.map((element, index) => (
                                    <li key={element.id}>
                                        <span>{element.name || element.id}</span>
                                        <div class="design-elements-parameter-actions">
                                            <button
                                                type="button"
                                                aria-label={`Move ${element.name || element.id} up`}
                                                title="Move up"
                                                disabled={index === 0}
                                                onClick={() => this.moveDesignElement(param.id, selectedDesignElements, index, -1)}
                                            >Up</button>
                                            <button
                                                type="button"
                                                aria-label={`Move ${element.name || element.id} down`}
                                                title="Move down"
                                                disabled={index === selectedDesignElements.length - 1}
                                                onClick={() => this.moveDesignElement(param.id, selectedDesignElements, index, 1)}
                                            >Down</button>
                                            <button
                                                type="button"
                                                aria-label={`Remove ${element.name || element.id}`}
                                                title="Remove"
                                                onClick={() => this.removeDesignElement(param.id, selectedDesignElements, index)}
                                            >Remove</button>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <div class="design-elements-parameter-empty">No design elements selected</div>
                        )}
                        <button
                            type="button"
                            class="design-elements-select-button"
                            onClick={() => this.props.onDesignElementsSelect?.(param.id, selectedDesignElements, true)}
                        >
                            Add to end
                        </button>
                        {error && this.renderErrorIcon(error)}
                    </div>
                );
            default:
                return <input type="text" value={value} placeholder="Unknown type" />;
        }
    }

    render() {
        const { selectedElement } = this.props;

        if (!selectedElement) {
            return (
                <div class="property-inspector-root">
                    <div class="inspector-empty">
                        <p>No element selected</p>
                        <p class="inspector-hint">Click a design element to view its properties</p>
                    </div>
                </div>
            );
        }

        const designServices = selectedElement.designServices;
        const transformOperation = selectedElement.drawingTool instanceof ToolTranslatedCopy
            ? selectedElement.inputParameters.find(input => input.id === 'Operation')?.value as TransformOperationElement | undefined
            : undefined;
        const tool = transformOperation
            ? designServices?.toolLibrary.find(candidate => candidate.id === transformOperation.operationToolId)
            : selectedElement.drawingTool;
        const toolParams = (tool?.getToolParameters() || []).filter(
            parameter => !transformOperation || parameter.id !== 'Sources'
        );
        const isMissingTool = !!tool?.isMissingTool;
        const designElements = designServices?.designElements ?? [];
        const resolveGraphElements = (elements: DesignElement[]) => elements.map(element =>
            designElements.find(candidate => candidate.id === element.id) ?? element
        );
        const dependencies = resolveGraphElements(
            designServices?.designElementGraph.getDependencies(selectedElement.id) ?? []
        );
        const dependants = resolveGraphElements(
            designServices?.designElementGraph.getDependants(selectedElement.id) ?? []
        );
        const hasDependants = (designServices?.designElementGraph.getDependants(selectedElement.id).length ?? 0) > 0;
        const deleteTooltip = 'Cannot delete this element because other elements depend on it.';
        const localStyle = selectedElement.localStyle;

        return (
            <div class="property-inspector-root" ref={element => { this.inspectorRoot = element ?? undefined; }}>
                <div class="inspector-header">
                    <h3 class="element-id">{selectedElement.name || selectedElement.id}</h3>
                </div>

                <div class="inspector-section">
                    <div class="section-header">Tool</div>
                    <div class="section-content">
                        <div class="info-row">
                            <label>Type</label>
                            <span>{tool?.name || 'Unknown'}</span>
                        </div>
                        {tool?.description && (
                            <div class="info-row">
                                <label>Description</label>
                                <span class="description">{tool.description}</span>
                            </div>
                        )}
                        {isMissingTool && (
                            <div class="info-row">
                                <label>Status</label>
                                <span>Unavailable; saved output is preserved</span>
                            </div>
                        )}
                        {transformOperation && (
                            <>
                                <div class="info-row">
                                    <label>Operation ID</label>
                                    <span>{transformOperation.id}</span>
                                </div>
                                <div class="info-row">
                                    <label>Sources</label>
                                    <span>{transformOperation.sourceElements.map(source => source.name || source.id).join(', ')}</span>
                                </div>
                            </>
                        )}
                    </div>
                </div>

                {!isMissingTool && toolParams.length > 0 && (
                    <div class="inspector-section">
                        <div class="section-header">Parameters</div>
                        <div class="section-content">
                            {toolParams.map(param => {
                                const paramValue = transformOperation
                                    ? param.inputType === ToolInputParameterType.REFERENCEPOINT
                                        ? transformOperation.referenceElements[
                                            transformOperation.referenceElementParameterIds.indexOf(param.id)
                                        ]
                                        : transformOperation.parameters[param.id]
                                    : selectedElement.inputParameters?.find(
                                        p => (p as any).id === param.id
                                    )?.value;
                                const error = this.getParameterError(param, paramValue);

                                return (
                                    <div key={param.id} class="param-row">
                                        <label class="param-label">
                                            {param.name}
                                            {param.required && <span class="required">*</span>}
                                        </label>
                                        <div class="param-input">
                                            {this.renderParameterInput(param, paramValue, error)}
                                            {param.description && (
                                                <div class="param-hint">{param.description}</div>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {!isMissingTool && <div class="inspector-section">
                    <div class="section-header">Style</div>
                    <div class="section-content element-style-controls">
                        <label class="param-label" for="design-element-style">Design style</label>
                        <select
                            id="design-element-style"
                            value={selectedElement.designStyle?.styleName ?? ''}
                            onChange={event => {
                                const styleName = (event.currentTarget as HTMLSelectElement).value;
                                const designStyle = this.props.designStyles?.find(style => style.styleName === styleName);
                                this.props.onStyleChange?.(designStyle, localStyle);
                            }}
                        >
                            <option value="">Local style</option>
                            {this.props.designStyles?.map(style => (
                                <option key={style.styleName} value={style.styleName}>{style.styleName}</option>
                            ))}
                        </select>
                        {!selectedElement.designStyle && (
                            <>
                                <label class="param-label" for="local-style-color">Line color</label>
                                <input
                                    id="local-style-color"
                                    type="color"
                                    value={localStyle.lineColor.slice(0, 7)}
                                    onInput={event => this.props.onStyleChange?.(
                                        undefined,
                                        new LineStyleDescriptor({ ...localStyle, lineColor: (event.currentTarget as HTMLInputElement).value })
                                    )}
                                />
                                <label class="param-label" for="local-style-width">Line width</label>
                                <input
                                    id="local-style-width"
                                    type="number"
                                    min="0.1"
                                    step="0.1"
                                    value={localStyle.lineWidth}
                                    onInput={event => {
                                        const lineWidth = Number((event.currentTarget as HTMLInputElement).value);
                                        if (Number.isFinite(lineWidth) && lineWidth > 0) {
                                            this.props.onStyleChange?.(
                                                undefined,
                                                new LineStyleDescriptor({ ...localStyle, lineWidth })
                                            );
                                        }
                                    }}
                                />
                                <label class="param-label" for="local-style-dash">Dash pattern</label>
                                <input
                                    id="local-style-dash"
                                    type="text"
                                    value={localStyle.dashStyle}
                                    placeholder="Solid"
                                    onInput={event => this.props.onStyleChange?.(
                                        undefined,
                                        new LineStyleDescriptor({ ...localStyle, dashStyle: (event.currentTarget as HTMLInputElement).value })
                                    )}
                                />
                            </>
                        )}
                    </div>
                </div>}

                <div class="inspector-actions">
                    {!isMissingTool && (
                        <button type="button" class="apply-parameters" onClick={this.handleParameterCommit}>
                            Apply
                        </button>
                    )}
                    <button
                        type="button"
                        class="dependency-dialog-button"
                        onClick={() => this.setState({ isDependencyDialogOpen: true })}
                    >
                        Dependencies
                    </button>
                    <span
                        class="delete-element-control"
                        title={hasDependants ? deleteTooltip : undefined}
                    >
                        <button
                            type="button"
                            class="delete-element-button"
                            disabled={hasDependants}
                            title={hasDependants ? deleteTooltip : 'Delete this design element'}
                            onClick={() => this.props.onElementDelete?.(selectedElement)}
                        >
                            Delete
                        </button>
                    </span>
                </div>

                {selectedElement.referencePoint && (
                    <div class="inspector-section">
                        <div class="section-header">Position</div>
                        <div class="section-content">
                            <div class="info-row">
                                <label>X</label>
                                <span>{selectedElement.referencePoint.x?.toFixed(2) || 'N/A'}</span>
                            </div>
                            <div class="info-row">
                                <label>Y</label>
                                <span>{selectedElement.referencePoint.y?.toFixed(2) || 'N/A'}</span>
                            </div>
                        </div>
                    </div>
                )}

                <ModalDialog
                    isOpen={this.state.isDependencyDialogOpen}
                    title={`Dependencies for ${selectedElement.name || selectedElement.id}`}
                    onClose={() => this.setState({ isDependencyDialogOpen: false })}
                    size="large"
                >
                    <div class="dependency-dialog-lists">
                        <section>
                            <h3>Depends on</h3>
                            {dependencies.length ? (
                                <ul>
                                    {dependencies.map(element => (
                                        <li key={element.id}>{element.name ? `${element.name} (${element.id})` : element.id}</li>
                                    ))}
                                </ul>
                            ) : <p class="dependency-empty">No dependencies</p>}
                        </section>
                        <section>
                            <h3>Depended on by</h3>
                            {dependants.length ? (
                                <ul>
                                    {dependants.map(element => (
                                        <li key={element.id}>{element.name ? `${element.name} (${element.id})` : element.id}</li>
                                    ))}
                                </ul>
                            ) : <p class="dependency-empty">No dependent elements</p>}
                        </section>
                    </div>
                </ModalDialog>
                {this.state.expressionBuilder && (
                    <ExpressionBuilderModal
                        context={this.state.expressionBuilder.context}
                        initialExpression={this.state.expressionBuilder.initialExpression}
                        onSave={this.saveBuiltExpression}
                        onClose={() => this.setState({ expressionBuilder: undefined })}
                    />
                )}
            </div>
        );
    }
}

export class ToastNotification extends Component<{ message?: string; type?: ToastType }> {
    render() {
        if (!this.props.message) return null;
        const type = this.props.type ?? 'info';

        return (
            <div class={`toast-notification toast-${type}`} role={type === 'error' ? 'alert' : 'status'}>
                {this.props.message}
            </div>
        );
    }
}
