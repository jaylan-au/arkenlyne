import { Component, h } from 'preact';
import type { DrawingTool } from '../../model/model';
import pointAbsoluteIcon from '../../assets/icon-point-absolute.svg?raw';
import pointCentroidIcon from '../../assets/icon-point-centroid.svg?raw';
import textAtPointIcon from '../../assets/icon-text-at-point.svg?raw';
import pointDeltaXYIcon from '../../assets/icon-point-delta-xy.svg?raw';
import pointAngleDistanceIcon from '../../assets/icon-point-angle-distance.svg?raw';
import pointDistanceAlongLineIcon from '../../assets/icon-point-distance-along-line.svg?raw';
import pointFractionOfLineIcon from '../../assets/icon-point-fraction-of-line.svg?raw';
import pointBisectorIcon from '../../assets/icon-point-bisector.svg?raw';
import pointAngleDistanceFromLineIcon from '../../assets/icon-point-angle-distance-line.svg?raw';
import pointIntersectionXYIcon from '../../assets/icon-point-intersection-xy.svg?raw';
import pointIntersectionOfLinesIcon from '../../assets/icon-point-intersection-lines.svg?raw';
import pointArcIntersectionIcon from '../../assets/icon-point-arc-intersection.svg?raw';
import pointLineArcIntersectionIcon from '../../assets/icon-point-line-arc-intersection.svg?raw';
import pointTangentToArcEndIcon from '../../assets/icon-point-tangent-arc-end.svg?raw';
import arcCenterRadiusAnglesIcon from '../../assets/icon-arc-center-radius-angles.svg?raw';
import arcFrom3PointsIcon from '../../assets/icon-arc-from-3-points.svg?raw';
import cubicBezierIcon from '../../assets/icon-cubic-bezier.svg?raw';
import catmullRomSplineIcon from '../../assets/icon-catmull-rom-spline.svg?raw';
import offsetPolylineIcon from '../../assets/icon-offset-polyline.svg?raw';
import stitchingMarkPolylineIcon from '../../assets/icon-stitching-mark-polyline.svg?raw';
import arcBetweenPointsHeightIcon from '../../assets/icon-arc-between-points-height.svg?raw';
import arcWaveBetweenPointsIcon from '../../assets/icon-arc-wave-between-points.svg?raw';
import arcFilletBetweenLinesIcon from '../../assets/icon-arc-fillet-between-lines.svg?raw';
import translateCopyIcon from '../../assets/icon-translate-copy.svg?raw';
import translateAndRotateIcon from '../../assets/icon-translate-and-rotate.svg?raw';
import rotateCopyIcon from '../../assets/icon-rotate-copy.svg?raw';
import reflectCopyIcon from '../../assets/icon-reflect-copy.svg?raw';
import printedMarkerPointIcon from '../../assets/icon-printed-marker-point.svg?raw';
import lineSegmentIcon from '../../assets/icon-line-segment.svg?raw';
import imageReferenceIcon from '../../assets/icon-image-reference.svg?raw';
import linearDimensionIcon from '../../assets/icon-linear-dimension.svg?raw';
import angularDimensionIcon from '../../assets/icon-angular-dimension.svg?raw';
import radialDimensionIcon from '../../assets/icon-radial-dimension.svg?raw';
import pointNoteIcon from '../../assets/icon-point-note.svg?raw';

const toolIcons: Record<string, string> = {
    'icon-point-absolute': pointAbsoluteIcon,
    'icon-point-centroid': pointCentroidIcon,
    'icon-text-at-point': textAtPointIcon,
    'icon-point-delta-xy': pointDeltaXYIcon,
    'icon-point-angle-distance': pointAngleDistanceIcon,
    'icon-point-distance-along-line': pointDistanceAlongLineIcon,
    'icon-point-fraction-of-line': pointFractionOfLineIcon,
    'icon-point-bisector': pointBisectorIcon,
    'icon-point-angle-distance-line': pointAngleDistanceFromLineIcon,
    'icon-point-intersection-xy': pointIntersectionXYIcon,
    'icon-point-intersection-lines': pointIntersectionOfLinesIcon,
    'icon-point-arc-intersection': pointArcIntersectionIcon,
    'icon-point-line-arc-intersection': pointLineArcIntersectionIcon,
    'icon-point-tangent-arc-end': pointTangentToArcEndIcon,
    'icon-arc-center-radius-angles': arcCenterRadiusAnglesIcon,
    'icon-arc-from-3-points': arcFrom3PointsIcon,
    'icon-cubic-bezier': cubicBezierIcon,
    'icon-catmull-rom-spline': catmullRomSplineIcon,
    'icon-offset-polyline': offsetPolylineIcon,
    'icon-stitching-mark-polyline': stitchingMarkPolylineIcon,
    'icon-arc-between-points-height': arcBetweenPointsHeightIcon,
    'icon-arc-wave-between-points': arcWaveBetweenPointsIcon,
    'icon-arc-fillet-between-lines': arcFilletBetweenLinesIcon,
    'icon-translate-copy': translateCopyIcon,
    'icon-translate-and-rotate': translateAndRotateIcon,
    'icon-rotate-copy': rotateCopyIcon,
    'icon-reflect-copy': reflectCopyIcon,
    'icon-printed-marker-point': printedMarkerPointIcon,
    'icon-line-segment': lineSegmentIcon,
    'icon-image-reference': imageReferenceIcon,
    'icon-linear-dimension': linearDimensionIcon,
    'icon-angular-dimension': angularDimensionIcon,
    'icon-radial-dimension': radialDimensionIcon,
    'icon-point-note': pointNoteIcon,
};

/**
 * ToolPalette component displays available drawing tools from the PatternEngine's tool library,
 * organized into collapsible categories with icon-only tool buttons.
 */
export class ToolPalette extends Component<{
    tools: DrawingTool[];
    onToolSelect?: (tool: DrawingTool) => void;
    buttonSize?: number;
}> {
    groupToolsByCategory() {
        const grouped: Record<string, DrawingTool[]> = {};
        for (const tool of this.props.tools) {
            if (!tool.isPaletteVisible) continue;
            if (!grouped[tool.category]) {
                grouped[tool.category] = [];
            }
            grouped[tool.category].push(tool);
        }
        return grouped;
    }

    render() {
        const grouped = this.groupToolsByCategory();
        const categories = Object.keys(grouped).sort();
        const buttonSize = this.props.buttonSize ?? 32;

        return (
            <div class="tool-palette-root">
                {categories.map(category => (
                    <details key={category} class="tool-category" open>
                        <summary class="category-header">{category}</summary>
                        <div
                            class="tools-in-category"
                            style={{ gridTemplateColumns: `repeat(auto-fill, ${buttonSize}px)` }}
                        >
                            {grouped[category].map(tool => (
                                <button
                                    key={tool.id}
                                    class="tool-card"
                                    onClick={() => this.props.onToolSelect?.(tool)}
                                    title={tool.description ? `${tool.name}: ${tool.description}` : tool.name}
                                    aria-label={tool.description ? `${tool.name}: ${tool.description}` : tool.name}
                                    style={{ width: buttonSize, height: buttonSize }}
                                >
                                    <span
                                        class="tool-icon"
                                        aria-hidden="true"
                                        dangerouslySetInnerHTML={{ __html: toolIcons[tool.icon] }}
                                        style={{
                                            width: Math.max(0, Math.min(buttonSize - 8, 32)),
                                            height: Math.max(0, Math.min(buttonSize - 8, 32))
                                        }}
                                    />
                                </button>
                            ))}
                        </div>
                    </details>
                ))}
            </div>
        );
    }
}
