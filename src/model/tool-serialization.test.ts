import { describe, expect, it } from 'vitest';
import {
    DesignBoard,
    DesignElement,
    DesignFile,
    DesignInputParameter,
    DesignServicesContainer,
    DrawnDesignElement,
    SerializedToolInput,
    SerializedTransformParameters,
    TransformOperationElement,
    TransformParameters
} from './model';
import { ToolPointAbsolute } from './point-tools';
import { ToolTranslateCopy, ToolTranslatedCopy } from './transform-tools';
import { Point2D } from './geometry';
import { ValueExpression } from './value-expression';

class EncodedPointTool extends ToolPointAbsolute {
    public serializeInputParameters(inputs: DesignInputParameter[], orderInDesign: number): SerializedToolInput[] {
        return super.serializeInputParameters(inputs, orderInDesign).map(input =>
            input.id === 'X' && typeof input.value === 'number'
                ? { ...input, value: { type: 'encoded-coordinate', id: 'opaque', amount: input.value } }
                : input
        );
    }

    public deserializeInputParameters(
        inputs: SerializedToolInput[],
        elementsById: Map<string, DesignElement>,
        services: DesignServicesContainer
    ): DesignInputParameter[] {
        const decoded = inputs.map(input => {
            const id = input.id === 'OldX' ? 'X' : input.id;
            const value = input.value;
            if (id === 'X' && value && typeof value === 'object' && 'amount' in value) {
                return { ...input, id, value: value.amount };
            }
            return { ...input, id };
        });
        return super.deserializeInputParameters(decoded, elementsById, services);
    }
}

class EncodedTranslateTool extends ToolTranslateCopy {
    public serializeTransformParameters(parameters: TransformParameters, orderInDesign: number): SerializedTransformParameters {
        const { DeltaX, ...remaining } = super.serializeTransformParameters(parameters, orderInDesign);
        return { ...remaining, encodedX: { id: 'opaque', value: DeltaX } };
    }

    public deserializeTransformParameters(
        parameters: SerializedTransformParameters,
        elementsById: Map<string, DesignElement>,
        services: DesignServicesContainer
    ): TransformParameters {
        const { encodedX, oldX, ...remaining } = parameters;
        const encoded = encodedX ?? oldX;
        if (!encoded || typeof encoded !== 'object' || !('value' in encoded)) {
            throw new Error('Missing encoded transform parameter.');
        }
        return super.deserializeTransformParameters({ ...remaining, DeltaX: encoded.value }, elementsById, services);
    }
}

function createDesign() {
    const pointTool = new EncodedPointTool('TPA');
    const transformTool = new EncodedTranslateTool('TTRANSLATE');
    const services = new DesignServicesContainer({ toolLibrary: [pointTool, transformTool] });
    const board = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
    const file = new DesignFile({ designName: 'Codec test', designServices: services, designBoards: [board] }, false);
    const point = file.addNewDrawnDesignElement(pointTool, board) as DrawnDesignElement;
    point.setInputParameterValue('X', 12, false);
    point.setInputParameterValue('Y', 7, false);
    point.executeOrderedUpdate(false);
    const operation = file.addTransformOperationElement(
        transformTool.id, [point], { DeltaX: new ValueExpression('2 + 3', { designServices: services }), DeltaY: 4 }, board
    );
    return { file, point, operation };
}

describe('tool-owned design serialization', () => {
    it('round-trips drawing and transform codecs and handles older tool-specific input shapes', () => {
        const { file, point, operation } = createDesign();
        const saved = file.toJSONDataForSave();
        const pointData = saved.designElements.find((element: { id: string }) => element.id === point.id);
        const operationData = saved.designElements.find((element: { id: string }) => element.id === operation.id);
        expect(pointData.inputParameters.find((input: SerializedToolInput) => input.id === 'X').value)
            .toEqual({ type: 'encoded-coordinate', id: 'opaque', amount: 12 });
        expect(operationData.parameters.encodedX.value.type).toBe('value-expression');

        pointData.inputParameters.find((input: SerializedToolInput) => input.id === 'X').id = 'OldX';
        operationData.parameters.oldX = operationData.parameters.encodedX;
        delete operationData.parameters.encodedX;
        const restored = DesignFile.fromJSONForLoad(saved, new DesignServicesContainer({
            toolLibrary: [new EncodedPointTool('TPA'), new EncodedTranslateTool('TTRANSLATE')]
        }));
        const restoredPoint = restored.designElements.find(element => element.id === point.id) as DrawnDesignElement;
        const restoredOperation = restored.designElements.find(element => element.id === operation.id) as TransformOperationElement;
        expect(restoredPoint.getReferencePoint()).toEqual(new Point2D(12, 7));
        expect(restoredOperation.sourceElements).toEqual([restoredPoint]);
        expect(restoredOperation.parameters.DeltaX).toBeInstanceOf(ValueExpression);
        expect(restoredOperation.getResolvedParameterValue('DeltaX')).toBe(5);
        expect(pointData.inputParameters.some((input: SerializedToolInput) => input.id === 'OldX')).toBe(true);

        const resaved = restored.toJSONDataForSave();
        expect(resaved.designElements.find((element: { id: string }) => element.id === point.id)
            .inputParameters.find((input: SerializedToolInput) => input.id === 'X').value.amount).toBe(12);
        expect(resaved.designElements.find((element: { id: string }) => element.id === operation.id)
            .parameters.encodedX.value.type).toBe('value-expression');
    });

    it('preserves unavailable tool inputs and saved geometry until the tools are restored', () => {
        const { file, point, operation } = createDesign();
        const saved = file.toJSONDataForSave();
        const missing = DesignFile.fromJSONForLoad(saved, new DesignServicesContainer());
        const missingPoint = missing.designElements.find(element => element.id === point.id) as DrawnDesignElement;
        const missingOperation = missing.designElements.find(element => element.id === operation.id) as TransformOperationElement;
        expect(missingPoint.getReferencePoint()).toEqual(new Point2D(12, 7));
        const resaved = missing.toJSONDataForSave();
        expect(resaved.designElements[0].inputParameters).toEqual(saved.designElements[0].inputParameters);
        expect(resaved.designElements[1].parameters).toEqual(saved.designElements[1].parameters);
        expect(resaved.designElements[0].outputShape).toEqual(saved.designElements[0].outputShape);

        const restored = DesignFile.fromJSONForLoad(resaved, new DesignServicesContainer({
            toolLibrary: [new EncodedPointTool('TPA'), new EncodedTranslateTool('TTRANSLATE')]
        }));
        expect((restored.designElements[0] as DrawnDesignElement).getReferencePoint()).toEqual(new Point2D(12, 7));
        expect((restored.designElements[1] as TransformOperationElement).getResolvedParameterValue('DeltaX')).toBe(5);

        const encoded = missingPoint.inputParameters.find(input => input.id === 'X')!.value;
        if (!encoded || typeof encoded !== 'object') throw new Error('Expected encoded point input.');
        Object.assign(encoded, { amount: 99 });
        expect(() => missing.toJSONForSave()).toThrow('Cannot save changed inputs for unavailable tool "TPA"');
        Object.assign(encoded, { amount: 12 });
        missingOperation.parameters.DeltaY = 9;
        expect(() => missing.toJSONForSave()).toThrow('Cannot save changed parameters for unavailable tool "TTRANSLATE"');
    });

    it('preserves cached transformed geometry when the operation tool is unavailable', () => {
        const { file, point, operation } = createDesign();
        const copyTool = new ToolTranslatedCopy('TTRANSLATED');
        file.designServices.toolLibrary.push(copyTool);
        const copy = new DrawnDesignElement({
            id: 'copy',
            name: 'Copy',
            designBoard: file.designBoards[0],
            designServices: file.designServices,
            drawingToolId: copyTool.id,
            drawingTool: copyTool,
            inputParameters: [{ id: 'Source', value: point }, { id: 'Operation', value: operation }]
        });
        file.addDesignElement(copy);
        copy.executeOrderedUpdate(false);
        const saved = file.toJSONDataForSave();
        const missing = DesignFile.fromJSONForLoad(saved, new DesignServicesContainer({
            toolLibrary: [new EncodedPointTool('TPA'), new ToolTranslatedCopy('TTRANSLATED')]
        }));
        const missingCopy = missing.designElements.find(element => element.id === copy.id) as DrawnDesignElement;
        expect(missing.missingDrawingToolIds).toContain('TTRANSLATE');
        expect(missingCopy.getReferencePoint()).toEqual(new Point2D(17, 11));
        const resaved = missing.toJSONDataForSave();
        expect(resaved.designElements.find((element: { id: string }) => element.id === operation.id).parameters)
            .toEqual(saved.designElements.find((element: { id: string }) => element.id === operation.id).parameters);
        const restored = DesignFile.fromJSONForLoad(resaved, new DesignServicesContainer({
            toolLibrary: [new EncodedPointTool('TPA'), new EncodedTranslateTool('TTRANSLATE'), new ToolTranslatedCopy('TTRANSLATED')]
        }));
        expect((restored.designElements.find(element => element.id === copy.id) as DrawnDesignElement).getReferencePoint())
            .toEqual(new Point2D(17, 11));
    });
});
