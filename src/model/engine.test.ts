import { describe, expect, it } from 'vitest';
import { PatternEngine } from './engine';
import { DrawnDesignElement, DesignParameterElement, DesignServicesContainer } from './model';
import { Point2D } from './geometry';
import { ReferencePoint2D } from './shapes';

describe('PatternEngine design element clicks', () => {
    it('preserves event listeners when design services are reset', () => {
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer();
        const emitter = engine.designServices.emitter;

        (engine as any).resetDesignServices();

        expect(engine.designServices.emitter).toBe(emitter);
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

describe('PatternEngine value expression context', () => {
    it('provides a design parameter expression with the values in scope', () => {
        const designServices = new DesignServicesContainer();
        const source = new DesignParameterElement({ id: 'source', name: 'waist', designServices });
        source.setExpressionString('96');
        designServices.designElements.push(source);
        source.executeOrderedUpdate();

        const target = new DesignParameterElement({ id: 'target', designServices });
        target.setExpressionString('waist / 4');
        designServices.designElements.push(target);

        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = designServices;

        expect(engine.getValueExpressionContextForElementId('target')).toEqual({
            valueExpression: target.valueExpression,
            scope: [{ waist: 96, source: 96 }]
        });
        expect(engine.getValueExpressionContextForElementId('missing')).toBeUndefined();
    });
});