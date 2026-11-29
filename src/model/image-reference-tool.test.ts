import { describe, expect, it } from 'vitest';
import { Point2D } from './geometry';
import { DesignBoard, DesignFile, DesignServicesContainer, DrawnDesignElement } from './model';
import { ToolImageReference } from './image-reference-tool';
import { ImageReference2D } from './shapes';
import { validatePatternPieceBoundary, validatePatternPieceFeaturePath } from './pattern-piece-geometry';

describe('image reference tool', () => {
    it('creates a scaled image whose reference point is its top-left corner', () => {
        const tool = new ToolImageReference('TIMR');
        expect(tool.getToolParameters().find(parameter => parameter.id === 'Fade')?.defaultValue).toBe(50);
        const element = new DrawnDesignElement({ id: 'image' });
        const output = tool.execute(element, {
            X: 12, Y: 18, Scale: 2,
            ImageData: 'data:image/svg+xml;base64,PHN2Zy8+',
            ImageWidth: 40, ImageHeight: 20
        }) as ImageReference2D;

        expect(output).toMatchObject({
            x: 12, y: 18, scale: 2, fade: 50, intrinsicWidth: 40, intrinsicHeight: 20
        });
        expect(output.opacity).toBe(0.5);
        expect(output.dataUrl).toBe('data:image/svg+xml;base64,PHN2Zy8+');
        expect(output.getBoundingBox().max).toEqual(new Point2D(92, 58));
        expect(element.getReferencePoint()).toEqual(new Point2D(12, 18));
    });

    it('round-trips the embedded image and editable transform inputs', () => {
        const tool = new ToolImageReference('TIMR');
        const services = new DesignServicesContainer({ toolLibrary: [tool] });
        const board = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const file = new DesignFile({ designServices: services, designBoards: [board] }, false);
        const element = file.addNewDrawnDesignElement(tool, board) as DrawnDesignElement;
        const dataUrl = 'data:image/png;base64,c2FtcGxl';
        element.setInputParameterValue('ImageData', dataUrl, false);
        element.setInputParameterValue('ImageWidth', 30, false);
        element.setInputParameterValue('ImageHeight', 15, false);
        element.setInputParameterValue('X', -5, false);
        element.setInputParameterValue('Y', 8, false);
        element.setInputParameterValue('Scale', 1.5, false);
        element.setInputParameterValue('Fade', 35, false);
        element.executeOrderedUpdate(false);

        const saved = file.toJSONDataForSave();
        const elementData = saved.designElements.find((record: { id: string }) => record.id === element.id) as any;
        expect(JSON.stringify(elementData.outputShape)).not.toContain(dataUrl);
        expect(elementData.inputParameters.find((input: { id: string; value: unknown }) => input.id === 'ImageData').value)
            .toBe(dataUrl);
        const restored = DesignFile.fromJSONForLoad(saved, new DesignServicesContainer({
            toolLibrary: [new ToolImageReference('TIMR')]
        }));
        const restoredElement = restored.designElements.find(item => item.id === element.id) as DrawnDesignElement;
        const restoredImage = restoredElement.outputShape as ImageReference2D;
        expect(restoredImage.dataUrl).toBe(dataUrl);
        expect(restoredImage.fade).toBe(35);
        expect(restoredImage.opacity).toBe(0.65);
        expect(restoredImage.getBoundingBox().min).toEqual(new Point2D(-5, 8));
        expect(restoredImage.getBoundingBox().max).toEqual(new Point2D(40, 30.5));

        restoredElement.setInputParameterValue('Scale', 2);
        restoredElement.executeOrderedUpdate(false);
        expect((restoredElement.outputShape as ImageReference2D).dataUrl).toBe(dataUrl);
        expect((restoredElement.outputShape as ImageReference2D).scale).toBe(2);
        expect((restoredElement.outputShape as ImageReference2D).fade).toBe(35);
    });

    it('defaults the fade to 50% for older image references', () => {
        const tool = new ToolImageReference('TIMR');
        const services = new DesignServicesContainer({ toolLibrary: [tool] });
        const board = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const file = new DesignFile({ designServices: services, designBoards: [board] }, false);
        const element = file.addNewDrawnDesignElement(tool, board) as DrawnDesignElement;
        element.setInputParameterValue('ImageData', 'data:image/png;base64,c2FtcGxl', false);
        element.setInputParameterValue('ImageWidth', 30, false);
        element.setInputParameterValue('ImageHeight', 15, false);
        element.executeOrderedUpdate(false);
        const saved = file.toJSONDataForSave();
        const elementData = saved.designElements.find((record: { id: string }) => record.id === element.id) as any;
        elementData.inputParameters = elementData.inputParameters.filter((input: { id: string }) => input.id !== 'Fade');
        delete elementData.outputShape.fade;

        const restored = DesignFile.fromJSONForLoad(saved, new DesignServicesContainer({
            toolLibrary: [new ToolImageReference('TIMR')]
        }));
        const restoredImage = (restored.designElements.find(item => item.id === element.id) as DrawnDesignElement)
            .outputShape as ImageReference2D;
        expect(restoredImage.fade).toBe(50);
        expect(restoredImage.opacity).toBe(0.5);
    });

    it('rejects invalid scales and image dimensions', () => {
        const tool = new ToolImageReference('TIMR');
        const element = new DrawnDesignElement({ id: 'image' });
        const inputs = { X: 0, Y: 0, Scale: 1, ImageData: 'data:image/png;base64,AA==', ImageWidth: 10, ImageHeight: 5 };
        expect(() => tool.execute(element, { ...inputs, Scale: 0 })).toThrow(/positive/);
        expect(() => tool.execute(element, { ...inputs, ImageWidth: Number.NaN })).toThrow(/positive/);
        expect(() => tool.execute(element, { ...inputs, Fade: -1 })).toThrow(/fade between 0 and 100/);
        expect(() => tool.execute(element, { ...inputs, Fade: 101 })).toThrow(/fade between 0 and 100/);
        expect((tool.execute(element, { ...inputs, Fade: 0 }) as ImageReference2D).opacity).toBe(1);
        expect((tool.execute(element, { ...inputs, Fade: 100 }) as ImageReference2D).opacity).toBe(0);
    });

    it('does not accept image references as pattern-piece geometry', () => {
        const tool = new ToolImageReference('TIMR');
        const element = new DrawnDesignElement({ id: 'image' });
        element.setOutputShape(tool.execute(element, {
            X: 0, Y: 0, Scale: 1, ImageData: 'data:image/png;base64,AA==', ImageWidth: 10, ImageHeight: 5
        }));
        const item = {
            elementId: element.id, kind: 'image', direction: 'forward', element
        } as any;

        expect(validatePatternPieceBoundary([item]).valid).toBe(false);
        expect(validatePatternPieceFeaturePath([item]).valid).toBe(false);
    });
});
