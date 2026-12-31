import { DesignStyle, FontFaceProperties, PatternPieceElement, PrintedOutputOptions } from './model';
import { getPatternPiecePreviewPaths, renderPatternPieceBoundarySvg, renderPatternPieceFeatureSvg, renderPatternPieceNameLabelSvg } from './pattern-piece-export';
import {
    PatternPrintLayout,
    PRINT_PAGE_CALIBRATION_GUTTER_MM
} from './pattern-piece-layout';
import {
    COMPACT_HEADER_MM,
    COMPACT_SIDE_GUTTER_MM
} from './pattern-piece-compact-layout';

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
    styles: DesignStyle[],
    textElementFontFormat?: FontFaceProperties,
    printPieceNames = true
): string {
    const paths = getPatternPiecePreviewPaths(piece, styles);
    if (paths.seamAllowanceError) throw new Error(paths.seamAllowanceError);
    const boundary = renderPatternPieceBoundarySvg(paths);
    const features = paths.features.map(feature => {
        return renderPatternPieceFeatureSvg(feature, textElementFontFormat);
    }).join('');
    const nameLabel = printPieceNames
        ? renderPatternPieceNameLabelSvg(piece, textElementFontFormat)
        : '';
    return `<g transform="${transform}" data-piece-id="${escapeXml(piece.id)}" data-copy-index="${placement.copyIndex}" data-rotation="${placement.rotation}">${boundary}${features}${nameLabel}</g>`;
}

function renderCompactSheet(
    fragments: NonNullable<PatternPrintLayout['compactSheets']>[number],
    piecesById: Map<string, PatternPieceElement>,
    layout: PatternPrintLayout,
    options: PrintedOutputOptions,
    styles: DesignStyle[],
    textElementFontFormat?: FontFaceProperties
): string {
    return fragments.map((fragment, fragmentIndex) => {
        const placement = layout.placements[fragment.placementIndex];
        const piece = piecesById.get(placement.pieceId);
        if (!piece) throw new Error(`Missing pattern piece "${placement.pieceId}" in print layout.`);
        const x = options.margins.left + fragment.x + COMPACT_SIDE_GUTTER_MM;
        const y = options.margins.top + fragment.y + COMPACT_HEADER_MM;
        const clipId = `fragment-${fragmentIndex}`;
        const transform = `translate(${format(x - placement.x - fragment.sourceX)} ${format(y - placement.y - fragment.sourceY)}) ${getFullLayoutPlacementTransform(placement)}`;
        const content = renderPlacedPiece(piece, placement, transform, styles, textElementFontFormat, options.printPieceNames !== false);
        const label = `${piece.name || 'Untitled piece'} (copy ${placement.copyIndex}) ${fragment.index + 1}/${fragment.count}` +
            [fragment.previousJoin, fragment.nextJoin].filter(join => join !== undefined).map(join => ` J${join}`).join('');
        const verticalLabel = placement.height > placement.width;
        const labelX = verticalLabel ? x - 2 : x + fragment.width / 2;
        const labelY = verticalLabel ? y + fragment.height / 2 : y - 2;
        const labelLength = verticalLabel ? fragment.height : fragment.width;
        const fontSize = Math.min(2.5, labelLength / (label.length * 0.7));
        const labelRotation = verticalLabel ? ` transform="rotate(-90 ${format(labelX)} ${format(labelY)})"` : '';
        const guides = [
            fragment.previousJoin === undefined ? undefined : {
                join: fragment.previousJoin,
                offset: options.tileOverlapMm / 2,
                previous: true
            },
            fragment.nextJoin === undefined ? undefined : {
                join: fragment.nextJoin,
                offset: (fragment.splitAxis === 'x' ? fragment.width : fragment.height) - options.tileOverlapMm / 2,
                previous: false
            }
        ].filter((guide): guide is { join: number; offset: number; previous: boolean } => guide !== undefined);
        const joinGuides = guides.map(({ join, offset, previous }) => {
            if (fragment.splitAxis === 'x') {
                const joinX = x + offset;
                const labelX = joinX + (previous ? 0.5 : -0.5);
                return `<path data-join="${join}" d="M ${format(joinX)} ${format(y)} V ${format(y + fragment.height)} M ${format(joinX)} ${format(y - 2)} v 2 M ${format(joinX)} ${format(y + fragment.height)} v 2"/>` +
                    `<text data-role="join-label" x="${format(labelX)}" y="${format(y)}" text-anchor="${previous ? 'start' : 'end'}" fill="#172321" stroke="none" font-size="2">J${join}</text>`;
            }
            const joinY = y + offset;
            const labelX = x;
            const labelY = joinY + (previous ? 0.5 : -0.5);
            return `<path data-join="${join}" d="M ${format(x)} ${format(joinY)} H ${format(x + fragment.width)} M ${format(x - 2)} ${format(joinY)} h 2 M ${format(x + fragment.width)} ${format(joinY)} h 2"/>` +
                `<text data-role="join-label" x="${format(labelX)}" y="${format(labelY)}" transform="rotate(-90 ${format(labelX)} ${format(labelY)})" text-anchor="${previous ? 'end' : 'start'}" fill="#172321" stroke="none" font-size="2">J${join}</text>`;
        }).join('');
        return `<g data-role="compact-fragment" data-piece-number="${fragment.placementIndex + 1}" data-fragment-number="${fragment.index + 1}">` +
            `<defs><clipPath id="${clipId}"><rect x="${format(x)}" y="${format(y)}" width="${format(fragment.width)}" height="${format(fragment.height)}"/></clipPath></defs>` +
            `<g clip-path="url(#${clipId})">${content}</g>` +
            `<rect data-role="fragment-frame" x="${format(x)}" y="${format(y)}" width="${format(fragment.width)}" height="${format(fragment.height)}" fill="none" stroke="#74837d" stroke-width="0.2" stroke-dasharray="1 1"/>` +
            `<g data-role="fragment-joins" fill="none" stroke="#59665f" stroke-width="0.25" stroke-dasharray="1.5 1.5">${joinGuides}</g>` +
            `<text data-role="fragment-label" x="${format(labelX)}" y="${format(labelY)}"${labelRotation} text-anchor="middle" fill="#172321" font-size="${format(fontSize)}">${escapeXml(label)}</text>` +
            `</g>`;
    }).join('');
}

export function exportPatternPrintLayoutSvg(
    pieces: PatternPieceElement[],
    layout: PatternPrintLayout,
    styles: DesignStyle[] = [],
    textElementFontFormat?: FontFaceProperties,
    printPieceNames = true
): string {
    if (!layout.placements.length || layout.layoutWidthMm <= 0 || layout.layoutHeightMm <= 0) {
        throw new Error('There are no packed pieces to export.');
    }
    const piecesById = new Map(pieces.map(piece => [piece.id, piece]));
    const contents = layout.placements.map(placement => {
        const piece = piecesById.get(placement.pieceId);
        if (!piece) throw new Error(`Missing pattern piece "${placement.pieceId}" in print layout.`);
        return renderPlacedPiece(
            piece,
            placement,
            getFullLayoutPlacementTransform(placement),
            styles,
            textElementFontFormat,
            printPieceNames
        );
    }).join('');
    const width = format(layout.layoutWidthMm);
    const height = format(layout.layoutHeightMm);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}"><title>Full packed pattern layout</title><g data-role="packed-layout">${contents}</g></svg>`;
}

export function exportPatternPrintPageSvgs(
    pieces: PatternPieceElement[],
    layout: PatternPrintLayout,
    options: PrintedOutputOptions,
    styles: DesignStyle[] = [],
    textElementFontFormat?: FontFaceProperties,
    designName = ''
): string[] {
    const piecesById = new Map(pieces.map(piece => [piece.id, piece]));
    const pages: string[] = [];
    const sheetCount = layout.compactSheets?.length ?? layout.tileRows * layout.tileColumns;
    for (let sheetIndex = 0; sheetIndex < sheetCount; sheetIndex++) {
            const row = Math.floor(sheetIndex / layout.tileColumns);
            const column = sheetIndex % layout.tileColumns;
            const tileX = column * layout.tileStepXmm;
            const tileY = row * layout.tileStepYmm;
            const contents = layout.compactSheets
                ? renderCompactSheet(layout.compactSheets[sheetIndex], piecesById, layout, options, styles, textElementFontFormat)
                : layout.placements.map(placement => {
                const piece = piecesById.get(placement.pieceId);
                if (!piece) throw new Error(`Missing pattern piece "${placement.pieceId}" in print layout.`);
                const transform = getPlacementTransform(placement, options, tileX, tileY);
                return renderPlacedPiece(
                    piece,
                    placement,
                    transform,
                    styles,
                    textElementFontFormat,
                    options.printPieceNames !== false
                );
            }).join('');

            const pageNumber = sheetIndex + 1;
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
            const joinGuides = layout.compactSheets ? '' : [
                ...(column > 0 ? [`M ${format(printableX + options.tileOverlapMm / 2)} ${format(printableY)} V ${format(printableBottom)}`] : []),
                ...(column < layout.tileColumns - 1 ? [`M ${format(printableRight - options.tileOverlapMm / 2)} ${format(printableY)} V ${format(printableBottom)}`] : []),
                ...(row > 0 ? [`M ${format(printableX)} ${format(printableY + options.tileOverlapMm / 2)} H ${format(printableRight)}`] : []),
                ...(row < layout.tileRows - 1 ? [`M ${format(printableX)} ${format(printableBottom - options.tileOverlapMm / 2)} H ${format(printableRight)}`] : [])
            ].join(' ');
            const joinLine = joinGuides
                ? `<path data-role="tile-join" d="${joinGuides}" fill="none" stroke="#59665f" stroke-width="0.25" stroke-dasharray="1.5 1.5"/>`
                : '';
            const scaleCheck = `<g data-role="scale-check" fill="none" stroke="#172321" stroke-width="0.25"><path d="M ${format(scaleX)} ${format(scaleY)} h ${SCALE_CHECK_LENGTH_MM} M ${format(scaleX)} ${format(scaleY - 1)} v 2 M ${format(scaleX + SCALE_CHECK_LENGTH_MM)} ${format(scaleY - 1)} v 2"/><text x="${format(scaleX)}" y="${format(scaleY + 4)}" fill="#172321" stroke="none" font-size="3">${SCALE_CHECK_LENGTH_MM} mm</text></g>`;
            const name = designName.replace(/\s+/g, ' ').trim();
            const sheetText = layout.compactSheets ? `Sheet ${pageNumber} · compact fragments` : `Sheet ${pageNumber} · row ${row + 1}, column ${column + 1}`;
            const labelText = name ? `${name} · ${sheetText}` : sheetText;
            const labelFontSize = name ? Math.min(3, Math.max(0.1, layout.printableWidthMm - 20) / labelText.length) : 3;
            const tileLabel = `<text data-role="sheet-label" x="${format(printableRight)}" y="${format(scaleY + 4)}" text-anchor="end" fill="#172321" font-size="${format(labelFontSize)}">${escapeXml(labelText)}</text>`;
            const contentClip = `<defs><clipPath id="tile-content"><rect x="${format(printableX)}" y="${format(printableY)}" width="${format(layout.printableWidthMm)}" height="${format(layout.printableHeightMm)}"/></clipPath></defs>`;
            const registrationMarks = layout.compactSheets ? '' : `<path data-role="registration" d="${registration}" fill="none" stroke="#74837d" stroke-width="0.25"/>`;
            pages.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${format(layout.pageWidthMm)}mm" height="${format(layout.pageHeightMm)}mm" viewBox="0 0 ${format(layout.pageWidthMm)} ${format(layout.pageHeightMm)}"><title>Pattern print sheet ${pageNumber}</title><rect width="100%" height="100%" fill="#ffffff"/>${contentClip}<g clip-path="url(#tile-content)">${contents}</g>${joinLine}${registrationMarks}${scaleCheck}${verticalScale}${tileLabel}</svg>`);
    }
    return pages;
}
