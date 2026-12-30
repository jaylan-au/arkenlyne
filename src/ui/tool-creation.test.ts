import { describe, expect, it, vi } from 'vitest';
import { Point2D } from '../model/geometry';
import { DrawnDesignElement } from '../model/model';
import { DesignServicesContainer } from '../model/design-services';
import { DesignBoard } from '../model/design-file';
import { ToolCatmullRomSpline } from '../model/spline-tools';
import { ToolStitchingMarkPolyline } from '../model/stitching-tools';
import { ToolCubicBezier } from '../model/bezier-tools';
import { ToolOffsetPolyLine } from '../model/offset-tools';
import { ToolFilletBetweenLines } from '../model/arc-tools';
import { ToolPointAbsolute } from '../model/point-tools';
import { ReferencePoint2D } from '../model/shapes';
import { ToolCreationController } from './tool-creation';

describe('ToolCreationController', () => {
    it('records a completed point creation as one history action', () => {
        const tool = new ToolPointAbsolute('TPA');
        const board = new DesignBoard({ boardName: 'Board', idPrefix: 'A' });
        const element = tool.createNewDesignElement(board) as DrawnDesignElement;
        const performUndoableCreation = vi.fn((action: () => unknown) => action());
        const onCreated = vi.fn();
        const engine = {
            cancelDesignAreaSelection: vi.fn(),
            currentDesignBoard: board,
            currentDesignFile: { styles: [], layers: [] },
            performUndoableCreation,
            startNewDesignElement: vi.fn(() => element),
            applyDataChange: vi.fn()
        } as any;
        const controller = new ToolCreationController(engine, {
            getSession: () => undefined,
            setSession: vi.fn(),
            getDefaultStyleName: () => '',
            getDefaultLayerName: () => '',
            onCreated,
            onError: vi.fn()
        });

        controller.start(tool);

        expect(performUndoableCreation).toHaveBeenCalledOnce();
        expect(onCreated).toHaveBeenCalledWith(element);
        expect(engine.applyDataChange).toHaveBeenCalledWith(element);
    });

    it.each([
        ['offset polylines', () => new ToolOffsetPolyLine('TOPL')],
        ['stitching paths', () => new ToolStitchingMarkPolyline('TSMP')],
        ['Catmull-Rom splines', () => new ToolCatmullRomSpline('TCR')]
    ])('does not add %s with only one source point', (_name, createTool) => {
        const source = new DrawnDesignElement({
            id: 'source',
            outputShape: new ReferencePoint2D(new Point2D(0, 0)),
            referencePoint: new Point2D(0, 0)
        });
        const elementSelectionCallbacks: ((elements: DrawnDesignElement[]) => void)[] = [];
        let referenceSelectionCallback: ((selection: DrawnDesignElement) => void) | undefined;
        let session: any;
        const startNewDesignElement = vi.fn();
        const onError = vi.fn();
        const engine = {
            cancelDesignAreaSelection: vi.fn(),
            beginDesignAreaSelection: (_mode: unknown, callback: (selection: DrawnDesignElement) => void) => {
                referenceSelectionCallback = callback;
            },
            beginDesignElementsSelection: (callback: (elements: DrawnDesignElement[]) => void) => {
                elementSelectionCallbacks.push(callback);
            },
            currentDesignBoard: {},
            designServices: { designElements: [source] },
            performUndoableCreation: (action: () => unknown) => action(),
            startNewDesignElement
        } as any;
        const controller = new ToolCreationController(engine, {
            getSession: () => session,
            setSession: (nextSession, callback) => {
                session = nextSession;
                callback?.();
            },
            getDefaultStyleName: () => '',
            getDefaultLayerName: () => '',
            onCreated: vi.fn(),
            onError
        });

        controller.start(createTool());
        referenceSelectionCallback?.(source);
        elementSelectionCallbacks[elementSelectionCallbacks.length - 1]?.([source]);

        expect(startNewDesignElement).not.toHaveBeenCalled();
        expect(onError).toHaveBeenCalledWith(expect.stringMatching(/at least two/i));
    });

    it('rejects cubic Bézier creation inputs missing any of the four points', () => {
        const tool = new ToolCubicBezier('TCB');

        expect(tool.validateCreationInputParameters({
            Start: new Point2D(0, 0),
            Control1: new Point2D(1, 0),
            Control2: new Point2D(2, 0)
        })).toMatch(/four reference points/i);
    });

    it('creates a fillet with an invalid default radius so the user can edit it', () => {
        const designServices = new DesignServicesContainer();
        const tool = new ToolFilletBetweenLines('TFBL', { designServices });
        const validateCreationInputParameters = vi.fn(() => 'Creation validation should not run.');
        tool.validateCreationInputParameters = validateCreationInputParameters;
        const board = new DesignBoard({ boardName: 'Board', idPrefix: 'A' });
        const references = [
            new DrawnDesignElement({ id: 'a', designServices }),
            new DrawnDesignElement({ id: 'corner', designServices }),
            new DrawnDesignElement({ id: 'c', designServices })
        ];
        [new Point2D(0, 0), new Point2D(0, 1), new Point2D(1, 1)].forEach((point, index) => {
            references[index].setReferencePoint(point);
            references[index].outputShape = new ReferencePoint2D(point, references[index].id);
        });
        designServices.designElements.push(...references);

        const referenceSelectionCallbacks: ((selection: DrawnDesignElement) => void)[] = [];
        let session: any;
        let createdElement: DrawnDesignElement | undefined;
        const onCreated = vi.fn((element?: DrawnDesignElement) => {
            createdElement = element;
        });
        const engine = {
            cancelDesignAreaSelection: vi.fn(),
            beginDesignAreaSelection: (_mode: unknown, callback: (selection: DrawnDesignElement) => void) => {
                referenceSelectionCallbacks.push(callback);
            },
            currentDesignBoard: board,
            currentDesignFile: { styles: [], layers: [] },
            designServices,
            performUndoableCreation: (action: () => unknown) => action(),
            startNewDesignElement: (drawingTool: ToolFilletBetweenLines) => {
                const element = drawingTool.createNewDesignElement(board);
                designServices.designElements.push(element);
                return element;
            },
            applyDataChange: (element: DrawnDesignElement) => element.executeOrderedUpdate()
        } as any;
        const controller = new ToolCreationController(engine, {
            getSession: () => session,
            setSession: (nextSession, callback) => {
                session = nextSession;
                callback?.();
            },
            getDefaultStyleName: () => '',
            getDefaultLayerName: () => '',
            onCreated,
            onError: vi.fn()
        });

        controller.start(tool);
        references.forEach((reference, index) => referenceSelectionCallbacks[index](reference));

        expect(validateCreationInputParameters).not.toHaveBeenCalled();
        expect(onCreated).toHaveBeenCalledOnce();
        expect(createdElement?.localError).toContain('Fillet radius is too large');
    });
});
