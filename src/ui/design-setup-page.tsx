import { Component, h } from 'preact';
import { DesignStyle, LineStyleDescriptor } from '../model/model';
import { PatternEngine } from '../model/engine';

type StyleDraft = {
    key: string;
    originalName?: string;
    name: string;
    lineColor: string;
    lineWidth: number;
    dashStyle: string;
    savedName: string;
    savedLineColor: string;
    savedLineWidth: number;
    savedDashStyle: string;
    isNew: boolean;
    error?: string;
};

export class DesignSetupPage extends Component<
    { patternEngine: PatternEngine },
    { rows: StyleDraft[] }
> {
    private nextDraftId = 1;

    constructor(props: { patternEngine: PatternEngine }) {
        super(props);
        this.state = { rows: this.getSavedRows() };
    }

    private getSavedRows(): StyleDraft[] {
        return (this.props.patternEngine.currentDesignFile?.styles ?? []).map(style => ({
            key: `style:${style.styleName}`,
            originalName: style.styleName,
            name: style.styleName,
            lineColor: style.styleDescriptor.lineColor,
            lineWidth: style.styleDescriptor.lineWidth,
            dashStyle: style.styleDescriptor.dashStyle,
            savedName: style.styleName,
            savedLineColor: style.styleDescriptor.lineColor,
            savedLineWidth: style.styleDescriptor.lineWidth,
            savedDashStyle: style.styleDescriptor.dashStyle,
            isNew: false
        }));
    }

    private isDirty(row: StyleDraft): boolean {
        return row.isNew ||
            row.name !== row.savedName ||
            row.lineColor !== row.savedLineColor ||
            row.lineWidth !== row.savedLineWidth ||
            row.dashStyle !== row.savedDashStyle;
    }

    private addRow = () => {
        const id = this.nextDraftId++;
        const name = `Style ${id}`;
        const descriptor = new LineStyleDescriptor();
        this.setState(state => ({
            rows: [...state.rows, {
                key: `new:${id}`,
                name,
                lineColor: descriptor.lineColor,
                lineWidth: descriptor.lineWidth,
                dashStyle: descriptor.dashStyle,
                savedName: '',
                savedLineColor: '',
                savedLineWidth: 0,
                savedDashStyle: '',
                isNew: true
            }]
        }));
    };

    private updateRow = (key: string, field: 'name' | 'lineColor' | 'lineWidth' | 'dashStyle', value: string | number) => {
        this.setState(state => ({
            rows: state.rows.map(row => row.key === key ? { ...row, [field]: value, error: undefined } : row)
        }));
    };

    private syncRows = (savedKey?: string) => {
        const existingRows = this.state.rows;
        const styles = this.props.patternEngine.currentDesignFile?.styles ?? [];
        const rows = styles.map(style => {
            const draft = existingRows.find(row => row.originalName === style.styleName || row.key === savedKey);
            if (draft && draft.key !== savedKey && this.isDirty(draft)) return draft;
            return {
                key: `style:${style.styleName}`,
                originalName: style.styleName,
                name: style.styleName,
                lineColor: style.styleDescriptor.lineColor,
                lineWidth: style.styleDescriptor.lineWidth,
                dashStyle: style.styleDescriptor.dashStyle,
                savedName: style.styleName,
                savedLineColor: style.styleDescriptor.lineColor,
                savedLineWidth: style.styleDescriptor.lineWidth,
                savedDashStyle: style.styleDescriptor.dashStyle,
                isNew: false
            };
        });
        const unsavedRows = existingRows.filter(row => row.isNew && !styles.some(style => style.styleName === row.name));
        this.setState({ rows: [...rows, ...unsavedRows] });
    };

    private saveRow = (row: StyleDraft) => {
        try {
            this.props.patternEngine.saveDesignStyle(
                row.name,
                new LineStyleDescriptor({
                    lineColor: row.lineColor,
                    lineWidth: row.lineWidth,
                    dashStyle: row.dashStyle
                }),
                row.originalName
            );
            this.syncRows(row.key);
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Could not save this design style.';
            this.setState(state => ({
                rows: state.rows.map(item => item.key === row.key ? { ...item, error: message } : item)
            }));
        }
    };

    private deleteRow = (row: StyleDraft) => {
        if (row.isNew) {
            this.setState(state => ({ rows: state.rows.filter(item => item.key !== row.key) }));
            return;
        }

        if (row.originalName && this.props.patternEngine.deleteDesignStyle(row.originalName)) {
            this.syncRows();
        }
    };

    render() {
        const { rows } = this.state;
        return (
            <main class="parameters-page design-setup-page">
                <header class="parameters-page-header">
                    <div>
                        <div class="parameters-eyebrow">DESIGN DATA</div>
                        <h1>Design Setup</h1>
                    </div>
                    <button type="button" class="add-parameter-button" onClick={this.addRow}>
                        Add design style
                    </button>
                </header>
                <div class="parameter-table-scroll">
                    {rows.length ? (
                        <table class="parameter-table design-style-table">
                            <thead>
                                <tr>
                                    <th scope="col">Style name</th>
                                    <th scope="col">Line color</th>
                                    <th scope="col">Line width</th>
                                    <th scope="col">Dash pattern</th>
                                    <th scope="col">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map(row => (
                                    <tr key={row.key} class={row.error ? 'parameter-row has-error' : 'parameter-row'}>
                                        <td>
                                            <input
                                                type="text"
                                                value={row.name}
                                                aria-label="Design style name"
                                                aria-invalid={!!row.error}
                                                onInput={event => this.updateRow(row.key, 'name', (event.currentTarget as HTMLInputElement).value)}
                                            />
                                            {row.error && <div class="parameter-row-error">{row.error}</div>}
                                        </td>
                                        <td>
                                            <input
                                                type="color"
                                                value={row.lineColor.slice(0, 7)}
                                                aria-label={`${row.name} line color`}
                                                onInput={event => this.updateRow(row.key, 'lineColor', (event.currentTarget as HTMLInputElement).value)}
                                            />
                                        </td>
                                        <td>
                                            <input
                                                type="number"
                                                min="0.1"
                                                step="0.1"
                                                value={row.lineWidth}
                                                aria-label={`${row.name} line width`}
                                                onInput={event => this.updateRow(row.key, 'lineWidth', Number((event.currentTarget as HTMLInputElement).value))}
                                            />
                                        </td>
                                        <td>
                                            <input
                                                type="text"
                                                value={row.dashStyle}
                                                placeholder="Solid"
                                                aria-label={`${row.name} dash pattern`}
                                                onInput={event => this.updateRow(row.key, 'dashStyle', (event.currentTarget as HTMLInputElement).value)}
                                            />
                                        </td>
                                        <td>
                                            <div class="parameter-row-actions">
                                                {this.isDirty(row) && (
                                                    <button type="button" class="parameter-save-button" onClick={() => this.saveRow(row)}>
                                                        Save
                                                    </button>
                                                )}
                                                <button type="button" class="parameter-delete-button" onClick={() => this.deleteRow(row)}>
                                                    Delete
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    ) : (
                        <div class="parameter-list-empty">
                            <h2>No design styles</h2>
                            <p>Add a design style to reuse line appearance across elements.</p>
                        </div>
                    )}
                </div>
            </main>
        );
    }
}
