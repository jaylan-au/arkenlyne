import { Component, h } from 'preact';
import type { DrawnDesignElement } from '../../model/model';

export class ElementSearch extends Component<{
    elements: DrawnDesignElement[];
    onZoomToElement: (elementId: string) => void;
    onOpenInInspector?: (element: DrawnDesignElement) => void;
}, { query: string; showIssues: boolean }> {
    constructor(props: ElementSearch['props']) {
        super(props);
        this.state = { query: '', showIssues: false };
    }

    render() {
        const query = this.state.query.trim().toLowerCase();
        const candidates = this.state.showIssues
            ? this.props.elements.filter(element => !!element.localError)
            : this.props.elements.filter(element => !!element.outputShape && !element.localError);
        const results = (query || this.state.showIssues)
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
                    <label class="element-search-issues">
                        <input
                            type="checkbox"
                            checked={this.state.showIssues}
                            onChange={event => this.setState({
                                showIssues: (event.currentTarget as HTMLInputElement).checked
                            })}
                        />
                        <span>Show elements with issues ({this.props.elements.filter(element => !!element.localError).length})</span>
                    </label>
                )}
                {(query || this.state.showIssues) && (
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
                                        {element.localError && this.props.onOpenInInspector && (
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
