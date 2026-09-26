import { DesignStyle, DesignLayer, LineStyleDescriptor } from "./model";

/**
 * This file contains default configurations and values used throughout the pattern design application.
 */

export const DEFAULT_LAYERS = [
    new DesignLayer({
        layerName: "Construction Lines",
        visible: true
    }),
];

export const DEFAULT_STYLES = [
    new DesignStyle({
        styleName: "Solid",
        styleDescriptor: new LineStyleDescriptor({
            lineWidth: 1,
            lineColor: "#000000",
            dashStyle: ""
        })
    }),
    new DesignStyle({
        styleName: "Dashed",
        styleDescriptor: new LineStyleDescriptor({
            lineWidth: 1,
            lineColor: "#be1313c3",
            dashStyle: "4,4"
        })
    })
];