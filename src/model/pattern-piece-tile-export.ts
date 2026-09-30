import { DesignStyle, PatternPieceElement, PrintedOutputOptions } from './model';
import { getPatternPiecePreviewPaths } from './pattern-piece-export';
import {
    PatternPrintLayout,
    PRINT_PAGE_CALIBRATION_GUTTER_MM
} from './pattern-piece-layout';

const SCALE_CHECK_LENGTH_MM = 50;

function format(value: number): string {
    return Number(value.toFixed(4)).toString();
}

function escapeXml(value: string): string {
    return value.replace(/[<>&"']/g, character => ({
        '<': '&lt;',
        '>': '&gt;',
        '&': '&amp;',
        '"': '&quot;',
        "'": '&apos;'
    })[character]!);
}

function getPlacementTransform(
    placement: PatternPrintLayout['placements'][number],
    options: PrintedOutputOptions,
    tileX: number,
    tileY: number
): string {
    const x = options.margins.left + placement.x - tileX;
    const y = options.margins.top + placement.y - tileY;
    if (placement.rotation === 90) {
        return `translate(${format(x + placement.width)} ${format(y)}) rotate(90) translate(${format(-placement.boundsMinX)} ${format(-placement.boundsMinY)})`;
    }
    return `translate(${format(x - placement.boundsMinX)} ${format(y - placement.boundsMinY)})`;
}

function getFullLayoutPlacementTransform(placement: PatternPrintLayout['placements'][number]): string {
    if (placement.rotation === 90) {
        return `translate(${format(placement.x + placement.width)} ${format(placement.y)}) rotate(90) translate(${format(-placement.boundsMinX)} ${format(-placement.boundsMinY)})`;
    }
    return `translate(${format(placement.x - placement.boundsMinX)} ${format(placement.y - placement.boundsMinY)})`;
}

function renderPlacedPiece(
    piece: PatternPieceElement,
    placement: PatternPrintLayout['placements'][number],
    transform: string,
    styles: DesignStyle[]
): string {
    const paths = getPatternPiecePreviewPaths(piece, styles);
    const boundary = `<path d="${paths.boundary}" fill="none" stroke="#172321" stroke-width="0.3" stroke-linejoin="round"/>`;
    const features = paths.features.map(feature => {
        const roleAttribute = feature.role ? ` data-role="${feature.role}"` : '';
        const styleAttribute = feature.styleName ? ` data-style="${escapeXml(feature.styleName)}"` : '';
        const dashAttribute = feature.lineStyle.dashStyle
            ? ` stroke-dasharray="${escapeXml(feature.lineStyle.dashStyle)}"`
            : '';
        return `<path${roleAttribute}${styleAttribute} d="${feature.path}" fill="none" stroke="${escapeXml(feature.lineStyle.lineColor)}" stroke-width="${format(feature.lineStyle.lineWidth)}"${dashAttribute}/>`;
    }).join('');
    return `<g transform="${transform}" data-piece-id="${escapeXml(piece.id)}" data-copy-index="${placement.copyIndex}" data-rotation="${placement.rotation}">${boundary}${features}</g>`;
}

export function exportPatternPrintLayoutSvg(
    pieces: PatternPieceElement[],
    layout: PatternPrintLayout,
    styles: DesignStyle[] = []
): string {
    if (!layout.placements.length || layout.layoutWidthMm <= 0 || layout.layoutHeightMm <= 0) {
        throw new Error('There are no packed pieces to export.');
    }
    const piecesById = new Map(pieces.map(piece => [piece.id, piece]));
    const contents = layout.placements.map(placement => {
        const piece = piecesById.get(placement.pieceId);
        if (!piece) throw new Error(`Missing pattern piece "${placement.pieceId}" in print layout.`);
        return renderPlacedPiece(piece, placement, getFullLayoutPlacementTransform(placement), styles);
    }).join('');
    const width = format(layout.layoutWidthMm);
    const height = format(layout.layoutHeightMm);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}"><title>Full packed pattern layout</title><g data-role="packed-layout">${contents}</g></svg>`;
}

export function exportPatternPrintPageSvgs(
    pieces: PatternPieceElement[],
    layout: PatternPrintLayout,
    options: PrintedOutputOptions,
    styles: DesignStyle[] = []
): string[] {
    const piecesById = new Map(pieces.map(piece => [piece.id, piece]));
    const pages: string[] = [];
    for (let row = 0; row < layout.tileRows; row++) {
        for (let column = 0; column < layout.tileColumns; column++) {
            const tileX = column * layout.tileStepXmm;
            const tileY = row * layout.tileStepYmm;
            const contents = layout.placements.map(placement => {
                const piece = piecesById.get(placement.pieceId);
                if (!piece) throw new Error(`Missing pattern piece "${placement.pieceId}" in print layout.`);
                const transform = getPlacementTransform(placement, options, tileX, tileY);
                return renderPlacedPiece(piece, placement, transform, styles);
            }).join('');

            const pageNumber = row * layout.tileColumns + column + 1;
            const printableX = options.margins.left;
            const printableY = options.margins.top;
            const printableRight = printableX + layout.printableWidthMm;
            const printableBottom = printableY + layout.printableHeightMm;
            const scaleX = printableX;
            const scaleY = layout.pageHeightMm - options.margins.bottom - 7;
            const verticalScaleX = printableRight + PRINT_PAGE_CALIBRATION_GUTTER_MM / 2;
            const verticalScaleY = printableY + 2;
            const verticalTicks = Array.from({ length: SCALE_CHECK_LENGTH_MM / 5 + 1 }, (_, index) => {
                const y = verticalScaleY + index * 5;
                const halfTick = index % 2 === 0 ? 1.5 : 0.75;
                return `M ${format(verticalScaleX - halfTick)} ${format(y)} H ${format(verticalScaleX + halfTick)}`;
            }).join(' ');
            const verticalScale = `<g data-role="vertical-scale" fill="none" stroke="#172321" stroke-width="0.25"><path d="M ${format(verticalScaleX)} ${format(verticalScaleY)} V ${format(verticalScaleY + SCALE_CHECK_LENGTH_MM)} ${verticalTicks}"/><text x="${format(verticalScaleX + 2.5)}" y="${format(verticalScaleY + 25)}" transform="rotate(-90 ${format(verticalScaleX + 2.5)} ${format(verticalScaleY + 25)})" fill="#172321" stroke="none" font-size="2.5">50 mm</text></g>`;
            const registration = [
                [printableX + 2, printableY + 2],
                [printableRight - 2, printableY + 2],
                [printableX + 2, printableBottom - 2],
                [printableRight - 2, printableBottom - 2]
            ].map(([x, y]) => `M ${format(x - 2)} ${format(y)} h 4 M ${format(x)} ${format(y - 2)} v 4`).join(' ');
            const joinGuides = [
                ...(column > 0 ? [`M ${format(printableX + options.tileOverlapMm / 2)} ${format(printableY)} V ${format(printableBottom)}`] : []),
                ...(column < layout.tileColumns - 1 ? [`M ${format(printableRight - options.tileOverlapMm / 2)} ${format(printableY)} V ${format(printableBottom)}`] : []),
                ...(row > 0 ? [`M ${format(printableX)} ${format(printableY + options.tileOverlapMm / 2)} H ${format(printableRight)}`] : []),
                ...(row < layout.tileRows - 1 ? [`M ${format(printableX)} ${format(printableBottom - options.tileOverlapMm / 2)} H ${format(printableRight)}`] : [])
            ].join(' ');
            const joinLine = joinGuides
                ? `<path data-role="tile-join" d="${joinGuides}" fill="none" stroke="#59665f" stroke-width="0.25" stroke-dasharray="1.5 1.5"/>`
                : '';
            const scaleCheck = `<g data-role="scale-check" fill="none" stroke="#172321" stroke-width="0.25"><path d="M ${format(scaleX)} ${format(scaleY)} h ${SCALE_CHECK_LENGTH_MM} M ${format(scaleX)} ${format(scaleY - 1)} v 2 M ${format(scaleX + SCALE_CHECK_LENGTH_MM)} ${format(scaleY - 1)} v 2"/><text x="${format(scaleX)}" y="${format(scaleY + 4)}" fill="#172321" stroke="none" font-size="3">${SCALE_CHECK_LENGTH_MM} mm</text></g>`;
            const tileLabel = `<text x="${format(printableRight)}" y="${format(scaleY + 4)}" text-anchor="end" fill="#172321" font-size="3">Sheet ${pageNumber} · row ${row + 1}, column ${column + 1}</text>`;
            const contentClip = `<defs><clipPath id="tile-content"><rect x="${format(printableX)}" y="${format(printableY)}" width="${format(layout.printableWidthMm)}" height="${format(layout.printableHeightMm)}"/></clipPath></defs>`;
            pages.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${format(layout.pageWidthMm)}mm" height="${format(layout.pageHeightMm)}mm" viewBox="0 0 ${format(layout.pageWidthMm)} ${format(layout.pageHeightMm)}"><title>Pattern print sheet ${pageNumber}</title><rect width="100%" height="100%" fill="#ffffff"/>${contentClip}<g clip-path="url(#tile-content)">${contents}</g>${joinLine}<path data-role="registration" d="${registration}" fill="none" stroke="#74837d" stroke-width="0.25"/>${scaleCheck}${verticalScale}${tileLabel}</svg>`);
        }
    }
    return pages;
}
