import type { DesignElementJSON } from "./design-element";
import { DesignElement } from "./design-element";
import type { DesignServicesContainer } from "./design-services";
import type { DrawnDesignElement } from "./model";
import { BoundingBox2D, Point2D, Transform2D } from "./geometry";
import { Arc2D, getShapeBoundingBox, isBezierPathShape, isPrintedMarkerPointShape, Polyline2D, ReferencePoint2D, ShapeGroup2D, StitchingMarksPath2D, Text2D } from "./shapes";
import { createPatternPieceSeamAllowance } from "./pattern-piece-seam-allowance";
import type { PatternPieceSeamAllowanceResult } from "./pattern-piece-seam-allowance";
import {
    getPatternPieceItemShape,
    getPatternPieceOutputBoundarySegments,
    getPatternPieceMirrorTransform,
    getMirroredPatternPieceItems
} from "./pattern-piece-geometry";

export type PatternPieceBoundaryDirection = 'forward' | 'reverse';

export type PatternPiecePathItem = {
    elementId: string;
    kind: 'point' | 'arc' | 'bezier' | 'polyline' | 'text' | 'marker';
    direction: PatternPieceBoundaryDirection;
    element?: DrawnDesignElement;
    transform?: Transform2D;
};

// Arc-waves were stored as their own kind before they became polyline paths.
export function normalizePatternPieceItemKind(kind: string): PatternPiecePathItem['kind'] {
    return (kind === 'arc-wave' ? 'polyline' : kind) as PatternPiecePathItem['kind'];
}

export type PatternPieceFeatureRole = 'fold' | 'stitch';

export type PatternPieceFeature = {
    id: string;
    styleName?: string;
    role?: PatternPieceFeatureRole;
    pathItems: PatternPiecePathItem[];
};

export class PatternPieceElement extends DesignElement {
    boundarySegments: PatternPiecePathItem[] = [];
    boundaryStyleName = '';
    quantity = 1;
    visible = true;
    includeInPrint = true;
    allowCompactionSlicing = false;
    translationX = 0;
    translationY = 0;
    features: PatternPieceFeature[] = [];
    seamAllowanceEnabled = false;
    seamAllowanceMm = 0;
    seamAllowanceCornerRadiusMm = 0;
    seamAllowanceStyleName = 'Black';
    mirrorCopy = false;

    constructor(init?: Partial<PatternPieceElement>) {
        super(init);
        this.boundarySegments = init?.boundarySegments ?? [];
        this.boundaryStyleName = init?.boundaryStyleName ?? '';
        this.quantity = init?.quantity ?? 1;
        this.visible = init?.visible ?? true;
        this.includeInPrint = init?.includeInPrint ?? true;
        this.allowCompactionSlicing = init?.allowCompactionSlicing ?? false;
        this.translationX = init?.translationX ?? 0;
        this.translationY = init?.translationY ?? 0;
        this.features = init?.features ?? [];
        this.seamAllowanceEnabled = init?.seamAllowanceEnabled ?? false;
        this.seamAllowanceMm = init?.seamAllowanceMm ?? 0;
        this.seamAllowanceCornerRadiusMm = init?.seamAllowanceCornerRadiusMm ?? 0;
        this.seamAllowanceStyleName = init?.seamAllowanceStyleName ?? 'Black';
        this.mirrorCopy = init?.mirrorCopy ?? false;
    }

    public setBoundarySegments(segments: PatternPiecePathItem[]): void {
        this.boundarySegments = segments.map(segment => ({ ...segment }));
    }

    public setFeaturePath(featureId: string, pathItems: PatternPiecePathItem[]): void {
        this.features = this.features.map(feature => feature.id === featureId
            ? { ...feature, pathItems: pathItems.map(item => ({ ...item })) }
            : feature
        );
    }

    public getSeamAllowanceResult(): PatternPieceSeamAllowanceResult {
        if (!this.seamAllowanceEnabled || this.seamAllowanceMm === 0) return { outlines: [] };
        const boundary = getPatternPieceOutputBoundarySegments(this.boundarySegments, this.mirrorCopy);
        if (boundary.error) return { outlines: [], error: boundary.error };
        return createPatternPieceSeamAllowance(
            boundary.items,
            this.seamAllowanceMm,
            this.seamAllowanceCornerRadiusMm
        );
    }

    public getBoundingBox(textFontSizeMm = 4): BoundingBox2D | undefined {
        const boundary = getPatternPieceOutputBoundarySegments(this.boundarySegments, this.mirrorCopy);
        if (boundary.error) return undefined;
        const mirrorTransform = this.mirrorCopy
            ? getPatternPieceMirrorTransform(this.boundarySegments).transform
            : undefined;
        if (this.mirrorCopy && !mirrorTransform) return undefined;
        const featureItems = this.features.flatMap(feature => {
            const items = feature.pathItems ?? [];
            return mirrorTransform
                ? [...items, ...getMirroredPatternPieceItems(items, mirrorTransform)]
                : items;
        });
        const items = [...boundary.items, ...featureItems];
        if (!items.length) return undefined;

        const bounds: BoundingBox2D[] = [];
        for (const item of items) {
            const shape = getPatternPieceItemShape(item);
            if (shape instanceof StitchingMarksPath2D && !shape.markCenters.length) continue;
            if (item.kind === 'point' && shape instanceof ReferencePoint2D && item.element) {
                const point = item.transform
                    ? item.transform.applyToPoint(item.element.getReferencePoint())
                    : item.element.getReferencePoint();
                if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return undefined;
                bounds.push(new BoundingBox2D(Point2D.fromPoint2D(point), Point2D.fromPoint2D(point)));
            } else if (item.kind === 'arc' && shape instanceof Arc2D) {
                const arcBounds = shape.getBoundingBox();
                if (![arcBounds.min.x, arcBounds.min.y, arcBounds.max.x, arcBounds.max.y].every(Number.isFinite)) {
                    return undefined;
                }
                bounds.push(arcBounds);
            } else if (item.kind === 'polyline' && shape instanceof Polyline2D) {
                const polylineBounds = shape.getBoundingBox();
                if (![polylineBounds.min.x, polylineBounds.min.y, polylineBounds.max.x, polylineBounds.max.y].every(Number.isFinite)) {
                    return undefined;
                }
                bounds.push(polylineBounds);
            } else if (item.kind === 'bezier' && isBezierPathShape(shape)) {
                const curveBounds = shape.getBoundingBox();
                if (![curveBounds.min.x, curveBounds.min.y, curveBounds.max.x, curveBounds.max.y].every(Number.isFinite)) {
                    return undefined;
                }
                bounds.push(curveBounds);
            } else if (item.kind === 'text' && shape instanceof Text2D) {
                bounds.push(getShapeBoundingBox(shape, textFontSizeMm));
            } else if (item.kind === 'marker' && isPrintedMarkerPointShape(shape)) {
                bounds.push(getShapeBoundingBox(shape, textFontSizeMm));
            } else {
                return undefined;
            }
        }

        const seamAllowance = this.getSeamAllowanceResult();
        if (seamAllowance.error) return undefined;
        bounds.push(...seamAllowance.outlines.map(outline => outline.getBoundingBox()));
        if (!bounds.length) return undefined;

        return new BoundingBox2D(
            new Point2D(Math.min(...bounds.map(box => box.min.x)), Math.min(...bounds.map(box => box.min.y))),
            new Point2D(Math.max(...bounds.map(box => box.max.x)), Math.max(...bounds.map(box => box.max.y)))
        );
    }

    public executeOrderedUpdate(_sendEvents: boolean = false): void {
        const graph = this.designServices?.designElementGraph;
        if (!graph) return;
        graph.clearDependencies(this.id);
        const elements = new Map<string, DrawnDesignElement>();
        for (const item of [
            ...this.boundarySegments,
            ...this.features.flatMap(feature => feature.pathItems ?? [])
        ]) {
            if (item.element && this.designServices.designElements.includes(item.element)) {
                elements.set(item.element.id, item.element);
            }
        }
        for (const element of elements.values()) graph.addDependency(this.id, element);
    }

    public toJSONForSave(orderInDesign: number): DesignElementJSON {
        return {
            type: 'pattern-piece-element',
            id: this.id,
            name: this.name,
            description: this.description,
            orderInDesign,
            boardId: this.designBoard?.id,
            boundarySegments: this.boundarySegments.map(({ elementId, kind, direction }) => ({ elementId, kind, direction })),
            boundaryStyleName: this.boundaryStyleName,
            quantity: this.quantity,
            visible: this.visible,
            includeInPrint: this.includeInPrint,
            allowCompactionSlicing: this.allowCompactionSlicing,
            translationX: this.translationX,
            translationY: this.translationY,
            seamAllowanceEnabled: this.seamAllowanceEnabled,
            seamAllowanceMm: this.seamAllowanceMm,
            seamAllowanceCornerRadiusMm: this.seamAllowanceCornerRadiusMm,
            seamAllowanceStyleName: this.seamAllowanceStyleName,
            mirrorCopy: this.mirrorCopy,
            features: this.features.map(feature => ({
                id: feature.id,
                role: feature.role,
                styleName: feature.styleName,
                pathItems: feature.pathItems.map(({ elementId, kind, direction }) => ({ elementId, kind, direction }))
            }))
        };
    }
}
