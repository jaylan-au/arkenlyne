import { Point2D } from './geometry';
import { DesignStyle, DrawnDesignElement, FontFaceProperties, LineStyleDescriptor, PatternPieceElement, PatternPieceFeature, PatternPieceFeatureRole, PatternPiecePathItem } from './model';
import {
    distanceBetweenPoints,
    getMirroredPatternPieceItems,
    getPatternPieceBoundaryEndpoints,
    getPatternPieceItemShape,
    getPatternPieceMirrorTransform,
    getPatternPieceOutputBoundarySegments,
    validatePatternPieceBoundary,
    validatePatternPieceFeaturePath
} from './pattern-piece-geometry';
import { Transform2D } from './geometry';
import { Arc2D, isBezierPathShape, getShapeBoundingBox, isPrintedMarkerPointShape, Line2D, Polyline2D, ShapeGroup2D, StitchingMarksPath2D, Text2D } from "./shapes";

const COPY_GAP_MM = 10;
const MARGIN_MM = 5;
const SCALE_CHECK_LENGTH_MM = 50;
const DEFAULT_INTERNAL_LINE_STYLE = new LineStyleDescriptor({ lineWidth: 0.25, lineColor: '#000000' });
const LEGACY_FEATURE_STYLES: Record<PatternPieceFeatureRole, LineStyleDescriptor> = {
    fold: new LineStyleDescriptor({ lineWidth: 0.25, lineColor: '#c04f26', dashStyle: '4 2' }),
    stitch: new LineStyleDescriptor({ lineWidth: 0.25, lineColor: '#326c60', dashStyle: '1 1.5' })
};
const DEFAULT_TEXT_FORMAT: Pick<FontFaceProperties, 'type' | 'sizeMm' | 'color'> = {
    type: 'sans-serif',
    sizeMm: 4,
    color: '#172321'
};

export type PatternPieceFeaturePreview = {
    featureId: string;
    role?: PatternPieceFeatureRole;
    styleName?: string;
    lineStyle: LineStyleDescriptor;
    transform?: Transform2D;
} & (
    | { kind: 'path'; path: string }
    | { kind: 'text' | 'marker'; element: DrawnDesignElement }
);

export type PatternPiecePreviewPaths = {
    boundary: string;
    boundaryStyle?: LineStyleDescriptor;
    boundaryStyleName?: string;
    boundaryStyleError?: string;
    seamLine?: string;
    seamAllowanceStyle?: LineStyleDescriptor;
    seamAllowanceStyleName?: string;
    seamAllowanceOutlines?: Polyline2D[];
    seamAllowanceError?: string;
    boundaryError?: string;
    features: PatternPieceFeaturePreview[];
};

export type PatternPieceNameLabel = {
    text: string;
    position: Point2D;
    fontSize: number;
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

function segmentArcAngles(arc: Arc2D, direction: PatternPiecePathItem['direction']): [number, number, number] {
    const reverse = direction === 'reverse';
    return reverse
        ? [arc.endAngleD, arc.startAngleD, -arc.sweepDirection]
        : [arc.startAngleD, arc.endAngleD, arc.sweepDirection];
}

function arcSweep(startAngle: number, endAngle: number, direction: number, full: boolean): number {
    if (full) return 360;
    const rawSweep = (endAngle - startAngle) * direction;
    return ((rawSweep % 360) + 360) % 360;
}

function getArcEndpoints(arc: Arc2D, direction: PatternPiecePathItem['direction']) {
    const [startAngle, endAngle] = segmentArcAngles(arc, direction);
    const pointAt = (angleD: number) => new Point2D(
        arc.center.x + arc.radius * Math.cos(angleD * Math.PI / 180),
        arc.center.y + arc.radius * Math.sin(angleD * Math.PI / 180)
    );
    return { start: pointAt(startAngle), end: pointAt(endAngle) };
}

function appendArcPath(arc: Arc2D, direction: PatternPiecePathItem['direction'], endPoint: Point2D): string {
    const [startAngle, endAngle, sweepDirection] = segmentArcAngles(arc, direction);
    const sweep = arcSweep(startAngle, endAngle, sweepDirection, arc.isFullCircle);
    const sweepFlag = sweepDirection === 1 ? 1 : 0;
    if (arc.isFullCircle) {
        const middleAngle = startAngle + sweepDirection * 180;
        const middle = new Point2D(
            arc.center.x + arc.radius * Math.cos(middleAngle * Math.PI / 180),
            arc.center.y + arc.radius * Math.sin(middleAngle * Math.PI / 180)
        );
        return `A ${format(arc.radius)} ${format(arc.radius)} 0 0 ${sweepFlag} ${format(middle.x)} ${format(middle.y)} A ${format(arc.radius)} ${format(arc.radius)} 0 0 ${sweepFlag} ${format(endPoint.x)} ${format(endPoint.y)}`;
    }
    return `A ${format(arc.radius)} ${format(arc.radius)} 0 ${sweep > 180 ? 1 : 0} ${sweepFlag} ${format(endPoint.x)} ${format(endPoint.y)}`;
}

function getPathData(items: PatternPiecePathItem[], closed: boolean): string {
    const pathItems = items.filter(item =>
        !(getPatternPieceItemShape(item) instanceof StitchingMarksPath2D) ||
        (getPatternPieceItemShape(item) as StitchingMarksPath2D).markCenters.length > 0
    );
    if (!pathItems.length) return '';
    const first = getPatternPieceBoundaryEndpoints(pathItems[0]);
    if (!first) throw new Error(`Unsupported geometry element "${pathItems[0].elementId}".`);
    let path = getPatternPieceItemShape(pathItems[0]) instanceof StitchingMarksPath2D
        ? '' : `M ${format(first.start.x)} ${format(first.start.y)}`;
    let currentPoint = first.start;
    let needsMove = false;
    let hasStitchMarks = false;
    for (let index = 0; index < pathItems.length; index++) {
        const item = pathItems[index];
        const shape = getPatternPieceItemShape(item);
        if (shape instanceof StitchingMarksPath2D) {
            const marks = item.direction === 'reverse' ? shape.reversed() : shape;
            path += `${path ? ' ' : ''}${marks.pathString}`;
            currentPoint = marks.end;
            needsMove = true;
            hasStitchMarks = true;
            continue;
        }
        if (needsMove) {
            path += ` M ${format(currentPoint.x)} ${format(currentPoint.y)}`;
            needsMove = false;
        }
        if (shape instanceof Polyline2D) {
            const polyline = item.direction === 'reverse' ? shape.reversed() : shape;
            if (distanceBetweenPoints(currentPoint, polyline.start) > 1e-8) {
                path += ` L ${format(polyline.start.x)} ${format(polyline.start.y)}`;
            }
            path += ` ${polyline.pathString.replace(/^M\s+[-+0-9.eE]+\s+[-+0-9.eE]+/, '').trim()}`;
            currentPoint = polyline.end;
            continue;
        }
        if (isBezierPathShape(shape)) {
            const curve = item.direction === 'reverse' ? shape.reversed() : shape;
            if (distanceBetweenPoints(currentPoint, curve.start) > 1e-8) {
                path += ` L ${format(curve.start.x)} ${format(curve.start.y)}`;
            }
            path += ` ${curve.pathString.replace(/^M\s+[-+0-9.eE]+\s+[-+0-9.eE]+/, '').trim()}`;
            currentPoint = curve.end;
            continue;
        }
        if (shape instanceof Arc2D) {
            const endpoints = getPatternPieceBoundaryEndpoints(item);
            if (!endpoints) throw new Error(`Could not resolve arc "${item.elementId}".`);
            if (distanceBetweenPoints(currentPoint, endpoints.start) > 1e-8) {
                path += ` L ${format(endpoints.start.x)} ${format(endpoints.start.y)}`;
            }
            path += ` ${appendArcPath(shape, item.direction, endpoints.end)}`;
            currentPoint = endpoints.end;
        } else if (index > 0) {
            const endpoints = getPatternPieceBoundaryEndpoints(item);
            if (!endpoints) throw new Error(`Unsupported geometry element "${item.elementId}".`);
            if (distanceBetweenPoints(currentPoint, endpoints.end) > 1e-8) {
                path += ` L ${format(endpoints.end.x)} ${format(endpoints.end.y)}`;
            }
            currentPoint = endpoints.end;
        }
    }
    if (!closed || needsMove) return path;
    if (hasStitchMarks) {
        return distanceBetweenPoints(currentPoint, first.start) > 1e-8
            ? `${path} L ${format(first.start.x)} ${format(first.start.y)}`
            : path;
    }
    return `${path} Z`;
}

function getFeatureStyle(feature: PatternPieceFeature, styles: DesignStyle[]): LineStyleDescriptor {
    if (feature.styleName) {
        return styles.find(style => style.styleName === feature.styleName)?.styleDescriptor ?? DEFAULT_INTERNAL_LINE_STYLE;
    }
    return feature.role ? LEGACY_FEATURE_STYLES[feature.role] : DEFAULT_INTERNAL_LINE_STYLE;
}

export function getPatternPiecePreviewPaths(
    piece: PatternPieceElement,
    styles: DesignStyle[] = []
): PatternPiecePreviewPaths {
    const seamAllowance = piece.getSeamAllowanceResult();
    const outputBoundary = getPatternPieceOutputBoundarySegments(piece.boundarySegments, piece.mirrorCopy);
    const mirrorTransform = piece.mirrorCopy
        ? getPatternPieceMirrorTransform(piece.boundarySegments).transform
        : undefined;
    const boundary = outputBoundary.items.length ? getPathData(outputBoundary.items, true) : '';
    const seamAllowanceEnabled = piece.seamAllowanceEnabled && piece.seamAllowanceMm > 0;
    const seamAllowanceStyle = seamAllowanceEnabled && !seamAllowance.error
        ? styles.find(style => style.styleName === piece.seamAllowanceStyleName)?.styleDescriptor ?? DEFAULT_INTERNAL_LINE_STYLE
        : undefined;
    const boundaryStyle = styles.find(style => style.styleName === piece.boundaryStyleName)?.styleDescriptor;
    return {
        boundary: seamAllowanceEnabled && !seamAllowance.error
            ? seamAllowance.outlines.map(outline => outline.pathString).join(' ')
            : boundary,
        seamLine: seamAllowanceEnabled && !seamAllowance.error ? boundary : undefined,
        boundaryStyle,
        boundaryStyleName: boundaryStyle ? piece.boundaryStyleName : undefined,
        boundaryStyleError: piece.boundaryStyleName && !boundaryStyle
            ? `Boundary line style "${piece.boundaryStyleName}" is unavailable for piece "${piece.name || piece.id}".`
            : undefined,
        seamAllowanceStyle,
        seamAllowanceStyleName: seamAllowanceEnabled ? piece.seamAllowanceStyleName : undefined,
        seamAllowanceOutlines: seamAllowanceEnabled && !seamAllowance.error ? seamAllowance.outlines : undefined,
        seamAllowanceError: seamAllowance.error,
        boundaryError: outputBoundary.error,
        features: piece.features
            .filter(feature => feature.pathItems.length > 0)
            .flatMap(feature => {
                const item = feature.pathItems[0];
                const mirroredItems = mirrorTransform
                    ? getMirroredPatternPieceItems(feature.pathItems, mirrorTransform)
                    : [];
                const isStandalone = feature.pathItems.length === 1 && item.element &&
                    (item.kind === 'text' && item.element.outputShape instanceof Text2D ||
                        item.kind === 'marker' && isPrintedMarkerPointShape(item.element.outputShape));
                const properties = {
                    featureId: feature.id,
                    role: feature.role,
                    styleName: feature.styleName,
                    lineStyle: getFeatureStyle(feature, styles)
                };
                if (isStandalone) {
                    return [
                        { ...properties, kind: item.kind, element: item.element },
                        ...(mirrorTransform
                            ? [{ ...properties, kind: item.kind, element: item.element, transform: mirrorTransform }]
                            : [])
                    ] as PatternPieceFeaturePreview[];
                }
                const path = getPathData(feature.pathItems, false);
                return [{
                    ...properties,
                    kind: 'path',
                    path: [path, mirroredItems.length ? getPathData(mirroredItems, false) : ''].filter(Boolean).join(' ')
                }];
            })
    };
}

export function getPatternPieceNameLabel(
    piece: PatternPieceElement,
    requestedFontSize = DEFAULT_TEXT_FORMAT.sizeMm
): PatternPieceNameLabel | undefined {
    const text = piece.name?.trim() ?? '';
    if (!text) return undefined;
    const fontSize = Number.isFinite(requestedFontSize) && requestedFontSize > 0
        ? requestedFontSize
        : DEFAULT_TEXT_FORMAT.sizeMm;
    const bounds = piece.getBoundingBox(fontSize);
    if (!bounds) return undefined;
    const width = bounds.max.x - bounds.min.x;
    const height = bounds.max.y - bounds.min.y;
    if (![width, height].every(Number.isFinite) || width <= 0 || height <= 0) return undefined;
    const fittedFontSize = Math.min(fontSize, width / (text.length * 0.6), height * 0.25);
    if (!Number.isFinite(fittedFontSize) || fittedFontSize <= 0) return undefined;
    return {
        text,
        position: new Point2D((bounds.min.x + bounds.max.x) / 2, (bounds.min.y + bounds.max.y) / 2),
        fontSize: fittedFontSize
    };
}

export function renderPatternPieceNameLabelSvg(
    piece: PatternPieceElement,
    textFormat: Pick<FontFaceProperties, 'type' | 'sizeMm' | 'color'> = DEFAULT_TEXT_FORMAT
): string {
    const label = getPatternPieceNameLabel(piece, textFormat.sizeMm);
    if (!label) return '';
    const baselineY = label.position.y + label.fontSize * 0.3;
    return `<text data-role="piece-name-label" x="${format(label.position.x)}" y="${format(baselineY)}" text-anchor="middle" fill="${escapeXml(textFormat.color)}" font-family="${escapeXml(textFormat.type)}" font-size="${format(label.fontSize)}">${escapeXml(label.text)}</text>`;
}

export function renderPatternPieceBoundarySvg(paths: PatternPiecePreviewPaths): string {
    if (paths.boundaryStyleError) throw new Error(paths.boundaryStyleError);
    const boundaryStyle = paths.boundaryStyle;
    const boundaryStyleName = paths.boundaryStyleName;
    const boundaryAttributes = boundaryStyle
        ? `${boundaryStyleName ? ` data-style="${escapeXml(boundaryStyleName)}"` : ''} stroke="${escapeXml(boundaryStyle.lineColor)}" stroke-width="${format(boundaryStyle.lineWidth)}"${boundaryStyle.dashStyle ? ` stroke-dasharray="${escapeXml(boundaryStyle.dashStyle)}"` : ''}`
        : '';
    if (!paths.seamAllowanceStyle) {
        return `<path${boundaryAttributes} d="${paths.boundary}" fill="none"${boundaryStyle ? '' : ' stroke="#172321" stroke-width="0.3"'} stroke-linejoin="round"/>`;
    }
    const style = paths.seamAllowanceStyle;
    const dashAttribute = style.dashStyle ? ` stroke-dasharray="${escapeXml(style.dashStyle)}"` : '';
    const styleAttribute = paths.seamAllowanceStyleName
        ? ` data-style="${escapeXml(paths.seamAllowanceStyleName)}"`
        : '';
    const cutLine = `<path data-role="cut"${styleAttribute} d="${paths.boundary}" fill="none" stroke="${escapeXml(style.lineColor)}" stroke-width="${format(style.lineWidth)}" stroke-linejoin="round"${dashAttribute}/>`;
    const seamLine = paths.seamLine
        ? `<path data-role="seamline"${boundaryAttributes} d="${paths.seamLine}" fill="none"${boundaryStyle ? '' : ' stroke="#172321" stroke-width="0.25" stroke-dasharray="2 2"'} stroke-linejoin="round"/>`
        : '';
    return `${cutLine}${seamLine}`;
}

function renderText(text: Text2D, textFormat: Pick<FontFaceProperties, 'type' | 'sizeMm' | 'color'>): string {
    const output = text.createSvgOutput({
        lineColor: textFormat.color,
        fontFamily: textFormat.type,
        fontSize: textFormat.sizeMm
    });
    const renderedText = output.node.querySelector('text');
    if (!renderedText) throw new Error('Could not render a text feature.');
    return renderedText.outerHTML;
}

export function renderPatternPieceFeatureSvg(
    feature: PatternPieceFeaturePreview,
    textFormat: Pick<FontFaceProperties, 'type' | 'sizeMm' | 'color'> = DEFAULT_TEXT_FORMAT
): string {
    const roleAttribute = feature.role ? ` data-role="${feature.role}"` : '';
    const styleAttribute = feature.styleName ? ` data-style="${escapeXml(feature.styleName)}"` : '';
    if (feature.kind === 'path') {
        const dashAttribute = feature.lineStyle.dashStyle
            ? ` stroke-dasharray="${escapeXml(feature.lineStyle.dashStyle)}"`
            : '';
        return `<path${roleAttribute}${styleAttribute} d="${feature.path}" fill="none" stroke="${escapeXml(feature.lineStyle.lineColor)}" stroke-width="${format(feature.lineStyle.lineWidth)}"${dashAttribute}/>`;
    }

    const sourceShape = feature.element.outputShape;
    const shape = sourceShape && feature.transform ? sourceShape.transformed(feature.transform) : sourceShape;
    const textShape = shape instanceof Text2D
        ? shape
        : isPrintedMarkerPointShape(shape) ? shape.shapes.get('Label') as Text2D : undefined;
    if (!textShape) return '';
    const textSvg = renderText(textShape, textFormat);
    if (feature.kind === 'text') return `<g${roleAttribute}${styleAttribute}>${textSvg}</g>`;

    const marker = shape as ShapeGroup2D;
    const lines = Array.from(marker.shapes.values())
        .filter((line): line is Line2D => line instanceof Line2D)
        .map(line => `M ${format(line.start.x)} ${format(line.start.y)} L ${format(line.end.x)} ${format(line.end.y)}`)
        .join(' ');
    const dashAttribute = feature.lineStyle.dashStyle
        ? ` stroke-dasharray="${escapeXml(feature.lineStyle.dashStyle)}"`
        : '';
    return `<g${roleAttribute}${styleAttribute}><path d="${lines}" fill="none" stroke="${escapeXml(feature.lineStyle.lineColor)}" stroke-width="${format(feature.lineStyle.lineWidth)}"${dashAttribute}/>${textSvg}</g>`;
}

function angleIsOnArc(angle: number, start: number, direction: number, sweep: number): boolean {
    const progress = ((angle - start) * direction % 360 + 360) % 360;
    return progress <= sweep + 1e-8;
}

function collectPiecePoints(
    piece: PatternPieceElement,
    textFontSizeMm: number,
    seamAllowanceOutlines: Polyline2D[] = []
): Point2D[] {
    const points: Point2D[] = [];
    for (const outline of seamAllowanceOutlines) {
        const bounds = outline.getBoundingBox();
        points.push(bounds.min, bounds.max);
    }
    for (const item of [
        ...getPatternPieceOutputBoundarySegments(piece.boundarySegments, piece.mirrorCopy).items,
        ...piece.features.flatMap(feature => {
            const items = feature.pathItems ?? [];
            const transform = piece.mirrorCopy
                ? getPatternPieceMirrorTransform(piece.boundarySegments).transform
                : undefined;
            return transform ? [...items, ...getMirroredPatternPieceItems(items, transform)] : items;
        })
    ]) {
        const shape = getPatternPieceItemShape(item);
        if (shape instanceof StitchingMarksPath2D && !shape.markCenters.length) continue;
        if ((item.kind === 'text' || item.kind === 'marker') && shape) {
            const bounds = getShapeBoundingBox(shape, textFontSizeMm);
            points.push(bounds.min, bounds.max);
            continue;
        }
        const endpoints = getPatternPieceBoundaryEndpoints(item);
        if (!endpoints) continue;
        points.push(endpoints.start, endpoints.end);
        if (shape instanceof Polyline2D) {
            const bounds = shape.getBoundingBox();
            points.push(bounds.min, bounds.max);
            continue;
        }
        if (isBezierPathShape(shape)) {
            const bounds = shape.getBoundingBox();
            points.push(bounds.min, bounds.max);
            continue;
        }
        if (!(shape instanceof Arc2D)) continue;
        const [start, end, direction] = segmentArcAngles(shape, item.direction);
        const sweep = arcSweep(start, end, direction, shape.isFullCircle);
        for (const angle of [0, 90, 180, 270]) {
            if (shape.isFullCircle || angleIsOnArc(angle, start, direction, sweep)) {
                const radians = angle * Math.PI / 180;
                points.push(new Point2D(
                    shape.center.x + shape.radius * Math.cos(radians),
                    shape.center.y + shape.radius * Math.sin(radians)
                ));
            }
        }
    }
    return points;
}

export function exportPatternPieceSvg(
    piece: PatternPieceElement,
    allowLargeGaps = false,
    styles: DesignStyle[] = [],
    textElementFontFormat: Pick<FontFaceProperties, 'type' | 'sizeMm' | 'color'> = DEFAULT_TEXT_FORMAT
): string {
    const validation = validatePatternPieceBoundary(piece.boundarySegments, 1, allowLargeGaps, !piece.mirrorCopy);
    if (!validation.valid) throw new Error(validation.errors.join(' '));
    const outputBoundary = getPatternPieceOutputBoundarySegments(piece.boundarySegments, piece.mirrorCopy);
    if (outputBoundary.error) throw new Error(outputBoundary.error);
    const featureErrors = piece.features.flatMap(feature =>
        validatePatternPieceFeaturePath(feature.pathItems, 1, allowLargeGaps).errors
    );
    if (featureErrors.length) throw new Error(featureErrors.join(' '));
    if (!Number.isInteger(piece.quantity) || piece.quantity < 1) {
        throw new Error('Piece quantity must be a positive whole number.');
    }

    const previewPaths = getPatternPiecePreviewPaths(piece, styles);
    if (previewPaths.seamAllowanceError) throw new Error(previewPaths.seamAllowanceError);
    const points = collectPiecePoints(piece, textElementFontFormat.sizeMm, previewPaths.seamAllowanceOutlines);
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
    const boundarySvg = renderPatternPieceBoundarySvg(previewPaths);
    const copies = Array.from({ length: piece.quantity }, (_, index) => {
        const offsetX = MARGIN_MM + index * (pieceWidth + COPY_GAP_MM) - minX;
        const offsetY = MARGIN_MM - minY;
        return `<g transform="translate(${format(offsetX)} ${format(offsetY)})" data-copy="${index + 1}">${boundarySvg}</g>`;
    }).join('');
    const nameLabels = Array.from({ length: piece.quantity }, (_, index) => {
        const offsetX = MARGIN_MM + index * (pieceWidth + COPY_GAP_MM) - minX;
        const offsetY = MARGIN_MM - minY;
        return `<g transform="translate(${format(offsetX)} ${format(offsetY)})">${renderPatternPieceNameLabelSvg(piece, textElementFontFormat)}</g>`;
    }).join('');
    const previewFeatures = previewPaths.features;
    const featureLines = previewFeatures.map(feature => {
            const copiesForFeature = Array.from({ length: piece.quantity }, (_, index) => {
                const offsetX = MARGIN_MM + index * (pieceWidth + COPY_GAP_MM) - minX;
                const offsetY = MARGIN_MM - minY;
                return `<g transform="translate(${format(offsetX)} ${format(offsetY)})">${renderPatternPieceFeatureSvg(feature, textElementFontFormat)}</g>`;
            }).join('');
            return copiesForFeature;
        }).join('');
    const rulerX = MARGIN_MM;
    const rulerY = drawingHeight;

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${format(outputWidth)}mm" height="${format(outputHeight)}mm" viewBox="0 0 ${format(outputWidth)} ${format(outputHeight)}"><title>${escapeXml(piece.name)}</title><g data-role="cut">${copies}</g><g data-role="internal-lines">${featureLines}</g><g data-role="piece-name-labels">${nameLabels}</g><g data-role="scale-check" fill="none" stroke="#172321" stroke-width="0.25"><path d="M ${format(rulerX)} ${format(rulerY)} h ${SCALE_CHECK_LENGTH_MM} M ${format(rulerX)} ${format(rulerY - 1)} v 2 M ${format(rulerX + SCALE_CHECK_LENGTH_MM)} ${format(rulerY - 1)} v 2"/><text x="${format(rulerX)}" y="${format(rulerY + 4)}" fill="#172321" stroke="none" font-size="3">${SCALE_CHECK_LENGTH_MM} mm</text></g></svg>`;
}
