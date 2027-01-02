import { describe, expect, it, vi } from 'vitest';
import { A4_VIEW_BOX, createShortDesignName, DesignAreaSelectMode, PatternEngine } from './engine';
import { DrawnDesignElement, DrawingTool, DesignBoard, DesignElement, DesignFile, DesignLayer, DesignParameterElement, DesignServicesContainer, FontFaceProperties, TransformOperationElement } from './model';
import { PatternPiecePreviewLayer } from './engine/pattern-piece-preview-layer';
import { DesignStyle, LineStyleDescriptor } from './model';
import { Point2D, Transform2D } from './geometry';
import { Arc2D, Line2D, Polyline2D, ReferencePoint2D, ShapeGroup2D, Text2D } from './shapes';
import { ToolArcFromCenterRadiusAngles, ToolArcFrom3Points, ToolCubicBezier, ToolLineSegment, ToolOffsetPolyLine, ToolArcWaveBetweenPoints, ToolPointAbsolute, ToolPointAtCentroid, ToolPointAtArcIntersection, ToolPointAtLineArcIntersection, ToolPointTangentToArcEnd, ToolPointDeltaXY, ToolPrintedMarkerPoint, ToolTextAtPoint, ToolTranslatedCopy, ToolStandardConstructionShape } from './tools';
import { ValueExpression } from './value-expression';
import { PatternPieceElement } from './pattern-piece-model';
import { appConfig } from '../app-config';

describe('PatternEngine viewport defaults', () => {
    it('centers the coordinate origin in the initial canvas view', () => {
        expect(A4_VIEW_BOX).toEqual({ x: -105, y: -148.5, width: 210, height: 297 });
    });

    it('keeps the 5 mm grid spacing aligned with the current view box', () => {
        const setProperty = vi.fn();
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.displayElement = {
            getBoundingClientRect: () => ({ left: 100, top: 50, width: 800, height: 600 }),
            style: { setProperty }
        } as any;
        engine.defaultViewBox = { x: 0, y: 0, width: 200, height: 100 };
        engine.canvas = {
            node: { getScreenCTM: () => ({ a: 8, d: 8, e: 500, f: 300 }) },
            viewbox: () => ({ x: 50, y: 25, width: 100, height: 50 })
        } as any;

        (engine as any).updateDesignGrid();

        expect(setProperty).toHaveBeenCalledWith('--design-grid-size', '40px');
        expect(setProperty).toHaveBeenCalledWith('--design-grid-offset-x', '400px');
        expect(setProperty).toHaveBeenCalledWith('--design-grid-offset-y', '250px');
    });
});

describe('Generated design names', () => {
    it('creates a short GUID-based name suitable for filenames', () => {
        expect(createShortDesignName()).toMatch(/^design-[a-f0-9]{12}$/);
    });
});

describe('New design defaults', () => {
    it('starts with the standard styles and layers and persists them when saved', () => {
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer();
        engine.loadTools();
        engine.canvas = { viewbox: () => {} } as any;
        engine.primaryGroup = { clear: () => {} } as any;
        (engine as any).selectionOverlayGroup = { clear: () => {} };
        (engine as any).renderedElementGroups = new Map();
        (engine as any).renderDesignElement = () => {};

        const designFile = engine.newDesignFile();

        expect(designFile.layers.map(layer => layer.layerName)).toEqual(['Construction', 'Outline']);
        expect(designFile.styles.map(style => ({
            name: style.styleName,
            ...style.styleDescriptor
        }))).toEqual([
            { name: 'Outline', lineColor: '#0000ff', lineWidth: 0.6, dashStyle: '' },
            { name: 'Construction', lineColor: '#008000', lineWidth: 0.4, dashStyle: '4 2' },
            { name: 'Centre', lineColor: '#ff0000', lineWidth: 0.4, dashStyle: '1 2 4 2' },
            { name: 'Fold', lineColor: '#ffa500', lineWidth: 0.6, dashStyle: '8 3' }
        ]);
        expect(JSON.parse(engine.saveDesignFileToJSON())).toMatchObject({
            layers: [{ layerName: 'Construction' }, { layerName: 'Outline' }],
            styles: [
                { styleName: 'Outline', styleDescriptor: { lineColor: '#0000ff', lineWidth: 0.6, dashStyle: '' } },
                { styleName: 'Construction', styleDescriptor: { lineColor: '#008000', lineWidth: 0.4, dashStyle: '4 2' } },
                { styleName: 'Centre', styleDescriptor: { lineColor: '#ff0000', lineWidth: 0.4, dashStyle: '1 2 4 2' } },
                { styleName: 'Fold', styleDescriptor: { lineColor: '#ffa500', lineWidth: 0.6, dashStyle: '8 3' } }
            ]
        });
    });

    it('creates independent default style and layer instances for each new design', () => {
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer();
        engine.loadTools();
        engine.canvas = { viewbox: () => {} } as any;
        engine.primaryGroup = { clear: () => {} } as any;
        (engine as any).selectionOverlayGroup = { clear: () => {} };
        (engine as any).renderedElementGroups = new Map();
        (engine as any).renderDesignElement = () => {};

        const firstDesign = engine.newDesignFile();
        firstDesign.layers[0].visible = false;
        firstDesign.styles[0].styleDescriptor.lineColor = '#111111';
        const secondDesign = engine.newDesignFile();

        expect(secondDesign.layers[0].visible).toBe(true);
        expect(secondDesign.styles[0].styleDescriptor.lineColor).toBe('#0000ff');
    });
});

describe('Design undo and redo', () => {
    function createHistoryEngine() {
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer();
        engine.loadTools();
        engine.canvas = { viewbox: () => {} } as any;
        engine.primaryGroup = { clear: () => {} } as any;
        (engine as any).selectionOverlayGroup = { clear: () => {} };
        (engine as any).renderedElementGroups = new Map();
        (engine as any).renderDesignElement = () => {};
        const designFile = engine.newDesignFile();
        return { engine, designFile };
    }

    function addPoint(engine: PatternEngine, x: number, y: number): DrawnDesignElement {
        const tool = engine.getToolLibrary().find(item => item.id === 'TPA')!;
        const element = engine.startNewDesignElement(tool, engine.currentDesignBoard) as DrawnDesignElement;
        element.setInputParameterValue('X', x, false);
        element.setInputParameterValue('Y', y, false);
        engine.applyDataChange(element);
        return element;
    }

    it('undoes and redoes a completed creation while preserving its ID and order', () => {
        const { engine, designFile } = createHistoryEngine();
        let created: DrawnDesignElement | undefined;
        engine.performUndoableCreation(() => { created = addPoint(engine, 12, 7); });
        const originalIndex = designFile.designElements.indexOf(created!);

        expect(engine.undo()).toBe(true);
        expect(designFile.designElements).not.toContain(created);
        expect(engine.redo()).toBe(true);
        expect(designFile.designElements[originalIndex]).toBe(created);
        expect(created?.getReferencePoint()).toEqual(new Point2D(12, 7));
    });

    it('groups transformed copies and their operation as one creation and deletion', () => {
        const { engine, designFile } = createHistoryEngine();
        const source = addPoint(engine, 2, 3);
        let copies: DrawnDesignElement[] = [];
        engine.performUndoableCreation(() => {
            copies = engine.createTranslatedCopies([source], 8, -2);
        });
        const copy = copies[0];
        const operation = copy.inputParameters.find(input => input.id === 'Operation')?.value;
        expect(operation).toBeInstanceOf(TransformOperationElement);
        (operation as TransformOperationElement).setParameterValue('DeltaX', 13);
        engine.applyDataChange(operation as TransformOperationElement);
        expect(copy.getReferencePoint()).toEqual(new Point2D(15, 1));

        expect(engine.deleteTransformOperationUndoably(operation as TransformOperationElement)).toBe(true);
        expect(designFile.designElements).not.toContain(copy);
        expect(designFile.designElements).not.toContain(operation);
        expect(engine.undo()).toBe(true);
        expect(designFile.designElements).toContain(operation);
        expect(designFile.designElements).toContain(copy);
        expect(engine.designServices.designElementGraph.getDependencies(copy.id).map(item => item.id))
            .toContain((operation as TransformOperationElement).id);
        expect(engine.designServices.designElementGraph.getDependencies(copy.id).map(item => item.id))
            .toContain(source.id);
        expect(copy.getReferencePoint()).toEqual(new Point2D(15, 1));
        source.setInputParameterValue('X', 4, false);
        engine.applyDataChange(source);
        expect(copy.getReferencePoint()).toEqual(new Point2D(17, 1));
        expect(engine.redo()).toBe(true);
        expect(designFile.designElements).not.toContain(copy);
        expect(engine.undo()).toBe(true);
        expect(copy.getReferencePoint()).toEqual(new Point2D(17, 1));
    });

    it('restores grouped deletion indices around unaffected interleaved elements', () => {
        const { engine, designFile } = createHistoryEngine();
        const sources = [addPoint(engine, 1, 2), addPoint(engine, 8, 2)];
        let copies: DrawnDesignElement[] = [];
        engine.performUndoableCreation(() => {
            copies = engine.createTranslatedCopies(sources, 3, 0);
        });
        const operation = copies[0].inputParameters.find(input => input.id === 'Operation')?.value as TransformOperationElement;
        const interleaved = addPoint(engine, 20, 20);
        designFile.designElements.splice(designFile.designElements.indexOf(interleaved), 1);
        const secondCopyIndex = designFile.designElements.indexOf(copies[1]);
        designFile.designElements.splice(secondCopyIndex, 1);
        designFile.designElements.splice(secondCopyIndex, 0, interleaved, copies[1]);
        const trailing = addPoint(engine, 30, 30);
        const originalOrder = [...designFile.designElements];

        expect(engine.deleteTransformOperationUndoably(operation)).toBe(true);
        const deletion = (engine as any).undoHistory.at(-1);
        for (const element of [operation, ...copies]) {
            expect(deletion.elements.find((entry: { element: DesignElement }) => entry.element === element).index)
                .toBe(originalOrder.indexOf(element));
        }
        expect(engine.undo()).toBe(true);
        expect(designFile.designElements).toEqual(originalOrder);
        expect(engine.redo()).toBe(true);
        expect(engine.undo()).toBe(true);
        expect(designFile.designElements).toEqual(originalOrder);
        expect(designFile.designElements).toContain(trailing);
    });

    it('preserves inspector-edited values through creation and deletion undo/redo', () => {
        const { engine, designFile } = createHistoryEngine();
        let point: DrawnDesignElement | undefined;
        engine.performUndoableCreation(() => { point = addPoint(engine, 1, 2); });
        point!.setInputParameterValue('X', 9, false);
        engine.applyDataChange(point!);

        expect(engine.undo()).toBe(true);
        expect(engine.redo()).toBe(true);
        expect(point!.getReferencePoint()).toEqual(new Point2D(9, 2));

        expect(engine.deleteDesignElementUndoably(point!)).toBe(true);
        expect(engine.undo()).toBe(true);
        expect(point!.getReferencePoint()).toEqual(new Point2D(9, 2));
        expect(engine.redo()).toBe(true);
        expect(engine.undo()).toBe(true);
        expect(designFile.designElements).toContain(point);
        expect(point!.getReferencePoint()).toEqual(new Point2D(9, 2));
    });

    it('refuses grouped creation undo when an external element now depends on a member', () => {
        const { engine, designFile } = createHistoryEngine();
        const created: DrawnDesignElement[] = [];
        engine.performUndoableCreation(() => {
            created.push(addPoint(engine, 1, 2), addPoint(engine, 8, 2));
        });
        const tool = engine.getToolLibrary().find(item => item instanceof ToolLineSegment)!;
        const line = engine.startNewDesignElement(tool, engine.currentDesignBoard) as DrawnDesignElement;
        line.setInputParameterValue('Start', created[0].getReferencePointShape(), false);
        line.setInputParameterValue('End', created[1].getReferencePointShape(), false);
        engine.applyDataChange(line);
        const before = [...designFile.designElements];
        const actionFailed = vi.fn();
        engine.designServices.emitter.on('UndoRedo:ActionFailed', actionFailed);

        expect(engine.undo()).toBe(false);
        expect(designFile.designElements).toEqual(before);
        expect(engine.getUndoRedoState()).toEqual({ undoAvailable: true, redoAvailable: false });
        expect(actionFailed).toHaveBeenCalledOnce();
    });

    it('refuses grouped deletion restoration when a dependency no longer exists', () => {
        const { engine, designFile } = createHistoryEngine();
        const source = addPoint(engine, 2, 3);
        const copy = engine.createTranslatedCopies([source], 5, 0)[0];
        const operation = copy.inputParameters.find(input => input.id === 'Operation')?.value as TransformOperationElement;
        expect(engine.deleteTransformOperationUndoably(operation)).toBe(true);
        expect(designFile.designElements).not.toContain(copy);
        expect(designFile.designElements).not.toContain(operation);

        expect((engine as any).deleteDesignElementInternal(source)).toBe(true);
        expect(engine.undo()).toBe(false);
        expect(designFile.designElements).not.toContain(copy);
        expect(designFile.designElements).not.toContain(operation);
        expect(engine.getUndoRedoState()).toEqual({ undoAvailable: true, redoAvailable: false });
    });

    it('does not serialize the design to preserve history across inspector edits', () => {
        const { engine, designFile } = createHistoryEngine();
        let point: DrawnDesignElement | undefined;
        engine.performUndoableCreation(() => { point = addPoint(engine, 1, 2); });
        const serialize = vi.spyOn(designFile, 'toJSONForSave');
        point!.setInputParameterValue('X', new ValueExpression('2 + 3', { designServices: engine.designServices }), false);
        engine.applyDataChange(point!);

        expect(engine.undo()).toBe(true);
        expect(engine.redo()).toBe(true);
        expect(point!.getReferencePoint()).toEqual(new Point2D(5, 2));
        expect(serialize).not.toHaveBeenCalled();
    });

    it('clears redo when a new creation follows undo', () => {
        const { engine } = createHistoryEngine();
        engine.performUndoableCreation(() => addPoint(engine, 1, 1));
        expect(engine.undo()).toBe(true);
        engine.performUndoableCreation(() => addPoint(engine, 2, 2));

        expect(engine.getUndoRedoState()).toEqual({ undoAvailable: true, redoAvailable: false });
    });

    it('evicts the oldest history entry when the configured limit is exceeded', () => {
        const { engine, designFile } = createHistoryEngine();
        const feature = appConfig.features.undoRedo;
        const originalLimit = feature.historyLimit;
        Object.defineProperty(feature, 'historyLimit', { value: 2, writable: true, configurable: true });
        try {
            const points: DrawnDesignElement[] = [];
            for (let index = 1; index <= 3; index++) {
                engine.performUndoableCreation(() => { points.push(addPoint(engine, index, index)); });
            }

            expect(engine.undo()).toBe(true);
            expect(engine.undo()).toBe(true);
            expect(engine.undo()).toBe(false);
            expect(designFile.designElements).toContain(points[0]);
            expect(designFile.designElements).not.toContain(points[1]);
            expect(designFile.designElements).not.toContain(points[2]);
        } finally {
            Object.defineProperty(feature, 'historyLimit', {
                value: originalLimit,
                writable: true,
                configurable: true
            });
        }
    });

    it('refuses direct history replay while a design-area selection is active', () => {
        const { engine } = createHistoryEngine();
        engine.performUndoableCreation(() => addPoint(engine, 1, 1));
        engine.canvas = { node: { style: {} }, viewbox: () => {} } as any;
        engine.beginDesignAreaSelection(DesignAreaSelectMode.REFERENCE_POINT, () => {});

        expect(engine.undo()).toBe(false);
        expect(engine.getUndoRedoState()).toEqual({ undoAvailable: true, redoAvailable: false });
    });

    it('clears both stacks when a design file is replaced', () => {
        const { engine } = createHistoryEngine();
        engine.performUndoableCreation(() => addPoint(engine, 1, 1));
        engine.performUndoableCreation(() => addPoint(engine, 2, 2));
        expect(engine.undo()).toBe(true);
        expect(engine.getUndoRedoState()).toEqual({ undoAvailable: true, redoAvailable: true });
        engine.newDesignFile();

        expect(engine.getUndoRedoState()).toEqual({ undoAvailable: false, redoAvailable: false });
    });

    it('clears history when loading a different design file', () => {
        const { engine } = createHistoryEngine();
        engine.performUndoableCreation(() => addPoint(engine, 1, 1));
        engine.performUndoableCreation(() => addPoint(engine, 2, 2));
        const otherDesign = engine.saveDesignFileToJSON();

        expect(engine.undo()).toBe(true);
        expect(engine.getUndoRedoState()).toEqual({ undoAvailable: true, redoAvailable: true });
        engine.loadDesignFileFromJSON(otherDesign);

        expect(engine.getUndoRedoState()).toEqual({ undoAvailable: false, redoAvailable: false });
    });

    it('clears both stacks and notifies when an element is deleted outside history', () => {
        const { engine } = createHistoryEngine();
        engine.performUndoableCreation(() => addPoint(engine, 1, 1));
        engine.performUndoableCreation(() => addPoint(engine, 2, 2));
        expect(engine.undo()).toBe(true);
        const untrackedElement = addPoint(engine, 3, 3);
        const invalidated = vi.fn();
        engine.designServices.emitter.on('UndoRedo:HistoryInvalidated', invalidated);

        expect(engine.deleteDesignElement(untrackedElement)).toBe(true);
        expect(engine.getUndoRedoState()).toEqual({ undoAvailable: false, redoAvailable: false });
        expect(invalidated).toHaveBeenCalledOnce();
    });

    it('does not record creation while undo and redo are disabled', () => {
        const { engine, designFile } = createHistoryEngine();
        const feature = appConfig.features.undoRedo;
        const enabled = feature.enabled;
        Object.defineProperty(feature, 'enabled', { value: false, writable: true, configurable: true });
        try {
            let point: DrawnDesignElement | undefined;
            engine.performUndoableCreation(() => { point = addPoint(engine, 1, 2); });

            expect(designFile.designElements).toContain(point);
            expect(engine.getUndoRedoState()).toEqual({ undoAvailable: false, redoAvailable: false });
            expect(engine.undo()).toBe(false);
        } finally {
            Object.defineProperty(feature, 'enabled', { value: enabled, writable: true, configurable: true });
        }
    });

    it('rolls back a creation action that throws before it commits', () => {
        const { engine, designFile } = createHistoryEngine();
        const initialCount = designFile.designElements.length;

        expect(() => engine.performUndoableCreation(() => {
            addPoint(engine, 11, 13);
            throw new Error('failed action');
        })).toThrow('failed action');
        expect(designFile.designElements).toHaveLength(initialCount);
        expect(engine.getUndoRedoState()).toEqual({ undoAvailable: false, redoAvailable: false });
    });

    it('removes layers created by a failed creation action', () => {
        const { engine, designFile } = createHistoryEngine();
        const beforeLayers = [...designFile.layers];
        const initialCount = designFile.designElements.length;

        expect(() => engine.performUndoableCreation(() => {
            engine.saveDesignLayer('Reference Images');
            addPoint(engine, 11, 13);
            throw new Error('failed image creation');
        })).toThrow('failed image creation');

        expect(designFile.layers).toEqual(beforeLayers);
        expect(designFile.designElements).toHaveLength(initialCount);
    });

    it('refuses creation undo when a layer is still used by an existing element', () => {
        const { engine, designFile } = createHistoryEngine();
        const existing = addPoint(engine, 1, 1);
        const usedLayer = designFile.layers[0];
        engine.assignDesignLayer(existing, usedLayer.layerName);
        const generatedLayer = engine.saveDesignLayer('Generated');
        let created: DrawnDesignElement | undefined;
        engine.performUndoableCreation(() => {
            created = addPoint(engine, 2, 2);
            engine.assignDesignLayer(created, generatedLayer.layerName);
        });
        const beforeElements = [...designFile.designElements];
        const beforeLayers = [...designFile.layers];
        const command = (engine as any).undoHistory.at(-1);
        command.layers = [{ layer: usedLayer, index: 0 }];
        const actionFailed = vi.fn();
        engine.designServices.emitter.on('UndoRedo:ActionFailed', actionFailed);

        expect(engine.undo()).toBe(false);
        expect(designFile.designElements).toEqual(beforeElements);
        expect(designFile.layers).toEqual(beforeLayers);
        expect(engine.getUndoRedoState()).toEqual({ undoAvailable: true, redoAvailable: false });
        expect(actionFailed).toHaveBeenCalledWith({
            reason: expect.stringContaining('Cannot remove layer')
        });
    });

    it('clears history and reports when rollback of a failed replay is incomplete', () => {
        const { engine, designFile } = createHistoryEngine();
        const point = addPoint(engine, 1, 2);
        expect(engine.deleteDesignElementUndoably(point)).toBe(true);
        const invalidated = vi.fn();
        engine.designServices.emitter.on('UndoRedo:HistoryInvalidated', invalidated);
        vi.spyOn(engine as any, 'renderDesignElement').mockImplementation(() => {
            throw new Error('render failed');
        });
        vi.spyOn(engine as any, 'deleteDesignElementInternal').mockReturnValue(false);

        expect(engine.undo()).toBe(false);
        expect(designFile.designElements).toContain(point);
        expect(engine.getUndoRedoState()).toEqual({ undoAvailable: false, redoAvailable: false });
        expect(invalidated).toHaveBeenCalledWith({
            reason: expect.stringContaining('rollback incomplete')
        });
    });

});

describe('PatternEngine drawn design element names', () => {
    function createNamingEngine(elements: DesignElement[]): PatternEngine {
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.currentDesignFile = { designElements: elements } as DesignFile;
        (engine as any).renderDesignElement = () => {};
        return engine;
    }

    it('trims names, permits clearing them, and rerenders the element', () => {
        const element = new DrawnDesignElement({ id: 'point-1' });
        element.outputShape = new ReferencePoint2D(new Point2D(0, 0), element.id);
        let rendered = 0;
        const engine = createNamingEngine([element]);
        (engine as any).renderDesignElement = () => { rendered += 1; };

        engine.setDrawnDesignElementName(element.id, ' Waist point ');
        expect(element.name).toBe('Waist point');
        expect(element.getDisplayName()).toBe('Waist point');
        expect(rendered).toBe(1);

        engine.setDrawnDesignElementName(element.id, '');
        expect(element.name).toBe('');
        expect(element.getDisplayName()).toBe(element.id);
        expect(rendered).toBe(2);
    });

    it('rejects duplicate names case-insensitively among drawn elements only', () => {
        const first = new DrawnDesignElement({ id: 'point-1', name: 'Waist point' });
        const second = new DrawnDesignElement({ id: 'point-2', name: 'Hip point' });
        const parameter = new DesignParameterElement({ id: 'parameter', name: 'Measurement' });
        const engine = createNamingEngine([first, second, parameter]);

        expect(engine.setDrawnDesignElementName(second.id, 'Measurement')).toBe(second);
        expect(() => engine.setDrawnDesignElementName(second.id, ' waist POINT '))
            .toThrow('The name "waist POINT" is already used by another drawn design element.');
        expect(second.name).toBe('Measurement');
    });

    it('rejects names matching the generated element ID format', () => {
        const element = new DrawnDesignElement({ id: 'B-1' });
        const engine = createNamingEngine([element]);

        expect(() => engine.setDrawnDesignElementName(element.id, 'A-12'))
            .toThrow('A drawn design element name cannot match the ID format (for example, "A-1").');
        expect(() => engine.setDrawnDesignElementName(element.id, 'a-12'))
            .toThrow('A drawn design element name cannot match the ID format (for example, "A-1").');
        expect(engine.setDrawnDesignElementName(element.id, 'A-12 waist')).toBe(element);
    });

    it('rejects reserved expression names case-insensitively', () => {
        const element = new DrawnDesignElement({ id: 'point-1' });
        const engine = createNamingEngine([element]);

        for (const name of ['cad', 'math', 'elements', 'params', 'PARAMS', 'CAD']) {
            expect(() => engine.setDrawnDesignElementName(element.id, name))
                .toThrow(`The name "${name}" is reserved for expressions.`);
        }
        expect(element.name).toBeUndefined();
    });

    it('keeps expression references ID-based while updating their friendly labels', () => {
        const element = new DrawnDesignElement({ id: 'point-1' });
        element.setReferencePoint(new Point2D(4, 7));
        const designServices = new DesignServicesContainer({ designElements: [element] });
        const engine = createNamingEngine([element]);
        engine.designServices = designServices;

        engine.setDrawnDesignElementName(element.id, 'Waist point');

        expect(designServices.getExpressionItemsForElements([element])).toContainEqual(
            expect.objectContaining({
                expression: 'elements["point-1"].x',
                displayName: 'Waist point - X coordinate'
            })
        );
    });
});

describe('PatternEngine pattern-piece preview opacity', () => {
    it('applies the configured opacity only while preview mode is enabled', () => {
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        const opacityValues: number[] = [];
        (engine as any).primaryGroup = { opacity: (value: number) => opacityValues.push(value) };
        (engine as any).previewLayer = new PatternPiecePreviewLayer();

        engine.setPatternPiecePreviewMode(true, 0.6);
        engine.setPatternPiecePreviewMode(false, 0.6);

        expect(opacityValues).toEqual([0.6, 1]);
    });

    it('clamps configured opacity to the supported range', () => {
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        const opacityValues: number[] = [];
        (engine as any).primaryGroup = { opacity: (value: number) => opacityValues.push(value) };
        (engine as any).previewLayer = new PatternPiecePreviewLayer();

        engine.setPatternPiecePreviewMode(true, 1.5);
        engine.setPatternPiecePreviewMode(true, -0.5);

        expect(opacityValues).toEqual([1, 0]);
    });
});

describe('PatternEngine design element clicks', () => {
    it('registers every available point and arc tool', () => {
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer();

        engine.loadTools();

        expect(engine.getToolLibrary().map(tool => tool.id)).toEqual([
            'TTRANSLATED', 'TTRANSLATE', 'TROTATE', 'TTRANSLATEANDROTATE', 'TREFLECT',
            'TPA', 'TPAC', 'TTAP', 'TPMP', 'TIMR', 'TPDXY', 'TPAAD', 'TPTAE', 'TPDAL', 'TPFOL',
            'TPB', 'TPAADFL', 'TPIXY', 'TPIOL', 'TPAI', 'TPLAI', 'TLSEG', 'TACRA', 'TA3P',
            'TCB', 'TCR', 'TOPL', 'TABPWH', 'TAWP', 'TFBL', 'TSMP', 'TSCS'
        ]);
        expect(engine.getToolLibrary().find(tool => tool.id === 'TCB')).toBeInstanceOf(ToolCubicBezier);
        expect(engine.getToolLibrary().find(tool => tool.id === 'TA3P')).toBeInstanceOf(ToolArcFrom3Points);
        expect(engine.getToolLibrary().find(tool => tool.id === 'TOPL')).toBeInstanceOf(ToolOffsetPolyLine);
        expect(engine.getToolLibrary().find(tool => tool.id === 'TPAC')).toBeInstanceOf(ToolPointAtCentroid);
        expect(engine.getToolLibrary().find(tool => tool.id === 'TPTAE')).toBeInstanceOf(ToolPointTangentToArcEnd);
        expect(engine.getToolLibrary().find(tool => tool.id === 'TAWP')).toBeInstanceOf(ToolArcWaveBetweenPoints);
        expect(engine.getToolLibrary().find(tool => tool.id === 'TPAI')).toBeInstanceOf(ToolPointAtArcIntersection);
        expect(engine.getToolLibrary().find(tool => tool.id === 'TPLAI')).toBeInstanceOf(ToolPointAtLineArcIntersection);
        expect(engine.getToolLibrary().map(tool => tool.icon)).not.toContain(undefined);
        expect(engine.getToolLibrary().find(tool => tool.id === 'TTAP')).toBeInstanceOf(ToolTextAtPoint);
        expect(engine.getToolLibrary().find(tool => tool.id === 'TPMP')).toBeInstanceOf(ToolPrintedMarkerPoint);
        expect(engine.getToolLibrary().find(tool => tool.id === 'TSCS')).toBeInstanceOf(ToolStandardConstructionShape);
        expect(engine.getToolLibrary().find(tool => tool.id === 'TIMR')?.name).toBe('Image Reference');
    });

    it('selects a drawn design element in single design-element selection mode', () => {
        const arcElement = new DrawnDesignElement({ id: 'arc-1' });
        arcElement.outputShape = new Arc2D(new Point2D(0, 0), 10, 0, 90);
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer({ designElements: [arcElement] });
        (engine as any).canvas = { node: { style: { cursor: '' } } };
        let selected: unknown;
        engine.beginDesignAreaSelection(DesignAreaSelectMode.DESIGN_ELEMENTS, value => { selected = value; });

        engine.designElementClick({
            target: { closest: () => ({ getAttribute: () => arcElement.id }) }
        } as unknown as MouseEvent);

        expect(selected).toBe(arcElement);
    });

    it('creates text at a rotated offset around the selected reference point', () => {
        const tool = new ToolTextAtPoint('TTAP');
        const designElement = new DrawnDesignElement({ id: 'text-1' });
        const pivot = new ReferencePoint2D(new Point2D(10, 20), 'anchor');

        const output = tool.execute(designElement, {
            At: pivot,
            X: 4,
            Y: 0,
            Angle: 90,
            Text: 'Grainline'
        }) as Text2D;

        expect(output).toBeInstanceOf(Text2D);
        expect(output.text).toBe('Grainline');
        expect(output.position.x).toBeCloseTo(10);
        expect(output.position.y).toBeCloseTo(24);
        expect(output.rotationD).toBe(90);
        expect(output.rotationPivot).toEqual(pivot.point);
        expect(designElement.outputShape).toBe(output);
        expect(designElement.getReferencePoint()).toEqual(output.position);
    });

    it('creates a printed cross marker and labels its offset center', () => {
        const tool = new ToolPrintedMarkerPoint('TPMP');
        const designElement = new DrawnDesignElement({ id: 'printed-marker' });
        const source = new ReferencePoint2D(new Point2D(10, 20), 'source');

        const output = tool.execute(designElement, {
            At: source,
            MarkerSize: 5,
            Label: 'P1',
            LabelAngle: 35,
            OffsetX: 3,
            OffsetY: -2
        }) as ShapeGroup2D;

        const horizontal = output.shapes.get('Horizontal') as Line2D;
        const vertical = output.shapes.get('Vertical') as Line2D;
        const label = output.shapes.get('Label') as Text2D;
        expect(horizontal.start).toEqual(new Point2D(10.5, 18));
        expect(horizontal.end).toEqual(new Point2D(15.5, 18));
        expect(vertical.start).toEqual(new Point2D(13, 15.5));
        expect(vertical.end).toEqual(new Point2D(13, 20.5));
        expect(label.text).toBe('P1');
        expect(label.position).toEqual(new Point2D(17.5, 13.5));
        expect(label.rotationD).toBe(35);
        expect(label.rotationPivot).toEqual(new Point2D(13, 18));
        expect(designElement.outputShape).toBe(output);
        expect(designElement.getReferencePoint()).toEqual(new Point2D(13, 18));
    });

    it('uses the documented printed marker defaults and rejects invalid size', () => {
        const tool = new ToolPrintedMarkerPoint('TPMP');
        expect(tool.toolParameters.map(parameter => [parameter.id, parameter.defaultValue])).toEqual([
            ['At', undefined], ['MarkerSize', 5], ['MarkerType', 0], ['MarkerAngle', 0],
            ['Label', ''], ['LabelAngle', 0], ['OffsetX', 0], ['OffsetY', 0]
        ]);
        expect(() => tool.execute(new DrawnDesignElement({ id: 'invalid-marker' }), {
            At: new ReferencePoint2D(new Point2D(0, 0)),
            MarkerSize: 0,
            Label: '',
            LabelAngle: 0,
            OffsetX: 0,
            OffsetY: 0
        })).toThrow(/positive marker size/);
    });

    it.each([
        [1, [['Horizontal', -8, 0, 0, 0], ['ArrowUpper', -2, -2, 0, 0], ['ArrowLower', -2, 2, 0, 0]]],
        [2, [['Horizontal', -4, 0, 4, 0], ['ArrowUpper', -2, -2, 0, 0], ['ArrowLower', -2, 2, 0, 0],
            ['OpposingArrowUpper', 2, -2, 0, 0], ['OpposingArrowLower', 2, 2, 0, 0]]],
        [3, [['Horizontal', -8, 0, 0, 0], ['ArrowUpper', -2, -2, 0, 0], ['ArrowLower', -2, 2, 0, 0],
            ['Vertical', 0, -4, 0, 4]]]
    ])('creates marker type %i at the offset point and rotates only its lines', (markerType, expectedLines) => {
        const output = new ToolPrintedMarkerPoint('TPMP').execute(new DrawnDesignElement({ id: 'marker' }), {
            At: new ReferencePoint2D(new Point2D(10, 20)),
            MarkerSize: 8, MarkerType: markerType, MarkerAngle: 90,
            Label: 'Label', LabelAngle: 15, OffsetX: 3, OffsetY: -2
        }) as ShapeGroup2D;
        expect(output.shapes.size).toBe(expectedLines.length + 1);
        for (const [name, x1, y1, x2, y2] of expectedLines) {
            const line = output.shapes.get(name as string) as Line2D;
            expect(line.start.x).toBeCloseTo(13 - (y1 as number));
            expect(line.start.y).toBeCloseTo(18 + (x1 as number));
            expect(line.end.x).toBeCloseTo(13 - (y2 as number));
            expect(line.end.y).toBeCloseTo(18 + (x2 as number));
        }
        const label = output.shapes.get('Label') as Text2D;
        expect(label.position).toEqual(new Point2D(19, 12));
        expect(label.rotationD).toBe(15);
    });

    it('rotates a cross and rejects unsupported marker types or angles', () => {
        const tool = new ToolPrintedMarkerPoint('TPMP');
        const element = new DrawnDesignElement({ id: 'marker' });
        const inputs = {
            At: new ReferencePoint2D(new Point2D(0, 0)), MarkerSize: 8,
            Label: '', LabelAngle: 0, OffsetX: 0, OffsetY: 0
        };
        const cross = tool.execute(element, { ...inputs, MarkerAngle: 45 }) as ShapeGroup2D;
        expect((cross.shapes.get('Horizontal') as Line2D).end.x).toBeCloseTo(Math.sqrt(8));
        expect((cross.shapes.get('Horizontal') as Line2D).end.y).toBeCloseTo(Math.sqrt(8));
        const expressionMarker = tool.execute(element, {
            ...inputs, MarkerType: new ValueExpression('1 + 1'), MarkerAngle: new ValueExpression('45 * 2')
        }) as ShapeGroup2D;
        expect(expressionMarker.shapes.get('OpposingArrowUpper')).toBeInstanceOf(Line2D);
        expect((expressionMarker.shapes.get('Horizontal') as Line2D).end.y).toBeCloseTo(4);
        for (const markerType of [-1, 4, 1.5, null]) {
            expect(() => tool.execute(element, { ...inputs, MarkerType: markerType })).toThrow(/Marker type/);
        }
        expect(() => tool.execute(element, { ...inputs, MarkerAngle: Infinity })).toThrow(/marker angle/);
    });

    it('preserves event listeners when design services are reset', () => {
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        const tool = new ToolPointAbsolute('TPA');
        engine.designServices = new DesignServicesContainer({ toolLibrary: [tool] });
        const emitter = engine.designServices.emitter;

        (engine as any).resetDesignServices();

        expect(engine.designServices.emitter).toBe(emitter);
        expect(tool.designServices).toBe(engine.designServices);
    });

    it('emits and tracks the design element owning the clicked reference point', () => {
        const element = new DrawnDesignElement({ id: 'point-1' });
        element.outputShape = new ReferencePoint2D(new Point2D(12, 18), element.id);

        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer({ designElements: [element] });
        const classes = new Set<string>();
        const renderedGroup = {
            addClass: (className: string) => classes.add(className),
            removeClass: (className: string) => classes.delete(className)
        };
        (engine as any).renderedElementGroups = new Map([[element.id, renderedGroup]]);
        (engine as any).previewLayer = new PatternPiecePreviewLayer();
        let emittedPayload: { e: MouseEvent; designElement: DrawnDesignElement } | undefined;
        engine.designServices.emitter.on('User:ElementClicked', payload => {
            emittedPayload = payload;
        });

        const target = {
            closest: () => ({ getAttribute: () => element.id })
        } as unknown as Element;
        const event = { target } as unknown as MouseEvent;

        engine.designElementClick(event);

        expect(engine.selectedDesignElement).toBe(element);
        expect(classes.has('design-element-selected')).toBe(true);
        expect(emittedPayload).toEqual({ e: event, designElement: element });
    });

    it('programmatically selects a created design element', () => {
        const element = new DrawnDesignElement({ id: 'created-point' });
        element.outputShape = new ReferencePoint2D(new Point2D(12, 18), element.id);
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer({ designElements: [element] });
        const classes = new Set<string>();
        (engine as any).renderedElementGroups = new Map([[element.id, {
            addClass: (className: string) => classes.add(className),
            removeClass: (className: string) => classes.delete(className)
        }]]);
        let selected: DrawnDesignElement[] | undefined;
        engine.designServices.emitter.on('User:ElementsSelected', payload => {
            selected = payload.designElements;
        });

        expect(engine.selectDesignElement(element)).toBe(true);

        expect(engine.selectedDesignElement).toBe(element);
        expect(engine.selectedDesignElements).toEqual([element]);
        expect(classes.has('design-element-selected')).toBe(true);
        expect(selected).toEqual([element]);
    });

    it('selects and emits clicks for drawn elements with non-reference-point shapes', () => {
        const element = new DrawnDesignElement({ id: 'arc-1' });
        element.outputShape = new Arc2D(new Point2D(0, 0), 10, 0, 90);
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer({ designElements: [element] });
        const classes = new Set<string>();
        const renderedGroup = {
            addClass: (className: string) => classes.add(className),
            removeClass: (className: string) => classes.delete(className)
        };
        (engine as any).renderedElementGroups = new Map([[element.id, renderedGroup]]);
        (engine as any).previewLayer = new PatternPiecePreviewLayer();
        let selected: DrawnDesignElement | undefined;
        engine.designServices.emitter.on('User:ElementClicked', payload => { selected = payload.designElement; });
        const event = {
            target: { closest: () => ({ getAttribute: () => element.id }) }
        } as unknown as MouseEvent;

        engine.designElementClick(event);

        expect(engine.selectedDesignElement).toBe(element);
        expect(classes.has('design-element-selected')).toBe(true);
        expect(selected).toBe(element);
    });

    it('only completes reference-point selection when an existing reference point is clicked', () => {
        const element = new DrawnDesignElement({ id: 'point-1' });
        const referencePoint = new ReferencePoint2D(new Point2D(12, 18), element.id);
        element.outputShape = referencePoint;
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer({ designElements: [element] });
        (engine as any).canvas = { node: { style: { cursor: '' } } };
        let selected: unknown;
        engine.beginDesignAreaSelection(DesignAreaSelectMode.REFERENCE_POINT, value => { selected = value; });

        engine.designElementClick({ target: { closest: () => null } } as unknown as MouseEvent);
        expect(selected).toBeUndefined();

        const target = { closest: () => ({ getAttribute: () => element.id }) } as unknown as Element;
        engine.designElementClick({ target } as unknown as MouseEvent);

        expect(selected).toBe(referencePoint);
    });

    it('selects the exposed center anchor of a non-point shape', () => {
        const element = new DrawnDesignElement({ id: 'arc-1' });
        element.outputShape = new Arc2D(new Point2D(8, 12), 5, 0, 90);
        element.setReferencePoint(new Point2D(8, 12));
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer({ designElements: [element] });
        (engine as any).canvas = { node: { style: { cursor: '' } } };
        let selected: unknown;
        engine.beginDesignAreaSelection(DesignAreaSelectMode.REFERENCE_POINT, value => { selected = value; });

        engine.designElementClick({
            target: { closest: () => ({ getAttribute: () => element.id }) }
        } as unknown as MouseEvent);

        expect(selected).toBeInstanceOf(ReferencePoint2D);
        expect((selected as ReferencePoint2D).point).toEqual(new Point2D(8, 12));
        expect((selected as ReferencePoint2D).label).toBe(element.id);
    });

    it('resolves a translated point anchor to its copy owner, not its source owner', () => {
        const source = new DrawnDesignElement({ id: 'source' });
        source.outputShape = new ReferencePoint2D(new Point2D(1, 2), source.id);
        source.setReferencePoint(new Point2D(1, 2));
        const copy = new DrawnDesignElement({ id: 'copy' });
        copy.outputShape = source.outputShape.transformed(Transform2D.translation(5, -2));
        copy.setReferencePoint(new Point2D(6, 0));
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer({ designElements: [source, copy] });
        (engine as any).canvas = { node: { style: { cursor: '' } } };
        let selected: unknown;
        engine.beginDesignAreaSelection(DesignAreaSelectMode.REFERENCE_POINT, value => { selected = value; });

        engine.designElementClick({
            target: { closest: () => ({ getAttribute: () => copy.id }) }
        } as unknown as MouseEvent);

        const selectedOwner = engine.designServices.designElements.find(
            element => element instanceof DrawnDesignElement && element.id === (selected as ReferencePoint2D).label
        );
        expect(selectedOwner).toBe(copy);
        expect(selectedOwner).not.toBe(source);
    });

    it('marks every valid reference point selectable when no scope is provided', () => {
        const firstPoint = new DrawnDesignElement({ id: 'point-1' });
        const secondPoint = new DrawnDesignElement({ id: 'point-2' });
        firstPoint.outputShape = new ReferencePoint2D(new Point2D(1, 2), firstPoint.id);
        secondPoint.outputShape = new ReferencePoint2D(new Point2D(3, 4), secondPoint.id);
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer({ designElements: [firstPoint, secondPoint] });
        const classes = new Map([firstPoint, secondPoint].map(element => [element.id, new Set<string>()]));
        (engine as any).renderedElementGroups = new Map(Array.from(classes, ([id, classNames]) => [id, {
            addClass: (className: string) => classNames.add(className),
            removeClass: (className: string) => classNames.delete(className)
        }]));
        (engine as any).canvas = { node: { style: { cursor: '' } } };

        engine.beginDesignAreaSelection(DesignAreaSelectMode.REFERENCE_POINT, () => {});

        expect(classes.get(firstPoint.id)?.has('design-element-selectable')).toBe(true);
        expect(classes.get(secondPoint.id)?.has('design-element-selectable')).toBe(true);
    });

    it('only selects elements in scope and removes selectable classes when selection ends', () => {
        const inScope = new DrawnDesignElement({ id: 'in-scope' });
        const outOfScope = new DrawnDesignElement({ id: 'out-of-scope' });
        inScope.outputShape = new ReferencePoint2D(new Point2D(1, 2), inScope.id);
        outOfScope.outputShape = new ReferencePoint2D(new Point2D(3, 4), outOfScope.id);
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer({ designElements: [inScope, outOfScope] });
        const classes = new Map([inScope, outOfScope].map(element => [element.id, new Set<string>()]));
        (engine as any).renderedElementGroups = new Map(Array.from(classes, ([id, classNames]) => [id, {
            addClass: (className: string) => classNames.add(className),
            removeClass: (className: string) => classNames.delete(className)
        }]));
        (engine as any).canvas = { node: { style: { cursor: '' } } };
        let selected: unknown;
        engine.beginDesignAreaSelection(DesignAreaSelectMode.REFERENCE_POINT, value => { selected = value; }, [inScope]);

        expect(classes.get(inScope.id)?.has('design-element-selectable')).toBe(true);
        expect(classes.get(outOfScope.id)?.has('design-element-selectable')).toBe(false);
        const targetFor = (element: DrawnDesignElement) => ({
            target: { closest: () => ({ getAttribute: () => element.id }) }
        } as unknown as MouseEvent);
        engine.designElementClick(targetFor(outOfScope));
        expect(selected).toBeUndefined();

        engine.designElementClick(targetFor(inScope));

        expect(selected).toBe(inScope.outputShape);
        expect(classes.get(inScope.id)?.has('design-element-selectable')).toBe(false);
        expect(classes.get(outOfScope.id)?.has('design-element-selectable')).toBe(false);
    });

    it('selects every rendered element intersecting a drag box', () => {
        const first = new DrawnDesignElement({ id: 'first' });
        const second = new DrawnDesignElement({ id: 'second' });
        const outside = new DrawnDesignElement({ id: 'outside' });
        first.outputShape = new Arc2D(new Point2D(0, 0), 5, 0, 90);
        second.outputShape = new Arc2D(new Point2D(0, 0), 5, 0, 90);
        outside.outputShape = new Arc2D(new Point2D(0, 0), 5, 0, 90);
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer({ designElements: [first, second, outside] });
        const selectedIds = new Map<string, Set<string>>();
        const bounds = new Map([
            [first.id, { x: 1, y: 1, width: 3, height: 3 }],
            [second.id, { x: 8, y: 8, width: 3, height: 3 }],
            [outside.id, { x: 30, y: 30, width: 3, height: 3 }]
        ]);
        (engine as any).renderedElementGroups = new Map([first, second, outside].map(element => {
            const classes = new Set<string>();
            selectedIds.set(element.id, classes);
            return [element.id, {
                node: { getBBox: () => bounds.get(element.id) },
                addClass: (className: string) => classes.add(className),
                removeClass: (className: string) => classes.delete(className)
            }];
        }));
        let selection: DrawnDesignElement[] | undefined;
        engine.designServices.emitter.on('User:ElementsSelected', payload => { selection = payload.designElements; });

        const result = engine.selectDesignElementsInBox({ minX: 0, minY: 0, maxX: 10, maxY: 10 });

        expect(result).toEqual([first, second]);
        expect(selection).toEqual([first, second]);
        expect(selectedIds.get(first.id)?.has('design-element-selected')).toBe(true);
        expect(selectedIds.get(second.id)?.has('design-element-selected')).toBe(true);
        expect(selectedIds.get(outside.id)?.has('design-element-selected')).toBe(false);
    });

    it('uses only a reference point marker and label for drag-box selection', () => {
        const point = new DrawnDesignElement({ id: 'point' });
        point.outputShape = new ReferencePoint2D(new Point2D(1, 1), point.id);
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer({ designElements: [point] });
        (engine as any).selectedDesignElements = [];
        (engine as any).renderedElementGroups = new Map([[point.id, {
            node: {
                getBBox: () => ({ x: 0, y: 0, width: 100, height: 100 }),
                querySelectorAll: () => [
                    { getBBox: () => ({ x: 0, y: 0, width: 2, height: 2 }) },
                    { getBBox: () => ({ x: 5, y: 0, width: 10, height: 3 }) }
                ]
            },
            addClass: () => {},
            removeClass: () => {}
        }]]);

        expect(engine.selectDesignElementsInBox({ minX: 45, minY: 45, maxX: 55, maxY: 55 })).toEqual([]);
        expect(engine.selectDesignElementsInBox({ minX: 0, minY: 0, maxX: 1, maxY: 1 })).toEqual([point]);
        expect(engine.selectDesignElementsInBox({ minX: 8, minY: 1, maxX: 9, maxY: 2 })).toEqual([point]);
    });

    it('restricts drag selection to an active multiple-select scope', () => {
        const inScope = new DrawnDesignElement({ id: 'in-scope' });
        const outOfScope = new DrawnDesignElement({ id: 'out-of-scope' });
        inScope.outputShape = new ReferencePoint2D(new Point2D(1, 1), inScope.id);
        outOfScope.outputShape = new ReferencePoint2D(new Point2D(2, 2), outOfScope.id);
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer({ designElements: [inScope, outOfScope] });
        (engine as any).canvas = { node: { style: { cursor: '' } } };
        (engine as any).selectionOverlayGroup = { clear: () => {} };
        (engine as any).renderedElementGroups = new Map([inScope, outOfScope].map(element => [element.id, {
            node: {
                getBBox: () => ({ x: 0, y: 0, width: 5, height: 5 }),
                querySelectorAll: () => [{ getBBox: () => ({ x: 0, y: 0, width: 5, height: 5 }) }]
            },
            addClass: () => {},
            removeClass: () => {}
        }]));
        engine.beginDesignAreaSelection(DesignAreaSelectMode.REFERENCE_POINT, () => {}, [inScope], { allowMultiple: true });

        expect(engine.selectDesignElementsInBox({ minX: 0, minY: 0, maxX: 10, maxY: 10 })).toEqual([inScope]);
    });

    it('toggles points and arcs with individual clicks during multi-selection', () => {
        const point = new DrawnDesignElement({ id: 'point' });
        const arc = new DrawnDesignElement({ id: 'arc' });
        const outOfScope = new DrawnDesignElement({ id: 'out-of-scope' });
        point.outputShape = new ReferencePoint2D(new Point2D(2, 2), point.id);
        arc.outputShape = new Arc2D(new Point2D(20, 20), 5, 0, 90);
        outOfScope.outputShape = new Arc2D(new Point2D(3, 3), 1, 0, 90);
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer({ designElements: [point, arc, outOfScope] });
        (engine as any).canvas = { node: { style: { cursor: '' } } };
        (engine as any).selectionOverlayGroup = { clear: () => {} };
        (engine as any).renderedElementGroups = new Map([point, arc, outOfScope].map(element => [element.id, {
            node: {
                getBBox: () => element === point
                    ? { x: 1, y: 1, width: 2, height: 2 }
                    : element === arc
                        ? { x: 19, y: 19, width: 2, height: 2 }
                        : { x: 2, y: 2, width: 2, height: 2 },
                querySelectorAll: () => element === point
                    ? [{ getBBox: () => ({ x: 1, y: 1, width: 2, height: 2 }) }]
                    : []
            },
            addClass: () => {},
            removeClass: () => {}
        }]));
        let completedSelection: DrawnDesignElement[] | undefined;
        engine.beginDesignElementsSelection(elements => { completedSelection = elements; }, [], [point, arc]);

        engine.designElementClick({
            target: { closest: () => ({ getAttribute: () => arc.id }) }
        } as unknown as MouseEvent);
        engine.designElementClick({
            target: { closest: () => ({ getAttribute: () => point.id }) }
        } as unknown as MouseEvent);
        engine.selectDesignElementsInBox({ minX: 0, minY: 0, maxX: 5, maxY: 5 });
        engine.designElementClick({
            target: { closest: () => ({ getAttribute: () => arc.id }) }
        } as unknown as MouseEvent);

        expect(completedSelection).toBeUndefined();
        expect(engine.completeDesignElementsSelection()).toBe(true);
        expect(completedSelection).toEqual([point]);

        engine.beginDesignElementsSelection(() => {}, [arc], [point, arc]);
        (engine as any).pendingClickElementId = arc.id;
        engine.designElementClick({
            target: { closest: () => null }
        } as unknown as MouseEvent);
        expect((engine as any).activeDesignAreaSelection.selectedElements).toEqual([]);
        (engine as any).pendingClickElementId = point.id;
        engine.designElementClick({
            target: { closest: () => null }
        } as unknown as MouseEvent);
        expect((engine as any).activeDesignAreaSelection.selectedElements).toEqual([point]);
    });

    it('returns a design-space point when a location is selected', () => {
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer();
        (engine as any).canvas = {
            node: { style: { cursor: '' } },
            point: (x: number, y: number) => ({ x: x / 2, y: y / 4 })
        };
        let selected: unknown;
        engine.beginDesignAreaSelection(DesignAreaSelectMode.REFERENCE_POINT_OR_LOCATION, value => { selected = value; });

        engine.designElementClick({
            target: { closest: () => null },
            clientX: 100,
            clientY: 80,
            shiftKey: false
        } as unknown as MouseEvent);
        expect(selected).toBeUndefined();

        engine.designElementClick({
            target: { closest: () => null },
            clientX: 100,
            clientY: 80,
            shiftKey: true
        } as unknown as MouseEvent);

        expect(selected).toEqual(new Point2D(50, 20));
    });

    it('creates a location from Shift+primary pointer-down but not an unmodified primary down', () => {
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer();
        (engine as any).canvas = {
            node: { style: { cursor: '' } },
            point: (x: number, y: number) => ({ x: x / 2, y: y / 4 })
        };
        let selected: unknown;
        engine.beginDesignAreaSelection(DesignAreaSelectMode.REFERENCE_POINT_OR_LOCATION, value => { selected = value; });
        const pointerEvent = (button: number, shiftKey: boolean) => ({
            button,
            shiftKey,
            altKey: false,
            target: null,
            clientX: 100,
            clientY: 80,
            preventDefault: () => {}
        } as unknown as PointerEvent);

        expect((engine as any).handleDesignAreaPointerDown(pointerEvent(0, false))).toBe(true);
        expect(selected).toBeUndefined();

        expect((engine as any).handleDesignAreaPointerDown(pointerEvent(0, true))).toBe(true);
        expect(selected).toEqual(new Point2D(50, 20));
    });

    it('supports a configurable modifier for location picks', () => {
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer();
        (engine as any).canvas = {
            node: { style: { cursor: '' } },
            point: (x: number, y: number) => ({ x, y })
        };
        let selected: unknown;
        engine.beginDesignAreaSelection(
            DesignAreaSelectMode.REFERENCE_POINT_OR_LOCATION,
            value => { selected = value; },
            undefined,
            { locationModifierKey: 'altKey' }
        );

        engine.designElementClick({
            target: { closest: () => null },
            clientX: 8,
            clientY: 12,
            altKey: true
        } as unknown as MouseEvent);

        expect(selected).toEqual(new Point2D(8, 12));
    });

    it('returns an existing point in reference-point-or-location mode', () => {
        const element = new DrawnDesignElement({ id: 'point-1' });
        const referencePoint = new ReferencePoint2D(new Point2D(12, 18), element.id);
        element.outputShape = referencePoint;
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer({ designElements: [element] });
        (engine as any).canvas = { node: { style: { cursor: '' } } };
        let selected: unknown;
        engine.beginDesignAreaSelection(DesignAreaSelectMode.REFERENCE_POINT_OR_LOCATION, value => { selected = value; });

        const target = { closest: () => ({ getAttribute: () => element.id }) } as unknown as Element;
        engine.designElementClick({ target } as unknown as MouseEvent);

        expect(selected).toBe(referencePoint);
    });

    it('adds and removes the hovered class as the pointer enters and leaves an element', () => {
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        const classes = new Set<string>();
        const renderedGroup = {
            addClass: (className: string) => classes.add(className),
            removeClass: (className: string) => classes.delete(className)
        };
        (engine as any).renderedElementGroups = new Map([['point-1', renderedGroup]]);

        const target = {
            closest: () => ({ getAttribute: () => 'point-1' })
        } as unknown as Element;
        const event = { target, relatedTarget: null } as unknown as PointerEvent;

        engine.designElementHover(event, true);
        expect(classes.has('design-element-hovered')).toBe(true);

        engine.designElementHover(event, false);
        expect(classes.has('design-element-hovered')).toBe(false);
    });

    it('executes the changed element before dependants and redraws both', () => {
        const changedElement = new DrawnDesignElement({ id: 'changed' });
        const dependantElement = new DrawnDesignElement({ id: 'dependant' });
        const designServices = new DesignServicesContainer({ designElements: [changedElement, dependantElement] });
        designServices.designElementGraph.addDependency(dependantElement.id, changedElement);

        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = designServices;
        const updates: string[] = [];
        changedElement.executeOrderedUpdate = () => updates.push(`update:${changedElement.id}`);
        dependantElement.executeOrderedUpdate = () => updates.push(`update:${dependantElement.id}`);
        (engine as any).renderDesignElement = (element: DrawnDesignElement) => updates.push(`render:${element.id}`);

        engine.applyDataChange(changedElement);

        expect(updates).toEqual([
            'update:changed',
            'render:changed',
            'update:dependant',
            'render:dependant'
        ]);
    });

    it('creates persistent translated copies that update with and protect their sources', () => {
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer();
        engine.loadTools();
        const board = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const designFile = new DesignFile({ designServices: engine.designServices, designBoards: [board] });
        engine.currentDesignFile = designFile;
        engine.currentDesignBoard = board;
        (engine as any).renderedElementGroups = new Map();
        engine.applyDataChange = (updatedElement: any) => {
            for (const element of engine.designServices.getOrderedUpdateListForElement(updatedElement)) {
                element.executeOrderedUpdate(false);
            }
        };

        const pointTool = engine.getToolLibrary().find(tool => tool instanceof ToolPointAbsolute)!;
        const sourcePoint = designFile.addNewDrawnDesignElement(pointTool, board) as DrawnDesignElement;
        sourcePoint.name = 'Origin';
        sourcePoint.setInputParameterValue('X', 2, false);
        sourcePoint.setInputParameterValue('Y', 3, false);
        sourcePoint.executeOrderedUpdate();
        const arcTool = engine.getToolLibrary().find(tool => tool instanceof ToolArcFromCenterRadiusAngles)!;
        const sourceArc = designFile.addNewDrawnDesignElement(arcTool, board) as DrawnDesignElement;
        sourceArc.name = 'Arc';
        sourceArc.setInputParameterValue('Center', sourcePoint, false);
        sourceArc.setInputParameterValue('Radius', 4, false);
        sourceArc.setInputParameterValue('StartAngle', 0, false);
        sourceArc.setInputParameterValue('EndAngle', 90, false);
        sourceArc.executeOrderedUpdate();

        const copies = engine.createTranslatedCopies([sourcePoint, sourceArc], 5, -2);
        const operation = designFile.designElements.find(
            element => element instanceof TransformOperationElement &&
                element.sourceElements.includes(sourcePoint) && element.sourceElements.includes(sourceArc)
        ) as TransformOperationElement;

        expect(copies).toHaveLength(2);
        expect(new Set(copies.map(copy => copy.id)).size).toBe(2);
        expect(operation).toBeInstanceOf(TransformOperationElement);
        expect(operation.id).not.toBe(operation.operationToolId);
        expect(copies[0].name).toBe(`${copies[0].id} [${operation.id}, ${sourcePoint.id}]`);
        expect(copies[1].name).toBe(`${copies[1].id} [${operation.id}, ${sourceArc.id}]`);
        expect((copies[0].outputShape as ReferencePoint2D).label).toBe(copies[0].name);
        expect(copies[0].getReferencePoint()).toEqual(new Point2D(7, 1));
        expect(copies[1].outputShape).toBeInstanceOf(Arc2D);
        expect((copies[1].outputShape as Arc2D).center).toEqual(new Point2D(7, 1));
        expect(sourcePoint.getReferencePoint()).toEqual(new Point2D(2, 3));
        expect(engine.designServices.designElementGraph.getDependencies(copies[0].id)).toEqual([sourcePoint, operation]);
        expect(engine.designServices.designElementGraph.getDependencies(operation.id)).toEqual([sourcePoint, sourceArc]);
        expect(engine.deleteDesignElement(sourcePoint)).toBe(false);

        const [nestedCopy] = engine.createTranslatedCopies([copies[0]], 1, 2);
        const nestedOperation = designFile.designElements.find(
            element => element instanceof TransformOperationElement && element.sourceElements[0] === copies[0]
        ) as TransformOperationElement;
        expect(nestedCopy.name).toBe(`${nestedCopy.id} [${nestedOperation.id}, ${copies[0].id}]`);
        expect(nestedCopy.name).not.toContain(sourcePoint.id);

        sourcePoint.setInputParameterValue('X', 8, false);
        engine.applyDataChange(sourcePoint);
        expect(copies[0].getReferencePoint()).toEqual(new Point2D(13, 1));
        expect(nestedCopy.getReferencePoint()).toEqual(new Point2D(14, 3));
        expect((copies[1].outputShape as Arc2D).center).toEqual(new Point2D(13, 1));

        operation.setParameterValue('DeltaX', 10);
        engine.applyDataChange(operation);
        expect(copies[0].getReferencePoint()).toEqual(new Point2D(18, 1));
        expect((copies[1].outputShape as Arc2D).center).toEqual(new Point2D(18, 1));

        const restoredServices = new DesignServicesContainer({ toolLibrary: [...engine.designServices.toolLibrary] });
        const restoredFile = DesignFile.fromJSONForLoad(designFile.toJSONForSave(), restoredServices);
        const restoredPointCopy = restoredFile.designElements.find(
            element => element instanceof DrawnDesignElement && element.drawingTool instanceof ToolTranslatedCopy &&
                element.inputParameters.find(input => input.id === 'Source')?.value instanceof DrawnDesignElement &&
                (element.inputParameters.find(input => input.id === 'Source')?.value as DrawnDesignElement).id === sourcePoint.id
        ) as DrawnDesignElement;
            const restoredOperation = restoredPointCopy.inputParameters.find(input => input.id === 'Operation')?.value as TransformOperationElement;
            expect(restoredOperation).toBeInstanceOf(TransformOperationElement);
            expect(restoredPointCopy.name).toBe(`${restoredPointCopy.id} [${restoredOperation.id}, ${sourcePoint.id}]`);
        expect(restoredPointCopy.inputParameters.find(input => input.id === 'Source')?.value)
            .toBe(restoredFile.designElements.find(element => element.id === sourcePoint.id));
        expect(restoredPointCopy.getReferencePoint()).toEqual(new Point2D(18, 1));
        const restoredPoint = restoredFile.designElements.find(element => element.id === sourcePoint.id) as DrawnDesignElement;
        restoredPoint.setInputParameterValue('X', 12, false);
        for (const dependant of restoredServices.getOrderedUpdateListForElement(restoredPoint)) {
            dependant.executeOrderedUpdate(false);
        }
        expect(restoredPointCopy.getReferencePoint()).toEqual(new Point2D(22, 1));

        expect(engine.canDeleteTransformOperation(operation)).toBe(false);
        expect(engine.deleteTransformOperation(operation)).toBe(false);
        expect(engine.deleteDesignElement(nestedCopy)).toBe(true);
        expect(designFile.designElements).not.toContain(nestedOperation);
        expect(engine.canDeleteTransformOperation(operation)).toBe(true);
        expect(engine.deleteTransformOperation(operation)).toBe(true);
        expect(designFile.designElements).not.toContain(copies[0]);
        expect(designFile.designElements).not.toContain(copies[1]);
        expect(designFile.designElements).not.toContain(operation);
        expect(engine.deleteDesignElement(operation)).toBe(false);
        expect(engine.deleteDesignElement(sourceArc)).toBe(true);
        expect(engine.deleteDesignElement(sourcePoint)).toBe(true);
    });

    it('creates associative rotated and reflected copies using selected reference points', () => {
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer();
        engine.loadTools();
        const board = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const designFile = new DesignFile({ designServices: engine.designServices, designBoards: [board] });
        engine.currentDesignFile = designFile;
        engine.currentDesignBoard = board;
        (engine as any).renderedElementGroups = new Map();
        engine.applyDataChange = (updatedElement: any) => {
            for (const element of engine.designServices.getOrderedUpdateListForElement(updatedElement)) {
                element.executeOrderedUpdate(false);
            }
        };

        const addPoint = (id: string, x: number, y: number) => {
            const pointTool = engine.getToolLibrary().find(tool => tool instanceof ToolPointAbsolute)!;
            const element = new DrawnDesignElement({
                id,
                designBoard: board,
                designServices: engine.designServices,
                drawingToolId: pointTool.id,
                drawingTool: pointTool,
                inputParameters: [{ id: 'X', value: x }, { id: 'Y', value: y }]
            });
            element.executeOrderedUpdate();
            designFile.addDesignElement(element);
            return element;
        };
        const sourcePoint = addPoint('source-point', 2, 0);
        const arcTool = engine.getToolLibrary().find(tool => tool instanceof ToolArcFromCenterRadiusAngles)!;
        const sourceArc = new DrawnDesignElement({
            id: 'source-arc',
            designBoard: board,
            designServices: engine.designServices,
            drawingToolId: arcTool.id,
            drawingTool: arcTool,
            inputParameters: [
                { id: 'Center', value: sourcePoint },
                { id: 'Radius', value: 3 },
                { id: 'StartAngle', value: 0 },
                { id: 'EndAngle', value: 90 }
            ]
        });
        sourceArc.executeOrderedUpdate();
        designFile.addDesignElement(sourceArc);
        const center = addPoint('center', 0, 0);
        const alternateCenter = addPoint('alternate-center', 1, 0);
        const [rotatedPoint, rotatedArc] = engine.createTransformedCopies(
            'TROTATE', [sourcePoint, sourceArc], { Angle: 90 }, [center]
        );
        expect(rotatedPoint.getReferencePoint().x).toBeCloseTo(0);
        expect(rotatedPoint.getReferencePoint().y).toBeCloseTo(2);
        expect((rotatedArc.outputShape as Arc2D).center.x).toBeCloseTo(0);
        expect((rotatedArc.outputShape as Arc2D).center.y).toBeCloseTo(2);
        const rotationOperation = engine.designServices.designElements.find(
            element => element instanceof TransformOperationElement && element.operationToolId === 'TROTATE'
        ) as TransformOperationElement;
        expect(rotationOperation.referenceElements).toEqual([center]);
        expect(rotationOperation.referenceElementParameterIds).toEqual(['Center']);
        expect(engine.designServices.designElementGraph.getDependencies(rotationOperation.id)).toContain(center);
        rotationOperation.setReferenceElement('Center', alternateCenter);
        engine.applyDataChange(rotationOperation);
        expect(rotatedPoint.getReferencePoint().x).toBeCloseTo(1);
        expect(rotatedPoint.getReferencePoint().y).toBeCloseTo(1);
        expect(engine.designServices.designElementGraph.getDependencies(rotationOperation.id)).toContain(alternateCenter);
        expect(engine.designServices.designElementGraph.getDependencies(rotationOperation.id)).not.toContain(center);

        const linePointA = addPoint('line-a', 0, 1);
        const linePointB = addPoint('line-b', 5, 1);
        const [reflectedPoint, reflectedArc] = engine.createTransformedCopies(
            'TREFLECT', [sourcePoint, sourceArc], {}, [linePointA, linePointB]
        );
        expect(reflectedPoint.getReferencePoint()).toEqual(new Point2D(2, 2));
        expect((reflectedArc.outputShape as Arc2D).center).toEqual(new Point2D(2, 2));
        expect((reflectedArc.outputShape as Arc2D).sweepDirection).toBe(-1);
        const reflectionOperation = engine.designServices.designElements.find(
            element => element instanceof TransformOperationElement && element.operationToolId === 'TREFLECT'
        ) as TransformOperationElement;
        expect(reflectionOperation.referenceElements).toEqual([linePointA, linePointB]);
        expect(reflectionOperation.referenceElementParameterIds).toEqual(['LinePointA', 'LinePointB']);
        expect(engine.designServices.designElementGraph.getDependencies(reflectionOperation.id)).toEqual([
            sourcePoint, sourceArc, linePointA, linePointB
        ]);

        const restoredEngine = Object.create(PatternEngine.prototype) as PatternEngine;
        restoredEngine.designServices = new DesignServicesContainer();
        restoredEngine.loadTools();
        const savedDesign = JSON.parse(designFile.toJSONForSave());
        expect(savedDesign.designElements.map((element: any) => element.id)).toContain(alternateCenter.id);
        expect(savedDesign.designElements.find((element: any) => element.id === rotationOperation.id).referenceElementIds)
            .toContain(alternateCenter.id);
        const usedToolIds = [...new Set<string>(savedDesign.designElements.flatMap((element: any) => {
            if (element.type === 'drawn-design-element') return [element.drawingToolId];
            if (element.type === 'transform-operation-element') return [element.operationToolId];
            return [];
        }))].sort();
        expect(savedDesign.toolVersions).toEqual(Object.fromEntries(usedToolIds.map(toolId => [toolId, 1])));
        savedDesign.toolVersions = Object.fromEntries(usedToolIds.map(toolId => [toolId, 999]));
        const restoredFile = DesignFile.fromJSONForLoad(
            savedDesign,
            restoredEngine.designServices
        );
        expect(restoredFile.toJSONDataForSave().toolVersions)
            .toEqual(Object.fromEntries(usedToolIds.map(toolId => [toolId, 1])));
        const restoredReflection = restoredFile.designElements.find(
            element => element instanceof TransformOperationElement && element.operationToolId === 'TREFLECT'
        ) as TransformOperationElement;
        expect(restoredReflection.referenceElementParameterIds).toEqual(['LinePointA', 'LinePointB']);
        expect(restoredReflection.referenceElements.map(element => element.id)).toEqual([linePointA.id, linePointB.id]);
    });

    it('translates then rotates copies around the translated reference point or source centroid', () => {
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer();
        engine.loadTools();
        const board = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const designFile = new DesignFile({ designServices: engine.designServices, designBoards: [board] });
        engine.currentDesignFile = designFile;
        engine.currentDesignBoard = board;
        (engine as any).renderedElementGroups = new Map();
        engine.applyDataChange = (updatedElement: any) => {
            for (const element of engine.designServices.getOrderedUpdateListForElement(updatedElement)) {
                element.executeOrderedUpdate(false);
            }
        };
        const addPoint = (id: string, x: number, y: number) => {
            const pointTool = engine.getToolLibrary().find(tool => tool instanceof ToolPointAbsolute)!;
            const element = new DrawnDesignElement({
                id,
                designBoard: board,
                designServices: engine.designServices,
                drawingToolId: pointTool.id,
                drawingTool: pointTool,
                inputParameters: [{ id: 'X', value: x }, { id: 'Y', value: y }]
            });
            element.executeOrderedUpdate();
            designFile.addDesignElement(element);
            return element;
        };
        const first = addPoint('source-a', 0, 0);
        const second = addPoint('source-b', 2, 0);

        const [firstCopy, secondCopy] = engine.createTransformedCopies(
            'TTRANSLATEANDROTATE',
            [first, second],
            {
                Distance: 5,
                TranslationAngle: 0,
                RotationAngle: 90
            }
        );
        expect(firstCopy.getReferencePoint().x).toBeCloseTo(6);
        expect(firstCopy.getReferencePoint().y).toBeCloseTo(-1);
        expect(secondCopy.getReferencePoint().x).toBeCloseTo(6);
        expect(secondCopy.getReferencePoint().y).toBeCloseTo(1);

        const operation = engine.designServices.designElements.find(
            element => element instanceof TransformOperationElement &&
                element.operationToolId === 'TTRANSLATEANDROTATE'
        ) as TransformOperationElement;
        expect(operation.referenceElements).toEqual([]);
        expect(engine.designServices.designElementGraph.getDependencies(operation.id)).toEqual([first, second]);
        second.setInputParameterValue('X', 4, false);
        engine.applyDataChange(second);
        expect(firstCopy.getReferencePoint().x).toBeCloseTo(7);
        expect(firstCopy.getReferencePoint().y).toBeCloseTo(-2);
        expect(secondCopy.getReferencePoint().x).toBeCloseTo(7);
        expect(secondCopy.getReferencePoint().y).toBeCloseTo(2);

        const center = addPoint('rotation-center', 0, 0);
        const [customCenterCopy] = engine.createTransformedCopies(
            'TTRANSLATEANDROTATE',
            [first],
            {
                Distance: 5,
                TranslationAngle: 0,
                RotationAngle: 90,
                TranslateRotationReferencePoint: false
            },
            [center]
        );
        expect(customCenterCopy.getReferencePoint().x).toBeCloseTo(0);
        expect(customCenterCopy.getReferencePoint().y).toBeCloseTo(5);
        const customOperation = engine.designServices.designElements.find(
            element => element instanceof TransformOperationElement &&
                element.operationToolId === 'TTRANSLATEANDROTATE' &&
                element.referenceElements.includes(center)
        ) as TransformOperationElement;
        expect(customOperation.referenceElementParameterIds).toEqual(['Center']);
        expect(engine.designServices.designElementGraph.getDependencies(customOperation.id)).toContain(center);

        customOperation.setParameterValue('TranslateRotationReferencePoint', true);
        engine.applyDataChange(customOperation);
        expect(customCenterCopy.getReferencePoint().x).toBeCloseTo(5);
        expect(customCenterCopy.getReferencePoint().y).toBeCloseTo(0);
        customOperation.removeReferenceElement('Center');
        engine.applyDataChange(customOperation);
        expect(customOperation.referenceElements).toEqual([]);
        expect(engine.designServices.designElementGraph.getDependencies(customOperation.id)).toEqual([first]);
    });

    it('accepts decimal and expression values for associative transform parameters', () => {
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer();
        engine.loadTools();
        const board = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const designFile = new DesignFile({ designServices: engine.designServices, designBoards: [board] });
        engine.currentDesignFile = designFile;
        engine.currentDesignBoard = board;
        (engine as any).renderedElementGroups = new Map();
        (engine as any).renderDesignElement = () => {};
        engine.applyDataChange = (updatedElement: any) => {
            for (const element of engine.designServices.getOrderedUpdateListForElement(updatedElement)) {
                element.executeOrderedUpdate(false);
            }
        };
        const rotationAngle = engine.saveDesignParameterElement('1', 'rotationAngle', '', '45.6');
        const translationDistance = engine.saveDesignParameterElement('2', 'translationDistance', '', '2.5');
        const addPoint = (id: string, x: number, y: number) => {
            const pointTool = engine.getToolLibrary().find(tool => tool instanceof ToolPointAbsolute)!;
            const element = new DrawnDesignElement({
                id,
                designBoard: board,
                designServices: engine.designServices,
                drawingToolId: pointTool.id,
                drawingTool: pointTool,
                inputParameters: [{ id: 'X', value: x }, { id: 'Y', value: y }]
            });
            element.executeOrderedUpdate();
            designFile.addDesignElement(element);
            return element;
        };
        const source = addPoint('source', 1, 0);
        const center = addPoint('center', 0, 0);

        const [rotated] = engine.createTransformedCopies(
            'TROTATE', [source], { Angle: '=params.rotationAngle' }, [center]
        );
        expect(rotated.getReferencePoint().x).toBeCloseTo(Math.cos(45.6 * Math.PI / 180));
        expect(rotated.getReferencePoint().y).toBeCloseTo(Math.sin(45.6 * Math.PI / 180));
        const rotationOperation = engine.designServices.designElements.find(
            element => element instanceof TransformOperationElement &&
                element.operationToolId === 'TROTATE'
        ) as TransformOperationElement;
        expect(rotationOperation.parameters.Angle).toBeInstanceOf(ValueExpression);
        expect(engine.designServices.designElementGraph.getDependencies(rotationOperation.id)).toContain(rotationAngle);

        const [translated] = engine.createTransformedCopies(
            'TTRANSLATE', [source], { DeltaX: '=params.translationDistance', DeltaY: 0 }
        );
        expect(translated.getReferencePoint().x).toBeCloseTo(3.5);
        const translationOperation = engine.designServices.designElements.find(
            element => element instanceof TransformOperationElement &&
                element.operationToolId === 'TTRANSLATE'
        ) as TransformOperationElement;
        translationOperation.setParameterValue('DeltaX', '-');
        expect(translationOperation.parameters.DeltaX).toBe('-');
        translationOperation.setParameterValue('DeltaX', '-45.6');
        engine.applyDataChange(translationOperation);
        expect(translated.getReferencePoint().x).toBeCloseTo(-44.6);

        const [combined] = engine.createTransformedCopies(
            'TTRANSLATEANDROTATE',
            [source],
            {
                Distance: '=params.translationDistance',
                TranslationAngle: 0,
                RotationAngle: '=params.rotationAngle',
                TranslateRotationReferencePoint: false
            },
            [center]
        );
        expect(combined.getReferencePoint().x).toBeCloseTo(3.5 * Math.cos(45.6 * Math.PI / 180));
        expect(combined.getReferencePoint().y).toBeCloseTo(3.5 * Math.sin(45.6 * Math.PI / 180));

        engine.saveDesignParameterElement(rotationAngle.id, 'rotationAngle', '', '90');
        expect(rotated.getReferencePoint().x).toBeCloseTo(0);
        expect(rotated.getReferencePoint().y).toBeCloseTo(1);
        expect(combined.getReferencePoint().x).toBeCloseTo(0);
        expect(combined.getReferencePoint().y).toBeCloseTo(3.5);

        const restoredEngine = Object.create(PatternEngine.prototype) as PatternEngine;
        restoredEngine.designServices = new DesignServicesContainer();
        restoredEngine.loadTools();
        const restoredFile = DesignFile.fromJSONForLoad(
            JSON.parse(designFile.toJSONForSave()),
            restoredEngine.designServices
        );
        const restoredOperation = restoredFile.designElements.find(
            element => element instanceof TransformOperationElement &&
                element.operationToolId === 'TROTATE'
        ) as TransformOperationElement;
        expect(restoredOperation.parameters.Angle).toBeInstanceOf(ValueExpression);
    });
});

describe('PatternEngine design style operations', () => {
    it('creates and edits design styles while rerendering elements that use them', () => {
        const designStyle = new DesignStyle({
            styleName: 'Original',
            styleDescriptor: new LineStyleDescriptor({ lineColor: '#112233', lineWidth: 1 })
        });
        const element = new DrawnDesignElement({ id: 'element', designStyle });
        const piece = new PatternPieceElement({ id: 'piece', boundaryStyleName: 'Original' });
        const designServices = new DesignServicesContainer({ designElements: [element] });
        const designFile = { styles: [designStyle], designElements: [element, piece] } as DesignFile;
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = designServices;
        engine.currentDesignFile = designFile;
        const rendered: string[] = [];
        (engine as any).renderDesignElement = (item: DrawnDesignElement) => rendered.push(item.id);

        const saved = engine.saveDesignStyle(
            'Renamed',
            new LineStyleDescriptor({ lineColor: '#abcdef', lineWidth: 2 }),
            'Original'
        );

        expect(saved).toBe(designStyle);
        expect(designStyle.styleName).toBe('Renamed');
        expect(piece.boundaryStyleName).toBe('Renamed');
        expect(element.getEffectiveStyle().lineColor).toBe('#abcdef');
        expect(rendered).toEqual(['element']);
    });

    it('deletes styles and preserves their appearance as local style', () => {
        const designStyle = new DesignStyle({
            styleName: 'Accent',
            styleDescriptor: new LineStyleDescriptor({ lineColor: '#445566', lineWidth: 2, dashStyle: '4 2' })
        });
        const element = new DrawnDesignElement({ id: 'element', designStyle });
        const piece = new PatternPieceElement({ id: 'piece', boundaryStyleName: 'Accent' });
        const designFile = { styles: [designStyle], designElements: [element, piece], deleteStyle(name: string) {
            this.styles = this.styles.filter(style => style.styleName !== name);
        } } as unknown as DesignFile;
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer({ designElements: [element] });
        engine.currentDesignFile = designFile;
        const rendered: string[] = [];
        (engine as any).renderDesignElement = (item: DrawnDesignElement) => rendered.push(item.id);

        expect(engine.deleteDesignStyle('Accent')).toBe(true);
        expect(designFile.styles).toEqual([]);
        expect(element.designStyle).toBeUndefined();
        expect(piece.boundaryStyleName).toBe('');
        expect(element.localStyle).toMatchObject({ lineColor: '#445566', lineWidth: 2, dashStyle: '4 2' });
        expect(rendered).toEqual(['element']);
    });
});

describe('PatternEngine design layers', () => {
    it('changes layer visibility without rerendering or changing draw order, and unassigns elements on deletion', () => {
        const hiddenLayer = new DesignLayer({ layerName: 'Draft' });
        const layerToDelete = new DesignLayer({ layerName: 'Temporary' });
        const element = new DrawnDesignElement({ id: 'element', designLayers: [hiddenLayer, layerToDelete] });
        const designFile = {
            layers: [hiddenLayer, layerToDelete],
            designElements: [element],
            addLayer(layer: DesignLayer) {
                this.layers.push(layer);
            },
            deleteLayer(layerName: string) {
                this.layers = this.layers.filter(layer => layer.layerName !== layerName);
            }
        } as unknown as DesignFile;
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.currentDesignFile = designFile;
        const visibility: string[] = [];
        const elementGroup = {
            attr(name: string, value: string) {
                if (name === 'visibility' || name === 'display') visibility.push(`${name}:${value}`);
                return this;
            }
        };
        (engine as any).renderedElementGroups = new Map([[element.id, elementGroup]]);
        (engine as any).renderDesignElement = () => {
            throw new Error('Layer changes must not rerender or reorder design elements.');
        };

        expect(engine.setDesignLayerVisibility('Draft', false)).toBe(true);
        expect(engine.setDesignLayerVisibility('Draft', true)).toBe(true);
        expect(engine.deleteDesignLayer('Temporary')).toBe(true);

        expect(visibility).toEqual([
            'visibility:hidden', 'display:none',
            'visibility:visible', 'display:inline',
            'visibility:visible', 'display:inline'
        ]);
        expect(element.designLayers).toEqual([hiddenLayer]);
        expect(designFile.layers).toEqual([hiddenLayer]);
    });

    it('validates layer names and supports selection of hidden elements through non-canvas methods', () => {
        const layer = new DesignLayer({ layerName: 'Hidden', visible: false });
        const element = new DrawnDesignElement({ id: 'element', designLayers: [layer] });
        element.outputShape = new ReferencePoint2D(new Point2D(0, 0), element.id);
        const designServices = new DesignServicesContainer({ designElements: [element] });
        const designFile = {
            layers: [layer],
            designElements: [element],
            addLayer(savedLayer: DesignLayer) {
                this.layers.push(savedLayer);
            }
        } as unknown as DesignFile;
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = designServices;
        engine.currentDesignFile = designFile;
        engine.selectedDesignElements = [];
        (engine as any).previewLayer = { isEnabled: () => false };
        (engine as any).renderedElementGroups = new Map([[element.id, {
            addClass: () => {},
            removeClass: () => {}
        }]]);

        const renamed = engine.saveDesignLayer('Hidden details', 'Hidden');
        expect(renamed).toBe(layer);
        expect(layer.layerName).toBe('Hidden details');
        expect(() => engine.saveDesignLayer('Hidden details')).toThrow(/already exists/);

        engine.designElementClick({
            target: {
                closest: (selector: string) => selector === '[data-pattern-piece-preview-id]'
                    ? null
                    : { getAttribute: () => element.id }
            }
        } as unknown as MouseEvent);
        expect(engine.selectedDesignElements).toEqual([]);

        expect(engine.selectDesignElement(element)).toBe(true);
        expect(engine.selectedDesignElements).toEqual([element]);
    });

    it('excludes hidden-layer elements from canvas area selection', () => {
        const hiddenLayer = new DesignLayer({ layerName: 'Hidden', visible: false });
        const hiddenElement = new DrawnDesignElement({ id: 'hidden', designLayers: [hiddenLayer] });
        const visibleElement = new DrawnDesignElement({ id: 'visible' });
        hiddenElement.outputShape = new Arc2D(new Point2D(0, 0), 1, 0, 90);
        visibleElement.outputShape = new Arc2D(new Point2D(0, 0), 1, 0, 90);
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer({ designElements: [hiddenElement, visibleElement] });
        engine.selectedDesignElements = [];
        (engine as any).renderedElementGroups = new Map(
            [hiddenElement, visibleElement].map(element => [
                element.id,
                { node: { getBBox: () => ({ x: 0, y: 0, width: 1, height: 1 }) }, addClass: () => {} }
            ])
        );

        expect(engine.selectDesignElementsInBox({ minX: 0, minY: 0, maxX: 1, maxY: 1 }))
            .toEqual([visibleElement]);
    });
});

describe('PatternEngine design element deletion', () => {
    it('blocks deletion when the element has dependants', () => {
        const source = new DrawnDesignElement({ id: 'source' });
        const dependant = new DrawnDesignElement({ id: 'dependant' });
        const designServices = new DesignServicesContainer({ designElements: [source, dependant] });
        designServices.designElementGraph.addDependency(dependant.id, source);
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = designServices;
        engine.currentDesignFile = { designElements: designServices.designElements } as DesignFile;

        expect(engine.deleteDesignElement(source)).toBe(false);
        expect(designServices.designElements).toEqual([source, dependant]);
    });

    it('removes a deletable element from collections, graph, canvas, and selection state', () => {
        const source = new DrawnDesignElement({ id: 'source' });
        const target = new DrawnDesignElement({ id: 'target' });
        const designServices = new DesignServicesContainer({ designElements: [source, target] });
        designServices.designElementGraph.addDependency(target.id, source);
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = designServices;
        engine.currentDesignFile = { designElements: [...designServices.designElements] } as DesignFile;
        engine.selectedDesignElement = target;
        (engine as any).hoveredDesignElementId = target.id;
        let renderedGroupRemoved = false;
        (engine as any).renderedElementGroups = new Map([[target.id, { remove: () => { renderedGroupRemoved = true; } }]]);
        let deletedElement: unknown;
        designServices.emitter.on('DesignElement:Deleted', element => { deletedElement = element; });

        expect(engine.deleteDesignElement(target)).toBe(true);
        expect(designServices.designElements).toEqual([source]);
        expect(engine.currentDesignFile?.designElements).toEqual([source]);
        expect(designServices.designElementGraph.getDependencies(target.id)).toEqual([]);
        expect(designServices.designElementGraph.getDependants(source.id)).toEqual([]);
        expect(designServices.designElementGraph.dependancies.has(target.id)).toBe(false);
        expect(designServices.designElementGraph.dependants.has(target.id)).toBe(false);
        expect(renderedGroupRemoved).toBe(true);
        expect(engine.selectedDesignElement).toBeUndefined();
        expect(deletedElement).toBe(target);
    });
});

describe('PatternEngine design parameter operations', () => {
    it('renames parameter references in text templates and refreshes the dependent text', () => {
        const designServices = new DesignServicesContainer();
        const designFile = new DesignFile({ designServices }, false);
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = designServices;
        engine.currentDesignFile = designFile;
        (engine as any).renderDesignElement = () => {};

        const parameter = engine.saveDesignParameterElement('1', 'waist', '', '96');
        const textTool = new ToolTextAtPoint('TTAP', { designServices });
        const textElement = new DrawnDesignElement({
            id: 'text',
            designServices,
            drawingTool: textTool,
            inputParameters: [
                { id: 'At', value: new ReferencePoint2D(new Point2D(0, 0), 'anchor') },
                { id: 'X', value: 0 },
                { id: 'Y', value: 0 },
                { id: 'Angle', value: 0 },
                { id: 'Text', value: 'Waist: {{params.waist}} cm' }
            ]
        });
        designFile.addDesignElement(textElement);
        textElement.executeOrderedUpdate();

        engine.saveDesignParameterElement(parameter.id, 'bodyWaist', '', '100');

        expect(textElement.inputParameters.find(input => input.id === 'Text')?.value)
            .toBe('Waist: {{params.bodyWaist}} cm');
        expect((textElement.outputShape as Text2D).text).toBe('Waist: 100 cm');
    });

    it('validates, saves, and updates dependent parameters in order', () => {
        const designServices = new DesignServicesContainer();
        const designFile = new DesignFile({
            designServices,
            designBoards: [new DesignBoard({ idPrefix: 'A' })]
        });
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = designServices;
        engine.currentDesignFile = designFile;
        const renderedIds: string[] = [];
        (engine as any).renderDesignElement = (element: DesignParameterElement) => renderedIds.push(element.id);

        const baseId = engine.getNextDesignParameterId();
        expect(baseId).toBe('1');
        const base = engine.saveDesignParameterElement(baseId, 'waist', 'Base value', '=20');
        const dependent = engine.saveDesignParameterElement(
            engine.getNextDesignParameterId(),
            'doubleWaist',
            'Twice base',
            'params.waist * 2'
        );

        expect(base.name).toBe('waist');
        expect(dependent.getValue()).toBe(40);
        expect(designServices.designElementGraph.getDependencies(dependent.id)).toEqual([base]);

        engine.saveDesignParameterElement(base.id, 'bodyWaist', 'Base value', '30');

        expect(dependent.getValue()).toBe(60);
        expect(dependent.getExpressionString()).toBe('=params.bodyWaist * 2');
        expect(designServices.designElementGraph.getDependencies(dependent.id)).toEqual([base]);
        expect(renderedIds.slice(-2)).toEqual([base.id, dependent.id]);
    });

    it('waits for sibling parameter dependants before updating converging dependants', () => {
        const designServices = new DesignServicesContainer();
        const designFile = new DesignFile({
            designServices,
            designBoards: [new DesignBoard({ idPrefix: 'A' })]
        });
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = designServices;
        engine.currentDesignFile = designFile;
        (engine as any).renderDesignElement = () => {};

        const base = engine.saveDesignParameterElement('1', 'base', '', '10');
        const left = engine.saveDesignParameterElement('2', 'left', '', 'params.base * 2');
        const right = engine.saveDesignParameterElement('3', 'right', '', 'params.base * 3');
        const combined = engine.saveDesignParameterElement('4', 'combined', '', 'params.left + params.right');
        const point = new DrawnDesignElement({
            id: 'point',
            designServices,
            drawingTool: new ToolPointAbsolute('TPA', { designServices }),
            inputParameters: [{ id: 'X', value: new ValueExpression('params.combined') }, { id: 'Y', value: 0 }]
        });
        designFile.addDesignElement(point);
        point.executeOrderedUpdate();

        engine.saveDesignParameterElement(base.id, 'base', '', '20');

        expect(left.getValue()).toBe(40);
        expect(right.getValue()).toBe(60);
        expect(combined.getValue()).toBe(100);
        expect(point.getReferencePoint()).toEqual(new Point2D(100, 0));
    });

    it('identifies a dependent parameter whose expression becomes invalid after an update', () => {
        const designServices = new DesignServicesContainer();
        const designFile = new DesignFile({
            designServices,
            designBoards: [new DesignBoard({ idPrefix: 'A' })]
        });
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = designServices;
        engine.currentDesignFile = designFile;
        (engine as any).renderDesignElement = () => {};

        const base = engine.saveDesignParameterElement('1', 'base', '', '10');
        engine.saveDesignParameterElement('2', 'dependent', '', 'math.sqrt(params.base - 5)');

        expect(() => engine.saveDesignParameterElement(base.id, 'base', '', '3'))
            .toThrow('Could not update design parameter "dependent" (2): Value expression failed: Expression must evaluate to a finite number.');
    });

    it('identifies a drawn element input whose expression becomes invalid after an update', () => {
        const designServices = new DesignServicesContainer();
        const designFile = new DesignFile({
            designServices,
            designBoards: [new DesignBoard({ idPrefix: 'A' })]
        });
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = designServices;
        engine.currentDesignFile = designFile;
        (engine as any).renderDesignElement = () => {};

        const base = engine.saveDesignParameterElement('1', 'base', '', '10');
        const point = new DrawnDesignElement({
            id: 'point',
            name: 'Draft point',
            designServices,
            drawingTool: new ToolPointAbsolute('TPA', { designServices }),
            inputParameters: [
                { id: 'X', value: new ValueExpression('math.sqrt(params.base - 5)') },
                { id: 'Y', value: 0 }
            ]
        });
        designFile.addDesignElement(point);
        point.executeOrderedUpdate();

        expect(() => engine.saveDesignParameterElement(base.id, 'base', '', '3'))
            .toThrow('Could not update design element "Draft point" (point): Input "X" expression failed: Expression must evaluate to a finite number.');
    });

    it('does not add a parameter when its expression is invalid', () => {
        const designServices = new DesignServicesContainer();
        const designFile = new DesignFile({
            designServices,
            designBoards: [new DesignBoard({ idPrefix: 'A' })]
        });
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = designServices;
        engine.currentDesignFile = designFile;

        expect(() => engine.saveDesignParameterElement('1', 'badName', '', 'params.missingValue + 1'))
            .toThrow('Could not update design parameter "badName" (1): Value expression failed: Undefined parameter missingValue');
        expect(designFile.getDesignParameters()).toEqual([]);
    });

    it('rejects reserved expression names for parameters at engine and file boundaries', () => {
        const designServices = new DesignServicesContainer();
        const designFile = new DesignFile({
            designServices,
            designBoards: [new DesignBoard({ idPrefix: 'A' })]
        });
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = designServices;
        engine.currentDesignFile = designFile;

        for (const [index, name] of ['cad', 'math', 'elements', 'params', 'PARAMS', 'CAD'].entries()) {
            expect(() => engine.saveDesignParameterElement(String(index), name, '', '1'))
                .toThrow(`The name "${name}" is reserved for expressions.`);
            expect(() => designFile.addDesignParameterElement(String(index), name, '', '1'))
                .toThrow(`The name "${name}" is reserved for expressions.`);
        }
        expect(designFile.getDesignParameters()).toEqual([]);
    });

    it('keeps parameters before drawn elements and blocks moves that break dependencies', () => {
        const designServices = new DesignServicesContainer();
        const designFile = new DesignFile({
            designServices,
            designBoards: [new DesignBoard({ idPrefix: 'A' })]
        });
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = designServices;
        engine.currentDesignFile = designFile;
        (engine as any).renderDesignElement = () => {};

        const drawnElement = new DrawnDesignElement({ id: 'drawn', designServices });
        designFile.addDesignElement(drawnElement);
        const base = engine.saveDesignParameterElement(engine.getNextDesignParameterId(), 'base', '', '20');
        const dependent = engine.saveDesignParameterElement(
            engine.getNextDesignParameterId(),
            'dependent',
            '',
            'params.base * 2'
        );
        const independent = engine.saveDesignParameterElement(engine.getNextDesignParameterId(), 'independent', '', '7');

        expect(designFile.designElements.slice(0, 3)).toEqual([base, dependent, independent]);
        expect(designFile.designElements[3]).toBe(drawnElement);
        expect(engine.moveDesignParameterElement(base.id, 'down')).toBe(false);
        expect(designFile.getDesignParameters()).toEqual([base, dependent, independent]);

        expect(engine.moveDesignParameterElement(independent.id, 'up')).toBe(true);
        expect(designFile.getDesignParameters()).toEqual([base, independent, dependent]);
        expect(dependent.getValue()).toBe(40);
    });

    it('moves a parameter to the furthest position allowed by its dependencies', () => {
        const designServices = new DesignServicesContainer();
        const designFile = new DesignFile({
            designServices,
            designBoards: [new DesignBoard({ idPrefix: 'A' })]
        });
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = designServices;
        engine.currentDesignFile = designFile;
        (engine as any).renderDesignElement = () => {};

        const root = engine.saveDesignParameterElement(engine.getNextDesignParameterId(), 'root', '', '20');
        const branch = engine.saveDesignParameterElement(
            engine.getNextDesignParameterId(),
            'branch',
            '',
            'params.root * 2'
        );
        const independent = engine.saveDesignParameterElement(engine.getNextDesignParameterId(), 'independent', '', '7');
        const leaf = engine.saveDesignParameterElement(
            engine.getNextDesignParameterId(),
            'leaf',
            '',
            'params.branch * 2'
        );

        expect(engine.canMoveDesignParameterElementToLimit(branch.id, 'down')).toBe(true);
        expect(engine.moveDesignParameterElementToLimit(branch.id, 'down')).toBe(true);
        expect(designFile.getDesignParameters()).toEqual([root, independent, branch, leaf]);
        expect(engine.canMoveDesignParameterElementToLimit(branch.id, 'down')).toBe(false);

        expect(engine.canMoveDesignParameterElementToLimit(branch.id, 'up')).toBe(true);
        expect(engine.moveDesignParameterElementToLimit(branch.id, 'up')).toBe(true);
        expect(designFile.getDesignParameters()).toEqual([root, branch, independent, leaf]);
        expect(engine.canMoveDesignParameterElementToLimit(branch.id, 'up')).toBe(false);
    });
});

describe('PatternEngine JSON persistence', () => {
    it('saves and loads through the engine while preserving its tool library', () => {
        const designServices = new DesignServicesContainer();
        const tool = new ToolPointAbsolute('TPA', { designServices });
        designServices.toolLibrary.push(tool);
        const designFile = new DesignFile({
            designName: 'Persisted',
            designServices,
            designBoards: [new DesignBoard({ boardName: 'Main', idPrefix: 'A' })]
        });
        designFile.addDesignElement(new DesignParameterElement({
            id: '1',
            name: 'width',
            designServices,
            valueExpression: new ValueExpression('96', { designServices })
        }));

        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = designServices;
        engine.currentDesignFile = designFile;
        engine.primaryGroup = { clear: () => {} } as any;
        (engine as any).renderedElementGroups = new Map();
        (engine as any).renderDesignElement = () => {};
        const json = engine.saveDesignFileToJSON();

        const restoredFile = engine.loadDesignFileFromJSON(json);

        expect(restoredFile.designName).toBe('Persisted');
        expect(restoredFile.getDesignParameters()[0].name).toBe('width');
        expect(engine.getToolLibrary()).toContain(tool);
        expect(tool.designServices).toBe(engine.designServices);
    });

    it('round-trips a pattern piece whose boundary uses an arc-wave', () => {
        const designServices = new DesignServicesContainer();
        const designBoard = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const designFile = new DesignFile({ designName: 'Wave', designServices, designBoards: [designBoard] });
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = designServices;
        engine.currentDesignFile = designFile;
        engine.primaryGroup = { clear: () => {} } as any;
        (engine as any).renderedElementGroups = new Map();
        (engine as any).renderDesignElement = () => {};
        engine.loadTools();

        const addElement = (tool: DrawingTool, id: string, inputParameters: any[]) => {
            const element = new DrawnDesignElement({
                id,
                designBoard,
                designServices,
                drawingToolId: tool.id,
                drawingTool: tool,
                inputParameters
            });
            element.executeOrderedUpdate();
            designFile.addDesignElement(element);
            return element;
        };
        const pointTool = engine.getToolLibrary().find(tool => tool instanceof ToolPointAbsolute)!;
        const waveTool = engine.getToolLibrary().find(tool => tool instanceof ToolArcWaveBetweenPoints)!;
        const start = addElement(pointTool, 'wave-start', [{ id: 'X', value: 0 }, { id: 'Y', value: 0 }]);
        const end = addElement(pointTool, 'wave-end', [{ id: 'X', value: 10 }, { id: 'Y', value: 0 }]);
        const wave = addElement(waveTool, 'A-24', [
            { id: 'Start', value: start },
            { id: 'End', value: end },
            { id: 'LineCrossingRatio', value: 0.5 },
            { id: 'CrossingAngle', value: 45 }
        ]);
        const piece = designFile.addPatternPieceElement('Piece', designBoard);
        piece.boundarySegments = [{ elementId: wave.id, kind: 'arc-wave', direction: 'forward', element: wave }];

        const json = engine.saveDesignFileToJSON();
        const restoredFile = engine.loadDesignFileFromJSON(json);
        const restoredPiece = restoredFile.designElements.find(element => element.id === piece.id) as PatternPieceElement;

        expect(restoredPiece.boundarySegments[0]).toMatchObject({ elementId: 'A-24', kind: 'polyline', direction: 'forward' });
    });

    it('round-trips arc, bezier, offset polyline, and arc-wave path pieces', () => {
        const designServices = new DesignServicesContainer();
        const designBoard = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const designFile = new DesignFile({ designName: 'Paths', designServices, designBoards: [designBoard] });
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = designServices;
        engine.currentDesignFile = designFile;
        engine.primaryGroup = { clear: () => {} } as any;
        (engine as any).renderedElementGroups = new Map();
        (engine as any).renderDesignElement = () => {};
        engine.loadTools();

        const addElement = (tool: DrawingTool, id: string, inputParameters: any[]) => {
            const element = new DrawnDesignElement({
                id,
                designBoard,
                designServices,
                drawingToolId: tool.id,
                drawingTool: tool,
                inputParameters
            });
            element.executeOrderedUpdate();
            designFile.addDesignElement(element);
            return element;
        };
        const findTool = <T extends DrawingTool>(type: new (...args: any[]) => T) =>
            engine.getToolLibrary().find((tool): tool is T => tool instanceof type)!;
        const pointTool = findTool(ToolPointAbsolute);
        const point = (id: string, x: number, y: number) =>
            addElement(pointTool, id, [{ id: 'X', value: x }, { id: 'Y', value: y }]);

        const arcStart = point('arc-start', 0, 0);
        const arcThrough = point('arc-through', 5, 5);
        const arcEnd = point('arc-end', 10, 0);
        const arc = addElement(findTool(ToolArcFrom3Points), 'A-arc', [
            { id: 'PointA', value: arcStart },
            { id: 'PointB', value: arcThrough },
            { id: 'PointC', value: arcEnd }
        ]);

        const bezierPoints = [point('bz-0', 0, 20), point('bz-1', 3, 30), point('bz-2', 7, 30), point('bz-3', 10, 20)];
        const bezier = addElement(findTool(ToolCubicBezier), 'A-bezier', [
            { id: 'Start', value: bezierPoints[0] },
            { id: 'Control1', value: bezierPoints[1] },
            { id: 'Control2', value: bezierPoints[2] },
            { id: 'End', value: bezierPoints[3] }
        ]);

        const waveStart = point('wave-start', 0, 40);
        const waveEnd = point('wave-end', 10, 40);
        const wave = addElement(findTool(ToolArcWaveBetweenPoints), 'A-24', [
            { id: 'Start', value: waveStart },
            { id: 'End', value: waveEnd },
            { id: 'LineCrossingRatio', value: 0.5 },
            { id: 'CrossingAngle', value: 45 }
        ]);

        const offset = addElement(findTool(ToolOffsetPolyLine), 'A-offset', [
            { id: 'Sources', value: [arc] },
            { id: 'Centroid', value: waveStart },
            { id: 'Offset', value: 2 },
            { id: 'StartOffset', value: 0 },
            { id: 'EndOffset', value: 0 },
            { id: 'CornerRadius', value: 0 },
            { id: 'Closed', value: false }
        ]);

        const pieces = [
            { name: 'Arc piece', element: arc, kind: 'arc' },
            { name: 'Bezier piece', element: bezier, kind: 'bezier' },
            { name: 'Wave piece', element: wave, kind: 'polyline' },
            { name: 'Offset piece', element: offset, kind: 'polyline' }
        ].map(({ name, element, kind }) => {
            const piece = designFile.addPatternPieceElement(name, designBoard);
            piece.boundarySegments = [{ elementId: element.id, kind: kind as any, direction: 'forward', element }];
            return { piece, kind };
        });

        const json = engine.saveDesignFileToJSON();
        const restoredFile = engine.loadDesignFileFromJSON(json);

        for (const { piece, kind } of pieces) {
            const restoredPiece = restoredFile.designElements.find(element => element.id === piece.id) as PatternPieceElement;
            expect(restoredPiece.boundarySegments[0], piece.name).toMatchObject({ kind, direction: 'forward' });
            expect(restoredPiece.boundarySegments[0].element, piece.name).toBeDefined();
        }
        const restoredWave = restoredFile.designElements.find(element => element.id === 'A-24') as DrawnDesignElement;
        expect(restoredWave.outputShape).toBeInstanceOf(Polyline2D);
    });

    it('retains the active design and services when loading malformed JSON fails', () => {
        const designServices = new DesignServicesContainer();
        const tool = new ToolPointAbsolute('TPA', { designServices });
        designServices.toolLibrary.push(tool);
        const designFile = new DesignFile({ designServices, designBoards: [new DesignBoard({ idPrefix: 'A' })] });
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = designServices;
        engine.currentDesignFile = designFile;

        expect(() => engine.loadDesignFileFromJSON('{')).toThrow();
        expect(engine.designServices).toBe(designServices);
        expect(engine.currentDesignFile).toBe(designFile);
        expect(tool.designServices).toBe(designServices);
    });
});

describe('PatternEngine zoom to fit', () => {
    it('unions output-shape bounds and fits the SVG viewBox with padding', () => {
        const point = new DrawnDesignElement({ id: 'point' });
        point.outputShape = new ReferencePoint2D(new Point2D(10, 20), point.id);
        const arc = new DrawnDesignElement({ id: 'arc' });
        arc.outputShape = new Arc2D(new Point2D(100, 0), 10, 0, 90);
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.currentDesignFile = new DesignFile({ designElements: [point, arc] }, false);
        engine.defaultViewBox = { x: 0, y: 0, width: 210, height: 297 };
        let fittedViewBox: number[] | undefined;
        engine.canvas = {
            node: { getBoundingClientRect: () => ({ width: 800, height: 400 }) },
            viewbox: (...values: number[]) => { fittedViewBox = values; }
        } as any;

        expect(engine.getDesignBounds()).toMatchObject({
            min: new Point2D(6, 0),
            max: new Point2D(110, 24)
        });
        expect(engine.zoomToFitAll()).toBe(true);
        expect(fittedViewBox).toBeDefined();
        expect(fittedViewBox![2] / fittedViewBox![3]).toBeCloseTo(2);
        expect(6 - fittedViewBox![0]).toBeCloseTo(20.8);
        expect(-fittedViewBox![1]).toBeCloseTo(24.4);
        expect(fittedViewBox![0] + fittedViewBox![2] - 110).toBeCloseTo(20.8);
        expect(fittedViewBox![1] + fittedViewBox![3] - 24).toBeCloseTo(24.4);
    });

    it('zooms to rendered element IDs with padding without changing selection or emitting click events', () => {
        const first = new DrawnDesignElement({ id: 'first' });
        const second = new DrawnDesignElement({ id: 'second' });
        const designServices = new DesignServicesContainer({ designElements: [first, second] });
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = designServices;
        engine.selectedDesignElement = first;
        engine.defaultViewBox = { x: 0, y: 0, width: 210, height: 297 };
        let fittedViewBox: number[] | undefined;
        engine.canvas = {
            node: { getBoundingClientRect: () => ({ width: 800, height: 400 }) },
            viewbox: (...values: number[]) => { fittedViewBox = values; }
        } as any;
        (engine as any).renderedElementGroups = new Map([
            [first.id, { node: { getBBox: () => ({ x: 10, y: 20, width: 4, height: 4 }) } }],
            [second.id, { node: { getBBox: () => ({ x: 50, y: 10, width: 20, height: 8 }) } }]
        ]);
        let clickEvents = 0;
        designServices.emitter.on('User:ElementClicked', () => clickEvents++);

        expect(engine.zoomToDesignElements([first.id, second.id])).toBe(true);
        expect(fittedViewBox).toBeDefined();
        expect(fittedViewBox![0]).toBeLessThan(10);
        expect(fittedViewBox![1]).toBeLessThan(10);
        expect(fittedViewBox![0] + fittedViewBox![2]).toBeGreaterThan(70);
        expect(fittedViewBox![1] + fittedViewBox![3]).toBeGreaterThan(24);
        expect(engine.selectedDesignElement).toBe(first);
        expect(clickEvents).toBe(0);
        expect(engine.zoomToDesignElements(['missing'])).toBe(false);
    });

    it('does nothing when the design has no drawable bounds', () => {
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.currentDesignFile = new DesignFile({}, false);
        expect(engine.getDesignBounds()).toBeUndefined();
        expect(engine.zoomToFitAll()).toBe(false);
    });
});

describe('PatternEngine reference-point label dragging', () => {
    const createLabelEngine = (element: DrawnDesignElement) => {
        const listeners = new Map<string, (event: any) => void>();
        const capturedPointers = new Set<number>();
        const canvasNode = {
            style: { cursor: '' },
            addEventListener: (name: string, listener: (event: any) => void) => listeners.set(name, listener),
            setPointerCapture: (pointerId: number) => capturedPointers.add(pointerId),
            hasPointerCapture: (pointerId: number) => capturedPointers.has(pointerId),
            releasePointerCapture: (pointerId: number) => capturedPointers.delete(pointerId),
            getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 })
        };
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer({ designElements: [element] });
        engine.defaultViewBox = { x: 0, y: 0, width: 210, height: 297 };
        engine.canvas = {
            node: canvasNode,
            point: (x: number, y: number) => new Point2D(x / 2, y / 2),
            viewbox: () => ({ x: 0, y: 0, width: 210, height: 297 })
        } as any;
        (engine as any).selectionOverlayGroup = { clear: () => {} };
        (engine as any).renderedElementGroups = new Map([[element.id, { addClass: () => {}, removeClass: () => {} }]]);
        (engine as any).renderDesignElement = () => {};
        (engine as any).enableCanvasNavigation();

        const labelTarget = {
            closest: (selector: string) => selector === '[data-reference-point-label]'
                ? labelTarget
                : selector === '[data-design-element-id]'
                    ? { getAttribute: () => element.id }
                    : null
        };
        return { engine, listeners, canvasNode, labelTarget };
    };

    it('moves the label in design coordinates without selecting the point', () => {
        const point = new DrawnDesignElement({ id: 'point' });
        point.outputShape = new ReferencePoint2D(new Point2D(0, 0), point.id);
        const { engine, listeners, canvasNode, labelTarget } = createLabelEngine(point);
        let selected: DesignAreaSelection | undefined;
        engine.beginDesignAreaSelection(DesignAreaSelectMode.REFERENCE_POINT, value => { selected = value; });

        listeners.get('pointerdown')!({
            target: labelTarget, button: 0, pointerId: 1, clientX: 100, clientY: 100
        });
        listeners.get('pointermove')!({
            pointerId: 1, clientX: 140, clientY: 120, preventDefault: () => {}
        });
        listeners.get('pointerup')!({ pointerId: 1 });
        listeners.get('click')!({ target: canvasNode } as MouseEvent);

        expect(point.referencePointLabelOffset).toEqual(new Point2D(20, 10));
        expect(selected).toBeUndefined();
    });

    it('keeps click-to-pick behavior when the label is not dragged', () => {
        const point = new DrawnDesignElement({ id: 'point' });
        point.outputShape = new ReferencePoint2D(new Point2D(0, 0), point.id);
        const { engine, listeners, canvasNode, labelTarget } = createLabelEngine(point);
        let selected: DesignAreaSelection | undefined;
        engine.beginDesignAreaSelection(DesignAreaSelectMode.REFERENCE_POINT, value => { selected = value; });

        listeners.get('pointerdown')!({
            target: labelTarget, button: 0, pointerId: 1, clientX: 100, clientY: 100
        });
        listeners.get('pointerup')!({ pointerId: 1 });
        listeners.get('click')!({ target: canvasNode } as MouseEvent);

        expect(point.referencePointLabelOffset).toEqual(new Point2D(0, 0));
        expect(selected).toBe(point.outputShape);
    });

    it('rolls back an interrupted drag and suppresses its click', () => {
        const point = new DrawnDesignElement({ id: 'point' });
        point.outputShape = new ReferencePoint2D(new Point2D(0, 0), point.id);
        const { engine, listeners, canvasNode, labelTarget } = createLabelEngine(point);
        let selected: DesignAreaSelection | undefined;
        engine.beginDesignAreaSelection(DesignAreaSelectMode.REFERENCE_POINT, value => { selected = value; });

        listeners.get('pointerdown')!({
            target: labelTarget, button: 0, pointerId: 1, clientX: 100, clientY: 100
        });
        listeners.get('pointermove')!({
            pointerId: 1, clientX: 140, clientY: 120, preventDefault: () => {}
        });
        listeners.get('lostpointercapture')!({});
        listeners.get('click')!({ target: canvasNode } as MouseEvent);

        expect(point.referencePointLabelOffset).toEqual(new Point2D(0, 0));
        expect(selected).toBeUndefined();
    });

    it('renders absolute points through the shared output-shape path', () => {
        const point = new DrawnDesignElement({
            id: 'absolute-point',
            name: 'Origin point',
            drawingTool: new ToolPointAbsolute('TPA')
        });
        const board = new DesignBoard({ idPrefix: 'A' });
        point.designBoard = board;
        const offset = new Point2D(8, -4);
        point.referencePointLabelOffset = offset;
        const output = new ReferencePoint2D(new Point2D(10, 20), point.id);
        let renderedOffset: Point2D | undefined;
        let renderedLabel: string | undefined;
        let renderedLabelVisibility: boolean | undefined;
        let outputAttached = false;
        let leaderMeasuredAfterAttach = false;
        output.createSvgOutput = (_style, labelOffset, label, showLabel) => {
            renderedOffset = labelOffset;
            renderedLabel = label;
            renderedLabelVisibility = showLabel;
            return {} as any;
        };
        let renderedLeaderLineWidth: number | undefined;
        output.addLabelLeaderLine = (_output, lineWidth) => {
            renderedLeaderLineWidth = lineWidth;
            leaderMeasuredAfterAttach = outputAttached;
        };
        point.outputShape = output;

        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer({ designElements: [point] });
        engine.currentDesignFile = new DesignFile({
            designServices: engine.designServices,
            referencePointLeaderLineWidth: 0.35
        }, false);
        engine.currentDesignBoard = board;
        engine.referencePointLabelsVisible = false;
        const group = {
            attr: () => group,
            opacity: () => group,
            addClass: () => group,
            removeClass: () => group,
            add: () => {
                outputAttached = true;
                return group;
            }
        };
        engine.primaryGroup = { group: () => group } as any;
        (engine as any).renderedElementGroups = new Map();

        (engine as any).renderDesignElement(point);

        expect(renderedOffset).toBe(offset);
        expect(renderedLabel).toBe('Origin point');
        expect(renderedLabelVisibility).toBe(false);
        expect(leaderMeasuredAfterAttach).toBe(true);
        expect(renderedLeaderLineWidth).toBe(0.35);
    });
});

describe('PatternEngine design text rendering', () => {
    it('applies the design text font to printed marker labels', () => {
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.currentDesignFile = new DesignFile({
            textElementFontFormat: new FontFaceProperties({ type: 'serif', sizeMm: 7, color: '#123456' })
        }, false);
        const label = new Text2D(new Point2D(12, 18), 'Marker');
        let renderedStyle: unknown;
        label.createSvgOutput = style => {
            renderedStyle = style;
            return {} as any;
        };
        (engine as any).createDesignShapeSvgOutput(label, new LineStyleDescriptor({ lineColor: '#000000', lineWidth: 2 }));

        expect(renderedStyle).toMatchObject({
            lineColor: '#123456',
            fontFamily: 'serif',
            fontSize: 7,
            lineWidth: 2
        });
    });
});

describe('PatternEngine value expression context', () => {
    it('provides expression values, element outputs, and registered functions in scope', () => {
        const designServices = new DesignServicesContainer();
        const source = new DesignParameterElement({ id: 'source', name: 'waist', designServices });
        source.setExpressionString('96');
        designServices.designElements.push(source);
        source.executeOrderedUpdate();

        const point = new DrawnDesignElement({ id: 'point', designServices });
        point.setReferencePoint(new Point2D(4, 7));
        designServices.designElements.push(point);

        const target = new DesignParameterElement({ id: 'target', designServices });
        target.setExpressionString('params.waist / 4');
        designServices.designElements.push(target);

        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = designServices;
        const double = (value: number) => value * 2;
        engine.registerExpressionFunction({
            path: 'geometry.double',
            displayName: 'Double',
            signature: 'double(value)',
            implementation: double
        });

        expect(engine.getValueExpressionContextForElementId('target')).toEqual({
            valueExpression: target.valueExpression,
            scope: [
                { params: { waist: 96 } },
                { elements: { point: { x: 4, y: 7 } } },
                { cad: { geometry: { double } } }
            ]
        });
        expect(engine.getExpressionScopeForElementId('target')).toEqual(
            engine.getExpressionBuilderContextForElementId('target')?.scope
        );
        expect(engine.getExpressionBuilderContextForElementId('target')?.items.map(item => item.expression)).toEqual([
            'params.waist',
            'elements["point"].x',
            'elements["point"].y',
            'cad.geometry.double('
        ]);
        const draftServices = new DesignServicesContainer();
        const draftSource = new DesignParameterElement({ id: 'draft-source', name: 'waist', designServices: draftServices });
        draftSource.setExpressionString('96');
        draftServices.designElements.push(draftSource);
        draftSource.executeOrderedUpdate();
        const draftPoint = new DrawnDesignElement({ id: 'draft-point', designServices: draftServices });
        draftPoint.setReferencePoint(new Point2D(1, 2));
        draftServices.designElements.push(draftPoint);
        const draftEngine = Object.create(PatternEngine.prototype) as PatternEngine;
        draftEngine.designServices = draftServices;
        draftEngine.registerExpressionFunction({
            path: 'geometry.double',
            displayName: 'Double',
            signature: 'double(value)',
            implementation: double
        });

        const newParameterContext = draftEngine.getExpressionBuilderContextForNewDesignParameter();
        expect(newParameterContext.items.map(item => item.expression)).toEqual([
            'params.waist',
            'cad.geometry.double('
        ]);
        expect(newParameterContext.scope).toEqual([
            { params: { waist: 96 } },
            { elements: {} },
            { cad: { geometry: { double } } }
        ]);
        expect(engine.getValueExpressionContextForElementId('missing')).toBeUndefined();
    });

    it('recomputes expressions that depend on reference-point outputs', () => {
        const designServices = new DesignServicesContainer();
        const source = new DrawnDesignElement({
            id: 'source-point',
            designServices,
            drawingTool: new ToolPointAbsolute('TPA', { designServices }),
            inputParameters: [{ id: 'X', value: 4 }, { id: 'Y', value: 7 }]
        });
        designServices.designElements.push(source);
        source.executeOrderedUpdate();
        const target = new DrawnDesignElement({
            id: 'target-point',
            designServices,
            drawingTool: new ToolPointAbsolute('TPA', { designServices }),
            inputParameters: [
                { id: 'X', value: new ValueExpression('elements["source-point"].x + 1') },
                { id: 'Y', value: 0 }
            ]
        });
        designServices.designElements.push(target);
        target.executeOrderedUpdate();

        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = designServices;
        (engine as any).renderDesignElement = () => {};
        source.setInputParameterValue('X', 9, false);
        engine.applyDataChange(source);

        expect(target.getReferencePoint().x).toBe(10);
        expect(designServices.designElementGraph.getDependencies(target.id)).toEqual([source]);
    });

    it('refreshes direct reference-point inputs through a parameter-driven dependency chain', () => {
        const designServices = new DesignServicesContainer();
        const parameter = new DesignParameterElement({ id: 'waist', name: 'waist', designServices });
        parameter.setExpressionString('4');
        designServices.designElements.push(parameter);
        parameter.executeOrderedUpdate();

        const source = new DrawnDesignElement({
            id: 'source-point',
            designServices,
            drawingTool: new ToolPointAbsolute('TPA', { designServices }),
            inputParameters: [
                { id: 'X', value: new ValueExpression('params.waist') },
                { id: 'Y', value: 0 }
            ]
        });
        designServices.designElements.push(source);
        source.executeOrderedUpdate();

        const derived = new DrawnDesignElement({
            id: 'derived-point',
            designServices,
            drawingTool: new ToolPointDeltaXY('TPDXY', { designServices }),
            inputParameters: [
                { id: 'From', value: source.outputShape },
                { id: 'DeltaX', value: 2 },
                { id: 'DeltaY', value: 3 }
            ]
        });
        designServices.designElements.push(derived);
        derived.executeOrderedUpdate();

        const arc = new DrawnDesignElement({
            id: 'arc',
            designServices,
            drawingTool: new ToolArcFromCenterRadiusAngles('TACRA', { designServices }),
            inputParameters: [
                { id: 'Center', value: derived.outputShape },
                { id: 'Radius', value: 5 },
                { id: 'StartAngle', value: 0 },
                { id: 'EndAngle', value: 90 }
            ]
        });
        designServices.designElements.push(arc);
        arc.executeOrderedUpdate();

        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = designServices;
        (engine as any).renderDesignElement = () => {};
        parameter.setExpressionString('8');
        engine.applyDataChange(parameter);

        expect(source.getReferencePoint()).toEqual(new Point2D(8, 0));
        expect(derived.getReferencePoint()).toEqual(new Point2D(10, 3));
        expect((arc.outputShape as Arc2D).center).toEqual(new Point2D(10, 3));
    });

    it('preserves registered expression functions when resetting design services', () => {
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer();
        engine.registerExpressionFunction({
            path: 'geometry.double',
            displayName: 'Double',
            signature: 'double(value)',
            implementation: value => value * 2
        });

        (engine as any).resetDesignServices();

        expect(engine.designServices.expressionFunctionRegistry.getItems().map(item => item.path))
            .toEqual(['geometry.double']);
    });

    it('registers standard expression functions on a fresh engine', () => {
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        (engine as any).resetDesignServices();

        expect(engine.designServices.expressionFunctionRegistry.getItems().map(item => item.path))
            .toEqual([
                'radToDeg',
                'degToRad',
                'arc.arcLengthFromAngleDAndRadius',
                'arc.arcAngleDFromLengthAndRadius',
                'arc.arcSagittaFromLengthAndRadius',
                'arc.chordLengthFromRadiusAndCentralAngleD',
                'arc.chordLengthFromRadiusAndArcLength',
                'arc.radiusFromChordLengthAndHeight',
                'arc.arcAngleDFromChordLengthAndHeight',
                'arc.arcLengthFromChordLengthAndHeight',
                'arc.arcAngleDFromChordLengthAndRadius',
                'arc.arcRadiusFromTangentAngleDAndDeltaXY',
                'arc.arcAngleDFromTangentAngleDAndDeltaXY',
                'triangleCornerAngleSSSD',
                'triangleSideLengthSASD',
                'bendAllowance'
            ]);
        expect(engine.getExpressionScopeForElementId('missing')).toEqual([
            { params: {} },
            { elements: {} },
            { cad: {
                radToDeg: expect.any(Function),
                degToRad: expect.any(Function),
                arc: {
                    arcLengthFromAngleDAndRadius: expect.any(Function),
                    arcAngleDFromLengthAndRadius: expect.any(Function),
                    arcSagittaFromLengthAndRadius: expect.any(Function),
                    chordLengthFromRadiusAndCentralAngleD: expect.any(Function),
                    chordLengthFromRadiusAndArcLength: expect.any(Function),
                    radiusFromChordLengthAndHeight: expect.any(Function),
                    arcAngleDFromChordLengthAndHeight: expect.any(Function),
                    arcLengthFromChordLengthAndHeight: expect.any(Function),
                    arcAngleDFromChordLengthAndRadius: expect.any(Function),
                    arcRadiusFromTangentAngleDAndDeltaXY: expect.any(Function),
                    arcAngleDFromTangentAngleDAndDeltaXY: expect.any(Function)
                },
                triangleCornerAngleSSSD: expect.any(Function),
                triangleSideLengthSASD: expect.any(Function),
                bendAllowance: expect.any(Function)
            } }
        ]);
    });
});