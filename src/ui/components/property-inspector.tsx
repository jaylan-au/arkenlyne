import { Component, h } from 'preact';
import { DrawingToolParameter, ToolInputParameterType, DrawnDesignElement, DesignElement, DesignLayer, DesignStyle, LineStyleDescriptor, TransformOperationElement } from '../../model/model';
import { ValueExpression } from '../../model/value-expression';
import type { ExpressionBuilderContext } from '../../model/engine';
import { ImageReference2D, ReferencePoint2D } from '../../model/shapes';
import { ToolTranslatedCopy } from '../../model/tools';
import { ModalDialog } from './modal-dialog';
import { ExpressionBuilderModal } from './expression-builder-modal';
import { ColorSwatchPicker } from './color-swatch-picker';
import { getParameterValuesFromScope, resolveParameterTextTemplate } from '../../model/text-templates';

export function formatDependencyElementName(element: DesignElement): string {
    const isTransformOperation = element instanceof TransformOperationElement;
    const name = element.name?.trim();
    const displayName = name && (!isTransformOperation || name !== element.operationToolId)
        ? `${name} (${element.id})`
        : element.id;
    if (!isTransformOperation) return displayName;

    const transformType = element.designServices?.toolLibrary.find(tool => tool.id === element.operationToolId)?.name
        || element.operationToolId;
    return `${displayName} — ${transformType}`;
}

/**
 * PropertyInspector component displays properties of the currently selected drawn design element,
 * including input parameters that can be edited.
 */
export class PropertyInspector extends Component<{
    selectedElement?: DrawnDesignElement;
    focusExpressionParameterRequest?: number;
    designStyles?: DesignStyle[];
    designLayers?: DesignLayer[];
    onParameterChange?: (paramId: string, value: any) => void;
    onParameterCommit?: () => void;
    onElementNameChange?: (name: string) => string | undefined;
    onDesignElementsSelect?: (paramId: string, value: any, append?: boolean) => void;
    onStyleChange?: (designStyle: DesignStyle | undefined, localStyle: LineStyleDescriptor) => void;
    onLayerChange?: (layer: DesignLayer | undefined) => void;
    onElementDelete?: (element: DrawnDesignElement) => void;
    canDeleteTransformOperation?: (operation: TransformOperationElement) => boolean;
    onTransformOperationDelete?: (operation: TransformOperationElement) => void;
    getExpressionBuilderContext?: (elementId: string) => ExpressionBuilderContext | undefined;
    onSaveAsParameter?: (name: string, expression: string) => string;
}, {
    isDependencyDialogOpen: boolean;
    expressionBuilder?: { parameterId: string; context: ExpressionBuilderContext; initialExpression: string };
    nameDraft: string;
    nameError?: string;
}> {
    private inspectorRoot?: HTMLDivElement;
    private lastSelectedElement?: { id: string; name: string };

    constructor(props: PropertyInspector['props']) {
        super(props);
        this.state = {
            isDependencyDialogOpen: false,
            nameDraft: props.selectedElement?.name ?? ''
        };
        this.lastSelectedElement = props.selectedElement
            ? { id: props.selectedElement.id, name: props.selectedElement.name }
            : undefined;
    }

    componentDidUpdate(previousProps: PropertyInspector['props']): void {
        const selectedElement = this.props.selectedElement;
        if (this.lastSelectedElement?.id !== selectedElement?.id ||
            this.lastSelectedElement?.name !== selectedElement?.name) {
            this.lastSelectedElement = selectedElement
                ? { id: selectedElement.id, name: selectedElement.name }
                : undefined;
            this.setState({
                nameDraft: selectedElement?.name ?? '',
                nameError: undefined
            });
        }
        if (this.props.focusExpressionParameterRequest !== previousProps.focusExpressionParameterRequest) {
            this.inspectorRoot?.querySelector<HTMLInputElement>('[data-expression-input="true"]')?.focus();
        }
    }

    handleParameterInput = (paramId: string, value: any) => {
        this.props.onParameterChange?.(paramId, value);
    };

    private handleParameterChangeAndCommit = (paramId: string, value: any) => {
        this.handleParameterInput(paramId, value);
        this.handleParameterCommit();
    };

    private handleParameterKeyDown = (event: KeyboardEvent) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        this.handleParameterCommit();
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

    private commitElementName = () => {
        const nameError = this.props.onElementNameChange?.(this.state.nameDraft);
        this.setState({
            nameDraft: nameError ? this.state.nameDraft : this.props.selectedElement?.name ?? '',
            nameError
        });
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

        if (param.acceptsParameterTemplates && typeof value === 'string') {
            const scope = this.props.selectedElement?.designServices?.getExpressionScopeForElementId(
                this.props.selectedElement.id
            ) ?? [];
            return resolveParameterTextTemplate(value, getParameterValuesFromScope(scope)).errors[0];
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
                                onKeyDown={this.handleParameterKeyDown}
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
                            onKeyDown={this.handleParameterKeyDown}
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
                            onChange={event => this.handleParameterChangeAndCommit(
                                param.id,
                                (event.currentTarget as HTMLInputElement).checked
                            )}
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
                            onChange={(e) => this.handleParameterChangeAndCommit(param.id, (e.target as HTMLSelectElement).value)}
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
                                <span>{currentReferencePointOwner?.getDisplayName() || 'Select reference point'}</span>
                            </summary>
                            <div class="reference-point-picker-options" role="listbox" aria-label={`${param.name} reference points`}>
                                {!param.required && (
                                    <button
                                        type="button"
                                        role="option"
                                        aria-selected={!currentReferencePointOwner}
                                        onClick={event => {
                                            const picker = (event.currentTarget as HTMLElement).closest('details');
                                            if (picker) picker.open = false;
                                            this.handleParameterInput(param.id, undefined);
                                            this.handleParameterCommit();
                                        }}
                                    >
                                        Use source centroid
                                    </button>
                                )}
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
                                        {owner.getDisplayName()}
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
                if (!candidates.some(element => element.id === sourceDesignElement?.id)) {
                    if (sourceDesignElement instanceof DrawnDesignElement &&
                        (!param.acceptedOutputShapeType || sourceDesignElement.outputShapeType === param.acceptedOutputShapeType)) {
                        candidates.unshift(sourceDesignElement);
                    } else if (sourceDesignElement instanceof TransformOperationElement && !param.acceptedOutputShapeType) {
                        candidates.unshift(sourceDesignElement);
                    }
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
                                    {element instanceof DrawnDesignElement ? element.getDisplayName() : element.name || element.id}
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
                                        <span>{element.getDisplayName()}</span>
                                        <div class="design-elements-parameter-actions">
                                            <button
                                                type="button"
                                                aria-label={`Move ${element.getDisplayName()} up`}
                                                title="Move up"
                                                disabled={index === 0}
                                                onClick={() => this.moveDesignElement(param.id, selectedDesignElements, index, -1)}
                                            >Up</button>
                                            <button
                                                type="button"
                                                aria-label={`Move ${element.getDisplayName()} down`}
                                                title="Move down"
                                                disabled={index === selectedDesignElements.length - 1}
                                                onClick={() => this.moveDesignElement(param.id, selectedDesignElements, index, 1)}
                                            >Down</button>
                                            <button
                                                type="button"
                                                aria-label={`Remove ${element.getDisplayName()}`}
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
        const isImageReference = selectedElement.outputShape instanceof ImageReference2D;

        return (
            <div class="property-inspector-root" ref={element => { this.inspectorRoot = element ?? undefined; }}>
                <div class="inspector-header">
                    <h3 class="element-id">{selectedElement.getDisplayName()}</h3>
                </div>
                {selectedElement.localError && (
                    <p class="element-local-error" role="alert">{selectedElement.localError}</p>
                )}

                <div class="inspector-section">
                    <div class="section-header">Name</div>
                    <div class="section-content">
                        <label class="param-label" for="design-element-name">Element name</label>
                        <input
                            id="design-element-name"
                            type="text"
                            value={this.state.nameDraft}
                            placeholder={selectedElement.id}
                            aria-invalid={!!this.state.nameError}
                            onInput={event => this.setState({
                                nameDraft: (event.currentTarget as HTMLInputElement).value,
                                nameError: undefined
                            })}
                            onBlur={this.commitElementName}
                            onKeyDown={event => {
                                if (event.key !== 'Enter') return;
                                event.preventDefault();
                                (event.currentTarget as HTMLInputElement).blur();
                            }}
                        />
                        {this.state.nameError && <p class="element-local-error" role="alert">{this.state.nameError}</p>}
                        <p class="param-hint">Names must be unique and cannot match an ID, such as A-1. Leave blank to use the element ID.</p>
                    </div>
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
                                    <span>{transformOperation.sourceElements.map(source => source.getDisplayName()).join(', ')}</span>
                                </div>
                                <div class="inspector-actions transform-operation-actions">
                                    <button
                                        type="button"
                                        class="delete-element-button"
                                        disabled={!this.props.canDeleteTransformOperation?.(transformOperation)}
                                        title={this.props.canDeleteTransformOperation?.(transformOperation)
                                            ? 'Delete this transformation and its generated elements'
                                            : 'Cannot delete this transformation while its generated elements have dependants'}
                                        onClick={() => this.props.onTransformOperationDelete?.(transformOperation)}
                                    >
                                        Delete Transformation
                                    </button>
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

                <div class="inspector-section">
                    <div class="section-header">Layer</div>
                    <div class="section-content element-style-controls">
                        <label class="param-label" for="design-element-layer">Design layer</label>
                        <select
                            id="design-element-layer"
                            value={selectedElement.designLayers?.[0]?.layerName ?? ''}
                            onChange={event => {
                                const layerName = (event.currentTarget as HTMLSelectElement).value;
                                this.props.onLayerChange?.(
                                    this.props.designLayers?.find(layer => layer.layerName === layerName)
                                );
                            }}
                        >
                            <option value="">No layer</option>
                            {this.props.designLayers?.map(layer => (
                                <option key={layer.layerName} value={layer.layerName}>{layer.layerName}</option>
                            ))}
                        </select>
                    </div>
                </div>

                {!isMissingTool && !isImageReference && <div class="inspector-section">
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
                                <span class="param-label" id="local-style-color-label">Line color</span>
                                <ColorSwatchPicker
                                    label="Line color"
                                    value={localStyle.lineColor}
                                    onChange={lineColor => this.props.onStyleChange?.(
                                        undefined,
                                        new LineStyleDescriptor({ ...localStyle, lineColor })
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
                    title={`Dependencies for ${selectedElement.getDisplayName()}`}
                    onClose={() => this.setState({ isDependencyDialogOpen: false })}
                    size="large"
                >
                    <div class="dependency-dialog-lists">
                        <section>
                            <h3>Depends on</h3>
                            {dependencies.length ? (
                                <ul>
                                    {dependencies.map(element => (
                                        <li key={element.id}>{formatDependencyElementName(element)}</li>
                                    ))}
                                </ul>
                            ) : <p class="dependency-empty">No dependencies</p>}
                        </section>
                        <section>
                            <h3>Depended on by</h3>
                            {dependants.length ? (
                                <ul>
                                    {dependants.map(element => (
                                        <li key={element.id}>{formatDependencyElementName(element)}</li>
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
                        onSaveAsParameter={this.props.onSaveAsParameter}
                        onClose={() => this.setState({ expressionBuilder: undefined })}
                    />
                )}
            </div>
        );
    }
}
