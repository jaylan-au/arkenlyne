import { describe, expect, it, vi } from 'vitest';
import { GeometryUtils, Point2D } from './geometry';
import {
    DesignStyle,
    DrawnDesignElement,
    LineStyleDescriptor,
    PatternPieceElement,
    PrintedOutputOptions,
    PatternPiecePathItem
} from './model';
import { Arc2D, ReferencePoint2D, StitchingMarksPath2D, Text2D } from './shapes';
import { buildPatternPiecePrintLayout, CompactPrintFragment } from './pattern-piece-layout';
import { exportPatternPrintLayoutSvg, exportPatternPrintPageSvgs } from './pattern-piece-tile-export';
import {
    COMPACT_HEADER_MM,
    COMPACT_SIDE_GUTTER_MM,
    compactFragmentBox,
    compactPatternPrintLayout
} from './pattern-piece-compact-layout';

function pointItem(id: string, x: number, y: number): PatternPiecePathItem {
    const element = { id, outputShape: new ReferencePoint2D(new Point2D(x, y), id), getReferencePoint: () => new Point2D(x, y) } as any;
    return { elementId: id, kind: 'point', direction: 'forward', element };
}

function rectanglePiece(id: string, width: number, height: number, quantity = 1): PatternPieceElement {
    return new PatternPieceElement({
        id,
        name: id,
        quantity,
        boundarySegments: [
            pointItem(`${id}-a`, 0, 0),
            pointItem(`${id}-b`, width, 0),
            pointItem(`${id}-c`, width, height),
            pointItem(`${id}-d`, 0, height)
        ]
    });
}

function textItem(id: string, text: string, x: number, y: number): PatternPiecePathItem {
    const element = { id, outputShape: new Text2D(new Point2D(x, y), text) } as any;
    return { elementId: id, kind: 'text', direction: 'forward', element };
}

function sourceJsonPieceFixture(): PatternPieceElement[] {
    const pointA = new Point2D(0, 0);
    const pointB = new Point2D(150, 0);
    const pointC = GeometryUtils.pointAtAngleDAndDistance(pointB, 45, 150);
    const pointD = GeometryUtils.pointAtAngleDAndDistance(pointC, 135, 150);
    const arcA = Arc2D.fromArcTypeR2D(GeometryUtils.arcBetweenPointsWithHeight(pointA, pointD, 20));
    const arcB = Arc2D.fromArcTypeR2D(GeometryUtils.arcBetweenPointsWithHeight(pointD, pointA, 20));
    const itemA = pointItem('A-1', pointA.x, pointA.y);
    const itemB = pointItem('A-2', pointB.x, pointB.y);
    const itemC = pointItem('A-3', pointC.x, pointC.y);
    const itemD = pointItem('A-4', pointD.x, pointD.y);
    const arcItem = (id: string, arc: Arc2D): PatternPiecePathItem => {
        const element = { id, outputShape: arc } as any;
        return { elementId: id, kind: 'arc', direction: 'forward', element };
    };
    return [
        new PatternPieceElement({
            id: 'A-7', name: 'Test piece 2', quantity: 2,
            boundarySegments: [itemA, itemB, itemC, itemD, arcItem('A-6', arcB)],
            features: [{ id: 'feature-1', role: 'fold', pathItems: [itemA, itemC] }]
        }),
        new PatternPieceElement({ id: 'A-8', name: 'Piece 2', quantity: 1, boundarySegments: [itemB, itemC, itemD] })
    ];
}

describe('Pattern piece print layout', () => {
    it('prints each named piece with its name centered inside the boundary', () => {
        const piece = rectanglePiece('sleeve', 20, 10);
        piece.name = 'Sleeve';
        const options = new PrintedOutputOptions();
        const layout = buildPatternPiecePrintLayout([piece], options);

        expect(exportPatternPrintLayoutSvg([piece], layout))
            .toContain('<text data-role="piece-name-label" x="10" y="5.75"');
        expect(exportPatternPrintPageSvgs([piece], layout, options)[0])
            .toContain('<text data-role="piece-name-label" x="10" y="5.75"');

        const noNamesOptions = new PrintedOutputOptions({ printPieceNames: false });
        expect(exportPatternPrintLayoutSvg([piece], layout, [], undefined, false))
            .not.toContain('data-role="piece-name-label"');
        expect(exportPatternPrintPageSvgs([piece], layout, noNamesOptions)[0])
            .not.toContain('data-role="piece-name-label"');
    });

    it.each([0, 10, 25])('compacts long pieces with %i mm overlap and matching joins', overlap => {
        const piece = rectanglePiece('long', 40, 700);
        piece.allowCompactionSlicing = true;
        const options = new PrintedOutputOptions({ tileOverlapMm: overlap });
        const original = buildPatternPiecePrintLayout([piece], options);
        const compact = compactPatternPrintLayout(original, options);
        const fragments = compact.compactSheets?.flat().sort((a, b) => a.index - b.index);

        expect(fragments).toBeDefined();
        expect(compact.compactSheets!.length).toBeLessThan(original.tileColumns * original.tileRows);
        expect(fragments!.length).toBeGreaterThan(1);
        const axis = fragments![0].splitAxis!;
        const start = (fragment: CompactPrintFragment) =>
            axis === 'x' ? fragment.sourceX : fragment.sourceY;
        const length = (fragment: CompactPrintFragment) =>
            axis === 'x' ? fragment.width : fragment.height;
        expect(start(fragments![0])).toBe(0);
        for (let index = 1; index < fragments!.length; index++) {
            const previous = fragments![index - 1];
            const current = fragments![index];
            expect(start(previous) + length(previous) - start(current)).toBeCloseTo(overlap);
            expect(previous.nextJoin).toBe(current.previousJoin);
        }
        expect(start(fragments![fragments!.length - 1]) + length(fragments![fragments!.length - 1]))
            .toBeCloseTo(axis === 'x' ? original.placements[0].width : original.placements[0].height);
        for (const sheet of compact.compactSheets!) {
            for (const [index, fragment] of sheet.entries()) {
                const box = compactFragmentBox(fragment);
                expect(fragment.x + box.width).toBeLessThanOrEqual(compact.printableWidthMm + 1e-8);
                expect(fragment.y + box.height).toBeLessThanOrEqual(compact.printableHeightMm + 1e-8);
                for (const other of sheet.slice(index + 1)) {
                    const otherBox = compactFragmentBox(other);
                    expect(fragment.x + box.width + options.packingGapMm <= other.x + 1e-8 ||
                        other.x + otherBox.width + options.packingGapMm <= fragment.x + 1e-8 ||
                        fragment.y + box.height + options.packingGapMm <= other.y + 1e-8 ||
                        other.y + otherBox.height + options.packingGapMm <= fragment.y + 1e-8).toBe(true);
                }
            }
        }
        const pages = exportPatternPrintPageSvgs([piece], compact, options);
        expect(pages).toHaveLength(compact.compactSheets!.length);
        const combined = pages.join('');
        expect(combined.match(/data-role="compact-fragment"/g)).toHaveLength(fragments!.length);
        for (let join = 1; join < fragments!.length; join++) {
            expect(combined.match(new RegExp(`data-join="${join}"`, 'g'))).toHaveLength(2);
            expect(combined.match(new RegExp(`>J${join}</text>`, 'g'))).toHaveLength(2);
        }
        expect(exportPatternPrintLayoutSvg([piece], compact)).toBe(exportPatternPrintLayoutSvg([piece], original));
    });

    it('keeps copies distinct and falls back when compact sheets cannot save paper', () => {
        const options = new PrintedOutputOptions();
        const pieces = [rectanglePiece('long-copies', 40, 700, 2)];
        pieces[0].allowCompactionSlicing = true;
        const original = buildPatternPiecePrintLayout(pieces, options);
        const compact = compactPatternPrintLayout(original, options);
        expect(compact.compactSheets).toBeDefined();
        const fragments = compact.compactSheets!.flat();
        expect(new Set(fragments.map(fragment => fragment.placementIndex))).toEqual(new Set([0, 1]));
        const joinSets = [0, 1].map(placementIndex => new Set(fragments
            .filter(fragment => fragment.placementIndex === placementIndex)
            .flatMap(fragment => [fragment.previousJoin, fragment.nextJoin])
            .filter(join => join !== undefined)));
        expect([...joinSets[0]].every(join => !joinSets[1].has(join))).toBe(true);

        const small = buildPatternPiecePrintLayout([rectanglePiece('small', 30, 30)], options);
        expect(compactPatternPrintLayout(small, options)).toBe(small);
        const wide = buildPatternPiecePrintLayout([rectanglePiece('wide', 500, 500)], options);
        expect(compactPatternPrintLayout(wide, options)).toBe(wide);
    });

    it('clips rotated pieces and their features correctly when splitting across the horizontal axis', () => {
        const piece = rectanglePiece('horizontal', 40, 1000);
        piece.allowCompactionSlicing = true;
        piece.features = [{ id: 'label', pathItems: [textItem('label', 'Test', 10, 500)] }];
        const textShape = piece.features[0].pathItems[0].element!.outputShape as Text2D;
        vi.spyOn(textShape, 'createSvgOutput').mockReturnValue({
            node: { querySelector: () => ({ outerHTML: '<text x="10" y="500">Test</text>' }) }
        } as any);
        const options = new PrintedOutputOptions({ pageSize: 'custom', customPageWidthMm: 470, customPageHeightMm: 150 });
        const original = buildPatternPiecePrintLayout([piece], options);
        const compact = compactPatternPrintLayout(original, options);
        const fragments = compact.compactSheets?.flat().sort((a, b) => a.index - b.index);
        expect(original.placements[0].rotation).toBe(90);
        expect(fragments).toBeDefined();
        expect(fragments!.every(fragment => fragment.splitAxis === 'x')).toBe(true);
        const svg = exportPatternPrintPageSvgs([piece], compact, options).join('');
        expect(svg).toContain('rotate(90)');
        expect(svg).toContain('data-role="compact-fragment"');
        expect(svg).toContain('clip-path="url(#fragment-');
        expect(svg).toContain('Test');
        const format = (value: number) => Number(value.toFixed(4)).toString();
        const placement = original.placements[0];
        for (const fragment of fragments!) {
            const x = options.margins.left + fragment.x + COMPACT_SIDE_GUTTER_MM;
            const y = options.margins.top + fragment.y + COMPACT_HEADER_MM;
            expect(svg).toContain(
                `translate(${format(x - placement.x - fragment.sourceX)} ${format(y - placement.y - fragment.sourceY)}) ` +
                `translate(${format(placement.x + placement.width)} ${format(placement.y)}) rotate(90)`
            );
        }
        for (let index = 1; index < fragments!.length; index++) {
            expect(fragments![index - 1].sourceX + fragments![index - 1].width - fragments![index].sourceX)
                .toBeCloseTo(options.tileOverlapMm);
        }
    });

    it.each([
        { axis: 'y', overlap: 0 },
        { axis: 'y', overlap: 10 },
        { axis: 'x', overlap: 0 },
        { axis: 'x', overlap: 10 }
    ] as const)('aligns $axis-split join labels at the boundary with $overlap mm overlap', ({ axis, overlap }) => {
        const piece = rectanglePiece('long', 40, axis === 'x' ? 1000 : 700);
        piece.allowCompactionSlicing = true;
        const options = new PrintedOutputOptions(axis === 'x'
            ? { pageSize: 'custom', customPageWidthMm: 470, customPageHeightMm: 150, tileOverlapMm: overlap }
            : { tileOverlapMm: overlap });
        const layout = compactPatternPrintLayout(buildPatternPiecePrintLayout([piece], options), options);
        const fragments = layout.compactSheets!.flat();
        const svg = exportPatternPrintPageSvgs([piece], layout, options).join('');
        const format = (value: number) => Number(value.toFixed(4)).toString();
        expect(fragments.length).toBeGreaterThan(1);
        for (const fragment of fragments) {
            expect(fragment.splitAxis).toBe(axis);
            const x = options.margins.left + fragment.x + COMPACT_SIDE_GUTTER_MM;
            const y = options.margins.top + fragment.y + COMPACT_HEADER_MM;
            for (const previous of [true, false]) {
                const join = previous ? fragment.previousJoin : fragment.nextJoin;
                if (join === undefined) continue;
                const offset = previous ? overlap / 2 : (axis === 'x' ? fragment.width : fragment.height) - overlap / 2;
                if (axis === 'x') {
                    const labelX = x + offset + (previous ? 0.5 : -0.5);
                    expect(svg).toContain(`<text data-role="join-label" x="${format(labelX)}" y="${format(y)}" text-anchor="${previous ? 'start' : 'end'}" fill="#172321" stroke="none" font-size="2">J${join}</text>`);
                } else {
                    const labelX = x;
                    const labelY = y + offset + (previous ? 0.5 : -0.5);
                    expect(svg).toContain(`<text data-role="join-label" x="${format(labelX)}" y="${format(labelY)}" transform="rotate(-90 ${format(labelX)} ${format(labelY)})" text-anchor="${previous ? 'end' : 'start'}" fill="#172321" stroke="none" font-size="2">J${join}</text>`);
                }
            }
        }
    });

    it.each(['maxrects', 'multi-start-maxrects', 'skyline'] as const)('slices only opted-in pieces with %s packing', algorithm => {
        const options = new PrintedOutputOptions({ layoutAlgorithm: algorithm });
        const long = rectanglePiece('Long & narrow', 40, 700);
        const small = rectanglePiece('Small', 30, 30);
        const original = buildPatternPiecePrintLayout([long, small], options);
        expect(compactPatternPrintLayout(original, options)).toBe(original);

        long.allowCompactionSlicing = true;
        const allowed = buildPatternPiecePrintLayout([long, small], options);
        const compact = compactPatternPrintLayout(allowed, options);
        const fragments = compact.compactSheets!.flat();
        const longIndex = allowed.placements.findIndex(placement => placement.pieceId === long.id);
        const smallIndex = allowed.placements.findIndex(placement => placement.pieceId === small.id);
        expect(fragments.filter(fragment => fragment.placementIndex === longIndex).length).toBeGreaterThan(1);
        expect(fragments.filter(fragment => fragment.placementIndex === smallIndex)).toHaveLength(1);
        expect(fragments.find(fragment => fragment.placementIndex === smallIndex)?.count).toBe(1);
        const otherLong = rectanglePiece('Not opted in', 40, 700);
        const mixed = buildPatternPiecePrintLayout([long, otherLong], options);
        expect(compactPatternPrintLayout(mixed, options)).toBe(mixed);
    });

    it('labels compact fragments along the longest placed bounding-box edge', () => {
        const piece = rectanglePiece('Front & back', 40, 700);
        piece.allowCompactionSlicing = true;
        const options = new PrintedOutputOptions();
        const layout = compactPatternPrintLayout(buildPatternPiecePrintLayout([piece], options), options);
        const pages = exportPatternPrintPageSvgs([piece], layout, options).join('');
        const labels = [...pages.matchAll(/<text data-role="fragment-label"[^>]*>[^<]*<\/text>/g)].map(match => match[0]);
        expect(labels).toHaveLength(layout.compactSheets!.flat().length);
        expect(labels.every(label => label.includes('Front &amp; back (copy 1)'))).toBe(true);
        expect(labels.every(label => label.includes('rotate(-90'))).toBe(true);
        const first = layout.compactSheets![0][0];
        const format = (value: number) => Number(value.toFixed(4)).toString();
        const labelX = options.margins.left + first.x + COMPACT_SIDE_GUTTER_MM - 2;
        const labelY = options.margins.top + first.y + COMPACT_HEADER_MM + first.height / 2;
        expect(labels[0]).toContain(`x="${format(labelX)}" y="${format(labelY)}" transform="rotate(-90 ${format(labelX)} ${format(labelY)})"`);

        const horizontal = rectanglePiece('Horizontal', 40, 1000);
        horizontal.allowCompactionSlicing = true;
        const wideOptions = new PrintedOutputOptions({ pageSize: 'custom', customPageWidthMm: 470, customPageHeightMm: 150 });
        const wideLayout = compactPatternPrintLayout(buildPatternPiecePrintLayout([horizontal], wideOptions), wideOptions);
        const widePages = exportPatternPrintPageSvgs([horizontal], wideLayout, wideOptions).join('');
        const wideLabels = [...widePages.matchAll(/<text data-role="fragment-label"[^>]*>[^<]*<\/text>/g)].map(match => match[0]);
        expect(wideLabels.length).toBeGreaterThan(1);
        expect(wideLabels.every(label => label.includes('Horizontal (copy 1)') && !label.includes('rotate('))).toBe(true);
        const firstWide = wideLayout.compactSheets![0][0];
        const wideX = wideOptions.margins.left + firstWide.x + COMPACT_SIDE_GUTTER_MM + firstWide.width / 2;
        const wideY = wideOptions.margins.top + firstWide.y + COMPACT_HEADER_MM - 2;
        expect(wideLabels[0]).toContain(`x="${format(wideX)}" y="${format(wideY)}"`);
    });

    it('packs and exports a mirrored half-outline as one closed piece', () => {
        const piece = new PatternPieceElement({
            id: 'mirrored',
            name: 'Mirrored',
            mirrorCopy: true,
            boundarySegments: [
                pointItem('start', 0, 0),
                pointItem('side', -10, 10),
                pointItem('end', 0, 20)
            ]
        });
        const options = new PrintedOutputOptions();
        const layout = buildPatternPiecePrintLayout([piece], options);

        expect(layout.invalidPieces).toEqual([]);
        expect(piece.getBoundingBox()).toMatchObject({
            min: new Point2D(-10, 0),
            max: new Point2D(10, 20)
        });
        expect(exportPatternPrintLayoutSvg([piece], layout))
            .toContain('M 0 0 L -10 10 L 0 20 L 10 10 L 0 0 Z');
    });

    it('uses the original stitching circles in full and tiled print output', () => {
        const piece = rectanglePiece('stitched', 20, 20);
        const shape = new StitchingMarksPath2D([new Point2D(3, 5), new Point2D(8, 5)], 1.25);
        const element = new DrawnDesignElement({ id: 'stitches', outputShape: shape });
        piece.features = [{
            id: 'stitches',
            pathItems: [{ elementId: element.id, kind: 'polyline', direction: 'reverse', element }]
        }];
        const options = new PrintedOutputOptions();
        const layout = buildPatternPiecePrintLayout([piece], options);
        const expected = `d="${shape.reversed().pathString}"`;
        expect(exportPatternPrintLayoutSvg([piece], layout)).toContain(expected);
        expect(exportPatternPrintPageSvgs([piece], layout, options)[0]).toContain(expected);
    });

    it('includes an enabled seam allowance in packed piece bounds', () => {
        const style = new DesignStyle({
            styleName: 'Allowance',
            styleDescriptor: new LineStyleDescriptor({ lineColor: '#123456', lineWidth: 0.5 })
        });
        const piece = rectanglePiece('allowance', 20, 30);
        piece.seamAllowanceEnabled = true;
        piece.seamAllowanceMm = 4;
        piece.seamAllowanceStyleName = style.styleName;

        const bounds = piece.getBoundingBox()!;
        const layout = buildPatternPiecePrintLayout([piece], new PrintedOutputOptions());
        const placement = layout.placements[0];
        const printSvg = exportPatternPrintLayoutSvg([piece], layout, [style]);

        expect(layout.invalidPieces).toEqual([]);
        expect(bounds.min.x).toBeCloseTo(-4);
        expect(bounds.min.y).toBeCloseTo(-4);
        expect(bounds.max.x).toBeCloseTo(24);
        expect(bounds.max.y).toBeCloseTo(34);
        expect(placement.boundsMinX).toBeCloseTo(-4);
        expect(placement.boundsMinY).toBeCloseTo(-4);
        expect([placement.width, placement.height].sort((a, b) => a - b).map(Math.round)).toEqual([28, 38]);
        expect(printSvg).toContain('data-role="seamline"');
        expect(printSvg).toContain('stroke="#123456"');
    });

    it('uses the boundary style in packed and tiled output', () => {
        const piece = rectanglePiece('styled', 40, 700);
        piece.allowCompactionSlicing = true;
        piece.boundaryStyleName = 'Outline';
        const style = new DesignStyle({
            styleName: 'Outline',
            styleDescriptor: new LineStyleDescriptor({ lineColor: '#345678', lineWidth: 0.6, dashStyle: '4 1' })
        });
        const options = new PrintedOutputOptions();
        const layout = buildPatternPiecePrintLayout([piece], options);
        const compact = compactPatternPrintLayout(layout, options);
        expect(compact.compactSheets).toBeDefined();
        const expected = 'data-style="Outline" stroke="#345678" stroke-width="0.6" stroke-dasharray="4 1"';
        expect(exportPatternPrintLayoutSvg([piece], layout, [style])).toContain(expected);
        for (const printLayout of [layout, compact]) {
            expect(exportPatternPrintPageSvgs([piece], printLayout, options, [style]).every(svg => svg.includes(expected))).toBe(true);
        }
        expect(() => exportPatternPrintPageSvgs([piece], layout, options)).toThrow('Boundary line style "Outline" is unavailable');
    });

    it('keeps the supplied shared-chain pieces apart in packed print placement', () => {
        const pieces = sourceJsonPieceFixture();
        const firstBounds = pieces[0].getBoundingBox()!;
        expect(firstBounds.min.x).toBeCloseTo(0);
        expect(firstBounds.min.y).toBeCloseTo(0);
        expect(pieces[1].getBoundingBox()).toBeDefined();

        const layout = buildPatternPiecePrintLayout(pieces, new PrintedOutputOptions());
        expect(layout.invalidPieces).toEqual([]);
        expect(layout.placements).toHaveLength(3);
        for (let first = 0; first < layout.placements.length; first++) {
            for (let second = first + 1; second < layout.placements.length; second++) {
                const left = layout.placements[first];
                const right = layout.placements[second];
                const overlaps = left.x < right.x + right.width - 1e-8 &&
                    left.x + left.width - 1e-8 > right.x &&
                    left.y < right.y + right.height - 1e-8 &&
                    left.y + left.height - 1e-8 > right.y;
                expect(overlaps, JSON.stringify({ left, right, layout })).toBe(false);
            }
        }

        const options = new PrintedOutputOptions();
        const pages = exportPatternPrintPageSvgs(pieces, layout, options);
        const format = (value: number) => Number(value.toFixed(4)).toString();
        for (const placement of layout.placements.filter(item => item.rotation === 90)) {
            const expectedTransform = `translate(${format(options.margins.left + placement.x + placement.width)} ${format(options.margins.top + placement.y)}) rotate(90) translate(${format(-placement.boundsMinX)} ${format(-placement.boundsMinY)})`;
            expect(pages[0]).toContain(expectedTransform);
        }
    });

    it('packs copies into a compact two-dimensional layout instead of one strip', () => {
        const pieces = Array.from({ length: 6 }, (_, index) => rectanglePiece(`piece-${index}`, 80, 50));
        const layout = buildPatternPiecePrintLayout(pieces, new PrintedOutputOptions());

        expect(layout.invalidPieces).toEqual([]);
        expect(layout.tileColumns * layout.tileRows).toBe(1);
        expect(new Set(layout.placements.map(placement => placement.x)).size).toBeGreaterThan(1);
        expect(new Set(layout.placements.map(placement => placement.y)).size).toBeGreaterThan(1);
        for (let first = 0; first < layout.placements.length; first++) {
            for (let second = first + 1; second < layout.placements.length; second++) {
                const left = layout.placements[first];
                const right = layout.placements[second];
                const overlapX = left.x < right.x + right.width && left.x + left.width > right.x;
                const overlapY = left.y < right.y + right.height && left.y + left.height > right.y;
                expect(overlapX && overlapY).toBe(false);
                const gap = 5;
                const separatedByGap = left.x + left.width + gap <= right.x + 1e-8 ||
                    right.x + right.width + gap <= left.x + 1e-8 ||
                    left.y + left.height + gap <= right.y + 1e-8 ||
                    right.y + right.height + gap <= left.y + 1e-8;
                expect(separatedByGap).toBe(true);
            }
        }
    });

    it('supports MaxRects, multi-start MaxRects, and Skyline with non-overlapping placements', () => {
        const pieces = [
            rectanglePiece('wide', 110, 45),
            rectanglePiece('tall', 42, 100),
            rectanglePiece('square', 65, 65),
            rectanglePiece('small', 35, 30)
        ];
        for (const algorithm of ['maxrects', 'multi-start-maxrects', 'skyline'] as const) {
            const layout = buildPatternPiecePrintLayout(pieces, new PrintedOutputOptions({ layoutAlgorithm: algorithm }));
            expect(layout.algorithm).toBe(algorithm);
            expect(layout.invalidPieces).toEqual([]);
            expect(layout.placements).toHaveLength(pieces.length);
            for (let first = 0; first < layout.placements.length; first++) {
                for (let second = first + 1; second < layout.placements.length; second++) {
                    const left = layout.placements[first];
                    const right = layout.placements[second];
                    const overlaps = left.x < right.x + right.width - 1e-8 &&
                        left.x + left.width - 1e-8 > right.x &&
                        left.y < right.y + right.height - 1e-8 &&
                        left.y + left.height - 1e-8 > right.y;
                    expect(overlaps, `${algorithm}: ${JSON.stringify({ left, right })}`).toBe(false);
                    const separatedByGap = left.x + left.width + 5 <= right.x + 1e-8 ||
                        right.x + right.width + 5 <= left.x + 1e-8 ||
                        left.y + left.height + 5 <= right.y + 1e-8 ||
                        right.y + right.height + 5 <= left.y + 1e-8;
                    expect(separatedByGap, `${algorithm}: packing gap`).toBe(true);
                }
            }
            const pages = exportPatternPrintPageSvgs(pieces, layout, new PrintedOutputOptions({ layoutAlgorithm: algorithm }));
            expect(pages).toHaveLength(layout.tileColumns * layout.tileRows);
        }
    });

    it('allows gapped arc boundaries when enabled and joins them in tiled output', () => {
        const arc = { id: 'gap-arc', outputShape: new Arc2D(new Point2D(10, 0), 5, 0, 90) } as any;
        const piece = new PatternPieceElement({
            id: 'gapped-piece',
            name: 'Gapped piece',
            boundarySegments: [
                pointItem('gap-start', 0, 0),
                { elementId: arc.id, kind: 'arc', direction: 'forward', element: arc },
                pointItem('gap-top', 10, 15),
                pointItem('gap-close', 0, 15)
            ]
        });
        const strictLayout = buildPatternPiecePrintLayout(
            [piece],
            new PrintedOutputOptions({ allowLargePatternPieceGaps: false })
        );
        expect(strictLayout.invalidPieces).toHaveLength(1);

        const options = new PrintedOutputOptions({ allowLargePatternPieceGaps: true });
        const layout = buildPatternPiecePrintLayout([piece], options);
        expect(layout.invalidPieces).toEqual([]);
        expect(layout.placements).toHaveLength(1);
        const pages = exportPatternPrintPageSvgs([piece], layout, options);
        expect(pages[0]).toContain('M 0 0 L 15 0 A 5 5 0 0 1 10 5 L 10 15 L 0 15 Z');
    });

    it('uses A3 dimensions and honors margins and the tiling overlap step', () => {
        const options = new PrintedOutputOptions({
            pageSize: 'A3',
            margins: { top: 12, bottom: 14, left: 8, right: 9 },
            tileOverlapMm: 15
        });
        const layout = buildPatternPiecePrintLayout([rectanglePiece('panel', 100, 80)], options);

        expect(layout.pageWidthMm).toBe(297);
        expect(layout.pageHeightMm).toBe(420);
        expect(layout.printableWidthMm).toBe(272);
        expect(layout.printableHeightMm).toBe(380);
        expect(layout.tileStepXmm).toBe(257);
        expect(layout.tileStepYmm).toBe(365);
    });

    it('uses custom page dimensions for printable area and tiling', () => {
        const options = new PrintedOutputOptions({
            pageSize: 'custom',
            customPageWidthMm: 420,
            customPageHeightMm: 594,
            margins: { top: 12, bottom: 14, left: 8, right: 9 },
            tileOverlapMm: 15
        });
        const layout = buildPatternPiecePrintLayout([rectanglePiece('panel', 100, 80)], options);

        expect(layout.pageWidthMm).toBe(420);
        expect(layout.pageHeightMm).toBe(594);
        expect(layout.printableWidthMm).toBe(395);
        expect(layout.printableHeightMm).toBe(554);
        expect(layout.tileStepXmm).toBe(380);
        expect(layout.tileStepYmm).toBe(539);
    });

    it('rejects invalid custom page dimensions', () => {
        expect(() => buildPatternPiecePrintLayout([], new PrintedOutputOptions({
            pageSize: 'custom',
            customPageWidthMm: 0
        }))).toThrow('Page width and height must be finite, positive measurements.');
    });

    it('expands quantities or emits one copy according to printPieceCopies', () => {
        const piece = rectanglePiece('panel', 40, 20, 3);
        const withCopies = buildPatternPiecePrintLayout([piece], new PrintedOutputOptions({ printPieceCopies: true }));
        const oneCopy = buildPatternPiecePrintLayout([piece], new PrintedOutputOptions({ printPieceCopies: false }));

        expect(withCopies.placements.map(item => item.copyIndex)).toEqual([1, 2, 3]);
        expect(oneCopy.placements.map(item => item.copyIndex)).toEqual([1]);

        piece.quantity = 0;
        expect(buildPatternPiecePrintLayout([piece], new PrintedOutputOptions({ printPieceCopies: false })).placements)
            .toHaveLength(1);
        expect(buildPatternPiecePrintLayout([piece], new PrintedOutputOptions({ printPieceCopies: true })).invalidPieces)
            .toHaveLength(1);
        piece.includeInPrint = false;
        expect(buildPatternPiecePrintLayout([piece], new PrintedOutputOptions({ printPieceCopies: false })).placements)
            .toHaveLength(0);
    });

    it('tries 90-degree orientation for a rectangle wider than the printable page', () => {
        const layout = buildPatternPiecePrintLayout([rectanglePiece('long-panel', 250, 100)], new PrintedOutputOptions());
        expect(layout.placements).toHaveLength(1);
        expect(layout.placements[0].rotation).toBe(90);
        expect(layout.placements[0].width).toBe(100);
        expect(layout.placements[0].height).toBe(250);
    });

    it('translates a rotated piece by its rotated width when exporting the page', () => {
        const piece = rectanglePiece('long-panel', 250, 100);
        const options = new PrintedOutputOptions();
        const layout = buildPatternPiecePrintLayout([piece], options);
        expect(layout.placements[0].rotation).toBe(90);

        const [svg] = exportPatternPrintPageSvgs([piece], layout, options);

        expect(svg).toContain('translate(110 10) rotate(90) translate(0 0)');
    });

    it('uses a pattern-piece feature style in tiled SVG output', () => {
        const piece = rectanglePiece('styled-panel', 30, 20);
        piece.features = [{
            id: 'internal-1',
            styleName: 'Dashed',
            pathItems: [pointItem('internal-a', 5, 5), pointItem('internal-b', 25, 5)]
        }];
        const style = new DesignStyle({
            styleName: 'Dashed',
            styleDescriptor: new LineStyleDescriptor({ lineColor: '#224466', lineWidth: 0.7, dashStyle: '3 2' })
        });
        const options = new PrintedOutputOptions();
        const layout = buildPatternPiecePrintLayout([piece], options);
        const [svg] = exportPatternPrintPageSvgs([piece], layout, options, [style]);

        expect(svg).toContain('data-style="Dashed"');
        expect(svg).toContain('stroke="#224466" stroke-width="0.7" stroke-dasharray="3 2"');
    });

    it('packs and renders standalone text features with the design font format', () => {
        const piece = rectanglePiece('labeled-panel', 50, 90);
        piece.features = [{ id: 'label', pathItems: [textItem('text-label', 'Test 1', 20, -10)] }];
        const textShape = piece.features[0].pathItems[0].element.outputShape as Text2D;
        vi.spyOn(textShape, 'createSvgOutput').mockReturnValue({
            node: {
                querySelector: () => ({
                    outerHTML: '<text x="20" y="4" fill="#172321" font-family="sans-serif" font-size="5">Test 1</text>'
                })
            }
        } as any);
        const options = new PrintedOutputOptions({ printPieceCopies: false });
        const textFormat = { type: 'sans-serif' as const, sizeMm: 5, color: '#172321' };
        const layout = buildPatternPiecePrintLayout([piece], options, textFormat.sizeMm);
        const pages = exportPatternPrintPageSvgs([piece], layout, options, [], textFormat);
        const packedSvg = exportPatternPrintLayoutSvg([piece], layout, [], textFormat);

        expect(Math.max(layout.placements[0].width, layout.placements[0].height)).toBe(100);
        expect(pages[0]).toContain('font-size="5"');
        expect(pages[0]).toContain('<text x="20" y="4"');
        expect(pages[0]).not.toContain('baseline=');
        expect(packedSvg).toContain('Test 1');
    });

    it('reports invalid pieces separately and rejects unusable margins or overlap', () => {
        const invalidPiece = new PatternPieceElement({ id: 'invalid', name: 'Invalid' });
        const layout = buildPatternPiecePrintLayout([invalidPiece], new PrintedOutputOptions());
        expect(layout.placements).toEqual([]);
        expect(layout.invalidPieces).toHaveLength(1);

        expect(() => buildPatternPiecePrintLayout([], new PrintedOutputOptions({
            margins: { top: 150, bottom: 150, left: 10, right: 10 }
        }))).toThrow(/no usable page area/);
        expect(() => buildPatternPiecePrintLayout([], new PrintedOutputOptions({ tileOverlapMm: 200 })))
            .toThrow(/overlap must be smaller/);
    });

    it('tiles a large piece into physical A4 SVG sheets with overlapping layout windows', () => {
        const piece = rectanglePiece('large-panel', 300, 300);
        const options = new PrintedOutputOptions({ tileOverlapMm: 10 });
        const layout = buildPatternPiecePrintLayout([piece], options);
        const pages = exportPatternPrintPageSvgs([piece], layout, options);

        expect(layout.tileColumns).toBe(2);
        expect(layout.tileRows).toBe(2);
        expect(pages).toHaveLength(4);
        expect(pages[0]).toContain('width="210mm" height="297mm"');
        expect(pages[0]).toContain('data-role="registration"');
        expect(pages[0]).toContain('data-role="tile-join"');
        expect(pages[0]).toContain('stroke-dasharray="1.5 1.5"');
        expect(pages[0]).toContain('data-role="scale-check"');
        expect(pages[0]).toContain('data-role="vertical-scale"');
        expect(pages[0]).toContain('V 62');
        expect(pages[0]).toContain('Sheet 1 · row 1, column 1');
        expect(pages[1]).toContain('data-copy-index="1"');
        expect(pages[0]).toContain('translate(10 10)');
        expect(pages[1]).toContain('translate(-162 10)');
    });

    it('prints the escaped design name beside every sheet number in tiled and compact layouts', () => {
        const piece = rectanglePiece('long', 40, 700);
        piece.allowCompactionSlicing = true;
        const options = new PrintedOutputOptions();
        const tiled = buildPatternPiecePrintLayout([piece], options);
        const compact = compactPatternPrintLayout(tiled, options);
        expect(compact.compactSheets).toBeDefined();
        for (const layout of [tiled, compact]) {
            const pages = exportPatternPrintPageSvgs([piece], layout, options, [], undefined, ' Coat & "vest" ');
            expect(pages.length).toBeGreaterThan(0);
            pages.forEach((page, index) => {
                expect(page).toMatch(new RegExp(`<text data-role="sheet-label"[^>]*text-anchor="end"[^>]*>Coat &amp; &quot;vest&quot; · Sheet ${index + 1} ·`));
            });
        }
        expect(exportPatternPrintPageSvgs([piece], tiled, options)[0]).toContain('>Sheet 1 · row 1, column 1</text>');
    });

    it('exports a multi-tile packed layout as one full-size SVG without sheet tiling', () => {
        const piece = rectanglePiece('oversized-panel', 300, 300);
        const layout = buildPatternPiecePrintLayout([piece], new PrintedOutputOptions());
        expect(layout.tileColumns * layout.tileRows).toBeGreaterThan(1);

        const svg = exportPatternPrintLayoutSvg([piece], layout);

        expect(svg.match(/<svg\b/g)).toHaveLength(1);
        expect(svg).toContain(`width="${layout.layoutWidthMm}mm" height="${layout.layoutHeightMm}mm"`);
        expect(svg).toContain('data-role="packed-layout"');
        expect(svg).toContain('data-piece-id="oversized-panel"');
        expect(svg).not.toContain('data-role="tile-join"');
        expect(svg).not.toContain('Sheet 1');
    });
});
