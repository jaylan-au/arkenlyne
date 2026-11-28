import { jsPDF } from 'jspdf';
import 'svg2pdf.js';
import { DesignStyle, FontFaceProperties, PrintedOutputOptions } from './model';
import { PatternPrintLayout } from './pattern-piece-layout';
import { exportPatternPrintPageSvgs } from './pattern-piece-tile-export';
import { PatternPieceElement } from './model';

export async function createPatternPiecesPdf(
    pieces: PatternPieceElement[],
    layout: PatternPrintLayout,
    options: PrintedOutputOptions,
    styles: DesignStyle[] = [],
    textElementFontFormat?: FontFaceProperties,
    designName = ''
): Promise<Blob> {
    const pageSvgs = exportPatternPrintPageSvgs(pieces, layout, options, styles, textElementFontFormat, designName);
    if (!pageSvgs.length) throw new Error('There are no printable pieces in this layout.');

    const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: [layout.pageWidthMm, layout.pageHeightMm],
        compress: true
    });
    for (let index = 0; index < pageSvgs.length; index++) {
        if (index > 0) pdf.addPage([layout.pageWidthMm, layout.pageHeightMm], 'portrait');
        const parsed = new DOMParser().parseFromString(pageSvgs[index], 'image/svg+xml');
        if (parsed.querySelector('parsererror')) throw new Error(`Could not render print sheet ${index + 1} as SVG.`);
        await pdf.svg(parsed.documentElement as unknown as SVGElement, {
            x: 0,
            y: 0,
            width: layout.pageWidthMm,
            height: layout.pageHeightMm
        });
    }
    return pdf.output('blob');
}
