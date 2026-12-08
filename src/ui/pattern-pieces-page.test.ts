import { describe, expect, it, vi } from 'vitest';
import { Point2D } from '../model/geometry';
import { DesignStyle, LineStyleDescriptor, PatternPieceElement, DrawnDesignElement } from '../model/model';
import { DesignNote2D, Line2D, Polyline2D, ReferencePoint2D, ShapeGroup2D, Text2D } from '../model/shapes';
import { ToolArcWaveBetweenPoints, ToolLineSegment } from '../model/tools';
import { PatternPiecesPage } from './pattern-pieces-page';

describe('pattern piece internal-line picker', () => {
    it('does not offer design-note output as piece geometry', () => {
        const point = new DrawnDesignElement({
            id: 'point',
            outputShape: new ReferencePoint2D(new Point2D(0, 0), 'point')
        });
        point.setReferencePoint(new Point2D(0, 0));
        const note = new DrawnDesignElement({
            id: 'note',
            outputShape: new DesignNote2D(new Map([
                ['Leader', new Line2D(new Point2D(0, 0), new Point2D(10, 0))]
            ]))
        });
        note.setReferencePoint(new Point2D(0, 0));
        const page = new PatternPiecesPage({
            patternEngine: {
                currentDesignBoard: undefined,
                    currentDesignFile: { designElements: [point, note], getStyles: () => [] }
            }
        } as never);

        expect((page as any).getEligibleGeometry()).toEqual([point]);
    });

    it('picks the same point multiple times and removes only the chosen occurrence', () => {
        const points = [
            new DrawnDesignElement({ id: 'a', outputShape: new ReferencePoint2D(new Point2D(0, 0), 'a') }),
            new DrawnDesignElement({ id: 'b', outputShape: new ReferencePoint2D(new Point2D(10, 0), 'b') }),
            new DrawnDesignElement({ id: 'c', outputShape: new ReferencePoint2D(new Point2D(10, 10), 'c') })
        ];
        points.forEach(point => point.setReferencePoint((point.outputShape as ReferencePoint2D).point));
        const piece = new PatternPieceElement({ id: 'piece-1' });
        const selections: Array<(selection: DrawnDesignElement) => void> = [];
        const patternEngine = {
            currentDesignBoard: undefined,
            currentDesignFile: {
                designElements: [piece, ...points],
                printedOutputOptions: { allowLargePatternPieceGaps: true },
                getStyles: () => []
            },
            beginDesignAreaSelection: vi.fn((_mode, onSelect) => selections.push(onSelect)),
            cancelDesignAreaSelection: vi.fn()
        };
        const page = new PatternPiecesPage({ patternEngine } as never);
        page.state = { ...page.state, selectedPieceId: piece.id };
        page.setState = ((update: any) => {
            page.state = { ...page.state, ...(typeof update === 'function' ? update(page.state, page.props) : update) };
        }) as typeof page.setState;

        (page as any).beginFeaturePointPick('Black');
        [points[0], points[1], points[2], points[0], points[1]].forEach((point, index) => selections[index](point));
        (page as any).finishFeaturePointPick();
        expect(piece.features[0].pathItems.map(item => item.elementId)).toEqual(['a', 'b', 'c', 'a', 'b']);
        (page as any).removeFeaturePathItem(piece.features[0].id, 3);
        expect(piece.features[0].pathItems.map(item => item.elementId)).toEqual(['a', 'b', 'c', 'b']);

        const boundaryItem = (page as any).createPathItem(points[0], []);
        expect((page as any).createPathItem(points[0], [boundaryItem])).toBeUndefined();
    });

    it('keeps seam allowance off by default and allows the zero value to skip generation', () => {
        const style = new DesignStyle({
            styleName: 'Stitching',
            styleDescriptor: new LineStyleDescriptor({ lineColor: '#123456' })
        });
        const piece = new PatternPieceElement({ id: 'piece-1' });
        const patternEngine = {
            currentDesignBoard: undefined,
            currentDesignFile: {
                designElements: [piece],
                getStyles: () => [style]
            }
        };
        const page = new PatternPiecesPage({ patternEngine } as never);
        page.state = { ...page.state, selectedPieceId: piece.id };
        page.setState = ((update: any) => {
            page.state = {
                ...page.state,
                ...(typeof update === 'function' ? update(page.state, page.props) : update)
            };
        }) as typeof page.setState;

        expect(piece.seamAllowanceEnabled).toBe(false);
        (page as any).updateSeamAllowanceEnabled(true);
        (page as any).updateSeamAllowanceMeasurement('seamAllowanceMm', '0');

        expect(piece.seamAllowanceEnabled).toBe(true);
        expect(piece.seamAllowanceStyleName).toBe('Stitching');
        expect(piece.getSeamAllowanceResult()).toEqual({ outlines: [] });
    });

    it('updates and clears the boundary line style', () => {
        const piece = new PatternPieceElement({ id: 'piece-1' });
        const style = new DesignStyle({ styleName: 'Outline', styleDescriptor: new LineStyleDescriptor() });
        const page = new PatternPiecesPage({
            patternEngine: {
                currentDesignFile: {
                    designElements: [piece],
                    printedOutputOptions: { allowLargePatternPieceGaps: true },
                    getStyles: () => [style]
                }
            }
        } as never);
        page.state = { ...page.state, selectedPieceId: piece.id };
        page.setState = ((update: any) => {
            page.state = { ...page.state, ...(typeof update === 'function' ? update(page.state, page.props) : update) };
        }) as typeof page.setState;
        const nodes = (node: any): any[] => {
            if (Array.isArray(node)) return node.flatMap(nodes);
            if (!node || typeof node !== 'object') return [];
            return [node, ...nodes(node.props?.children)];
        };
        const select = nodes(page.render()).find(node => node.props?.['aria-label'] === 'Boundary line style');
        expect(nodes(select).filter(node => node.type === 'option').map(node => node.props.value)).toEqual(['', 'Outline']);
        expect(piece.boundaryStyleName).toBe('');
        select.props.onChange({ currentTarget: { value: 'Outline' } });
        expect(piece.boundaryStyleName).toBe('Outline');
        page['updateBoundaryStyle']('');
        expect(piece.boundaryStyleName).toBe('');
    });

    it('selects line segments as reversible boundary and internal paths', () => {
        const start = new DrawnDesignElement({ id: 'line-start' });
        start.setReferencePoint(new Point2D(0, 0));
        const end = new DrawnDesignElement({ id: 'line-end' });
        end.setReferencePoint(new Point2D(10, 0));
        const line = new DrawnDesignElement({ id: 'line' });
        new ToolLineSegment('TLSEG').execute(line, { Start: start, End: end });
        const piece = new PatternPieceElement({ id: 'piece-1' });
        const patternEngine = {
            currentDesignBoard: undefined,
            currentDesignFile: {
                designElements: [piece, line],
                getStyles: () => []
            }
        };
        const page = new PatternPiecesPage({ patternEngine } as never);
        page.state = { ...page.state, selectedPieceId: piece.id };
        page.setState = ((update: any) => {
            page.state = {
                ...page.state,
                ...(typeof update === 'function' ? update(page.state, page.props) : update)
            };
        }) as typeof page.setState;

        expect((page as any).getEligibleGeometry()).toContain(line);
        expect((page as any).getEligibleFeatureElements()).toContain(line);
        const boundaryItem = (page as any).createPathItem(line, []);
        const featureItem = (page as any).createFeaturePathItem(line, []);
        expect(line.outputShape).toBeInstanceOf(Polyline2D);
        expect(boundaryItem).toMatchObject({ kind: 'polyline', direction: 'forward' });
        expect(featureItem).toMatchObject({ kind: 'polyline', direction: 'forward' });

        piece.setBoundarySegments([boundaryItem]);
        (page as any).reverseBoundarySegment(0);
        piece.features = [{ id: 'internal-line', pathItems: [featureItem] }];
        (page as any).reverseFeaturePathItem('internal-line', 0);

        expect(piece.boundarySegments[0].direction).toBe('reverse');
        expect(piece.features[0].pathItems[0].direction).toBe('reverse');
    });

    it('adds arc-wave output as a reversible polyline path in boundaries and internal lines', () => {
        const wave = new DrawnDesignElement({ id: 'wave' });
        new ToolArcWaveBetweenPoints('TAWP').execute(wave, {
            Start: new ReferencePoint2D(new Point2D(0, 0), 'A'),
            End: new ReferencePoint2D(new Point2D(10, 0), 'B'),
            LineCrossingRatio: 0.5,
            CrossingAngle: 45
        });
        const piece = new PatternPieceElement({ id: 'piece-1' });
        const patternEngine = {
            currentDesignBoard: undefined,
            currentDesignFile: {
                designElements: [piece, wave],
                getStyles: () => []
            }
        };
        const page = new PatternPiecesPage({ patternEngine } as never);
        page.state = { ...page.state, selectedPieceId: piece.id };
        page.setState = ((update: any) => {
            page.state = {
                ...page.state,
                ...(typeof update === 'function' ? update(page.state, page.props) : update)
            };
        }) as typeof page.setState;

        const boundaryItem = (page as any).createPathItem(wave, []);
        const featureItem = (page as any).createFeaturePathItem(wave, []);
        expect(boundaryItem).toMatchObject({ kind: 'polyline', direction: 'forward' });
        expect(featureItem).toMatchObject({ kind: 'polyline', direction: 'forward' });

        piece.setBoundarySegments([boundaryItem]);
        (page as any).reverseBoundarySegment(0);
        piece.features = [{ id: 'internal-wave', pathItems: [featureItem] }];
        (page as any).reverseFeaturePathItem('internal-wave', 0);

        expect(piece.boundarySegments[0].direction).toBe('reverse');
        expect(piece.features[0].pathItems[0].direction).toBe('reverse');
    });

    it.each([
        ['text', new Text2D(new Point2D(4, 5), 'Front')],
        ['marker', new ShapeGroup2D(new Map([
            ['Horizontal', new Line2D(new Point2D(6, 8), new Point2D(10, 8))],
            ['Vertical', new Line2D(new Point2D(8, 6), new Point2D(8, 10))],
            ['Label', new Text2D(new Point2D(10, 5), 'A')]
        ]))]
    ] as const)('adds one standalone %s item as an internal line', (kind, shape) => {
        const element = new DrawnDesignElement({ id: `item-${kind}`, outputShape: shape });
        element.setReferencePoint(new Point2D(8, 8));
        const piece = new PatternPieceElement({ id: 'piece-1' });
        const selections: Array<(selection: DrawnDesignElement | ReferencePoint2D) => void> = [];
        const patternEngine = {
            currentDesignBoard: undefined,
            currentDesignFile: {
                designElements: [piece, element],
                printedOutputOptions: { allowLargePatternPieceGaps: true },
                getStyles: () => []
            },
            beginDesignAreaSelection: vi.fn((_mode, onSelect) => selections.push(onSelect)),
            cancelDesignAreaSelection: vi.fn()
        };
        const page = new PatternPiecesPage({ patternEngine } as never);
        page.state = { ...page.state, selectedPieceId: piece.id };
        page.setState = ((update: any) => {
            page.state = {
                ...page.state,
                ...(typeof update === 'function' ? update(page.state, page.props) : update)
            };
        }) as typeof page.setState;

        (page as any).beginFeaturePointPick('Black');
        selections[0](element);
        (page as any).finishFeaturePointPick();

        expect(piece.features).toHaveLength(1);
        expect(piece.features[0].pathItems).toHaveLength(1);
        expect(piece.features[0].pathItems[0].kind).toBe(kind);
    });
});
