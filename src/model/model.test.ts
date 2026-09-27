import { describe, expect, it } from 'vitest';
import { DrawnDesignElement, DrawingToolParameter, DesignBoard, DesignFile, DesignParameterElement, DesignServicesContainer, ToolInputParameterType } from './model';
import { ToolPointAbsolute, ToolPointAtAngleAndDistance } from './tools';
import { ValueExpression } from './value-expression';
import { Point2D } from './geometry';
import { Arc2D, ReferencePoint2D } from './shapes';
import { ToolArcFromCenterRadiusAngles } from './tools';

describe('DrawnDesignElement input updates', () => {
    it('creates an arc from the selected center design element reference point', () => {
        const designServices = new DesignServicesContainer();
        const center = new DrawnDesignElement({ id: 'center', designServices });
        center.setReferencePoint(new Point2D(12, 18));
        center.outputShape = new ReferencePoint2D(center.referencePoint, center.id);
        designServices.designElements.push(center);

        const element = new DrawnDesignElement({
            id: 'arc',
            designServices,
            drawingTool: new ToolArcFromCenterRadiusAngles('TACRA', { designServices }),
            inputParameters: [
                { id: 'Center', value: center },
                { id: 'Radius', value: 10 },
                { id: 'StartAngle', value: 0 },
                { id: 'EndAngle', value: 90 }
            ]
        });
        designServices.designElements.push(element);
        element.executeOrderedUpdate();

        expect(element.outputShape).toBeInstanceOf(Arc2D);
        expect((element.outputShape as Arc2D).center).toEqual(center.referencePoint);
    });

    it('defers tool execution until required reference-point inputs are supplied', () => {
        const tool = new ToolPointAtAngleAndDistance('TPAAD');
        const element = tool.createNewDesignElement(new DesignBoard({ idPrefix: 'A' }));

        expect(element.outputShape).toBeUndefined();

        element.setInputParameterValue('From', new ReferencePoint2D(new Point2D(10, 10), 'source'), false);
        element.setInputParameterValue('Distance', 5, false);
        element.executeOrderedUpdate();

        expect(element.referencePoint.x).toBe(15);
        expect(element.referencePoint.y).toBe(10);
    });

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
                { id: 'X', value: new ValueExpression('$waist / 4') },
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
            inputParameters: [{ id: 'X', value: '=$waist / 4' }, { id: 'Y', value: '12' }]
        });
        designServices.designElements.push(element);
        element.executeOrderedUpdate();

        expect(element.referencePoint.x).toBe(24);
        expect(element.inputParameters[0].value).toBeInstanceOf(ValueExpression);
        expect(element.inputParameters[0].value.getExpressionString()).toBe('=$waist / 4');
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

    it('updates reference point options and dependencies when the selected owner changes', () => {
        const designServices = new DesignServicesContainer();
        const sourceTool = new ToolPointAbsolute('TPA', { designServices });
        const firstSource = new DrawnDesignElement({
            id: 'first-source',
            name: 'First point',
            drawingTool: sourceTool,
            designServices,
            inputParameters: [{ id: 'X', value: 1 }, { id: 'Y', value: 2 }]
        });
        const secondSource = new DrawnDesignElement({
            id: 'second-source',
            name: 'Second point',
            drawingTool: sourceTool,
            designServices,
            inputParameters: [{ id: 'X', value: 3 }, { id: 'Y', value: 4 }]
        });
        firstSource.executeOrderedUpdate();
        secondSource.executeOrderedUpdate();
        const nonPoint = new DrawnDesignElement({ id: 'non-point', designServices });
        designServices.designElements.push(firstSource, secondSource, nonPoint);

        const target = new DrawnDesignElement({
            id: 'target',
            drawingTool: new ToolPointAtAngleAndDistance('TPAAD', { designServices }),
            designServices,
            inputParameters: [
                { id: 'From', value: firstSource },
                { id: 'Angle', value: 0 },
                { id: 'Distance', value: 5 }
            ]
        });
        designServices.designElements.push(target);
        target.executeOrderedUpdate();

        expect(designServices.getReferencePointsInScopeForElementId(target.id)).toEqual([firstSource, secondSource]);
        expect(designServices.designElementGraph.getDependencies(target.id)).toEqual([firstSource]);

        target.setInputParameterValue('From', secondSource);

        expect(designServices.designElementGraph.getDependencies(target.id)).toEqual([secondSource]);
        expect(designServices.designElementGraph.getDependants(firstSource.id)).toEqual([]);
        expect(designServices.designElementGraph.getDependants(secondSource.id).map(element => element.id)).toEqual(['target']);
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
            inputParameters: [{ id: 'X', value: new ValueExpression('$first') }, { id: 'Y', value: 0 }]
        });
        designServices.designElements.push(element);

        element.updateInputParameters();
        element.setInputParameterValue('X', new ValueExpression('$second'));

        expect(designServices.designElementGraph.getDependencies(element.id)).toEqual([secondParameter]);
        expect(designServices.designElementGraph.getDependants(firstParameter.id)).toEqual([]);

        element.updateInputParameters([
            { id: 'X', value: new ValueExpression('$first + missingValue') },
            { id: 'Y', value: 0 }
        ]);

        expect(designServices.designElementGraph.getDependencies(element.id)).toEqual([firstParameter]);
    });
});

describe('DesignFile JSON persistence', () => {
    it('round-trips ordered elements, expressions, boards, and flattened element references', () => {
        const designServices = new DesignServicesContainer();
        const pointTool = new ToolPointAbsolute('TPA', { designServices });
        pointTool.addDrawingToolParameter(new DrawingToolParameter({
            id: 'visible',
            name: 'Visible',
            inputType: ToolInputParameterType.BOOLEAN,
            defaultValue: false
        }));
        const offsetTool = new ToolPointAtAngleAndDistance('TPAAD', { designServices });
        designServices.toolLibrary.push(pointTool, offsetTool);
        const board = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const file = new DesignFile({ designServices, designBoards: [board] });

        const width = new DesignParameterElement({
            id: '1',
            name: 'width',
            description: 'Pattern width',
            designServices,
            valueExpression: new ValueExpression('96', { designServices })
        });
        file.addDesignElement(width);
        width.executeOrderedUpdate();

        const origin = file.addNewDrawnDesignElement(pointTool, board) as DrawnDesignElement;
        origin.name = 'Origin';
        origin.setInputParameterValue('X', new ValueExpression('$width / 4', { designServices }), false);
        origin.setInputParameterValue('Y', 12, false);
        origin.setInputParameterValue('visible', true, false);
        origin.executeOrderedUpdate();

        const offset = file.addNewDrawnDesignElement(offsetTool, board) as DrawnDesignElement;
        offset.setInputParameterValue('From', origin, false);
        offset.setInputParameterValue('Angle', 90, false);
        offset.setInputParameterValue('Distance', 5, false);
        offset.executeOrderedUpdate();

        const json = file.toJSONForSave();
        const saved = JSON.parse(json);
        expect(saved.designElements.map((element: any) => element.orderInDesign)).toEqual([0, 1, 2]);
        expect(saved.designElements[1].inputParameters[0].value).toMatchObject({
            type: 'value-expression',
            expression: '$width / 4',
            orderInDesign: 1
        });
        expect(saved.designElements[2].inputParameters[0].value).toEqual({
            type: 'design-element-reference',
            id: origin.id
        });
        expect(saved.designElements[1].inputParameters.find((input: any) => input.id === 'visible')).toMatchObject({
            id: 'visible',
            inputType: ToolInputParameterType.BOOLEAN,
            value: true
        });
        expect(json).not.toContain('designServices');

        const restoredServices = new DesignServicesContainer({ toolLibrary: [pointTool, offsetTool] });
        const restoredFile = DesignFile.fromJSONForLoad(json, restoredServices);
        const [restoredWidth, restoredOrigin, restoredOffset] = restoredFile.designElements as [
            DesignParameterElement,
            DrawnDesignElement,
            DrawnDesignElement
        ];
        const restoredExpression = restoredOrigin.inputParameters[0].value;

        expect(restoredFile.designBoards[0]).toMatchObject({ boardName: 'Main', idPrefix: 'A' });
        expect(restoredOrigin.inputParameters[0].value).toBeInstanceOf(ValueExpression);
        const visibleInput = restoredOrigin.inputParameters.find(input => input.id === 'visible');
        expect(visibleInput?.inputType).toBe(ToolInputParameterType.BOOLEAN);
        expect(visibleInput?.value).toBe(true);
        expect(restoredExpression.orderInDesign).toBe(1);
        expect(restoredOffset.inputParameters.find(input => input.id === 'From')?.value).toBe(restoredOrigin);
        expect(restoredOrigin.referencePoint.x).toBe(24);
        expect(restoredOffset.referencePoint.y).toBe(17);
        expect(restoredServices.designElementGraph.getDependencies(restoredOrigin.id)).toEqual([restoredWidth]);
        expect(restoredServices.designElementGraph.getDependencies(restoredOffset.id)).toEqual([restoredOrigin]);
    });
});