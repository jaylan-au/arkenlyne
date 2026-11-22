import { describe, expect, it } from 'vitest';
import { DesignFile, DesignLayer, DesignStyle, DrawnDesignElement, LineStyleDescriptor } from '../model/model';
import { PatternEngine } from '../model/engine';
import { mergeDesignSetupCollections } from './design-settings-import';

describe('design setup collection import', () => {
    it('updates matching styles, adds missing entries, and retains existing assignments and collections', () => {
        const sharedStyle = new DesignStyle({
            styleName: 'Shared',
            styleDescriptor: new LineStyleDescriptor({ lineColor: '#111111', lineWidth: 1 })
        });
        const retainedStyle = new DesignStyle({
            styleName: 'Retained',
            styleDescriptor: new LineStyleDescriptor({ lineColor: '#222222', lineWidth: 2 })
        });
        const sharedLayer = new DesignLayer({ layerName: 'Sketch', visible: false });
        const retainedLayer = new DesignLayer({ layerName: 'Retained layer' });
        const element = new DrawnDesignElement({
            id: 'element-1',
            designStyle: sharedStyle,
            designLayers: [sharedLayer]
        });
        const designFile = new DesignFile({
            designName: 'Current design',
            styles: [sharedStyle, retainedStyle],
            layers: [sharedLayer, retainedLayer],
            designElements: [element]
        }, false);
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.currentDesignFile = designFile;
        engine.designServices = designFile.designServices;
        (engine as any).renderDesignElement = () => {};

        mergeDesignSetupCollections(engine, {
            styles: [
                { styleName: 'Shared', lineColor: '#abcdef', lineWidth: 3, dashStyle: '4 2' },
                { styleName: 'Imported', lineColor: '#123456', lineWidth: 1, dashStyle: '' }
            ],
            layers: [
                { layerName: 'Sketch', visible: true },
                { layerName: 'Imported layer', visible: false }
            ]
        });

        expect(designFile.styles.map(style => style.styleName)).toEqual(['Shared', 'Retained', 'Imported']);
        expect(designFile.layers.map(layer => layer.layerName)).toEqual(['Sketch', 'Retained layer', 'Imported layer']);
        expect(sharedStyle.styleDescriptor).toMatchObject({
            lineColor: '#abcdef',
            lineWidth: 3,
            dashStyle: '4 2'
        });
        expect(element.designStyle).toBe(sharedStyle);
        expect(element.designLayers).toEqual([sharedLayer]);
        expect(sharedLayer.visible).toBe(false);
        expect(designFile.layers[2].visible).toBe(false);
        expect(designFile.designName).toBe('Current design');
    });
});
