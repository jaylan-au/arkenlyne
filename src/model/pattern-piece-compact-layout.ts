import { PrintedOutputOptions } from './model';
import { CompactPrintFragment, PatternPrintLayout, Rect, splitFreeRectangles } from './pattern-piece-layout';

export const COMPACT_SIDE_GUTTER_MM = 8;
export const COMPACT_HEADER_MM = 6;
export const COMPACT_BOTTOM_GUTTER_MM = 4;
const MIN_FRAGMENT_BOX_WIDTH_MM = 42;
const MAX_FRAGMENTS = 5000;

export function compactFragmentBox(fragment: Pick<CompactPrintFragment, 'width' | 'height'>): { width: number; height: number } {
    return {
        width: Math.max(MIN_FRAGMENT_BOX_WIDTH_MM, fragment.width + COMPACT_SIDE_GUTTER_MM * 2),
        height: fragment.height + COMPACT_HEADER_MM + COMPACT_BOTTOM_GUTTER_MM
    };
}

export function compactPatternPrintLayout(layout: PatternPrintLayout, options: PrintedOutputOptions): PatternPrintLayout {
    if (!layout.placements.length) return layout;
    const availableWidth = layout.printableWidthMm - COMPACT_SIDE_GUTTER_MM * 2;
    const availableHeight = layout.printableHeightMm - COMPACT_HEADER_MM - COMPACT_BOTTOM_GUTTER_MM;
    if (availableWidth <= 0 || availableHeight <= 0 || layout.printableWidthMm < MIN_FRAGMENT_BOX_WIDTH_MM) return layout;

    const fragments: CompactPrintFragment[] = [];
    let joinNumber = 0;
    for (const [placementIndex, placement] of layout.placements.entries()) {
        const fitsWidth = placement.width <= availableWidth + 1e-8;
        const fitsHeight = placement.height <= availableHeight + 1e-8;
        if (!fitsWidth && !fitsHeight) return layout;
        const splitAxis = fitsWidth && fitsHeight ? undefined : fitsWidth ? 'y' : 'x';
        if (splitAxis && !placement.allowCompactionSlicing) return layout;
        const extent = splitAxis === 'x' ? placement.width : placement.height;
        const limit = splitAxis === 'x' ? availableWidth : availableHeight;
        const step = limit - options.tileOverlapMm;
        if (splitAxis && step <= 1e-8) return layout;
        const count = splitAxis ? Math.max(1, Math.ceil((extent - limit) / step - 1e-10) + 1) : 1;
        if (fragments.length + count > MAX_FRAGMENTS) return layout;
        const firstJoin = joinNumber + 1;
        joinNumber += count - 1;
        for (let index = 0; index < count; index++) {
            const start = index * step;
            fragments.push({
                placementIndex,
                index,
                count,
                sourceX: splitAxis === 'x' ? start : 0,
                sourceY: splitAxis === 'y' ? start : 0,
                width: splitAxis === 'x' ? Math.min(limit, extent - start) : placement.width,
                height: splitAxis === 'y' ? Math.min(limit, extent - start) : placement.height,
                x: 0,
                y: 0,
                splitAxis,
                previousJoin: index > 0 ? firstJoin + index - 1 : undefined,
                nextJoin: index < count - 1 ? firstJoin + index : undefined
            });
        }
    }

    const sheets: CompactPrintFragment[][] = [];
    const freeBySheet: Rect[][] = [];
    const gap = options.packingGapMm;
    fragments.sort((a, b) => {
        const boxA = compactFragmentBox(a);
        const boxB = compactFragmentBox(b);
        return boxB.width * boxB.height - boxA.width * boxA.height ||
            a.placementIndex - b.placementIndex || a.index - b.index;
    });
    for (const fragment of fragments) {
        const box = compactFragmentBox(fragment);
        const width = box.width + gap;
        const height = box.height + gap;
        let chosenSheet = -1;
        let chosenRect: Rect | undefined;
        let bestShortSide = Infinity;
        let bestLongSide = Infinity;
        for (let sheet = 0; sheet < freeBySheet.length; sheet++) {
            for (const free of freeBySheet[sheet]) {
                if (width > free.width + 1e-8 || height > free.height + 1e-8) continue;
                const shortSide = Math.min(free.width - width, free.height - height);
                const longSide = Math.max(free.width - width, free.height - height);
                if (shortSide < bestShortSide - 1e-8 ||
                    (Math.abs(shortSide - bestShortSide) <= 1e-8 && longSide < bestLongSide - 1e-8)) {
                    chosenSheet = sheet;
                    chosenRect = free;
                    bestShortSide = shortSide;
                    bestLongSide = longSide;
                }
            }
        }
        if (!chosenRect) {
            chosenSheet = sheets.length;
            chosenRect = { x: 0, y: 0, width: layout.printableWidthMm + gap, height: layout.printableHeightMm + gap };
            if (width > chosenRect.width + 1e-8 || height > chosenRect.height + 1e-8) return layout;
            sheets.push([]);
            freeBySheet.push([chosenRect]);
        }
        fragment.x = chosenRect.x;
        fragment.y = chosenRect.y;
        sheets[chosenSheet].push(fragment);
        freeBySheet[chosenSheet] = splitFreeRectangles(freeBySheet[chosenSheet], {
            x: fragment.x, y: fragment.y, width, height
        });
        if (sheets.length >= layout.tileColumns * layout.tileRows) return layout;
    }
    return { ...layout, compactSheets: sheets };
}
