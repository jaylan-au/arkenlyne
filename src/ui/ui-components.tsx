import { Component, h, type ComponentChildren } from 'preact';
import { DrawingTool, DrawingToolParameter, ToolInputParameterType, DrawnDesignElement } from '../model/model';
import { ValueExpression } from '../model/value-expression';
import { ReferencePoint2D } from '../model/shapes';
import pointAbsoluteIcon from '../assets/icon-point-absolute.svg';
import pointAngleDistanceIcon from '../assets/icon-point-angle-distance.svg';
import pointDistanceAlongLineIcon from '../assets/icon-point-distance-along-line.svg';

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

const toolIcons: Record<string, string> = {
    'icon-point-absolute': pointAbsoluteIcon,
    'icon-point-angle-distance': pointAngleDistanceIcon,
    'icon-point-distance-along-line': pointDistanceAlongLineIcon,
};

/**
 * ToolPalette component displays available drawing tools from the PatternEngine's tool library,
 * organized by category with descriptions and parameter counts visible.
 */
export class ToolPalette extends Component<{
    tools: DrawingTool[];
    onToolSelect?: (tool: DrawingTool) => void;
    iconSize?: number;
}> {
    groupToolsByCategory() {
        const grouped: Record<string, DrawingTool[]> = {};
        for (const tool of this.props.tools) {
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

        return (
            <div class="tool-palette-root">
                {categories.map(category => (
                    <div key={category} class="tool-category">
                        <div class="category-header">{category}</div>
                        <div class="tools-in-category">
                            {grouped[category].map(tool => (
                                <div
                                    key={tool.id}
                                    class="tool-card"
                                    onClick={() => this.props.onToolSelect?.(tool)}
                                    title={tool.description}
                                >
                                    <img
                                        class="tool-icon"
                                        src={toolIcons[tool.icon]}
                                        alt={tool.name}
                                        style={{ width: this.props.iconSize ?? 24, height: this.props.iconSize ?? 24 }}
                                    />
                                    <div class="tool-name">{tool.name}</div>
                                    <div class="tool-meta">
                                        {tool.toolParameters?.length || 0} params
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                ))}
            </div>
        );
    }
}

/**
 * PropertyInspector component displays properties of the currently selected drawn design element,
 * including input parameters that can be edited.
 */
export class PropertyInspector extends Component<{
    selectedElement?: DrawnDesignElement;
    onParameterChange?: (paramId: string, value: any) => void;
    onParameterCommit?: () => void;
}> {
    handleParameterInput = (paramId: string, value: any) => {
        this.props.onParameterChange?.(paramId, value);
    };

    handleParameterCommit = () => {
        this.props.onParameterCommit?.();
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
            case ToolInputParameterType.SELECT:
                return param.options?.some(option => option === value) ? undefined : 'Choose a valid option.';
            case ToolInputParameterType.REFERENCEPOINT:
                return value instanceof ReferencePoint2D ||
                    (value instanceof DrawnDesignElement && value.outputShape instanceof ReferencePoint2D)
                    ? undefined
                    : 'Select a valid reference point.';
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
                    <div class="expression-input-row">
                        <input
                            type="text"
                            inputMode="decimal"
                            value={inputValue}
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
                const referencePoints = this.props.selectedElement?.designServices?.getReferencePointsInScopeForElementId(
                    this.props.selectedElement.id
                ) ?? [];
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

        const tool = selectedElement.drawingTool;
        const toolParams = tool?.getToolParameters() || [];

        return (
            <div class="property-inspector-root">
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
                    </div>
                </div>

                {toolParams.length > 0 && (
                    <div class="inspector-section">
                        <div class="section-header">Parameters</div>
                        <div class="section-content">
                            {toolParams.map(param => {
                                const paramValue = selectedElement.inputParameters?.find(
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

                <div class="inspector-actions">
                    <button type="button" class="apply-parameters" onClick={this.handleParameterCommit}>
                        Apply
                    </button>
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
