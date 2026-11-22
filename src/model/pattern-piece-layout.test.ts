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
import { buildPatternPiecePrintLayout } from './pattern-piece-layout';
import { exportPatternPrintLayoutSvg, exportPatternPrintPageSvgs } from './pattern-piece-tile-export';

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
