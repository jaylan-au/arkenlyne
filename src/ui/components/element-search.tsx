import { Component, h } from 'preact';
import type { DrawnDesignElement } from '../../model/model';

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
