import { Component, h } from 'preact';
import { ToolInputParameterType, type DrawnDesignElement } from '../../model/model';
import { ValueExpression } from '../../model/value-expression';

function hasUnparameterizedValues(element: DrawnDesignElement): boolean {
    const expressionParameters = element.drawingTool?.getToolParameters().filter(parameter =>
        parameter.inputType === ToolInputParameterType.NUMBER && parameter.acceptsExpression
    ) ?? [];
    const valueScope = element.designServices?.getExpressionScopeForElementId(element.id) ?? [];

    return expressionParameters.some(parameter => {
        const value = element.inputParameters.find(input => input.id === parameter.id)?.value;
        const expression = value instanceof ValueExpression
            ? value
            : typeof value === 'string' && ValueExpression.isExpressionString(value)
                ? ValueExpression.fromInputString(value, { designServices: element.designServices })
                : undefined;

        if (!expression) return true;
        if (expression.needsEvaluation) expression.evaluate(valueScope);
        return expression.dependsOnElements().length === 0;
    });
}

export class ElementSearch extends Component<{
    elements: DrawnDesignElement[];
    onZoomToElement: (elementId: string) => void;
    onOpenInInspector?: (element: DrawnDesignElement) => void;
}, { query: string; showIssues: boolean; showUnparameterized: boolean }> {
    constructor(props: ElementSearch['props']) {
        super(props);
        this.state = { query: '', showIssues: false, showUnparameterized: false };
    }

    render() {
        const query = this.state.query.trim().toLowerCase();
        const validElements = this.props.elements.filter(element => !!element.outputShape && !element.localError);
        const unparameterizedElements = validElements.filter(hasUnparameterizedValues);
        const candidates = this.state.showIssues
            ? this.props.elements.filter(element => !!element.localError)
            : this.state.showUnparameterized
                ? unparameterizedElements
                : validElements;
        const results = (query || this.state.showIssues || this.state.showUnparameterized)
            ? candidates.filter(element =>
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
                {this.props.onOpenInInspector && (
                    <label class="element-search-filter">
                        <input
                            type="checkbox"
                            checked={this.state.showIssues}
                            onChange={event => this.setState({
                                showIssues: (event.currentTarget as HTMLInputElement).checked,
                                showUnparameterized: false
                            })}
                        />
                        <span>Show elements with issues ({this.props.elements.filter(element => !!element.localError).length})</span>
                    </label>
                )}
                {this.props.onOpenInInspector && (
                    <label class="element-search-filter">
                        <input
                            type="checkbox"
                            checked={this.state.showUnparameterized}
                            onChange={event => this.setState({
                                showIssues: false,
                                showUnparameterized: (event.currentTarget as HTMLInputElement).checked
                            })}
                        />
                        <span>Find un-parameterized elements ({unparameterizedElements.length})</span>
                    </label>
                )}
                {(query || this.state.showIssues || this.state.showUnparameterized) && (
                    results.length ? (
                        <ul class="element-search-results">
                            {results.map(element => (
                                <li key={element.id}>
                                    <div class="element-search-result">
                                        {element.localError ? (
                                            <div class="element-search-result-details">
                                                <span>{element.getDisplayName()}</span>
                                                {element.name && element.name !== element.id && <code>{element.id}</code>}
                                                <p class="element-search-result-error">{element.localError}</p>
                                            </div>
                                        ) : (
                                            <button
                                                type="button"
                                                class="element-search-result-zoom"
                                                onClick={() => this.props.onZoomToElement(element.id)}
                                            >
                                                <span>{element.getDisplayName()}</span>
                                                {element.name && element.name !== element.id && <code>{element.id}</code>}
                                            </button>
                                        )}
                                        {(element.localError || this.state.showUnparameterized) && this.props.onOpenInInspector && (
                                            <button
                                                type="button"
                                                class="element-search-result-open"
                                                onClick={() => this.props.onOpenInInspector?.(element)}
                                            >
                                                Open in inspector
                                            </button>
                                        )}
                                    </div>
                                </li>
                            ))}
                        </ul>
                    ) : <p class="element-search-empty">No elements found</p>
                )}
            </div>
        );
    }
}
