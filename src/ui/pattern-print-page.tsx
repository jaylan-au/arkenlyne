import { Component, h } from 'preact';
import { PatternEngine } from '../model/engine';
import { PatternPieceElement, PatternPrintLayoutAlgorithm, PrintedOutputOptions } from '../model/model';
import {
    buildPatternPiecePrintLayout,
    PatternPrintLayout,
    PRINT_LAYOUT_ALGORITHMS
} from '../model/pattern-piece-layout';
import { exportPatternPrintLayoutSvg, exportPatternPrintPageSvgs } from '../model/pattern-piece-tile-export';
import { compactPatternPrintLayout } from '../model/pattern-piece-compact-layout';
import { resolveParameterTextTemplate } from '../model/text-templates';

type AlgorithmLayoutResult = {
    algorithm: PatternPrintLayoutAlgorithm;
    label: string;
    layout?: PatternPrintLayout;
    pageSvgs: string[];
    error?: string;
};

type PatternPrintPageState = {
    sheetIndex: number;
    exporting: boolean;
    assemblyExporting: boolean;
    compact: boolean;
    layout?: PatternPrintLayout;
    options?: PrintedOutputOptions;
    pageSvgs: string[];
    algorithmResults: AlgorithmLayoutResult[];
    message?: string;
};

export class PatternPrintPage extends Component<
    { patternEngine: PatternEngine },
    PatternPrintPageState
> {
    constructor(props: { patternEngine: PatternEngine }) {
        super(props);
        this.state = { sheetIndex: 0, exporting: false, assemblyExporting: false, compact: false, pageSvgs: [], algorithmResults: [] };
    }

    private getPieces(): PatternPieceElement[] {
        return (this.props.patternEngine.currentDesignFile?.designElements ?? [])
            .filter((element): element is PatternPieceElement => element instanceof PatternPieceElement);
    }

    private generateLayout = () => {
        const options = this.props.patternEngine.currentDesignFile?.printedOutputOptions;
        if (!options) {
            this.setState({
                layout: undefined,
                options: undefined,
                pageSvgs: [],
                algorithmResults: [],
                message: 'No design file is open.'
            });
            return;
        }
        const pieces = this.getPieces();
        const algorithmResults = PRINT_LAYOUT_ALGORITHMS.map(({ id, label }) => {
            try {
                const algorithmOptions = new PrintedOutputOptions({ ...options, layoutAlgorithm: id });
                const baseLayout = buildPatternPiecePrintLayout(
                    pieces,
                    algorithmOptions,
                    this.props.patternEngine.currentDesignFile?.textElementFontFormat.sizeMm ?? 4
                );
                const layout = this.state.compact ? compactPatternPrintLayout(baseLayout, algorithmOptions) : baseLayout;
                const pageSvgs = layout.placements.length
                    ? exportPatternPrintPageSvgs(
                        pieces,
                        layout,
                        algorithmOptions,
                        this.props.patternEngine.currentDesignFile?.getStyles() ?? [],
                        this.props.patternEngine.currentDesignFile?.textElementFontFormat,
                        this.props.patternEngine.currentDesignFile?.designName
                    )
                    : [];
                return { algorithm: id, label, layout, pageSvgs };
            } catch (error) {
                return {
                    algorithm: id,
                    label,
                    pageSvgs: [],
                    error: error instanceof Error ? error.message : 'Could not calculate the print layout.'
                };
            }
        });
        const selectedResult = algorithmResults.find(result => result.algorithm === options.layoutAlgorithm);
        this.setState({
            layout: selectedResult?.layout,
            options: new PrintedOutputOptions(options),
            pageSvgs: selectedResult?.pageSvgs ?? [],
            algorithmResults,
            sheetIndex: 0,
            message: selectedResult?.error
        });
    };

    private selectAlgorithm = (algorithm: PatternPrintLayoutAlgorithm) => {
        const designFile = this.props.patternEngine.currentDesignFile;
        const result = this.state.algorithmResults.find(item => item.algorithm === algorithm);
        if (!designFile || !result?.layout) return;
        designFile.printedOutputOptions.layoutAlgorithm = algorithm;
        const options = new PrintedOutputOptions(designFile.printedOutputOptions);
        this.setState({
            layout: result.layout,
            options,
            pageSvgs: result.pageSvgs,
            sheetIndex: 0,
            message: result.error
        });
    };

    private downloadPdf = async () => {
        const { layout, options } = this.state;
        if (!layout?.placements.length || !options) return;
        this.setState({ exporting: true, message: undefined });
        try {
            const { createPatternPiecesPdf } = await import('../model/pattern-piece-pdf');
            const blob = await createPatternPiecesPdf(
                this.getPieces(),
                layout,
                options,
                this.props.patternEngine.currentDesignFile?.getStyles() ?? [],
                this.props.patternEngine.currentDesignFile?.textElementFontFormat,
                this.props.patternEngine.currentDesignFile?.designName
            );
            if (!blob.size) throw new Error('PDF generation produced an empty file.');
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = 'pattern-pieces.pdf';
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            const sheetCount = layout.compactSheets?.length ?? layout.tileColumns * layout.tileRows;
            this.setState({ message: `PDF download started (${sheetCount} ${sheetCount === 1 ? 'sheet' : 'sheets'}).` });
        } catch (error) {
            this.setState({ message: error instanceof Error ? error.message : 'Could not create the PDF.' });
        } finally {
            this.setState({ exporting: false });
        }
    };

    private downloadPackedSvg = () => {
        const { layout } = this.state;
        if (!layout?.placements.length) return;
        try {
            const svg = exportPatternPrintLayoutSvg(
                this.getPieces(),
                layout,
                this.props.patternEngine.currentDesignFile?.getStyles() ?? [],
                this.props.patternEngine.currentDesignFile?.textElementFontFormat,
                this.state.options?.printPieceNames ?? true
            );
            const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = 'pattern-pieces-packed.svg';
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            this.setState({ message: 'Full packed SVG download started.' });
        } catch (error) {
            this.setState({ message: error instanceof Error ? error.message : 'Could not export the full packed SVG.' });
        }
    };

    private downloadAssemblyInstructionsPdf = async () => {
        const designFile = this.props.patternEngine.currentDesignFile;
        if (!designFile || this.state.assemblyExporting) return;
        this.setState({ assemblyExporting: true, message: undefined });
        try {
            const { createAssemblyInstructionsPdf } = await import('../model/assembly-instructions-pdf');
            const parameterValues = Object.fromEntries(
                designFile.getDesignParameters().map(parameter => [parameter.name, parameter.getValue()])
            );
            const resolutions = designFile.assemblyInstructions.map(instruction =>
                resolveParameterTextTemplate(instruction, parameterValues)
            );
            const templateErrors = [...new Set(resolutions.flatMap(resolution => resolution.errors))];
            const blob = createAssemblyInstructionsPdf({
                designName: designFile.designName,
                designDescription: designFile.designDescription,
                instructions: resolutions.map(resolution => resolution.value),
                notes: designFile.assemblyNotes,
                pieces: this.getPieces(),
                parameters: designFile.includeDesignParametersInAssemblyPdf
                    ? designFile.getDesignParameters().map(parameter => ({
                        name: parameter.name,
                        formula: parameter.getExpressionString(),
                        value: parameter.getValue()
                    }))
                    : undefined,
                options: designFile.printedOutputOptions
            });
            if (!blob.size) throw new Error('Assembly instructions PDF generation produced an empty file.');
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement('a');
            const filename = (designFile.designName || 'pattern-design')
                .replace(/[^a-z0-9_-]+/gi, '-') || 'pattern-design';
            anchor.href = url;
            anchor.download = `${filename}-assembly-instructions.pdf`;
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            this.setState({
                message: templateErrors.length
                    ? `Assembly instructions PDF download started. ${templateErrors.join(' ')}`
                    : 'Assembly instructions PDF download started.'
            });
        } catch (error) {
            this.setState({
                message: error instanceof Error ? error.message : 'Could not create the assembly instructions PDF.'
            });
        } finally {
            this.setState({ assemblyExporting: false });
        }
    };

    private setSheet = (sheetIndex: number, sheetCount: number) => {
        this.setState({ sheetIndex: Math.min(Math.max(sheetIndex, 0), sheetCount - 1) });
    };

    private setCompact = (compact: boolean) => {
        this.setState({
            compact,
            layout: undefined,
            options: undefined,
            pageSvgs: [],
            algorithmResults: [],
            sheetIndex: 0,
            message: undefined
        });
    };

    render() {
        const pieces = this.getPieces();
        const { layout, options, pageSvgs, algorithmResults } = this.state;
        const sheetIndex = Math.min(this.state.sheetIndex, Math.max(0, pageSvgs.length - 1));
        const includedCount = pieces.filter(piece => piece.includeInPrint).length;
        const copyCount = layout?.placements.length ?? 0;
        const sheetCount = pageSvgs.length;

        return (
            <main class="pattern-print-page">
                <header class="pattern-print-header">
                    <div>
                        <div class="parameters-eyebrow">PRINT OUTPUT</div>
                        <h1>Print Layout</h1>
                    </div>
                    <button type="button" class="pattern-layout-button" onClick={this.generateLayout}>
                        {algorithmResults.length ? 'Recalculate layouts' : 'Generate layouts'}
                    </button>
                    <button
                        type="button"
                        class="pattern-export-button"
                        disabled={!layout?.placements.length || this.state.exporting}
                        onClick={this.downloadPdf}
                    >
                        {this.state.exporting ? 'Preparing PDF…' : 'Download tiled PDF'}
                    </button>
                    <button
                        type="button"
                        class="pattern-export-button"
                        disabled={!layout?.placements.length}
                        onClick={this.downloadPackedSvg}
                    >
                        Download full packed SVG
                    </button>
                    <button
                        type="button"
                        class="pattern-export-button"
                        disabled={!this.props.patternEngine.currentDesignFile || this.state.assemblyExporting}
                        onClick={this.downloadAssemblyInstructionsPdf}
                    >
                        {this.state.assemblyExporting ? 'Preparing instructions…' : 'Download assembly instructions PDF'}
                    </button>
                </header>
                <div class="pattern-print-options">
                    <label>
                        <input type="checkbox" checked={this.state.compact} onChange={event => this.setCompact(event.currentTarget.checked)} />
                        Compact fragments to save sheets (experimental)
                    </label>
                    <span>May split pieces; match numbered join lines to reassemble. Uses the sheet overlap and spacing from Setup.</span>
                </div>
                <div class="pattern-print-summary" aria-label="Print layout summary">
                    <span>{includedCount} included {includedCount === 1 ? 'piece' : 'pieces'}</span>
                    <span>{copyCount} placed {copyCount === 1 ? 'copy' : 'copies'}</span>
                    <span>{sheetCount} {sheetCount === 1 ? 'sheet' : 'sheets'}</span>
                    {options && <span>
                        {options.pageSize === 'custom'
                            ? `Custom · ${options.customPageWidthMm} × ${options.customPageHeightMm} mm`
                            : options.pageSize}
                        {' · '}{PRINT_LAYOUT_ALGORITHMS.find(item => item.id === options.layoutAlgorithm)?.label ?? options.layoutAlgorithm}
                    </span>}
                </div>
                {this.state.compact && !!layout?.placements.length && !layout.compactSheets ? (
                    <p class="pattern-print-compact-notice">The standard tile grid is shown because compact fragments did not reduce the sheet count or could not fit.</p>
                ) : null}
                {this.state.message && <p class="pattern-print-error" role="alert">{this.state.message}</p>}
                {algorithmResults.length > 0 && (
                    <section class="pattern-print-comparison" aria-labelledby="pattern-layout-comparison-title">
                        <div class="pattern-print-comparison-heading">
                            <h2 id="pattern-layout-comparison-title">Algorithm comparison</h2>
                            <span>Choose a result to use for the full preview and PDF.</span>
                        </div>
                        <div class="pattern-print-comparison-grid">
                            {algorithmResults.map(result => {
                                const isSelected = options?.layoutAlgorithm === result.algorithm;
                                const resultLayout = result.layout;
                                const resultSheetCount = resultLayout
                                    ? resultLayout.compactSheets?.length ?? resultLayout.tileColumns * resultLayout.tileRows
                                    : 0;
                                return (
                                    <article
                                        class={`pattern-print-comparison-item${isSelected ? ' is-selected' : ''}`}
                                        key={result.algorithm}
                                    >
                                        <div class="pattern-print-comparison-item-header">
                                            <h3>{result.label}</h3>
                                            {isSelected && <span>Selected</span>}
                                        </div>
                                        {result.error ? (
                                            <p class="pattern-print-comparison-error">{result.error}</p>
                                        ) : resultLayout ? (
                                            <>
                                                <dl class="pattern-print-comparison-metrics">
                                                    <div><dt>Sheets</dt><dd>{resultSheetCount}</dd></div>
                                                    <div><dt>Grid</dt><dd>{resultLayout.compactSheets ? 'Compact' : `${resultLayout.tileColumns} × ${resultLayout.tileRows}`}</dd></div>
                                                    <div><dt>Layout</dt><dd>{resultLayout.layoutWidthMm.toFixed(1)} × {resultLayout.layoutHeightMm.toFixed(1)} mm</dd></div>
                                                </dl>
                                                <button
                                                    type="button"
                                                    class="pattern-print-select-layout"
                                                    disabled={isSelected || !resultLayout.placements.length}
                                                    onClick={() => this.selectAlgorithm(result.algorithm)}
                                                >
                                                    {isSelected ? 'Using this layout' : 'Use this layout'}
                                                </button>
                                            </>
                                        ) : null}
                                    </article>
                                );
                            })}
                        </div>
                    </section>
                )}
                {layout?.invalidPieces.length ? (
                    <section class="pattern-print-validation" aria-label="Pieces excluded from print">
                        <h2>Pieces needing attention</h2>
                        {layout.invalidPieces.map(piece => (
                            <div class="pattern-print-invalid-piece" key={piece.pieceId}>
                                <strong>{piece.pieceName || piece.pieceId}</strong>
                                <span>{piece.errors.join(' ')}</span>
                            </div>
                        ))}
                    </section>
                ) : null}
                {sheetCount ? (
                    <section class="pattern-print-preview" aria-label="Tiled print preview">
                        <div class="pattern-print-sheet-controls">
                            <button type="button" disabled={sheetIndex === 0} onClick={() => this.setSheet(sheetIndex - 1, sheetCount)}>Previous sheet</button>
                            <span>Sheet {sheetIndex + 1} of {sheetCount}</span>
                            <button type="button" disabled={sheetIndex === sheetCount - 1} onClick={() => this.setSheet(sheetIndex + 1, sheetCount)}>Next sheet</button>
                        </div>
                        <img
                            class="pattern-print-sheet-image"
                            src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(pageSvgs[sheetIndex])}`}
                            alt={`Print sheet ${sheetIndex + 1} of ${sheetCount}`}
                        />
                    </section>
                ) : layout ? (
                    <div class="pattern-print-empty">
                        <h2>No printable pieces</h2>
                        <p>Include at least one piece with a valid closed boundary.</p>
                    </div>
                ) : (
                    <div class="pattern-print-empty">
                        <h2>Layout not generated</h2>
                        <p>Generate a layout to pack included pieces and preview the tiled sheets.</p>
                    </div>
                )}
            </main>
        );
    }
}
