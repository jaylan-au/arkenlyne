import { describe, expect, it, vi } from 'vitest';
import { Point2D } from '../model/geometry';
import { DrawnDesignElement } from '../model/model';
import { ToolCatmullRomSpline } from '../model/spline-tools';
import { ToolStitchingMarkPolyline } from '../model/stitching-tools';
import { ToolCubicBezier } from '../model/bezier-tools';
import { ToolOffsetPolyLine } from '../model/offset-tools';
import { ReferencePoint2D } from '../model/shapes';
import { ToolCreationController } from './tool-creation';

describe('ToolCreationController', () => {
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
});
