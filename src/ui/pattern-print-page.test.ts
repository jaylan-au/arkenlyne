import { describe, expect, it } from 'vitest';
import { Point2D } from '../model/geometry';
import { DrawnDesignElement, PatternPieceElement, PrintedOutputOptions } from '../model/model';
import { ReferencePoint2D } from '../model/shapes';
import { PatternPrintPage } from './pattern-print-page';

describe('print compact option', () => {
    it('defaults off, generates the selected mode, and clears stale layouts when changed', () => {
        const point = (id: string, x: number, y: number) => {
            const position = new Point2D(x, y);
            const element = new DrawnDesignElement({ id, outputShape: new ReferencePoint2D(position, id) });
            element.setReferencePoint(position);
            return { elementId: id, kind: 'point' as const, direction: 'forward' as const, element };
        };
        const piece = new PatternPieceElement({
            id: 'long',
            allowCompactionSlicing: true,
            boundarySegments: [point('a', 0, 0), point('b', 40, 0), point('c', 40, 700), point('d', 0, 700)]
        });
        const page = new PatternPrintPage({
            patternEngine: {
                currentDesignFile: {
                    designName: 'Sample & design',
                    designElements: [piece],
                    printedOutputOptions: new PrintedOutputOptions(),
                    textElementFontFormat: { sizeMm: 4, type: 'sans-serif', color: '#000000' },
                    getStyles: () => []
                }
            }
        } as never);
        page.setState = ((update: Partial<typeof page.state>) => {
            page.state = { ...page.state, ...update };
        }) as typeof page.setState;

        expect(page.state.compact).toBe(false);
        page['generateLayout']();
        expect(page.state.pageSvgs).toHaveLength(3);
        expect(page.state.pageSvgs.every(svg => svg.includes('>Sample &amp; design · Sheet '))).toBe(true);
        expect(page.state.layout?.compactSheets).toBeUndefined();
        page['setCompact'](true);
        expect(page.state.layout).toBeUndefined();
        expect(page.state.pageSvgs).toEqual([]);
        page['generateLayout']();
        expect(page.state.pageSvgs).toHaveLength(1);
        expect(page.state.pageSvgs[0]).toContain('>Sample &amp; design · Sheet 1 · compact fragments</text>');
        expect(page.state.layout?.compactSheets).toHaveLength(1);
        page['setCompact'](false);
        page['generateLayout']();
        expect(page.state.pageSvgs).toHaveLength(3);
    });
});
