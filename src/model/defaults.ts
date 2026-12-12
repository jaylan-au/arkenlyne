import { DesignStyle, DesignLayer, LineStyleDescriptor } from "./model";

/**
 * This file contains default configurations and values used throughout the pattern design application.
 */

export function createDefaultLayers(): DesignLayer[] {
    return [
        new DesignLayer({ layerName: "Construction" }),
        new DesignLayer({ layerName: "Outline" })
    ];
}

export function createDefaultStyles(): DesignStyle[] {
    return [
        new DesignStyle({
            styleName: "Outline",
            styleDescriptor: new LineStyleDescriptor({
                lineWidth: 0.6,
                lineColor: "#0000ff",
                dashStyle: ""
            })
        }),
        new DesignStyle({
            styleName: "Construction",
            styleDescriptor: new LineStyleDescriptor({
                lineWidth: 0.4,
                lineColor: "#008000",
                dashStyle: "4 2"
            })
        }),
        new DesignStyle({
            styleName: "Centre",
            styleDescriptor: new LineStyleDescriptor({
                lineWidth: 0.4,
                lineColor: "#ff0000",
                dashStyle: "1 2 4 2"
            })
        }),
        new DesignStyle({
            styleName: "Fold",
            styleDescriptor: new LineStyleDescriptor({
                lineWidth: 0.6,
                lineColor: "#ffa500",
                dashStyle: "8 3"
            })
        })
    ];
}

export const DEFAULT_LAYERS = createDefaultLayers();
export const DEFAULT_STYLES = createDefaultStyles();