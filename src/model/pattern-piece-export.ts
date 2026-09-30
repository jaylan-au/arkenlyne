import { Point2D } from './geometry';
import { DesignStyle, LineStyleDescriptor, PatternPieceElement, PatternPieceFeature, PatternPieceFeatureRole, PatternPiecePathItem } from './model';
import {
    distanceBetweenPoints,
    getPatternPieceBoundaryEndpoints,
    validatePatternPieceBoundary,
    validatePatternPieceFeaturePath
} from './pattern-piece-geometry';
import { Arc2D } from './shapes';

const COPY_GAP_MM = 10;
const MARGIN_MM = 5;
const SCALE_CHECK_LENGTH_MM = 50;
const DEFAULT_INTERNAL_LINE_STYLE = new LineStyleDescriptor({ lineWidth: 0.25, lineColor: '#000000' });
const LEGACY_FEATURE_STYLES: Record<PatternPieceFeatureRole, LineStyleDescriptor> = {
    fold: new LineStyleDescriptor({ lineWidth: 0.25, lineColor: '#c04f26', dashStyle: '4 2' }),
    stitch: new LineStyleDescriptor({ lineWidth: 0.25, lineColor: '#326c60', dashStyle: '1 1.5' })
};

function format(value: number): string {
    return Number(value.toFixed(4)).toString();
}

function escapeXml(value: string): string {
    return value.replace(/[<>&"']/g, character => ({
        '<': '&lt;',
        '>': '&gt;',
        '&': '&amp;',
        '"': '&quot;',
        "'": '&apos;'
    })[character]!);
}

function segmentArcAngles(item: PatternPiecePathItem, arc: Arc2D): [number, number, number] {
    const reverse = item.direction === 'reverse';
    return reverse
        ? [arc.endAngleD, arc.startAngleD, -arc.sweepDirection]
        : [arc.startAngleD, arc.endAngleD, arc.sweepDirection];
}

function arcSweep(startAngle: number, endAngle: number, direction: number, full: boolean): number {
    if (full) return 360;
    const rawSweep = (endAngle - startAngle) * direction;
    return ((rawSweep % 360) + 360) % 360;
}

function appendArcPath(item: PatternPiecePathItem, arc: Arc2D): string {
    const [startAngle, endAngle, direction] = segmentArcAngles(item, arc);
    const endpoints = getPatternPieceBoundaryEndpoints(item);
    if (!endpoints) throw new Error(`Could not resolve arc "${item.elementId}".`);
    const sweep = arcSweep(startAngle, endAngle, direction, arc.isFullCircle);
    const sweepFlag = direction === 1 ? 1 : 0;
    if (arc.isFullCircle) {
        const middleAngle = startAngle + direction * 180;
        const middle = new Point2D(
            arc.center.x + arc.radius * Math.cos(middleAngle * Math.PI / 180),
            arc.center.y + arc.radius * Math.sin(middleAngle * Math.PI / 180)
        );
        return `A ${format(arc.radius)} ${format(arc.radius)} 0 0 ${sweepFlag} ${format(middle.x)} ${format(middle.y)} A ${format(arc.radius)} ${format(arc.radius)} 0 0 ${sweepFlag} ${format(endpoints.start.x)} ${format(endpoints.start.y)}`;
    }
    return `A ${format(arc.radius)} ${format(arc.radius)} 0 ${sweep > 180 ? 1 : 0} ${sweepFlag} ${format(endpoints.end.x)} ${format(endpoints.end.y)}`;
}

function getPathData(items: PatternPiecePathItem[], closed: boolean): string {
    const first = getPatternPieceBoundaryEndpoints(items[0]);
    if (!first) throw new Error(`Unsupported geometry element "${items[0].elementId}".`);
    let path = `M ${format(first.start.x)} ${format(first.start.y)}`;
    let currentPoint = first.start;
    for (let index = 0; index < items.length; index++) {
        const item = items[index];
        const shape = item.element?.outputShape;
        if (shape instanceof Arc2D) {
            const endpoints = getPatternPieceBoundaryEndpoints(item);
            if (!endpoints) throw new Error(`Could not resolve arc "${item.elementId}".`);
            if (distanceBetweenPoints(currentPoint, endpoints.start) > 1e-8) {
                path += ` L ${format(endpoints.start.x)} ${format(endpoints.start.y)}`;
            }
            path += ` ${appendArcPath(item, shape)}`;
            currentPoint = endpoints.end;
        } else if (index > 0) {
            const endpoints = getPatternPieceBoundaryEndpoints(item);
            if (!endpoints) throw new Error(`Unsupported geometry element "${item.elementId}".`);
            path += ` L ${format(endpoints.end.x)} ${format(endpoints.end.y)}`;
            currentPoint = endpoints.end;
        }
    }
    return closed ? `${path} Z` : path;
}

function getFeatureStyle(feature: PatternPieceFeature, styles: DesignStyle[]): LineStyleDescriptor {
    if (feature.styleName) {
        return styles.find(style => style.styleName === feature.styleName)?.styleDescriptor ?? DEFAULT_INTERNAL_LINE_STYLE;
    }
    return feature.role ? LEGACY_FEATURE_STYLES[feature.role] : DEFAULT_INTERNAL_LINE_STYLE;
}

export function getPatternPiecePreviewPaths(piece: PatternPieceElement, styles: DesignStyle[] = []): {
    boundary: string;
    features: { role?: PatternPieceFeatureRole; styleName?: string; path: string; lineStyle: LineStyleDescriptor }[];
} {
    return {
        boundary: piece.boundarySegments.length ? getPathData(piece.boundarySegments, true) : '',
        features: piece.features
            .filter(feature => feature.pathItems.length > 0)
            .map(feature => ({
                role: feature.role,
                styleName: feature.styleName,
                path: getPathData(feature.pathItems, false),
                lineStyle: getFeatureStyle(feature, styles)
            }))
    };
}

function angleIsOnArc(angle: number, start: number, direction: number, sweep: number): boolean {
    const progress = ((angle - start) * direction % 360 + 360) % 360;
    return progress <= sweep + 1e-8;
}

function collectPiecePoints(piece: PatternPieceElement): Point2D[] {
    const points: Point2D[] = [];
    for (const item of [
        ...piece.boundarySegments,
        ...piece.features.flatMap(feature => feature.pathItems ?? [])
    ]) {
        const endpoints = getPatternPieceBoundaryEndpoints(item);
        if (!endpoints) continue;
        points.push(endpoints.start, endpoints.end);
        const arc = item.element?.outputShape;
        if (!(arc instanceof Arc2D)) continue;
        const [start, end, direction] = segmentArcAngles(item, arc);
        const sweep = arcSweep(start, end, direction, arc.isFullCircle);
        for (const angle of [0, 90, 180, 270]) {
            if (arc.isFullCircle || angleIsOnArc(angle, start, direction, sweep)) {
                const radians = angle * Math.PI / 180;
                points.push(new Point2D(
                    arc.center.x + arc.radius * Math.cos(radians),
                    arc.center.y + arc.radius * Math.sin(radians)
                ));
            }
        }
    }
    return points;
}

export function exportPatternPieceSvg(piece: PatternPieceElement, allowLargeGaps = false, styles: DesignStyle[] = []): string {
    const validation = validatePatternPieceBoundary(piece.boundarySegments, 1, allowLargeGaps);
    if (!validation.valid) throw new Error(validation.errors.join(' '));
    const featureErrors = piece.features.flatMap(feature =>
        validatePatternPieceFeaturePath(feature.pathItems, 1, allowLargeGaps).errors
    );
    if (featureErrors.length) throw new Error(featureErrors.join(' '));
    if (!Number.isInteger(piece.quantity) || piece.quantity < 1) {
        throw new Error('Piece quantity must be a positive whole number.');
    }

    const points = collectPiecePoints(piece);
    if (!points.length) throw new Error('The piece has no printable geometry.');
    const minX = Math.min(...points.map(point => point.x));
    const minY = Math.min(...points.map(point => point.y));
    const maxX = Math.max(...points.map(point => point.x));
    const maxY = Math.max(...points.map(point => point.y));
    const pieceWidth = Math.max(maxX - minX, 1);
    const pieceHeight = Math.max(maxY - minY, 1);
    const outputWidth = Math.max(
        MARGIN_MM * 2 + pieceWidth * piece.quantity + COPY_GAP_MM * (piece.quantity - 1),
        MARGIN_MM * 2 + SCALE_CHECK_LENGTH_MM
    );
    const drawingHeight = MARGIN_MM * 2 + pieceHeight;
    const outputHeight = drawingHeight + 8;
    const path = getPathData(piece.boundarySegments, true);
    const copies = Array.from({ length: piece.quantity }, (_, index) => {
        const offsetX = MARGIN_MM + index * (pieceWidth + COPY_GAP_MM) - minX;
        const offsetY = MARGIN_MM - minY;
        return `<g transform="translate(${format(offsetX)} ${format(offsetY)})" data-copy="${index + 1}"><path d="${path}" fill="none" stroke="#172321" stroke-width="0.3" stroke-linejoin="round"/></g>`;
    }).join('');
    const featureLines = piece.features.map(feature => {
            const featurePath = getPathData(feature.pathItems, false);
            const style = getFeatureStyle(feature, styles);
            const roleAttribute = feature.role ? ` data-role="${feature.role}"` : '';
            const styleAttribute = feature.styleName ? ` data-style="${escapeXml(feature.styleName)}"` : '';
            const dashAttribute = style.dashStyle ? ` stroke-dasharray="${escapeXml(style.dashStyle)}"` : '';
            const copiesForFeature = Array.from({ length: piece.quantity }, (_, index) => {
                const offsetX = MARGIN_MM + index * (pieceWidth + COPY_GAP_MM) - minX;
                const offsetY = MARGIN_MM - minY;
                return `<path transform="translate(${format(offsetX)} ${format(offsetY)})" d="${featurePath}" fill="none" stroke="${escapeXml(style.lineColor)}" stroke-width="${format(style.lineWidth)}"${dashAttribute}${roleAttribute}${styleAttribute}/>`;
            }).join('');
            return copiesForFeature;
        }).join('');
    const rulerX = MARGIN_MM;
    const rulerY = drawingHeight;

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${format(outputWidth)}mm" height="${format(outputHeight)}mm" viewBox="0 0 ${format(outputWidth)} ${format(outputHeight)}"><title>${escapeXml(piece.name)}</title><g data-role="cut">${copies}</g><g data-role="internal-lines">${featureLines}</g><g data-role="scale-check" fill="none" stroke="#172321" stroke-width="0.25"><path d="M ${format(rulerX)} ${format(rulerY)} h ${SCALE_CHECK_LENGTH_MM} M ${format(rulerX)} ${format(rulerY - 1)} v 2 M ${format(rulerX + SCALE_CHECK_LENGTH_MM)} ${format(rulerY - 1)} v 2"/><text x="${format(rulerX)}" y="${format(rulerY + 4)}" fill="#172321" stroke="none" font-size="3">${SCALE_CHECK_LENGTH_MM} mm</text></g></svg>`;
}
