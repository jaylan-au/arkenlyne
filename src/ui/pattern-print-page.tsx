import { Component, h } from 'preact';
import { PatternEngine } from '../model/engine';
import { PatternPieceElement, PrintedOutputOptions } from '../model/model';
import { buildPatternPiecePrintLayout, PatternPrintLayout } from '../model/pattern-piece-layout';
import { exportPatternPrintPageSvgs } from '../model/pattern-piece-tile-export';

type PatternPrintPageState = {
    sheetIndex: number;
    exporting: boolean;
    layout?: PatternPrintLayout;
    options?: PrintedOutputOptions;
    pageSvgs: string[];
    message?: string;
};

export class PatternPrintPage extends Component<
    { patternEngine: PatternEngine },
    PatternPrintPageState
> {
    constructor(props: { patternEngine: PatternEngine }) {
        super(props);
        this.state = { sheetIndex: 0, exporting: false, pageSvgs: [] };
    }

    private getPieces(): PatternPieceElement[] {
        return (this.props.patternEngine.currentDesignFile?.designElements ?? [])
            .filter((element): element is PatternPieceElement => element instanceof PatternPieceElement);
    }

    private getLayout() {
        const options = this.props.patternEngine.currentDesignFile?.printedOutputOptions;
        if (!options) return { error: 'No design file is open.' as string };
        try {
            return { layout: buildPatternPiecePrintLayout(this.getPieces(), options), options };
        } catch (error) {
            return { error: error instanceof Error ? error.message : 'Could not calculate the print layout.' };
        }
    }

    private generateLayout = () => {
        const result = this.getLayout();
        if (!result.layout || !result.options) {
            this.setState({ layout: undefined, options: undefined, pageSvgs: [], message: result.error });
            return;
        }
        try {
            const pageSvgs = exportPatternPrintPageSvgs(this.getPieces(), result.layout, result.options);
            this.setState({
                layout: result.layout,
                options: result.options,
                pageSvgs,
                sheetIndex: 0,
                message: undefined
            });
        } catch (error) {
            this.setState({
                layout: undefined,
                options: undefined,
                pageSvgs: [],
                message: error instanceof Error ? error.message : 'Could not build tiled sheets.'
            });
        }
    };

    private downloadPdf = async () => {
        const { layout, options } = this.state;
        if (!layout?.placements.length || !options) return;
        this.setState({ exporting: true, message: undefined });
        try {
            const { createPatternPiecesPdf } = await import('../model/pattern-piece-pdf');
            const blob = await createPatternPiecesPdf(this.getPieces(), layout, options);
            if (!blob.size) throw new Error('PDF generation produced an empty file.');
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = 'pattern-pieces.pdf';
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            const sheetCount = layout.tileColumns * layout.tileRows;
            this.setState({ message: `PDF download started (${sheetCount} ${sheetCount === 1 ? 'sheet' : 'sheets'}).` });
        } catch (error) {
            this.setState({ message: error instanceof Error ? error.message : 'Could not create the PDF.' });
        } finally {
            this.setState({ exporting: false });
        }
    };

    private setSheet = (sheetIndex: number, sheetCount: number) => {
        this.setState({ sheetIndex: Math.min(Math.max(sheetIndex, 0), sheetCount - 1) });
    };

    render() {
        const pieces = this.getPieces();
        const { layout, options, pageSvgs } = this.state;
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
                        {layout ? 'Recalculate layout' : 'Generate layout'}
                    </button>
                    <button
                        type="button"
                        class="pattern-export-button"
                        disabled={!layout?.placements.length || this.state.exporting}
                        onClick={this.downloadPdf}
                    >
                        {this.state.exporting ? 'Preparing PDF…' : 'Download tiled PDF'}
                    </button>
                </header>
                <div class="pattern-print-summary" aria-label="Print layout summary">
                    <span>{includedCount} included {includedCount === 1 ? 'piece' : 'pieces'}</span>
                    <span>{copyCount} placed {copyCount === 1 ? 'copy' : 'copies'}</span>
                    <span>{sheetCount} {sheetCount === 1 ? 'sheet' : 'sheets'}</span>
                    {options && <span>{options.pageSize} · {options.tilingOrder === 'width-first' ? 'width-first preference' : 'height-first preference'}</span>}
                </div>
                {this.state.message && <p class="pattern-print-error" role="alert">{this.state.message}</p>}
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
