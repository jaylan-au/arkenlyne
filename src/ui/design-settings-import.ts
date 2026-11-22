import { LineStyleDescriptor } from '../model/model';
import type { PatternEngine } from '../model/engine';
import type { DesignSettingsData } from './design-settings-io';

export function mergeDesignSetupCollections(
    patternEngine: PatternEngine,
    settings: Pick<DesignSettingsData, 'styles' | 'layers'>
): void {
    const designFile = patternEngine.currentDesignFile;
    if (!designFile) throw new Error('There is no design to import settings into.');

    for (const style of settings.styles) {
        const existingStyle = designFile.styles.find(item => item.styleName === style.styleName);
        patternEngine.saveDesignStyle(style.styleName, new LineStyleDescriptor({
            lineColor: style.lineColor,
            lineWidth: style.lineWidth,
            dashStyle: style.dashStyle
        }), existingStyle?.styleName);
    }

    for (const layer of settings.layers) {
        if (designFile.layers.some(existing => existing.layerName === layer.layerName)) continue;
        const addedLayer = patternEngine.saveDesignLayer(layer.layerName);
        patternEngine.setDesignLayerVisibility(addedLayer.layerName, layer.visible);
    }
}
