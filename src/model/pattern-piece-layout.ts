import {
    PatternPrintLayoutAlgorithm,
    PrintedOutputOptions,
    PRINTED_PAGE_SIZES,
    PatternPieceElement
} from './model';
import { validatePatternPieceBoundary, validatePatternPieceFeaturePath } from './pattern-piece-geometry';

export const PRINT_PAGE_FOOTER_BAND_MM = 14;
export const PRINT_PAGE_CALIBRATION_GUTTER_MM = 8;

export const PRINT_LAYOUT_ALGORITHMS: { id: PatternPrintLayoutAlgorithm; label: string; description: string }[] = [
    { id: 'maxrects', label: 'MaxRects', description: 'Fast, deterministic rectangle packing.' },
    { id: 'multi-start-maxrects', label: 'Multi-start MaxRects', description: 'Compares several deterministic item orders and fit rules.' },
    { id: 'skyline', label: 'Skyline', description: 'Packs upward from a shared piecewise-linear skyline.' }
];

export type InvalidPrintPiece = {
    pieceId: string;
    pieceName: string;
    errors: string[];
};

export type PrintPiecePlacement = {
    pieceId: string;
    pieceName: string;
    copyIndex: number;
    allowCompactionSlicing: boolean;
    x: number;
    y: number;
    width: number;
    height: number;
    rotation: 0 | 90;
    boundsMinX: number;
    boundsMinY: number;
};

export type PatternPrintLayout = {
    algorithm: PatternPrintLayoutAlgorithm;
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
    compactSheets?: CompactPrintFragment[][];
};

export type CompactPrintFragment = {
    placementIndex: number;
    index: number;
    count: number;
    sourceX: number;
    sourceY: number;
    width: number;
    height: number;
    x: number;
    y: number;
    previousJoin?: number;
    nextJoin?: number;
    splitAxis?: 'x' | 'y';
};

type PrintItem = {
    piece: PatternPieceElement;
    copyIndex: number;
    minX: number;
    minY: number;
    width: number;
    height: number;
};

export type Rect = { x: number; y: number; width: number; height: number };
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

type MaxRectsVariant = {
    sort: 'area' | 'max-side' | 'perimeter';
    fit: 'short-side' | 'long-side' | 'area';
};

const MAX_RECTS_STARTS: MaxRectsVariant[] = [
    { sort: 'area', fit: 'short-side' },
    { sort: 'max-side', fit: 'short-side' },
    { sort: 'area', fit: 'long-side' },
    { sort: 'perimeter', fit: 'short-side' },
    { sort: 'area', fit: 'area' }
];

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

export function splitFreeRectangles(freeRects: Rect[], used: Rect): Rect[] {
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
    order: PrintedOutputOptions['tilingOrder'],
    variant: MaxRectsVariant = MAX_RECTS_STARTS[0]
): InternalPlacement[] | undefined {
    let freeRects: Rect[] = [{ x: 0, y: 0, width: canvasWidth, height: canvasHeight }];
    const sortedItems = [...items].sort((left, right) => {
        const areaDifference = right.width * right.height - left.width * left.height;
        const maxSideDifference = Math.max(right.width, right.height) - Math.max(left.width, left.height);
        const perimeterDifference = right.width + right.height - left.width - left.height;
        const primaryDifference = variant.sort === 'max-side'
            ? maxSideDifference
            : variant.sort === 'perimeter'
                ? perimeterDifference
                : areaDifference;
        return primaryDifference || (variant.sort === 'area' ? maxSideDifference : areaDifference) ||
            left.piece.id.localeCompare(right.piece.id) || left.copyIndex - right.copyIndex;
    });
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
            areaFit: number;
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
                const areaFit = free.width * free.height - packedWidth * packedHeight;
                const preference = order === 'width-first' ? free.y : free.x;
                const primaryFit = variant.fit === 'long-side' ? longSide :
                    variant.fit === 'area' ? areaFit : shortSide;
                const secondaryFit = variant.fit === 'long-side' ? shortSide : longSide;
                const bestPrimaryFit = best
                    ? variant.fit === 'long-side' ? best.longSide :
                        variant.fit === 'area' ? best.areaFit : best.shortSide
                    : Infinity;
                const bestSecondaryFit = best
                    ? variant.fit === 'long-side' ? best.shortSide : best.longSide
                    : Infinity;
                if (!best || primaryFit < bestPrimaryFit - 1e-8 ||
                    (Math.abs(primaryFit - bestPrimaryFit) <= 1e-8 && secondaryFit < bestSecondaryFit - 1e-8) ||
                    (Math.abs(primaryFit - bestPrimaryFit) <= 1e-8 &&
                        Math.abs(secondaryFit - bestSecondaryFit) <= 1e-8 && preference < best.preference)) {
                    best = {
                        x: free.x,
                        y: free.y,
                        packedWidth,
                        packedHeight,
                        rotation: orientation.rotation,
                        shortSide,
                        longSide,
                        areaFit,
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
            allowCompactionSlicing: item.piece.allowCompactionSlicing,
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

type SkylineNode = { x: number; y: number; width: number };

function packSkyline(
    items: PrintItem[],
    canvasWidth: number,
    canvasHeight: number,
    gap: number,
    order: PrintedOutputOptions['tilingOrder']
): InternalPlacement[] | undefined {
    const skyline: SkylineNode[] = [{ x: 0, y: 0, width: canvasWidth }];
    const sortedItems = [...items].sort((left, right) =>
        right.width * right.height - left.width * left.height ||
        Math.max(right.width, right.height) - Math.max(left.width, left.height) ||
        left.piece.id.localeCompare(right.piece.id) || left.copyIndex - right.copyIndex
    );
    const placements: InternalPlacement[] = [];

    for (const item of sortedItems) {
        let best: { x: number; y: number; width: number; height: number; rotation: 0 | 90 } | undefined;
        for (let nodeIndex = 0; nodeIndex < skyline.length; nodeIndex++) {
            for (const orientation of [
                { width: item.width, height: item.height, rotation: 0 as const },
                { width: item.height, height: item.width, rotation: 90 as const }
            ]) {
                const width = orientation.width + gap;
                const height = orientation.height + gap;
                const x = skyline[nodeIndex].x;
                if (x + width > canvasWidth + 1e-8) continue;

                let remainingWidth = width;
                let y = skyline[nodeIndex].y;
                let spanIndex = nodeIndex;
                while (remainingWidth > 1e-8 && spanIndex < skyline.length) {
                    y = Math.max(y, skyline[spanIndex].y);
                    if (y + height > canvasHeight + 1e-8) break;
                    remainingWidth -= skyline[spanIndex].width;
                    spanIndex++;
                }
                if (remainingWidth > 1e-8 || y + height > canvasHeight + 1e-8) continue;

                const coordinatePreference = order === 'width-first' ? y : x;
                const bestPreference = best
                    ? order === 'width-first' ? best.y : best.x
                    : Infinity;
                const otherCoordinate = order === 'width-first' ? x : y;
                const bestOtherCoordinate = best
                    ? order === 'width-first' ? best.x : best.y
                    : Infinity;
                if (!best || coordinatePreference < bestPreference - 1e-8 ||
                    (Math.abs(coordinatePreference - bestPreference) <= 1e-8 && otherCoordinate < bestOtherCoordinate - 1e-8)) {
                    best = { x, y, width, height, rotation: orientation.rotation };
                }
            }
        }
        if (!best) return undefined;

        const insertIndex = skyline.findIndex(node => node.x >= best!.x);
        const newNodeIndex = insertIndex < 0 ? skyline.length : insertIndex;
        skyline.splice(newNodeIndex, 0, { x: best.x, y: best.y + best.height, width: best.width });
        for (let index = newNodeIndex + 1; index < skyline.length; index++) {
            const previous = skyline[index - 1];
            const current = skyline[index];
            const overlap = previous.x + previous.width - current.x;
            if (overlap <= 1e-8) break;
            if (overlap >= current.width - 1e-8) {
                skyline.splice(index, 1);
                index--;
            } else {
                current.x += overlap;
                current.width -= overlap;
                break;
            }
        }
        for (let index = 0; index < skyline.length - 1; index++) {
            if (Math.abs(skyline[index].y - skyline[index + 1].y) <= 1e-8) {
                skyline[index].width += skyline[index + 1].width;
                skyline.splice(index + 1, 1);
                index--;
            }
        }
        placements.push({
            pieceId: item.piece.id,
            pieceName: item.piece.name,
            copyIndex: item.copyIndex,
            allowCompactionSlicing: item.piece.allowCompactionSlicing,
            x: best.x,
            y: best.y,
            width: best.rotation === 0 ? item.width : item.height,
            height: best.rotation === 0 ? item.height : item.width,
            rotation: best.rotation,
            boundsMinX: item.minX,
            boundsMinY: item.minY,
            packedWidth: best.width,
            packedHeight: best.height
        });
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
    options: PrintedOutputOptions,
    textFontSizeMm = 4
): PatternPrintLayout {
    const page = options.pageSize === 'custom'
        ? { widthMm: options.customPageWidthMm, heightMm: options.customPageHeightMm }
        : PRINTED_PAGE_SIZES[options.pageSize];
    if (!page) throw new Error('Choose a valid printed page size.');
    if (!Number.isFinite(page.widthMm) || page.widthMm <= 0 ||
        !Number.isFinite(page.heightMm) || page.heightMm <= 0) {
        throw new Error('Page width and height must be finite, positive measurements.');
    }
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
            ...validatePatternPieceBoundary(
                piece.boundarySegments,
                1,
                options.allowLargePatternPieceGaps,
                !piece.mirrorCopy
            ).errors,
            ...piece.features.flatMap(feature =>
                validatePatternPieceFeaturePath(feature.pathItems, 1, options.allowLargePatternPieceGaps).errors
            )
        ];
        const seamAllowance = piece.getSeamAllowanceResult();
        if (seamAllowance.error) errors.push(seamAllowance.error);
        const bounds = piece.getBoundingBox(textFontSizeMm);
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
            algorithm: options.layoutAlgorithm,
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
    const variants = options.layoutAlgorithm === 'multi-start-maxrects'
        ? MAX_RECTS_STARTS
        : [MAX_RECTS_STARTS[0]];

    for (let columns = 1; columns <= maxColumns; columns++) {
        for (let rows = 1; rows <= maxRows; rows++) {
            const canvasWidth = printableWidthMm + (columns - 1) * tileStepXmm + options.packingGapMm;
            const canvasHeight = printableHeightMm + (rows - 1) * tileStepYmm + options.packingGapMm;
            const attempts = options.layoutAlgorithm === 'skyline'
                ? [packSkyline(items, canvasWidth, canvasHeight, options.packingGapMm, options.tilingOrder)]
                : variants.map(variant => packMaxRects(
                    items,
                    canvasWidth,
                    canvasHeight,
                    options.packingGapMm,
                    options.tilingOrder,
                    variant
                ));
            for (const placements of attempts) {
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
    }

    if (!best) throw new Error('Could not pack the selected pieces within 48 tiles per direction.');
    return {
        algorithm: options.layoutAlgorithm,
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
