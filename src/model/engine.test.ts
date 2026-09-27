import { describe, expect, it } from 'vitest';
import { DesignAreaSelectMode, PatternEngine } from './engine';
import { DrawnDesignElement, DesignBoard, DesignFile, DesignParameterElement, DesignServicesContainer } from './model';
import { Point2D } from './geometry';
import { Arc2D, ReferencePoint2D } from './shapes';
import { ToolArcFromCenterRadiusAngles, ToolPointAbsolute } from './tools';
import { ValueExpression } from './value-expression';

describe('PatternEngine design element clicks', () => {
    it('registers every available point and arc tool', () => {
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer();

        engine.loadTools();

        expect(engine.getToolLibrary().map(tool => tool.id)).toEqual([
            'TPA', 'TPAAD', 'TPDAL', 'TPFOL', 'TPB', 'TPAADFL', 'TPIXY', 'TPIOL', 'TACRA'
        ]);
        expect(engine.getToolLibrary().map(tool => tool.icon)).not.toContain(undefined);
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
            clientY: 80
        } as unknown as MouseEvent);

        expect(selected).toEqual(new Point2D(50, 20));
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
            '$waist * 2'
        );

        expect(base.name).toBe('waist');
        expect(dependent.getValue()).toBe(40);
        expect(designServices.designElementGraph.getDependencies(dependent.id)).toEqual([base]);

        engine.saveDesignParameterElement(base.id, 'bodyWaist', 'Base value', '30');

        expect(dependent.getValue()).toBe(60);
        expect(dependent.getExpressionString()).toBe('=$bodyWaist * 2');
        expect(designServices.designElementGraph.getDependencies(dependent.id)).toEqual([base]);
        expect(renderedIds.slice(-2)).toEqual([base.id, dependent.id]);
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

        expect(() => engine.saveDesignParameterElement('1', 'badName', '', '$missingValue + 1')).toThrow();
        expect(designFile.getDesignParameters()).toEqual([]);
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

describe('PatternEngine value expression context', () => {
    it('provides a design parameter expression with the values in scope', () => {
        const designServices = new DesignServicesContainer();
        const source = new DesignParameterElement({ id: 'source', name: 'waist', designServices });
        source.setExpressionString('96');
        designServices.designElements.push(source);
        source.executeOrderedUpdate();

        const target = new DesignParameterElement({ id: 'target', designServices });
        target.setExpressionString('$waist / 4');
        designServices.designElements.push(target);

        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = designServices;

        expect(engine.getValueExpressionContextForElementId('target')).toEqual({
            valueExpression: target.valueExpression,
            scope: [{ $waist: 96 }]
        });
        expect(engine.getValueExpressionContextForElementId('missing')).toBeUndefined();
    });
});