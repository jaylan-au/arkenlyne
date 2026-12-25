import { Component, h } from 'preact';
import { DesignElement, DesignParameterElement, DrawnDesignElement } from '../model/model';
import { PatternEngine, type ExpressionBuilderContext } from '../model/engine';
import { ValueExpression } from '../model/value-expression';
import { ExpressionBuilderModal, ModalDialog } from './ui-components';
import { parseDesignParameters, serializeDesignParameters } from './design-parameters-io';

type ParameterDraft = {
    id: string;
    name: string;
    description: string;
    expression: string;
    currentValue?: number;
    savedName: string;
    savedDescription: string;
    savedExpression: string;
    isNew: boolean;
    error?: string;
};

export class DesignParametersPage extends Component<
    { patternEngine: PatternEngine },
    {
        rows: ParameterDraft[];
        searchQuery: string;
        activeTag?: string;
        movedRowId?: string;
        moveHighlightSequence: number;
        moveWasJump: boolean;
        importMessage?: { text: string; isError: boolean };
        dependencyDialogId?: string;
        expressionBuilder?: { rowId: string; context: ExpressionBuilderContext; initialExpression: string };
    }
> {
    private parameterFileInput?: HTMLInputElement;
    private parameterNameInputs = new Map<string, HTMLInputElement>();

    constructor(props: { patternEngine: PatternEngine }) {
        super(props);
        this.state = { rows: this.getSavedRows(), searchQuery: '', moveHighlightSequence: 0, moveWasJump: false };
    }

    private getSavedRows(): ParameterDraft[] {
        return (this.props.patternEngine.currentDesignFile?.getDesignParameters() ?? []).map(parameter => ({
            id: parameter.id,
            name: parameter.name,
            description: parameter.description ?? '',
            expression: parameter.getExpressionString(),
            currentValue: parameter.getValue(),
            savedName: parameter.name,
            savedDescription: parameter.description ?? '',
            savedExpression: parameter.getExpressionString(),
            isNew: false
        }));
    }

    private isDirty(row: ParameterDraft): boolean {
        return row.isNew || row.name !== row.savedName || row.description !== row.savedDescription || row.expression !== row.savedExpression;
    }

    private addRow = () => {
        const id = this.props.patternEngine.getNextDesignParameterId();
        const name = `parameter${id}`;
        this.setState(state => ({
                searchQuery: '',
                activeTag: undefined,
            rows: [...state.rows, {
                id,
                    name,
                    description: '',
                    expression: '',
                    savedName: '',
                    savedDescription: '',
                    savedExpression: '',
                    isNew: true
                }]
            }), () => this.parameterNameInputs.get(id)?.focus());
    };

    private exportParameters = () => {
        const json = serializeDesignParameters(this.state.rows.map(({ name, description, expression }) => ({
            name,
            description,
            expression
        })));
        const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'design-parameters.json';
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
    };

    private importParameters = async (file?: File) => {
        if (!file) return;
        try {
            const parameters = parseDesignParameters(await file.text());
            this.setState(state => {
                const rows = [...state.rows];
                for (const parameter of parameters) {
                    const index = rows.findIndex(row => !row.isNew && row.savedName === parameter.name);
                    const matchingIndex = index >= 0 ? index : rows.findIndex(row => row.name === parameter.name);
                    if (matchingIndex >= 0) {
                        rows[matchingIndex] = { ...rows[matchingIndex], ...parameter, error: undefined };
                    } else {
                        rows.push({
                            id: this.props.patternEngine.getNextDesignParameterId(),
                            ...parameter,
                            savedName: '',
                            savedDescription: '',
                            savedExpression: '',
                            isNew: true
                        });
                    }
                }
                return {
                    rows,
                    importMessage: {
                        text: `Imported ${parameters.length} parameter draft${parameters.length === 1 ? '' : 's'}. Save changed rows to apply them to the design.`,
                        isError: false
                    }
                };
            });
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Could not import parameters.';
            this.setState({ importMessage: { text: message, isError: true } });
        }
    };

    private updateRow = (id: string, field: 'name' | 'description' | 'expression', value: string) => {
        this.setState(state => ({
            rows: state.rows.map(row => row.id === id ? { ...row, [field]: value, error: undefined } : row)
        }));
    };

    private openExpressionBuilder = (row: ParameterDraft) => {
        const context = row.isNew
            ? this.props.patternEngine.getExpressionBuilderContextForNewDesignParameter()
            : this.props.patternEngine.getExpressionBuilderContextForElementId(row.id);
        if (!context) return;
        this.setState({
            expressionBuilder: {
                rowId: row.id,
                context,
                initialExpression: row.expression
            }
        });
    };

    private saveBuiltExpression = (expression: string) => {
        const rowId = this.state.expressionBuilder?.rowId;
        if (!rowId) return;
        this.setState(state => ({
            rows: state.rows.map(row => row.id === rowId
                ? { ...row, expression: `${ValueExpression.getExpressionIdentifier()}${expression}`, error: undefined }
                : row),
            expressionBuilder: undefined
        }));
    };

    private syncRows = (savedIds: ReadonlySet<string> = new Set()) => {
        const designParameters = this.props.patternEngine.currentDesignFile?.getDesignParameters() ?? [];
        this.setState(state => {
            const rows = designParameters.map(parameter => {
                const draft = state.rows.find(row => row.id === parameter.id);
                if (draft && !savedIds.has(draft.id) && this.isDirty(draft)) {
                    return { ...draft, currentValue: parameter.getValue() };
                }
                return {
                    id: parameter.id,
                    name: parameter.name,
                    description: parameter.description ?? '',
                    expression: parameter.getExpressionString(),
                    currentValue: parameter.getValue(),
                    savedName: parameter.name,
                    savedDescription: parameter.description ?? '',
                    savedExpression: parameter.getExpressionString(),
                    isNew: false
                };
            });
            const unsavedRows = state.rows.filter(row =>
                row.isNew && !designParameters.some(parameter => parameter.id === row.id)
            );
            return { rows: [...rows, ...unsavedRows] };
        });
    };

    private saveRow = (row: ParameterDraft, sync = true): boolean => {
        try {
            this.props.patternEngine.saveDesignParameterElement(row.id, row.name, row.description, row.expression);
            if (sync) this.syncRows(new Set([row.id]));
            return true;
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Could not save this parameter.';
            this.setState(state => ({
                rows: state.rows.map(item => item.id === row.id ? { ...item, error: message } : item)
            }));
            return false;
        }
    };

    private saveAllUnsavedRows = () => {
        const unsavedRows = this.state.rows.filter(item => this.isDirty(item));
        const savedIds = new Set<string>();
        for (const row of unsavedRows) {
            if (this.saveRow(row, false)) savedIds.add(row.id);
        }
        if (savedIds.size) this.syncRows(savedIds);
    };

    private handleKeyDown = (event: KeyboardEvent) => {
        if (!(event.ctrlKey || event.metaKey) || event.altKey) return;

        const target = event.target;
        if (!(target instanceof HTMLElement) || !target.matches('input, textarea')) return;
        const rowElement = target.closest<HTMLElement>('.parameter-row');
        const rowId = rowElement?.dataset.parameterId;
        const row = this.state.rows.find(item => item.id === rowId);
        if (!row) return;

        if (event.key === 'Enter') {
            event.preventDefault();
            if (event.shiftKey) {
                this.saveAllUnsavedRows();
            } else if (this.isDirty(row)) {
                this.saveRow(row);
            }
        } else if (event.key.toLowerCase() === 'n' && event.shiftKey) {
            event.preventDefault();
            this.addRow();
        }
    };

    private deleteRow = (row: ParameterDraft) => {
        if (row.isNew) {
            this.setState(state => ({ rows: state.rows.filter(item => item.id !== row.id) }));
            return;
        }

        const parameter = this.props.patternEngine.currentDesignFile?.getDesignParameters()
            .find(item => item.id === row.id);
        if (parameter && this.props.patternEngine.deleteDesignParameterElement(parameter)) {
            this.syncRows();
        } else {
            this.setState(state => ({
                rows: state.rows.map(item => item.id === row.id
                    ? { ...item, error: 'This parameter cannot be deleted while other elements depend on it.' }
                    : item)
            }));
        }
    };

    private moveRow = (row: ParameterDraft, direction: 'up' | 'down', toLimit = false) => {
        const moved = toLimit
            ? this.props.patternEngine.moveDesignParameterElementToLimit(row.id, direction)
            : this.props.patternEngine.moveDesignParameterElement(row.id, direction);
        if (moved) {
            this.syncRows();
            this.setState(state => ({
                movedRowId: row.id,
                moveHighlightSequence: state.moveHighlightSequence + 1,
                moveWasJump: toLimit
            }));
            return;
        }

        this.setState(state => ({
            rows: state.rows.map(item => item.id === row.id
                ? { ...item, error: 'This move would break a parameter dependency.' }
                : item)
        }));
    };

    private hasDependants(id: string): boolean {
        return this.props.patternEngine.designServices.designElementGraph.getDependants(id).length > 0;
    }

    private getDescriptionTags(description: string): string[] {
        const tags: string[] = [];
        const matches = description.matchAll(/(?:^|[^A-Za-z0-9_])#([A-Za-z0-9_-]+)/g);
        for (const match of matches) tags.push(match[1]);
        return tags;
    }

    private getQuickSearchTags(): { key: string; label: string }[] {
        const tags = new Map<string, string>();
        for (const row of this.state.rows) {
            for (const tag of this.getDescriptionTags(row.savedDescription)) {
                const key = tag.toLowerCase();
                if (!tags.has(key)) tags.set(key, key);
            }
        }
        return Array.from(tags, ([key, label]) => ({ key, label }));
    }

    private resolveGraphElements(elements: DesignElement[]): DesignElement[] {
        const designElements = this.props.patternEngine.designServices.designElements;
        return elements.map(element => designElements.find(candidate => candidate.id === element.id) ?? element);
    }

    render() {
        const { rows, searchQuery, activeTag, movedRowId, moveHighlightSequence, moveWasJump, dependencyDialogId } = this.state;
        const { patternEngine } = this.props;
        const query = searchQuery.trim().toLowerCase();
        const quickSearchTags = this.getQuickSearchTags();
        const selectedTag = quickSearchTags.some(tag => tag.key === activeTag) ? activeTag : undefined;
        const matchingRows = rows.filter(row => {
            const matchesQuery = !query ||
                `${row.id} ${row.name} ${row.description} ${row.expression}`.toLowerCase().includes(query);
            const matchesTag = !selectedTag ||
                this.getDescriptionTags(row.savedDescription).some(tag => tag.toLowerCase() === selectedTag);
            return matchesQuery && matchesTag;
        });
        const selectedParameter = patternEngine.currentDesignFile?.getDesignParameters()
            .find(parameter => parameter.id === dependencyDialogId);
        const graph = patternEngine.designServices.designElementGraph;
        const dependencies = selectedParameter
            ? this.resolveGraphElements(graph.getDependencies(selectedParameter.id))
            : [];
        const dependants = selectedParameter
            ? this.resolveGraphElements(graph.getDependants(selectedParameter.id))
            : [];

        return (
            <main class="parameters-page" onKeyDown={this.handleKeyDown}>
                <header class="parameters-page-header">
                    <div class="parameters-page-title">
                        <div class="parameters-eyebrow">DESIGN DATA</div>
                        <h1>Design Parameters</h1>
                    </div>
                    <div class="parameter-search-group">
                        <label class="parameter-search">
                            <span>Search parameters</span>
                            <input
                                type="search"
                                aria-label="Search parameters by ID, name, description, or expression"
                                placeholder="ID, name, description, or expression"
                                value={searchQuery}
                                onInput={event => this.setState({ searchQuery: (event.currentTarget as HTMLInputElement).value })}
                            />
                        </label>
                        {quickSearchTags.length > 0 && (
                            <div class="parameter-tag-filters" role="group" aria-label="Quick filter parameters by description tag">
                                <span>Tags</span>
                                <button
                                    type="button"
                                    class="parameter-tag-filter"
                                    aria-pressed={!selectedTag}
                                    onClick={() => this.setState({ activeTag: undefined })}
                                >
                                    All
                                </button>
                                {quickSearchTags.map(tag => (
                                    <button
                                        type="button"
                                        class="parameter-tag-filter"
                                        aria-pressed={selectedTag === tag.key}
                                        onClick={() => this.setState({ activeTag: selectedTag === tag.key ? undefined : tag.key })}
                                    >
                                        #{tag.label}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                    <div class="parameter-file-actions">
                        <button type="button" class="parameter-file-button" onClick={() => this.parameterFileInput?.click()}>
                            Import parameters
                        </button>
                        <input
                            ref={element => { this.parameterFileInput = element ?? undefined; }}
                            class="json-file-input"
                            type="file"
                            accept=".json,application/json"
                            aria-label="Choose a parameter JSON file"
                            onChange={event => {
                                const input = event.currentTarget as HTMLInputElement;
                                void this.importParameters(input.files?.[0]);
                                input.value = '';
                            }}
                        />
                        <button type="button" class="parameter-file-button" onClick={this.exportParameters}>
                            Export parameters
                        </button>
                        <button type="button" class="add-parameter-button" onClick={this.addRow}>
                            Add parameter
                        </button>
                    </div>
                </header>
                {this.state.importMessage && (
                    <p class={this.state.importMessage.isError ? 'parameter-import-message is-error' : 'parameter-import-message'} role={this.state.importMessage.isError ? 'alert' : 'status'}>
                        {this.state.importMessage.text}
                    </p>
                )}
                <div class="parameter-table-scroll">
                    {matchingRows.length ? (
                        <table class="parameter-table">
                            <thead>
                                <tr>
                                    <th scope="col">ID</th>
                                    <th scope="col">Parameter</th>
                                    <th scope="col">Value expression</th>
                                    <th scope="col">Current value</th>
                                    <th scope="col">Order</th>
                                    <th scope="col">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {matchingRows.map(row => {
                                    const hasDependants = !row.isNew && this.hasDependants(row.id);
                                    const isDirty = this.isDirty(row);
                                    return (
                                        <tr
                                            key={row.id === movedRowId ? `${row.id}-moved-${moveHighlightSequence}` : row.id}
                                            data-parameter-id={row.id}
                                            class={`parameter-row${row.error ? ' has-error' : ''}${row.id === movedRowId ? ' was-moved' : ''}${row.id === movedRowId && moveWasJump ? ' was-jump-moved' : ''}`}
                                        >
                                            <td>
                                                <code class="parameter-id">{row.id}</code>
                                            </td>
                                            <td>
                                                <div class="parameter-name-fields">
                                                    <input
                                                        type="text"
                                                        value={row.name}
                                                        aria-label={`${row.id} parameter name`}
                                                        aria-invalid={!!row.error}
                                                        placeholder="waist"
                                                        ref={element => {
                                                            if (element) this.parameterNameInputs.set(row.id, element);
                                                            else this.parameterNameInputs.delete(row.id);
                                                        }}
                                                        onInput={event => this.updateRow(row.id, 'name', (event.currentTarget as HTMLInputElement).value)}
                                                    />
                                                    <input
                                                        type="text"
                                                        class="parameter-description-input"
                                                        value={row.description}
                                                        aria-label={`${row.id} description`}
                                                        onInput={event => this.updateRow(row.id, 'description', (event.currentTarget as HTMLInputElement).value)}
                                                    />
                                                    <span class="parameter-name-note">Use as params.{row.name || 'name'} in expressions</span>
                                                </div>
                                            </td>
                                            <td>
                                                <div class="parameter-expression-control">
                                                    <textarea
                                                        class="parameter-expression-input"
                                                        value={row.expression}
                                                        rows={4}
                                                        wrap="soft"
                                                        aria-label={`${row.id} value expression`}
                                                        aria-invalid={!!row.error}
                                                        placeholder="=params.waist / 4"
                                                        onInput={event => this.updateRow(row.id, 'expression', (event.currentTarget as HTMLTextAreaElement).value)}
                                                    />
                                                    <button
                                                        type="button"
                                                        class="expression-builder-trigger"
                                                        onClick={() => this.openExpressionBuilder(row)}
                                                    >
                                                        Build expression
                                                    </button>
                                                </div>
                                                {row.error && <div class="parameter-row-error">{row.error}</div>}
                                            </td>
                                            <td><output class="parameter-current-value">{row.currentValue ?? '—'}</output></td>
                                            <td>
                                                <div class="parameter-order-actions">
                                                    <button
                                                        type="button"
                                                        class="parameter-order-button"
                                                        aria-label={`Move ${row.name || row.id} up`}
                                                        title="Move up"
                                                        disabled={row.isNew || rows.indexOf(row) === 0}
                                                        onClick={() => this.moveRow(row, 'up')}
                                                    >
                                                        ↑
                                                    </button>
                                                    <button
                                                        type="button"
                                                        class="parameter-order-button parameter-order-jump-button"
                                                        aria-label={`Move ${row.name || row.id} as far up as possible`}
                                                        title="Move as far up as possible"
                                                        disabled={row.isNew || !patternEngine.canMoveDesignParameterElementToLimit(row.id, 'up')}
                                                        onClick={() => this.moveRow(row, 'up', true)}
                                                    >
                                                        ↑↑
                                                    </button>
                                                    <button
                                                        type="button"
                                                        class="parameter-order-button"
                                                        aria-label={`Move ${row.name || row.id} down`}
                                                        title="Move down"
                                                        disabled={row.isNew || rows.indexOf(row) === rows.length - 1}
                                                        onClick={() => this.moveRow(row, 'down')}
                                                    >
                                                        ↓
                                                    </button>
                                                    <button
                                                        type="button"
                                                        class="parameter-order-button parameter-order-jump-button"
                                                        aria-label={`Move ${row.name || row.id} as far down as possible`}
                                                        title="Move as far down as possible"
                                                        disabled={row.isNew || !patternEngine.canMoveDesignParameterElementToLimit(row.id, 'down')}
                                                        onClick={() => this.moveRow(row, 'down', true)}
                                                    >
                                                        ↓↓
                                                    </button>
                                                </div>
                                            </td>
                                            <td>
                                                <div class="parameter-row-actions">
                                                    {isDirty && (
                                                        <button type="button" class="parameter-save-button" onClick={() => this.saveRow(row)}>
                                                            Save
                                                        </button>
                                                    )}
                                                    <button
                                                        type="button"
                                                        class="parameter-graph-button"
                                                        disabled={row.isNew}
                                                        title={row.isNew ? 'Save this parameter first' : 'View dependencies'}
                                                        onClick={() => this.setState({ dependencyDialogId: row.id })}
                                                    >
                                                        Dependencies
                                                    </button>
                                                    {!hasDependants && (
                                                        <button type="button" class="parameter-delete-button" onClick={() => this.deleteRow(row)}>
                                                            Delete
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    ) : (
                        <div class="parameter-list-empty">
                            <h2>{rows.length ? 'No matching parameters' : 'No design parameters'}</h2>
                            <p>{rows.length ? 'Try a different search.' : 'Add a parameter to use a named value in design expressions.'}</p>
                        </div>
                    )}
                </div>
                <div class="parameter-list-footer">
                    <button type="button" class="add-parameter-button" onClick={this.addRow}>
                        Add parameter
                    </button>
                </div>
                <ModalDialog
                    isOpen={!!selectedParameter}
                    title={`Dependencies for ${selectedParameter?.name || selectedParameter?.id || ''}`}
                    onClose={() => this.setState({ dependencyDialogId: undefined })}
                    size="large"
                >
                    <div class="dependency-dialog-lists">
                        <section>
                            <h3>Depends on</h3>
                            {dependencies.length ? (
                                <ul>{dependencies.map(element => (
                                    <li key={element.id}>{element instanceof DrawnDesignElement ? element.getFullDisplayName() : element.name || element.id}</li>
                                ))}</ul>
                            ) : <p class="dependency-empty">No dependencies</p>}
                        </section>
                        <section>
                            <h3>Depended on by</h3>
                            {dependants.length ? (
                                <ul>{dependants.map(element => (
                                    <li key={element.id}>{element instanceof DrawnDesignElement ? element.getFullDisplayName() : element.name || element.id}</li>
                                ))}</ul>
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
            </main>
        );
    }
}