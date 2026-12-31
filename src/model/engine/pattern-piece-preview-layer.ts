import { type G, type Svg } from "@svgdotjs/svg.js";
import { DesignFile, LineStyleDescriptor, PatternPieceElement } from "../model";
import { getPatternPieceNameLabel, getPatternPiecePreviewPaths } from "../pattern-piece-export";
import { buildShapeSvgOutput } from "./shape-svg";

export class PatternPiecePreviewLayer {
    private group!: G;
    private groups = new Map<string, G>();
    private elements = new Map<string, PatternPieceElement>();
    private enabled = false;
    private moveHandler?: (piece: PatternPieceElement) => void;
    private featureHoverHandler?: (pieceId?: string, featureId?: string) => void;

    attach(canvas: Svg): void {
        this.group = canvas.group().id("patternPiecePreviewGroup");
        this.groups.clear();
        this.elements.clear();
    }

    isEnabled(): boolean {
        return this.enabled;
    }

    setEnabled(enabled: boolean): void {
        this.enabled = enabled;
    }

    clear(): void {
        this.group?.clear();
        this.groups.clear();
        this.elements.clear();
        this.moveHandler = undefined;
        this.featureHoverHandler = undefined;
    }

    getPiece(pieceId: string): PatternPieceElement | undefined {
        return this.elements.get(pieceId);
    }

    getGroup(pieceId: string): G | undefined {
        return this.groups.get(pieceId);
    }

    notifyMove(piece: PatternPieceElement): void {
        this.moveHandler?.(piece);
    }

    render(
        pieces: PatternPieceElement[],
        designFile: DesignFile | undefined,
        selectedPieceId: string | undefined,
        onMove: ((piece: PatternPieceElement) => void) | undefined,
        onFeatureHover: ((pieceId?: string, featureId?: string) => void) | undefined
    ): void {
        if (!this.enabled || !this.group) return;
        this.group.clear();
        this.groups.clear();
        this.elements.clear();
        this.moveHandler = onMove;
        this.featureHoverHandler = onFeatureHover;

        const styles = designFile?.getStyles() ?? [];
        const textFormat = designFile?.textElementFontFormat;
        for (const piece of pieces) {
            if (!piece.visible) continue;
            const paths = getPatternPiecePreviewPaths(piece, styles);
            const group = this.group.group()
                .attr('data-pattern-piece-preview-id', piece.id)
                .attr('transform', `translate(${piece.translationX} ${piece.translationY})`)
                .attr('cursor', 'move');
            if (paths.boundary) {
                const seamAllowanceStyle = paths.seamAllowanceStyle ?? paths.boundaryStyle;
                const boundary = group.path(paths.boundary).fill('none').stroke({
                    color: piece.id === selectedPieceId ? '#f2a27e' : seamAllowanceStyle?.lineColor ?? '#6ed0bb',
                    width: piece.id === selectedPieceId ? 1 : seamAllowanceStyle?.lineWidth ?? 0.7,
                    linejoin: 'round'
                });
                const dash = piece.id === selectedPieceId ? undefined : seamAllowanceStyle?.dashStyle;
                if (dash) boundary.attr('stroke-dasharray', dash);
            }
            if (paths.seamLine) {
                const style = paths.boundaryStyle;
                const seamLine = group.path(paths.seamLine)
                    .fill('none')
                    .stroke({ color: style?.lineColor ?? '#172321', width: style?.lineWidth ?? 0.25, linejoin: 'round' });
                const dash = style ? style.dashStyle : '2 2';
                if (dash) seamLine.attr('stroke-dasharray', dash);
            }
            for (const feature of paths.features) {
                const featureGroup = group.group()
                    .attr('data-pattern-piece-feature-piece-id', piece.id)
                    .attr('data-pattern-piece-feature-id', feature.featureId);
                const legacyStyle = feature.role && {
                    fold: { color: '#e38a65', width: 0.55, dash: '4 2' },
                    stitch: { color: '#72b8aa', width: 0.35, dash: '1 1.5' }
                }[feature.role];
                if (feature.kind === 'path') {
                    const line = featureGroup.path(feature.path).fill('none').stroke({
                        color: legacyStyle?.color ?? feature.lineStyle.lineColor,
                        width: legacyStyle?.width ?? feature.lineStyle.lineWidth
                    });
                    const dash = legacyStyle?.dash ?? feature.lineStyle.dashStyle;
                    if (dash) line.attr('stroke-dasharray', dash);
                    featureGroup.path(feature.path)
                        .fill('none')
                        .stroke({ color: 'transparent', width: 8 })
                        .attr('pointer-events', 'stroke');
                } else {
                    const outputShape = feature.transform
                        ? feature.element.outputShape?.transformed(feature.transform)
                        : feature.element.outputShape;
                    const style = legacyStyle
                        ? new LineStyleDescriptor({
                            lineColor: legacyStyle.color,
                            lineWidth: legacyStyle.width,
                            dashStyle: legacyStyle.dash ?? ''
                        })
                        : feature.lineStyle;
                    if (outputShape) featureGroup.add(buildShapeSvgOutput(outputShape, style, textFormat));
                }
            }
            const nameLabel = getPatternPieceNameLabel(piece, textFormat?.sizeMm);
            if (nameLabel) {
                group.text(nameLabel.text)
                    .font({ family: textFormat?.type ?? 'sans-serif', size: nameLabel.fontSize })
                    .fill('var(--ui-text-primary)')
                    .attr({
                        x: nameLabel.position.x,
                        y: nameLabel.position.y + nameLabel.fontSize * 0.3,
                        'text-anchor': 'middle',
                        'data-role': 'piece-name-label',
                        'pointer-events': 'none'
                    });
            }
            this.groups.set(piece.id, group);
            this.elements.set(piece.id, piece);
        }
    }

    handleFeatureHover(event: PointerEvent): void {
        const getFeature = (target: EventTarget | null) =>
            (target as Element | null)?.closest?.('[data-pattern-piece-feature-id]') as Element | null;
        const targetFeature = getFeature(event.target);
        const relatedFeature = getFeature(event.relatedTarget);
        const targetId = targetFeature?.getAttribute('data-pattern-piece-feature-id');
        const relatedId = relatedFeature?.getAttribute('data-pattern-piece-feature-id');
        if (!targetId || targetId === relatedId) return;

        const nextFeature = event.type === 'pointerover' ? targetFeature : relatedFeature;
        if (!nextFeature) {
            this.featureHoverHandler?.();
            return;
        }
        this.featureHoverHandler?.(
            nextFeature.getAttribute('data-pattern-piece-feature-piece-id') ?? undefined,
            nextFeature.getAttribute('data-pattern-piece-feature-id') ?? undefined
        );
    }
}
