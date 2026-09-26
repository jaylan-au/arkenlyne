import { describe, expect, it } from 'vitest';
import { DrawnDesignElement, DesignParameterElement, DesignServicesContainer } from './model';
import { ToolPointAbsolute, ToolPointAtAngleAndDistance } from './tools';
import { ValueExpression } from './value-expression';

describe('DrawnDesignElement input updates', () => {
    it('evaluates expression inputs in scope and records design parameter dependencies', () => {
        const designServices = new DesignServicesContainer();
        const parameter = new DesignParameterElement({ id: 'waist', name: 'waist', designServices });
        parameter.setExpressionString('96');
        designServices.designElements.push(parameter);
        parameter.executeOrderedUpdate();

        const tool = new ToolPointAbsolute('TPA');
        const element = new DrawnDesignElement({
            id: 'point',
            drawingTool: tool,
            designServices,
            inputParameters: [
                { id: 'X', value: new ValueExpression('waist / 4') },
                { id: 'Y', value: 0 }
            ]
        });
        designServices.designElements.push(element);

        element.executeOrderedUpdate();

        expect(element.referencePoint.x).toBe(24);
        expect(designServices.designElementGraph.getDependencies(element.id)).toEqual([parameter]);
    });

    it('converts prefixed string parameters to expressions before dependency tracking', () => {
        const designServices = new DesignServicesContainer();
        const parameter = new DesignParameterElement({ id: 'waist', name: 'waist', designServices });
        parameter.setExpressionString('96');
        designServices.designElements.push(parameter);
        parameter.executeOrderedUpdate();

        const element = new DrawnDesignElement({
            id: 'point',
            drawingTool: new ToolPointAbsolute('TPA'),
            designServices,
            inputParameters: [{ id: 'X', value: '=waist / 4' }, { id: 'Y', value: '12' }]
        });
        designServices.designElements.push(element);
        element.executeOrderedUpdate();

        expect(element.referencePoint.x).toBe(24);
        expect(element.inputParameters[0].value).toBeInstanceOf(ValueExpression);
        expect(element.inputParameters[0].value.getExpressionString()).toBe('=waist / 4');
        expect(element.inputParameters[1].value).toBe(12);
        expect(designServices.designElementGraph.getDependencies(element.id)).toEqual([parameter]);
    });

    it('records the owner of a reference point input as a dependency', () => {
        const designServices = new DesignServicesContainer();
        const sourceTool = new ToolPointAbsolute('TPA', { designServices });
        const source = new DrawnDesignElement({
            id: 'source',
            drawingTool: sourceTool,
            designServices,
            inputParameters: [{ id: 'X', value: 3 }, { id: 'Y', value: 4 }]
        });
        source.executeOrderedUpdate();
        designServices.designElements.push(source);

        const targetTool = new ToolPointAtAngleAndDistance('TPAAD', { designServices });
        const target = new DrawnDesignElement({
            id: 'target',
            drawingTool: targetTool,
            designServices,
            inputParameters: [
                { id: 'From', value: source.outputShape },
                { id: 'Angle', value: 0 },
                { id: 'Distance', value: 5 }
            ]
        });
        designServices.designElements.push(target);

        target.updateInputParameters();

        expect(designServices.designElementGraph.getDependencies(target.id)).toEqual([source]);
    });

    it('replaces stale dependencies when input parameters change', () => {
        const designServices = new DesignServicesContainer();
        const firstParameter = new DesignParameterElement({ id: 'first', name: 'first', designServices });
        const secondParameter = new DesignParameterElement({ id: 'second', name: 'second', designServices });
        for (const parameter of [firstParameter, secondParameter]) {
            parameter.setExpressionString('1');
            designServices.designElements.push(parameter);
            parameter.executeOrderedUpdate();
        }

        const tool = new ToolPointAbsolute('TPA', { designServices });
        const element = new DrawnDesignElement({
            id: 'point',
            drawingTool: tool,
            designServices,
            inputParameters: [{ id: 'X', value: new ValueExpression('first') }, { id: 'Y', value: 0 }]
        });
        designServices.designElements.push(element);

        element.updateInputParameters();
        element.setInputParameterValue('X', new ValueExpression('second'));

        expect(designServices.designElementGraph.getDependencies(element.id)).toEqual([secondParameter]);
        expect(designServices.designElementGraph.getDependants(firstParameter.id)).toEqual([]);

        element.updateInputParameters([
            { id: 'X', value: new ValueExpression('first + missingValue') },
            { id: 'Y', value: 0 }
        ]);

        expect(designServices.designElementGraph.getDependencies(element.id)).toEqual([firstParameter]);
    });
});