import { Component, h } from 'preact';
import { DrawingTool, DrawingToolParameter, ToolInputParameterType, DrawnDesignElement } from '../model/model';
import { ValueExpression } from '../model/value-expression';

/**
 * ToolPalette component displays available drawing tools from the PatternEngine's tool library,
 * organized by category with descriptions and parameter counts visible.
 */
export class ToolPalette extends Component<{
    tools: DrawingTool[];
    onToolSelect?: (tool: DrawingTool) => void;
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
                                    <div class="tool-icon">{tool.icon}</div>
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

    renderParameterInput(param: DrawingToolParameter, currentValue?: any) {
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
                            onInput={(e) => this.handleParameterInput(param.id, (e.target as HTMLInputElement).value)}
                            onBlur={this.handleParameterCommit}
                            placeholder={param.description || 'Enter number or expression'}
                        />
                        {expression && (
                            <div class="expression-result">
                                Value: {expression.getValue() ?? 'Not evaluated'}
                            </div>
                        )}
                    </div>
                );
            case ToolInputParameterType.STRING:
                return (
                    <input
                        type="text"
                        value={value}
                        onInput={(e) => this.handleParameterInput(param.id, (e.target as HTMLInputElement).value)}
                        onBlur={this.handleParameterCommit}
                        placeholder={param.description || 'Enter text'}
                    />
                );
            case ToolInputParameterType.SELECT:
                return (
                    <select
                        value={value}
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
                );
            case ToolInputParameterType.REFERENCEPOINT:
                return (
                    <div class="reference-point-input">
                        <span>[Reference Point Input]</span>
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

                                return (
                                    <div key={param.id} class="param-row">
                                        <label class="param-label">
                                            {param.name}
                                            {param.required && <span class="required">*</span>}
                                        </label>
                                        <div class="param-input">
                                            {this.renderParameterInput(param, paramValue)}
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
