import { Component, h } from 'preact';
import { ValueExpression } from '../../model/value-expression';
import type { ExpressionBuilderContext } from '../../model/engine';
import type { ExpressionScopeItem } from '../../model/expression-functions';
import { ModalDialog } from './modal-dialog';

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
        const selectionEnd = this.state.expression.length;
        this.textarea?.focus();
        this.textarea?.setSelectionRange(0, selectionEnd);
        this.selectionStart = 0;
        this.selectionEnd = selectionEnd;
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
                                                title={item.description || undefined}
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
