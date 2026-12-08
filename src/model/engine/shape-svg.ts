import { SVG, type G } from "@svgdotjs/svg.js";
import { appConfig } from "../../app-config";
import { DesignFile, LineStyleDescriptor } from "../model";
import { Arc2D, DesignNote2D, isBezierPathShape, Polyline2D, Shape2D, ShapeGroup2D, Text2D } from "../shapes";

export function buildShapeSvgOutput(
    shape: Shape2D,
    style: LineStyleDescriptor,
    textFormat: DesignFile["textElementFontFormat"] | undefined
): G {
    if (shape instanceof Arc2D) {
        const output = shape.createSvgOutput(style);
        output.path(shape.getSVGPathData())
            .fill('none')
            .stroke({ color: 'transparent', width: appConfig.uiInteractions.selectionHitStrokeWidth })
            .attr('pointer-events', 'stroke')
            .attr('data-design-element-selection-target', 'true');
        return output;
    }
    if (shape instanceof Polyline2D) {
        const output = shape.createSvgOutput(style);
        output.path(shape.pathString)
            .fill('none')
            .stroke({ color: 'transparent', width: appConfig.uiInteractions.selectionHitStrokeWidth })
            .attr('pointer-events', 'stroke')
            .attr('data-design-element-selection-target', 'true');
        return output;
    }
    if (isBezierPathShape(shape)) {
        const output = shape.createSvgOutput(style);
        output.path(shape.pathString)
            .fill('none')
            .stroke({ color: 'transparent', width: appConfig.uiInteractions.selectionHitStrokeWidth })
            .attr('pointer-events', 'stroke')
            .attr('data-design-element-selection-target', 'true');
        return output;
    }
    if (shape instanceof Text2D) {
        return shape.createSvgOutput(textFormat
            ? {
                ...style,
                lineColor: textFormat.color,
                fontFamily: textFormat.type,
                fontSize: textFormat.sizeMm
            }
            : style);
    }
    if (shape instanceof DesignNote2D) {
        const output = SVG().group();
        for (const [key, child] of shape.shapes) {
            const childOutput = buildShapeSvgOutput(child, style, textFormat);
            if (key === 'Label') childOutput.addClass('design-note-label').attr('data-design-note-label', 'true');
            output.add(childOutput);
        }
        return output;
    }
    if (shape instanceof ShapeGroup2D) {
        const output = SVG().group();
        for (const child of shape.shapes.values()) {
            output.add(buildShapeSvgOutput(child, style, textFormat));
        }
        return output;
    }
    return shape.createSvgOutput(style);
}
