import { PrintedOutputOptions, PRINTED_PAGE_SIZES, PatternPieceElement } from './model';
import { validatePatternPieceBoundary, validatePatternPieceFeaturePath } from './pattern-piece-geometry';

export const PRINT_PAGE_FOOTER_BAND_MM = 14;
export const PRINT_PAGE_CALIBRATION_GUTTER_MM = 8;

export type InvalidPrintPiece = {
    pieceId: string;
    pieceName: string;
    errors: string[];
};

export type PrintPiecePlacement = {
    pieceId: string;
    pieceName: string;
    copyIndex: number;
    x: number;
    y: number;
    width: number;
    height: number;
    rotation: 0 | 90;
    boundsMinX: number;
    boundsMinY: number;
};

export type PatternPrintLayout = {
    pageWidthMm: number;
    pageHeightMm: number;
    printableWidthMm: number;
    printableHeightMm: number;
    tileStepXmm: number;
    tileStepYmm: number;
    tileColumns: number;
    tileRows: number;
    layoutWidthMm: number;
    layoutHeightMm: number;
    placements: PrintPiecePlacement[];
    invalidPieces: InvalidPrintPiece[];
};

type PrintItem = {
    piece: PatternPieceElement;
    copyIndex: number;
    minX: number;
    minY: number;
    width: number;
    height: number;
};

type Rect = { x: number; y: number; width: number; height: number };
type InternalPlacement = PrintPiecePlacement & { packedWidth: number; packedHeight: number };
type PackedCandidate = {
    placements: InternalPlacement[];
    tileColumns: number;
    tileRows: number;
    layoutWidthMm: number;
    layoutHeightMm: number;
    waste: number;
    aspectPenalty: number;
    orderPenalty: number;
};

function intersects(first: Rect, second: Rect): boolean {
    return second.x < first.x + first.width &&
        second.x + second.width > first.x &&
        second.y < first.y + first.height &&
        second.y + second.height > first.y;
}

function contains(outer: Rect, inner: Rect): boolean {
    return inner.x >= outer.x && inner.y >= outer.y &&
        inner.x + inner.width <= outer.x + outer.width &&
        inner.y + inner.height <= outer.y + outer.height;
}

function pruneFreeRects(rectangles: Rect[]): Rect[] {
    const result: Rect[] = [];
    for (let index = 0; index < rectangles.length; index++) {
        const candidate = rectangles[index];
        if (candidate.width <= 1e-8 || candidate.height <= 1e-8) continue;
        let contained = false;
        for (let otherIndex = 0; otherIndex < rectangles.length; otherIndex++) {
            if (index !== otherIndex && contains(rectangles[otherIndex], candidate) &&
                (!contains(candidate, rectangles[otherIndex]) || otherIndex < index)) {
                contained = true;
                break;
            }
        }
        if (!contained) result.push(candidate);
    }
    return result;
}

function splitFreeRectangles(freeRects: Rect[], used: Rect): Rect[] {
    const split: Rect[] = [];
    for (const free of freeRects) {
        if (!intersects(free, used)) {
            split.push(free);
            continue;
        }
        const freeRight = free.x + free.width;
        const freeBottom = free.y + free.height;
        const usedRight = used.x + used.width;
        const usedBottom = used.y + used.height;
        if (used.x > free.x && used.x < freeRight) {
            split.push({ x: free.x, y: free.y, width: used.x - free.x, height: free.height });
        }
        if (usedRight < freeRight && usedRight > free.x) {
            split.push({ x: usedRight, y: free.y, width: freeRight - usedRight, height: free.height });
        }
        if (used.y > free.y && used.y < freeBottom) {
            split.push({ x: free.x, y: free.y, width: free.width, height: used.y - free.y });
        }
        if (usedBottom < freeBottom && usedBottom > free.y) {
            split.push({ x: free.x, y: usedBottom, width: free.width, height: freeBottom - usedBottom });
        }
    }
    return pruneFreeRects(split);
}

function packMaxRects(
    items: PrintItem[],
    canvasWidth: number,
    canvasHeight: number,
    gap: number,
    order: PrintedOutputOptions['tilingOrder']
): InternalPlacement[] | undefined {
    let freeRects: Rect[] = [{ x: 0, y: 0, width: canvasWidth, height: canvasHeight }];
    const sortedItems = [...items].sort((left, right) =>
        right.width * right.height - left.width * left.height ||
        Math.max(right.width, right.height) - Math.max(left.width, left.height) ||
        left.piece.id.localeCompare(right.piece.id) || left.copyIndex - right.copyIndex
    );
    const placements: InternalPlacement[] = [];

    for (const item of sortedItems) {
        let best: {
            x: number;
            y: number;
            packedWidth: number;
            packedHeight: number;
            rotation: 0 | 90;
            shortSide: number;
            longSide: number;
            preference: number;
        } | undefined;
        for (const free of freeRects) {
            const orientations: { width: number; height: number; rotation: 0 | 90 }[] = [
                { width: item.width, height: item.height, rotation: 0 },
                { width: item.height, height: item.width, rotation: 90 }
            ];
            for (const orientation of orientations) {
                const packedWidth = orientation.width + gap;
                const packedHeight = orientation.height + gap;
                if (packedWidth > free.width + 1e-8 || packedHeight > free.height + 1e-8) continue;
                const leftoverWidth = free.width - packedWidth;
                const leftoverHeight = free.height - packedHeight;
                const shortSide = Math.min(leftoverWidth, leftoverHeight);
                const longSide = Math.max(leftoverWidth, leftoverHeight);
                const preference = order === 'width-first' ? free.y : free.x;
                if (!best || shortSide < best.shortSide - 1e-8 ||
                    (Math.abs(shortSide - best.shortSide) <= 1e-8 && longSide < best.longSide - 1e-8) ||
                    (Math.abs(shortSide - best.shortSide) <= 1e-8 &&
                        Math.abs(longSide - best.longSide) <= 1e-8 && preference < best.preference)) {
                    best = {
                        x: free.x,
                        y: free.y,
                        packedWidth,
                        packedHeight,
                        rotation: orientation.rotation,
                        shortSide,
                        longSide,
                        preference
                    };
                }
            }
        }
        if (!best) return undefined;
        const used: Rect = {
            x: best.x,
            y: best.y,
            width: best.packedWidth,
            height: best.packedHeight
        };
        placements.push({
            pieceId: item.piece.id,
            pieceName: item.piece.name,
            copyIndex: item.copyIndex,
            x: best.x,
            y: best.y,
            width: best.rotation === 0 ? item.width : item.height,
            height: best.rotation === 0 ? item.height : item.width,
            rotation: best.rotation,
            boundsMinX: item.minX,
            boundsMinY: item.minY,
            packedWidth: best.packedWidth,
            packedHeight: best.packedHeight
        });
        freeRects = splitFreeRectangles(freeRects, used);
    }
    return placements;
}

function tileCountForExtent(extent: number, printable: number, step: number): number {
    return Math.max(1, Math.ceil(Math.max(0, extent - printable) / step - 1e-10) + 1);
}

function scoreCandidate(
    placements: InternalPlacement[],
    printableWidth: number,
    printableHeight: number,
    stepX: number,
    stepY: number,
    order: PrintedOutputOptions['tilingOrder'],
    totalPieceArea: number
): PackedCandidate {
    const layoutWidthMm = Math.max(...placements.map(item => item.x + item.width));
    const layoutHeightMm = Math.max(...placements.map(item => item.y + item.height));
    const tileColumns = tileCountForExtent(layoutWidthMm, printableWidth, stepX);
    const tileRows = tileCountForExtent(layoutHeightMm, printableHeight, stepY);
    const totalPages = tileColumns * tileRows;
    const waste = totalPages * printableWidth * printableHeight - totalPieceArea;
    const targetAspect = printableWidth / printableHeight;
    const layoutAspect = layoutWidthMm / Math.max(layoutHeightMm, 1e-9);
    const aspectPenalty = Math.abs(Math.log(layoutAspect / targetAspect));
    const orderPenalty = order === 'width-first'
        ? Math.max(0, tileRows - tileColumns)
        : Math.max(0, tileColumns - tileRows);
    return { placements, tileColumns, tileRows, layoutWidthMm, layoutHeightMm, waste, aspectPenalty, orderPenalty };
}

function isBetterCandidate(candidate: PackedCandidate, current: PackedCandidate | undefined): boolean {
    if (!current) return true;
    const candidatePages = candidate.tileColumns * candidate.tileRows;
    const currentPages = current.tileColumns * current.tileRows;
    if (candidatePages !== currentPages) return candidatePages < currentPages;
    if (Math.abs(candidate.waste - current.waste) > 1e-7) return candidate.waste < current.waste;
    if (Math.abs(candidate.aspectPenalty - current.aspectPenalty) > 1e-8) return candidate.aspectPenalty < current.aspectPenalty;
    if (candidate.orderPenalty !== current.orderPenalty) return candidate.orderPenalty < current.orderPenalty;
    if (candidate.tileColumns !== current.tileColumns) return candidate.tileColumns < current.tileColumns;
    return candidate.tileRows < current.tileRows;
}

export function buildPatternPiecePrintLayout(
    pieces: PatternPieceElement[],
    options: PrintedOutputOptions
): PatternPrintLayout {
    const page = PRINTED_PAGE_SIZES[options.pageSize];
    if (!page) throw new Error('Choose A4 or A3 as the printed page size.');
    const margins = Object.values(options.margins);
    if (margins.some(margin => !Number.isFinite(margin) || margin < 0)) {
        throw new Error('Print margins must be finite, nonnegative measurements.');
    }
    if (!Number.isFinite(options.tileOverlapMm) || options.tileOverlapMm < 0) {
        throw new Error('Tile overlap must be a finite, nonnegative measurement.');
    }
    if (!Number.isFinite(options.packingGapMm) || options.packingGapMm < 0) {
        throw new Error('Packing gap must be a finite, nonnegative measurement.');
    }
    const printableWidthMm = page.widthMm - options.margins.left - options.margins.right - PRINT_PAGE_CALIBRATION_GUTTER_MM;
    const printableHeightMm = page.heightMm - options.margins.top - options.margins.bottom - PRINT_PAGE_FOOTER_BAND_MM;
    if (printableWidthMm <= 0 || printableHeightMm <= 0) {
        throw new Error('Print margins leave no usable page area.');
    }
    const tileStepXmm = printableWidthMm - options.tileOverlapMm;
    const tileStepYmm = printableHeightMm - options.tileOverlapMm;
    if (tileStepXmm <= 0 || tileStepYmm <= 0) {
        throw new Error('Tile overlap must be smaller than both printable page dimensions.');
    }

    const invalidPieces: InvalidPrintPiece[] = [];
    const items: PrintItem[] = [];
    for (const piece of pieces) {
        if (!piece.includeInPrint) continue;
        const errors = [
            ...validatePatternPieceBoundary(piece.boundarySegments).errors,
            ...piece.features.flatMap(feature => validatePatternPieceFeaturePath(feature.pathItems).errors)
        ];
        const bounds = piece.getBoundingBox();
        if (!bounds) errors.push('Piece has no usable geometry bounds.');
        if (options.printPieceCopies && (!Number.isInteger(piece.quantity) || piece.quantity < 1)) {
            errors.push('Piece quantity must be a positive whole number when printing requested copies.');
        }
        if (errors.length || !bounds) {
            invalidPieces.push({ pieceId: piece.id, pieceName: piece.name, errors });
            continue;
        }
        const copyCount = options.printPieceCopies ? piece.quantity : 1;
        for (let copyIndex = 1; copyIndex <= copyCount; copyIndex++) {
            items.push({
                piece,
                copyIndex,
                minX: bounds.min.x,
                minY: bounds.min.y,
                width: Math.max(bounds.max.x - bounds.min.x, 0.1),
                height: Math.max(bounds.max.y - bounds.min.y, 0.1)
            });
        }
    }

    if (!items.length) {
        return {
            pageWidthMm: page.widthMm,
            pageHeightMm: page.heightMm,
            printableWidthMm,
            printableHeightMm,
            tileStepXmm,
            tileStepYmm,
            tileColumns: 0,
            tileRows: 0,
            layoutWidthMm: 0,
            layoutHeightMm: 0,
            placements: [],
            invalidPieces
        };
    }

    const totalPieceArea = items.reduce((sum, item) => sum + item.width * item.height, 0);
    const maxItemWidth = Math.max(...items.flatMap(item => [item.width, item.height]));
    const maxItemHeight = maxItemWidth;
    const itemCountBias = Math.ceil(Math.sqrt(items.length)) + 1;
    const maxColumns = Math.min(48, Math.max(1, Math.ceil(maxItemWidth / tileStepXmm) + itemCountBias));
    const maxRows = Math.min(48, Math.max(1, Math.ceil(maxItemHeight / tileStepYmm) + itemCountBias));
    let best: PackedCandidate | undefined;

    for (let columns = 1; columns <= maxColumns; columns++) {
        for (let rows = 1; rows <= maxRows; rows++) {
            const canvasWidth = printableWidthMm + (columns - 1) * tileStepXmm + options.packingGapMm;
            const canvasHeight = printableHeightMm + (rows - 1) * tileStepYmm + options.packingGapMm;
            const placements = packMaxRects(items, canvasWidth, canvasHeight, options.packingGapMm, options.tilingOrder);
            if (!placements) continue;
            const candidate = scoreCandidate(
                placements,
                printableWidthMm,
                printableHeightMm,
                tileStepXmm,
                tileStepYmm,
                options.tilingOrder,
                totalPieceArea
            );
            if (candidate.tileColumns > columns || candidate.tileRows > rows) continue;
            if (isBetterCandidate(candidate, best)) best = candidate;
        }
    }

    if (!best) throw new Error('Could not pack the selected pieces within 48 tiles per direction.');
    return {
        pageWidthMm: page.widthMm,
        pageHeightMm: page.heightMm,
        printableWidthMm,
        printableHeightMm,
        tileStepXmm,
        tileStepYmm,
        tileColumns: best.tileColumns,
        tileRows: best.tileRows,
        layoutWidthMm: best.layoutWidthMm,
        layoutHeightMm: best.layoutHeightMm,
        placements: best.placements.map(({ packedWidth: _packedWidth, packedHeight: _packedHeight, ...placement }) => placement),
        invalidPieces
    };
}
