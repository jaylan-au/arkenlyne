import { describe, expect, it, vi } from 'vitest';
import { PatternEngine } from './engine';
import { createBrowserAgentApi, shouldEnableBrowserAgentApi } from './browser-agent-api';
import { DesignBoard, DesignLayer, DesignStyle, DrawnDesignElement, PatternPieceElement } from './model';
import { Point2D } from './geometry';
import { CubicBezier2D, ReferencePoint2D } from './shapes';
import { ToolArcWaveBetweenPoints } from './tools';
import { ToolPointAbsolute } from './point-tools';
import { appConfig } from '../app-config';

describe('browser agent API opt-in', () => {
    it('is enabled only by the exact agentapi=1 query value', () => {
        expect(shouldEnableBrowserAgentApi('?agentapi=1&nosplash=1')).toBe(true);
        expect(shouldEnableBrowserAgentApi('?agentapi=0')).toBe(false);
        expect(shouldEnableBrowserAgentApi('?agentapi=10')).toBe(false);
        expect(shouldEnableBrowserAgentApi('?nosplash=1')).toBe(false);
    });

    it('exposes versioned discovery results and live raw design references', () => {
        const engine = {
            currentDesignFile: {
                designName: 'Draft',
                designBoards: [],
                styles: [],
                designElements: []
            },
            getToolLibrary: () => [{
                id: 'TEST',
                name: 'Test tool',
                description: 'A test tool',
                category: 'Test',
                isPaletteVisible: true,
                getToolParameters: () => [{
                    id: 'Enabled',
                    name: 'Enabled',
                    inputType: 'BOOLEAN',
                    required: false,
                    defaultValue: false,
                    acceptsExpression: false,
                    options: []
                }]
            }]
        } as unknown as PatternEngine;
        const api = createBrowserAgentApi(engine);

        expect(api.version).toBe('2.0.0');
        expect(api.capabilities().ok).toBe(true);
        expect(api.tools.list()).toMatchObject({
            ok: true,
            value: [{ id: 'TEST', parameters: [{ id: 'Enabled', inputType: 'BOOLEAN', defaultValue: false }] }]
        });
        expect(api.design.get()).toMatchObject({ ok: true, value: { designName: 'Draft' } });

        const nextDesign = { designName: 'Loaded', designBoards: [], styles: [], designElements: [] };
        engine.currentDesignFile = nextDesign as never;
        expect(api.raw.design).toBe(nextDesign);
    });

    it('exposes persistent board IDs separately from element ID prefixes', () => {
        const board = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const engine = {
            currentDesignFile: {
                designName: 'Draft',
                designBoards: [board],
                styles: [],
                designElements: []
            }
        } as unknown as PatternEngine;

        const result = createBrowserAgentApi(engine).design.get();
        expect(result).toMatchObject({
            ok: true,
            value: {
                boards: [{ id: board.id, name: 'Main' }]
            }
        });
        expect(JSON.stringify(result)).not.toContain('idPrefix');
    });

    it('returns structured errors for invalid requests', () => {
        const engine = { currentDesignFile: { designElements: [] } } as unknown as PatternEngine;
        expect(createBrowserAgentApi(engine).elements.get('missing')).toEqual({
            ok: false,
            error: { name: 'Error', message: 'Design element "missing" was not found.' }
        });
    });

    it('applies optional style and layer defaults when creating a drawn element', () => {
        const tool = new ToolPointAbsolute('TPA');
        const board = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const style = { styleName: 'Construction' } as DesignStyle;
        const layer = { layerName: 'Construction' } as DesignLayer;
        const element = new DrawnDesignElement({
            id: 'A-1',
            drawingTool: tool,
            drawingToolId: tool.id,
            inputParameters: tool.initializeInputParameters()
        });
        const engine = {
            getToolLibrary: () => [tool],
            currentDesignBoard: board,
            currentDesignFile: {
                designName: 'Draft',
                designBoards: [board],
                styles: [style],
                designElements: [element]
            },
            startNewDesignElement: () => element,
            assignDesignLayer: vi.fn((target: DrawnDesignElement) => { target.designLayers = [layer]; }),
            applyDataChange: vi.fn(),
            deleteDesignElement: vi.fn()
        } as unknown as PatternEngine;

        const result = createBrowserAgentApi(engine).tools.create(
            tool.id,
            { X: 10, Y: 20 },
            { styleName: style.styleName, layerName: layer.layerName }
        );

        expect(result.ok).toBe(true);
        expect(element.designStyle).toBe(style);
        expect(element.designLayers).toEqual([layer]);
        expect(engine.assignDesignLayer).toHaveBeenCalledWith(element, layer.layerName);
    });

    it.each([false, true])('does not serialize design state or invalidate history for browser API mutations (enabled: %s)', enabled => {
        const tool = new ToolPointAbsolute('TPA');
        const element = new DrawnDesignElement({
            id: 'A-1',
            drawingTool: tool,
            drawingToolId: tool.id,
            inputParameters: tool.initializeInputParameters()
        });
        const designFile = {
            designElements: [element],
            toJSONForSave: vi.fn(() => '{}')
        };
        const engine = {
            currentDesignFile: designFile,
            applyDataChange: vi.fn(),
            invalidateUndoRedoHistory: vi.fn()
        } as unknown as PatternEngine;
        const originalEnabled = appConfig.features.undoRedo.enabled;
        Object.defineProperty(appConfig.features.undoRedo, 'enabled', { value: enabled, writable: true, configurable: true });
        try {
            const result = createBrowserAgentApi(engine).elements.update(element.id, { X: 12 });

            expect(result.ok).toBe(true);
            expect(element.inputParameters.find(input => input.id === 'X')?.value).toBe(12);
            expect(designFile.toJSONForSave).not.toHaveBeenCalled();
            expect(engine.invalidateUndoRedoHistory).not.toHaveBeenCalled();
        } finally {
            Object.defineProperty(appConfig.features.undoRedo, 'enabled', {
                value: originalEnabled,
                writable: true,
                configurable: true
            });
        }
    });

    it('does not partially apply invalid pattern-piece updates', () => {
        const piece = new PatternPieceElement({ id: 'A-1', name: 'Original', quantity: 1 });
        const engine = {
            currentDesignFile: {
                designElements: [piece],
                printedOutputOptions: { allowLargePatternPieceGaps: false }
            }
        } as unknown as PatternEngine;

        const result = createBrowserAgentApi(engine).pieces.update(piece.id, { name: 'Changed', quantity: 0 });
        expect(result.ok).toBe(false);
        expect(piece.name).toBe('Original');
        expect(piece.quantity).toBe(1);
    });

    it('exposes and updates seam allowance settings on pattern pieces', () => {
        const piece = new PatternPieceElement({ id: 'A-1', name: 'Piece' });
        const engine = {
            currentDesignFile: {
                designElements: [piece],
                printedOutputOptions: { allowLargePatternPieceGaps: false }
            }
        } as unknown as PatternEngine;
        const api = createBrowserAgentApi(engine);

        const result = api.pieces.update(piece.id, {
            seamAllowanceEnabled: true,
            seamAllowanceMm: 8,
            seamAllowanceCornerRadiusMm: 2,
            seamAllowanceStyleName: 'Dashed'
        });

        expect(result).toMatchObject({
            ok: true,
            value: {
                seamAllowanceEnabled: true,
                seamAllowanceMm: 8,
                seamAllowanceCornerRadiusMm: 2,
                seamAllowanceStyleName: 'Dashed'
            }
        });
        expect(piece.getSeamAllowanceResult().error).toBe('The cut boundary cannot produce a closed seam allowance.');
    });

    it('exposes and validates the compaction slicing setting', () => {
        const piece = new PatternPieceElement({ id: 'A-1', name: 'Piece' });
        const engine = {
            currentDesignFile: {
                designElements: [piece],
                printedOutputOptions: { allowLargePatternPieceGaps: false }
            }
        } as unknown as PatternEngine;
        const api = createBrowserAgentApi(engine);
        expect(api.pieces.list()).toMatchObject({ ok: true, value: [{ allowCompactionSlicing: false, boundaryStyleName: '' }] });
        expect(api.pieces.update(piece.id, { allowCompactionSlicing: true, boundaryStyleName: 'Outline' }))
            .toMatchObject({ ok: true, value: { allowCompactionSlicing: true, boundaryStyleName: 'Outline' } });
        expect(api.pieces.update(piece.id, { allowCompactionSlicing: 'true' })).toMatchObject({ ok: false });
        expect(api.pieces.update(piece.id, { boundaryStyleName: 5 })).toMatchObject({ ok: false });
        expect(piece.allowCompactionSlicing).toBe(true);
    });

    it('updates mirrored-piece settings when its half-outline is valid', () => {
        const pointAt = (id: string, x: number, y: number) => {
            const element = new DrawnDesignElement({
                id,
                outputShape: new ReferencePoint2D(new Point2D(x, y), id)
            });
            element.setReferencePoint(new Point2D(x, y));
            return { elementId: id, kind: 'point' as const, direction: 'forward' as const, element };
        };
        const piece = new PatternPieceElement({
            id: 'A-1',
            name: 'Half piece',
            boundarySegments: [
                pointAt('start', 0, 0),
                pointAt('side', -10, 10),
                pointAt('end', 0, 20)
            ]
        });
        const engine = {
            currentDesignFile: {
                designElements: [piece],
                printedOutputOptions: { allowLargePatternPieceGaps: false }
            }
        } as unknown as PatternEngine;

        const result = createBrowserAgentApi(engine).pieces.update(piece.id, { mirrorCopy: true });

        expect(result).toMatchObject({ ok: true, value: { mirrorCopy: true } });
        expect(piece.mirrorCopy).toBe(true);
    });

    it('accepts Bézier paths for piece boundaries and internal features', () => {
        const start = new DrawnDesignElement({ id: 'start', outputShape: new ReferencePoint2D(new Point2D(0, 0), 'start') });
        const end = new DrawnDesignElement({ id: 'end', outputShape: new ReferencePoint2D(new Point2D(10, 0), 'end') });
        const curve = new DrawnDesignElement({
            id: 'curve',
            outputShape: new CubicBezier2D(
                new Point2D(0, 0),
                new Point2D(0, 5),
                new Point2D(10, 5),
                new Point2D(10, 0)
            )
        });
        const piece = new PatternPieceElement({ id: 'piece' });
        const engine = {
            currentDesignFile: {
                designElements: [start, end, curve, piece],
                printedOutputOptions: { allowLargePatternPieceGaps: false }
            }
        } as unknown as PatternEngine;
        const result = createBrowserAgentApi(engine).pieces.update(piece.id, {
            boundarySegments: [
                { elementId: start.id, kind: 'point' },
                { elementId: curve.id, kind: 'bezier', direction: 'forward' },
                { elementId: end.id, kind: 'point' }
            ],
            features: [{
                id: 'internal-curve',
                styleName: 'Fold',
                pathItems: [{ elementId: curve.id, kind: 'bezier', direction: 'reverse' }]
            }]
        });

        expect(result.ok).toBe(true);
        expect(piece.boundarySegments[1]).toMatchObject({ kind: 'bezier', direction: 'forward' });
        expect(piece.features[0].pathItems[0]).toMatchObject({ kind: 'bezier', direction: 'reverse' });

        const invalid = createBrowserAgentApi(engine).pieces.update(piece.id, {
            boundarySegments: [
                { elementId: start.id, kind: 'point' },
                { elementId: curve.id, kind: 'polyline' },
                { elementId: end.id, kind: 'point' }
            ]
        });
        expect(invalid.ok).toBe(false);
        expect(piece.boundarySegments[1].kind).toBe('bezier');
    });

    it('allows repeated points in internal features but not boundaries', () => {
        const points = [[0, 0], [10, 0], [10, 10]].map(([x, y], index) => {
            const point = new DrawnDesignElement({
                id: `point-${index}`,
                outputShape: new ReferencePoint2D(new Point2D(x, y), `point-${index}`)
            });
            point.setReferencePoint(new Point2D(x, y));
            return point;
        });
        const piece = new PatternPieceElement({ id: 'piece' });
        const engine = {
            currentDesignFile: {
                designElements: [...points, piece],
                printedOutputOptions: { allowLargePatternPieceGaps: false }
            }
        } as unknown as PatternEngine;
        const api = createBrowserAgentApi(engine);
        const pathItems = [points[0], points[1], points[2], points[0]].map(point =>
            ({ elementId: point.id, kind: 'point' as const })
        );
        expect(api.pieces.update(piece.id, {
            features: [{ id: 'loop', styleName: 'Black', pathItems }]
        }).ok).toBe(true);
        expect(piece.features[0].pathItems.map(item => item.elementId)).toEqual(pathItems.map(item => item.elementId));
        expect(api.pieces.update(piece.id, { boundarySegments: pathItems }).ok).toBe(false);
    });

    it('accepts reversible arc-wave paths for piece boundaries and internal features', () => {
        const start = new DrawnDesignElement({ id: 'wave-start', outputShape: new ReferencePoint2D(new Point2D(0, 0), 'wave-start') });
        const end = new DrawnDesignElement({ id: 'wave-end', outputShape: new ReferencePoint2D(new Point2D(10, 0), 'wave-end') });
        start.setReferencePoint(new Point2D(0, 0));
        end.setReferencePoint(new Point2D(10, 0));
        const wave = new DrawnDesignElement({ id: 'wave' });
        new ToolArcWaveBetweenPoints('TAWP').execute(wave, {
            Start: start.outputShape,
            End: end.outputShape,
            LineCrossingRatio: 0.5,
            CrossingAngle: 45
        });
        const piece = new PatternPieceElement({ id: 'piece' });
        const engine = {
            currentDesignFile: {
                designElements: [start, end, wave, piece],
                printedOutputOptions: { allowLargePatternPieceGaps: false }
            }
        } as unknown as PatternEngine;
        const result = createBrowserAgentApi(engine).pieces.update(piece.id, {
            boundarySegments: [
                { elementId: end.id, kind: 'point' },
                { elementId: wave.id, kind: 'arc-wave', direction: 'reverse' },
                { elementId: start.id, kind: 'point' }
            ],
            features: [{
                id: 'internal-wave',
                styleName: 'Fold',
                pathItems: [{ elementId: wave.id, kind: 'arc-wave', direction: 'reverse' }]
            }]
        });

        expect(result.ok).toBe(true);
        expect(piece.boundarySegments[1]).toMatchObject({ kind: 'polyline', direction: 'reverse' });
        expect(piece.features[0].pathItems[0]).toMatchObject({ kind: 'polyline', direction: 'reverse' });
    });

    it('normalizes legacy arc-wave kind input to a polyline path', () => {
        const start = new DrawnDesignElement({ id: 'wave-start', outputShape: new ReferencePoint2D(new Point2D(0, 0), 'wave-start') });
        const end = new DrawnDesignElement({ id: 'wave-end', outputShape: new ReferencePoint2D(new Point2D(10, 0), 'wave-end') });
        start.setReferencePoint(new Point2D(0, 0));
        end.setReferencePoint(new Point2D(10, 0));
        const wave = new DrawnDesignElement({ id: 'wave' });
        new ToolArcWaveBetweenPoints('TAWP').execute(wave, {
            Start: start.outputShape,
            End: end.outputShape,
            LineCrossingRatio: 0.5,
            CrossingAngle: 45
        });
        const piece = new PatternPieceElement({ id: 'piece' });
        const engine = {
            currentDesignFile: {
                designElements: [start, end, wave, piece],
                printedOutputOptions: { allowLargePatternPieceGaps: false }
            }
        } as unknown as PatternEngine;
        const result = createBrowserAgentApi(engine).pieces.update(piece.id, {
            boundarySegments: [
                { elementId: end.id, kind: 'point' },
                { elementId: wave.id, kind: 'arc-wave', direction: 'reverse' },
                { elementId: start.id, kind: 'point' }
            ]
        });

        expect(result.ok).toBe(true);
        expect(piece.boundarySegments[1]).toMatchObject({ kind: 'polyline', direction: 'reverse' });
    });
});