import { SVG, type G, type Svg } from "@svgdotjs/svg.js";
import { DesignBoard, DesignElement, DesignFile, DesignLayer, DesignParameterElement, DesignServicesContainer, DesignStyle, DrawnDesignElement, LineStyleDescriptor, PatternPieceElement, TransformOperationElement } from "./model";
import { DrawingTool } from "./model";
import { createDefaultDrawingTools } from "./tool-registry";
import { buildShapeSvgOutput } from "./engine/shape-svg";
import { createTransformedCopies } from "./engine/transform-copies";
import { ImageReference2D, ReferencePoint2D, Shape2D } from "./shapes";
import { BoundingBox2D, Point2D } from "./geometry";
import { ValueExpression } from "./value-expression";
import { PatternPiecePreviewLayer } from "./engine/pattern-piece-preview-layer";
import { type ExpressionFunctionDefinition } from "./expression-functions";
import { createStandardExpressionFunctionRegistry } from "./standard-expression-functions";
import { appConfig } from "../app-config";
import { renameParameterTextTemplateReference } from "./text-templates";
import { createDefaultLayers, createDefaultStyles } from "./defaults";
import { getReservedExpressionNameError } from "./expression-reserved-names";

type IndexedHistoryElement = { element: DesignElement; index: number; dependencies: DesignElement[] };
type IndexedHistoryLayer = { layer: DesignLayer; index: number };
type UndoRedoCommand =
    | {
        kind: 'created' | 'deleted';
        elements: IndexedHistoryElement[];
        layers?: IndexedHistoryLayer[];
        beforeSelection: string[];
        afterSelection: string[];
    };
type HistoryTransaction = {
    kind: 'creation' | 'deletion';
    elements: IndexedHistoryElement[];
    layers: IndexedHistoryLayer[];
};

export interface PatternEngineOptions {
    defaultViewBox?: { x: number; y: number; width: number; height: number };
    zoomFactor?: number;
    minZoom?: number;
    maxZoom?: number;
}

export type { ValueExpressionContext, ExpressionBuilderContext } from "./engine/expression-context";
import * as expressionContext from "./engine/expression-context";

export const A4_VIEW_BOX = { x: -105, y: -148.5, width: 210, height: 297 };

export function createShortDesignName(): string {
    const randomValues = new Uint8Array(6);
    if (globalThis.crypto?.getRandomValues) {
        globalThis.crypto.getRandomValues(randomValues);
    } else {
        randomValues.forEach((_value, index) => { randomValues[index] = Math.floor(Math.random() * 256); });
    }
    const suffix = Array.from(randomValues, value => value.toString(16).padStart(2, '0')).join('');
    return `design-${suffix}`;
}

export const DesignAreaSelectMode = {
    REFERENCE_POINT: "reference-point",
    REFERENCE_POINT_OR_LOCATION: "reference-point-or-location",
    DESIGN_ELEMENTS: "design-elements"
} as const;

export type DesignAreaSelectMode = typeof DesignAreaSelectMode[keyof typeof DesignAreaSelectMode];
export type DesignAreaSelection = Point2D | ReferencePoint2D | DrawnDesignElement;
export type DesignAreaSelectionOptions = {
    allowMultiple?: boolean;
    locationModifierKey?: 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey';
};



/**
 * There pattern engine handles the core logic and operations related to pattern design within the application.
 * It is also the main interface from the rest of the application to interact with the pattern design logic.
 */
export class PatternEngine {
    designServices!: DesignServicesContainer
    displayElementId: string;
    displayElement: HTMLElement;
    canvas!: Svg;
    primaryGroup!: G;
    currentDesignFile: DesignFile | undefined;
    currentDesignBoard: DesignBoard | undefined;
    selectedDesignElement: DrawnDesignElement | undefined;
    selectedDesignElements: DrawnDesignElement[] = [];
    referencePointLabelsVisible = true;
    private renderedElementGroups = new Map<string, G>();
    private selectionOverlayGroup!: G;
    private previewLayer = new PatternPiecePreviewLayer();
    private patternPiecePreviewDrag?: {
        pointerId: number;
        pieceId: string;
        startX: number;
        startY: number;
        startTranslationX: number;
        startTranslationY: number;
    };
    private pendingClickElementId?: string;
    private suppressNextClick = false;
    private hoveredDesignElementId: string | undefined;
    private displayResizeObserver?: ResizeObserver;
    defaultViewBox: { x: number; y: number; width: number; height: number };
    zoomFactor: number;
    minZoom: number;
    maxZoom: number;
    private activeDesignAreaSelection?: {
        mode: DesignAreaSelectMode;
        onSelect?: (selection: DesignAreaSelection) => void;
        onSelectMultiple?: (elements: DrawnDesignElement[]) => void;
        selectedElements?: DrawnDesignElement[];
        scope?: DesignElement[];
        allowMultiple: boolean;
        locationModifierKey: 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey';
    };
    private undoHistory: UndoRedoCommand[] = [];
    private redoHistory: UndoRedoCommand[] = [];
    private replayingHistory = false;
    private activeHistoryTransaction?: HistoryTransaction;

    constructor(displayElementId: string, options: PatternEngineOptions = {}) {
        // Decide if i need this here as the designfile current creates its own...
        this.resetDesignServices();
        this.displayElementId = displayElementId;
        this.displayElement = document.getElementById(displayElementId) as HTMLElement;
        this.defaultViewBox = { ...A4_VIEW_BOX, ...options.defaultViewBox };
        if (this.defaultViewBox.width <= 0 || this.defaultViewBox.height <= 0) {
            throw new Error("The default SVG viewBox width and height must be positive.");
        }
        this.zoomFactor = Math.max(1.01, options.zoomFactor ?? 1.15);
        this.minZoom = Math.max(0.01, options.minZoom ?? 0.1);
        this.maxZoom = Math.max(this.minZoom, options.maxZoom ?? 20);

        this.initalizeDisplayElement();
    }   

    public initalizeDisplayElement(): void {
        this.displayElement = document.getElementById(this.displayElementId) as HTMLElement;
        this.displayElement.replaceChildren();

        this.canvas = SVG()
            .addTo(this.displayElement)
            .size("100%", "100%")
            .viewbox(this.defaultViewBox);
        this.updateDesignGrid();
        this.displayResizeObserver?.disconnect();
        if (typeof ResizeObserver !== "undefined") {
            this.displayResizeObserver = new ResizeObserver(() => this.updateDesignGrid());
            this.displayResizeObserver.observe(this.displayElement);
        }
        this.primaryGroup = this.canvas.group().id("primaryGroup");
        this.selectionOverlayGroup = this.canvas.group().id("selectionOverlay").attr("pointer-events", "none");
        this.previewLayer.attach(this.canvas);

        this.enableCanvasNavigation();
    }

    public setPatternPiecePreviewMode(enabled: boolean, designOpacity = 0.25): void {
        this.previewLayer.setEnabled(enabled);
        const opacity = Number.isFinite(designOpacity) ? Math.min(1, Math.max(0, designOpacity)) : 0.25;
        this.primaryGroup.opacity(enabled ? opacity : 1);
        if (!enabled) this.clearPatternPiecePreviews();
    }

    public clearPatternPiecePreviews(): void {
        this.previewLayer.clear();
        this.patternPiecePreviewDrag = undefined;
    }

    private updateDesignGrid(): void {
        if (!this.displayElement?.getBoundingClientRect || !this.canvas?.viewbox) return;
        const bounds = this.displayElement.getBoundingClientRect();
        if (bounds.width <= 0 || bounds.height <= 0) return;
        const viewBox = this.canvas.viewbox();
        const transform = this.canvas.node?.getScreenCTM?.();
        const viewScale = transform && Number.isFinite(transform.a) && Number.isFinite(transform.d)
            ? Math.min(Math.abs(transform.a), Math.abs(transform.d))
            : Math.min(bounds.width / viewBox.width, bounds.height / viewBox.height);
        const originX = transform && Number.isFinite(transform.e)
            ? transform.e - bounds.left
            : -viewBox.x * viewScale;
        const originY = transform && Number.isFinite(transform.f)
            ? transform.f - bounds.top
            : -viewBox.y * viewScale;
        this.displayElement.style.setProperty("--design-grid-size", `${5 * viewScale}px`);
        this.displayElement.style.setProperty(
            "--design-grid-offset-x",
            `${originX}px`
        );
        this.displayElement.style.setProperty(
            "--design-grid-offset-y",
            `${originY}px`
        );
    }

    public renderPatternPiecePreviews(
        pieces: PatternPieceElement[],
        selectedPieceId?: string,
        onMove?: (piece: PatternPieceElement) => void,
        onFeatureHover?: (pieceId?: string, featureId?: string) => void
    ): void {
        this.previewLayer.render(pieces, this.currentDesignFile, selectedPieceId, onMove, onFeatureHover);
    }

    private enableCanvasNavigation(): void {
        const svgElement = this.canvas.node;
        let labelDrag: {
            pointerId: number;
            element: DrawnDesignElement;
            startClientX: number;
            startClientY: number;
            startPoint: Point2D;
            startOffsetX: number;
            startOffsetY: number;
            moved: boolean;
        } | undefined;
        let panGesture: { pointerId: number; x: number; y: number } | undefined;
        let selectionGesture: {
            pointerId: number;
            startClientX: number;
            startClientY: number;
            startPoint: Point2D;
            currentPoint: Point2D;
            moved: boolean;
        } | undefined;
        const dragThreshold = 3;
        const restoreCursor = () => {
            const selectionMode = this.activeDesignAreaSelection;
            svgElement.style.cursor = selectionMode
                ? selectionMode.mode === DesignAreaSelectMode.REFERENCE_POINT ? "pointer" : "crosshair"
                : "grab";
        };
        const releasePointer = (pointerId: number) => {
            if (svgElement.hasPointerCapture(pointerId)) svgElement.releasePointerCapture(pointerId);
        };

        svgElement.addEventListener("pointerdown", (event: PointerEvent) => {
            this.suppressNextClick = false;
            const shouldPan = event.button === 1 || (event.button === 0 && event.altKey);
            if (shouldPan) {
                event.preventDefault();
                panGesture = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
                this.pendingClickElementId = undefined;
                svgElement.setPointerCapture(event.pointerId);
                svgElement.style.cursor = "grabbing";
                return;
            }
            const target = event.target as Element | null;
            const previewGroup = target?.closest?.('[data-pattern-piece-preview-id]');
            const previewId = previewGroup?.getAttribute('data-pattern-piece-preview-id');
            const previewPiece = previewId ? this.previewLayer.getPiece(previewId) : undefined;
            if (previewPiece && this.previewLayer.isEnabled()) {
                event.preventDefault();
                event.stopPropagation();
                const point = this.canvas.point(event.clientX, event.clientY);
                this.patternPiecePreviewDrag = {
                    pointerId: event.pointerId,
                    pieceId: previewPiece.id,
                    startX: point.x,
                    startY: point.y,
                    startTranslationX: previewPiece.translationX,
                    startTranslationY: previewPiece.translationY
                };
                svgElement.setPointerCapture(event.pointerId);
                svgElement.style.cursor = 'grabbing';
                return;
            }
            if (appConfig.features.draggableReferencePointLabels && event.button === 0) {
                const label = target?.closest?.('[data-reference-point-label]');
                const elementGroup = target?.closest?.('[data-design-element-id]');
                const elementId = elementGroup?.getAttribute('data-design-element-id');
                const element = this.designServices.designElements.find(candidate => candidate.id === elementId);
                if (label && element instanceof DrawnDesignElement) {
                    const startPoint = this.canvas.point(event.clientX, event.clientY);
                    labelDrag = {
                        pointerId: event.pointerId,
                        element,
                        startClientX: event.clientX,
                        startClientY: event.clientY,
                        startPoint: new Point2D(startPoint.x, startPoint.y),
                        startOffsetX: element.referencePointLabelOffset.x,
                        startOffsetY: element.referencePointLabelOffset.y,
                        moved: false
                    };
                    this.pendingClickElementId = element.id;
                    svgElement.setPointerCapture(event.pointerId);
                    svgElement.style.cursor = 'grabbing';
                    return;
                }
            }
            if (this.handleDesignAreaPointerDown(event)) return;
            if (event.button !== 0) return;

            const elementGroup = target?.closest?.("[data-design-element-id]");
            this.pendingClickElementId = elementGroup?.getAttribute("data-design-element-id") ?? undefined;
            const startPoint = this.canvas.point(event.clientX, event.clientY);
            selectionGesture = {
                pointerId: event.pointerId,
                startClientX: event.clientX,
                startClientY: event.clientY,
                startPoint: new Point2D(startPoint.x, startPoint.y),
                currentPoint: new Point2D(startPoint.x, startPoint.y),
                moved: false
            };
            svgElement.setPointerCapture(event.pointerId);
        });

        svgElement.addEventListener("pointermove", (event: PointerEvent) => {
            if (labelDrag?.pointerId === event.pointerId) {
                const clientDeltaX = event.clientX - labelDrag.startClientX;
                const clientDeltaY = event.clientY - labelDrag.startClientY;
                if (!labelDrag.moved && Math.hypot(clientDeltaX, clientDeltaY) < dragThreshold) return;

                labelDrag.moved = true;
                event.preventDefault();
                const point = this.canvas.point(event.clientX, event.clientY);
                labelDrag.element.referencePointLabelOffset = new Point2D(
                    labelDrag.startOffsetX + point.x - labelDrag.startPoint.x,
                    labelDrag.startOffsetY + point.y - labelDrag.startPoint.y
                );
                this.renderDesignElement(labelDrag.element);
                return;
            }
            const pieceDrag = this.patternPiecePreviewDrag;
            if (pieceDrag?.pointerId === event.pointerId) {
                const piece = this.previewLayer.getPiece(pieceDrag.pieceId);
                const group = this.previewLayer.getGroup(pieceDrag.pieceId);
                if (piece && group) {
                    const point = this.canvas.point(event.clientX, event.clientY);
                    piece.translationX = pieceDrag.startTranslationX + point.x - pieceDrag.startX;
                    piece.translationY = pieceDrag.startTranslationY + point.y - pieceDrag.startY;
                    group.attr('transform', `translate(${piece.translationX} ${piece.translationY})`);
                }
                return;
            }
            if (panGesture?.pointerId === event.pointerId) {
                const bounds = svgElement.getBoundingClientRect();
                const viewBox = this.canvas.viewbox();
                const deltaX = (event.clientX - panGesture.x) * viewBox.width / bounds.width;
                const deltaY = (event.clientY - panGesture.y) * viewBox.height / bounds.height;
                this.canvas.viewbox(viewBox.x - deltaX, viewBox.y - deltaY, viewBox.width, viewBox.height);
                this.updateDesignGrid();
                panGesture.x = event.clientX;
                panGesture.y = event.clientY;
                return;
            }

            if (selectionGesture?.pointerId !== event.pointerId) return;
            const deltaX = event.clientX - selectionGesture.startClientX;
            const deltaY = event.clientY - selectionGesture.startClientY;
            if (!selectionGesture.moved && Math.hypot(deltaX, deltaY) >= dragThreshold) {
                selectionGesture.moved = true;
            }
            const point = this.canvas.point(event.clientX, event.clientY);
            selectionGesture.currentPoint = new Point2D(point.x, point.y);
            if (selectionGesture.moved) this.renderSelectionBox(selectionGesture.startPoint, selectionGesture.currentPoint);
        });

        const stopGesture = (event: PointerEvent, cancelled = false) => {
            if (labelDrag?.pointerId === event.pointerId) {
                const gesture = labelDrag;
                labelDrag = undefined;
                releasePointer(event.pointerId);
                restoreCursor();
                if (cancelled) {
                    if (gesture.moved) {
                        gesture.element.referencePointLabelOffset = new Point2D(
                            gesture.startOffsetX,
                            gesture.startOffsetY
                        );
                        this.renderDesignElement(gesture.element);
                    }
                    this.pendingClickElementId = undefined;
                } else if (gesture.moved) {
                    this.pendingClickElementId = undefined;
                    this.suppressNextClick = true;
                    setTimeout(() => { this.suppressNextClick = false; }, 0);
                } else {
                    this.pendingClickElementId = gesture.element.id;
                    setTimeout(() => {
                        if (this.pendingClickElementId === gesture.element.id) this.pendingClickElementId = undefined;
                    }, 0);
                }
                return;
            }
            const pieceDrag = this.patternPiecePreviewDrag;
            if (pieceDrag?.pointerId === event.pointerId) {
                this.patternPiecePreviewDrag = undefined;
                releasePointer(event.pointerId);
                restoreCursor();
                const piece = this.previewLayer.getPiece(pieceDrag.pieceId);
                if (piece) {
                    this.previewLayer.notifyMove(piece);
                }
                return;
            }
            if (panGesture?.pointerId === event.pointerId) {
                panGesture = undefined;
                releasePointer(event.pointerId);
                restoreCursor();
                this.suppressNextClick = !cancelled;
                if (this.suppressNextClick) setTimeout(() => { this.suppressNextClick = false; }, 0);
                return;
            }

            if (selectionGesture?.pointerId !== event.pointerId) return;
            const gesture = selectionGesture;
            selectionGesture = undefined;
            releasePointer(event.pointerId);
            this.selectionOverlayGroup.clear();
            restoreCursor();
            if (cancelled) {
                this.pendingClickElementId = undefined;
                return;
            }
            if (gesture.moved) {
                const minX = Math.min(gesture.startPoint.x, gesture.currentPoint.x);
                const minY = Math.min(gesture.startPoint.y, gesture.currentPoint.y);
                const maxX = Math.max(gesture.startPoint.x, gesture.currentPoint.x);
                const maxY = Math.max(gesture.startPoint.y, gesture.currentPoint.y);
                this.selectDesignElementsInBox({ minX, minY, maxX, maxY });
                this.pendingClickElementId = undefined;
                this.suppressNextClick = true;
                setTimeout(() => { this.suppressNextClick = false; }, 0);
            }
        };
        svgElement.addEventListener("pointerup", event => stopGesture(event));
        svgElement.addEventListener("pointercancel", event => stopGesture(event, true));
        svgElement.addEventListener("lostpointercapture", () => {
            if (labelDrag) {
                const gesture = labelDrag;
                labelDrag = undefined;
                if (gesture.moved) {
                    gesture.element.referencePointLabelOffset = new Point2D(
                        gesture.startOffsetX,
                        gesture.startOffsetY
                    );
                    this.renderDesignElement(gesture.element);
                    this.suppressNextClick = true;
                    setTimeout(() => { this.suppressNextClick = false; }, 0);
                }
                this.pendingClickElementId = undefined;
            }
            panGesture = undefined;
            selectionGesture = undefined;
            this.selectionOverlayGroup.clear();
            restoreCursor();
        });

        svgElement.addEventListener("wheel", (event: WheelEvent) => {
            event.preventDefault();

            const bounds = svgElement.getBoundingClientRect();
            const fractionX = (event.clientX - bounds.left) / bounds.width;
            const fractionY = (event.clientY - bounds.top) / bounds.height;
            const viewBox = this.canvas.viewbox();
            const zoom = this.defaultViewBox.width / viewBox.width;
            const nextZoom = Math.min(
                this.maxZoom,
                Math.max(this.minZoom, zoom * (event.deltaY < 0 ? this.zoomFactor : 1 / this.zoomFactor))
            );
            const nextWidth = this.defaultViewBox.width / nextZoom;
            const nextHeight = viewBox.height * nextWidth / viewBox.width;
            const anchorX = viewBox.x + fractionX * viewBox.width;
            const anchorY = viewBox.y + fractionY * viewBox.height;

            this.canvas.viewbox(
                anchorX - fractionX * nextWidth,
                anchorY - fractionY * nextHeight,
                nextWidth,
                nextHeight
            );
            this.updateDesignGrid();
        }, { passive: false });

        svgElement.addEventListener("click", (event: MouseEvent) => this.designElementClick(event));
        svgElement.addEventListener("contextmenu", (event: MouseEvent) => {
            const selection = this.activeDesignAreaSelection;
            if (selection?.mode === DesignAreaSelectMode.REFERENCE_POINT_OR_LOCATION &&
                selection.locationModifierKey === 'ctrlKey' && event.ctrlKey) {
                event.preventDefault();
            }
        });
        svgElement.addEventListener("pointerover", (event: PointerEvent) => this.designElementHover(event, true));
        svgElement.addEventListener("pointerout", (event: PointerEvent) => this.designElementHover(event, false));
        svgElement.addEventListener("pointerover", (event: PointerEvent) => this.previewLayer.handleFeatureHover(event));
        svgElement.addEventListener("pointerout", (event: PointerEvent) => this.previewLayer.handleFeatureHover(event));
        svgElement.style.cursor = "grab";
    }

    private handleDesignAreaPointerDown(event: PointerEvent): boolean {
        const selection = this.activeDesignAreaSelection;
        if (!selection || selection.allowMultiple) return false;

        const isModifiedSecondaryClick = selection.mode === DesignAreaSelectMode.REFERENCE_POINT_OR_LOCATION &&
            event.button === 2 && event[selection.locationModifierKey];
        if (event.button !== 0 && !isModifiedSecondaryClick) return false;

        event.preventDefault();
        const { designElement } = this.resolveDesignElementTarget(event.target);
        if (designElement && this.isDesignElementSelectable(designElement)) {
            if (selection.mode === DesignAreaSelectMode.DESIGN_ELEMENTS) {
                this.cancelDesignAreaSelection();
                selection.onSelect?.(designElement as DrawnDesignElement);
                this.suppressNextClick = true;
                return true;
            }
            const referencePoint = (designElement as DrawnDesignElement).getReferencePointShape();
            if (!referencePoint) return true;
            this.cancelDesignAreaSelection();
            selection.onSelect?.(referencePoint);
            this.suppressNextClick = true;
            return true;
        }

        if (
            selection.mode === DesignAreaSelectMode.REFERENCE_POINT_OR_LOCATION &&
            event[selection.locationModifierKey]
        ) {
            const point = this.canvas.point(event.clientX, event.clientY);
            this.cancelDesignAreaSelection();
            selection.onSelect?.(new Point2D(point.x, point.y));
            this.suppressNextClick = true;
        }
        return true;
    }

    private resolveDesignElementTarget(
        target: EventTarget | null,
        usePendingClick = false
    ): { elementGroup: Element | null; elementId?: string; designElement?: DesignElement } {
        const elementGroup = (target as Element | null)?.closest?.("[data-design-element-id]") ?? null;
        const elementId = elementGroup?.getAttribute("data-design-element-id") ??
            (usePendingClick ? this.pendingClickElementId : undefined);
        if (usePendingClick) this.pendingClickElementId = undefined;
        return {
            elementGroup,
            elementId,
            designElement: this.designServices.designElements.find(element => element.id === elementId)
        };
    }

    private renderSelectionBox(startPoint: Point2D, endPoint: Point2D): void {
        const minX = Math.min(startPoint.x, endPoint.x);
        const minY = Math.min(startPoint.y, endPoint.y);
        const width = Math.abs(endPoint.x - startPoint.x);
        const height = Math.abs(endPoint.y - startPoint.y);
        this.selectionOverlayGroup.clear();
        this.selectionOverlayGroup.rect(width, height)
            .move(minX, minY)
            .fill({ color: "#6ed0bb", opacity: 0.16 })
            .stroke({ color: "#288b78", width: 0.6, dasharray: "3 2" });
    }

    public selectDesignElementsInBox(box: { minX: number; minY: number; maxX: number; maxY: number }): DrawnDesignElement[] {
        const selectionMode = this.activeDesignAreaSelection;
        const selectedInBox = this.designServices.designElements.filter((element): element is DrawnDesignElement => {
            if (!(element instanceof DrawnDesignElement) || !element.outputShape) return false;
            if (!this.isDesignElementLayerVisible(element)) return false;
            if (selectionMode && (!selectionMode.allowMultiple || !this.isDesignElementSelectable(element))) return false;

            const node = this.renderedElementGroups.get(element.id)?.node;
            if (!node) return false;
            const bounds = this.getDesignElementSelectionBounds(element, node);
            return !!bounds && bounds.x <= box.maxX && bounds.x + bounds.width >= box.minX &&
                bounds.y <= box.maxY && bounds.y + bounds.height >= box.minY;
        });

        if (selectionMode?.onSelectMultiple) {
            const selectedIds = new Set(selectionMode.selectedElements?.map(element => element.id));
            const selected = [...(selectionMode.selectedElements ?? [])];
            for (const element of selectedInBox) {
                if (!selectedIds.has(element.id)) selected.push(element);
            }
            selectionMode.selectedElements = selected;
            this.setSelectedDesignElements(selected);
            return selected;
        }

        this.setSelectedDesignElements(selectedInBox);
        this.designServices.emitter.emit("User:ElementsSelected", { designElements: selectedInBox });
        return selectedInBox;
    }

    private getDesignElementSelectionBounds(
        element: DrawnDesignElement,
        node: SVGGElement
    ): { x: number; y: number; width: number; height: number } | undefined {
        if (!(element.outputShape instanceof ReferencePoint2D)) {
            try {
                return node.getBBox();
            } catch {
                return undefined;
            }
        }

        const targetBounds = Array.from(
            node.querySelectorAll<SVGGraphicsElement>('[data-design-element-selection-target="true"]')
        ).flatMap(target => {
            try {
                return [target.getBBox()];
            } catch {
                return [];
            }
        });
        if (!targetBounds.length) return undefined;

        const minX = Math.min(...targetBounds.map(bounds => bounds.x));
        const minY = Math.min(...targetBounds.map(bounds => bounds.y));
        const maxX = Math.max(...targetBounds.map(bounds => bounds.x + bounds.width));
        const maxY = Math.max(...targetBounds.map(bounds => bounds.y + bounds.height));
        return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
    }

    private setSelectedDesignElements(elements: DrawnDesignElement[]): void {
        for (const selected of this.selectedDesignElements ?? []) {
            this.renderedElementGroups.get(selected.id)?.removeClass("design-element-selected");
        }
        this.selectedDesignElements = elements;
        this.selectedDesignElement = elements[0];
        for (const element of elements) this.renderedElementGroups.get(element.id)?.addClass("design-element-selected");
    }

    public selectDesignElement(element: DrawnDesignElement): boolean {
        if (!this.designServices.designElements.includes(element) || !element.outputShape) return false;
        this.setSelectedDesignElements([element]);
        this.designServices.emitter.emit("User:ElementsSelected", { designElements: [element] });
        return true;
    }

    public applyDataChange(updatedDesignElement: DesignElement): void {
        const orderedUpdateList = this.designServices.getOrderedUpdateListForElement(updatedDesignElement);

        for (const element of orderedUpdateList) {
            try {
                element.executeOrderedUpdate(false);
                const expressionFailure = this.getInvalidExpressionFailure(element);
                if (expressionFailure) throw new Error(expressionFailure);
                this.renderDesignElement(element);
            } catch (error) {
                const expressionFailure = this.getInvalidExpressionFailure(element);
                const reason = expressionFailure ??
                    (error instanceof Error ? error.message : 'The update failed.');
                throw new Error(`Could not update ${this.getElementDescription(element)}: ${reason}`);
            }
        }
    }

    public getUndoRedoState(): { undoAvailable: boolean; redoAvailable: boolean } {
        return {
            undoAvailable: appConfig.features.undoRedo.enabled && (this.undoHistory?.length ?? 0) > 0,
            redoAvailable: appConfig.features.undoRedo.enabled && (this.redoHistory?.length ?? 0) > 0
        };
    }

    public hasActiveDesignAreaSelection(): boolean {
        return !!this.activeDesignAreaSelection;
    }

    public invalidateUndoRedoHistory(reason: string): void {
        if (!appConfig.features.undoRedo.enabled || this.replayingHistory) return;
        this.undoHistory ??= [];
        this.redoHistory ??= [];
        const hadHistory = this.undoHistory.length > 0 || this.redoHistory.length > 0;
        this.undoHistory = [];
        this.redoHistory = [];
        if (hadHistory) {
            this.designServices.emitter.emit('UndoRedo:HistoryInvalidated', { reason });
            this.emitUndoRedoState();
        }
    }

    public undo(): boolean {
        if (!appConfig.features.undoRedo.enabled || this.activeDesignAreaSelection || !this.undoHistory.length) return false;
        const command = this.undoHistory[this.undoHistory.length - 1];
        if (!this.applyHistoryCommand(command, true)) return false;
        this.undoHistory.pop();
        this.redoHistory.push(command);
        this.emitUndoRedoState();
        return true;
    }

    public redo(): boolean {
        if (!appConfig.features.undoRedo.enabled || this.activeDesignAreaSelection || !this.redoHistory.length) return false;
        const command = this.redoHistory[this.redoHistory.length - 1];
        if (!this.applyHistoryCommand(command, false)) return false;
        this.redoHistory.pop();
        this.undoHistory.push(command);
        this.emitUndoRedoState();
        return true;
    }

    public performUndoableCreation<T>(action: () => T): T {
        if (!appConfig.features.undoRedo.enabled || this.replayingHistory || this.activeHistoryTransaction) return action();
        const designFile = this.currentDesignFile;
        if (!designFile) throw new Error('No current design file set.');
        const beforeSelection = (this.selectedDesignElements ?? []).map(element => element.id);
        const transaction: HistoryTransaction = { kind: 'creation', elements: [], layers: [] };
        this.activeHistoryTransaction = transaction;
        try {
            const result = action();
            if (this.currentDesignFile !== designFile) {
                throw new Error('The active design changed during creation.');
            }
            for (const entry of transaction.elements) {
                entry.dependencies = [...this.designServices.designElementGraph.getDependencies(entry.element.id)];
            }
            if (transaction.elements.length || transaction.layers.length) {
                this.pushHistory({
                    kind: 'created',
                    elements: transaction.elements,
                    layers: transaction.layers,
                    beforeSelection,
                    afterSelection: (this.selectedDesignElements ?? []).map(element => element.id)
                });
            }
            return result;
        } catch (error) {
            const rollbackFailures = this.rollbackCreationTransaction(transaction, beforeSelection);
            if (rollbackFailures.length) {
                this.invalidateUndoRedoHistory(`Creation failed; rollback incomplete. ${rollbackFailures.join(' ')}`);
                const cause = error instanceof Error ? error.message : 'The creation action failed.';
                throw new Error(`Creation failed: ${cause} Rollback incomplete: ${rollbackFailures.join(' ')}`);
            }
            throw error;
        } finally {
            this.activeHistoryTransaction = undefined;
        }
    }

    public recordCreatedHistoryElement(element: DesignElement, index: number): void {
        const transaction = this.activeHistoryTransaction;
        if (transaction?.kind !== 'creation' || transaction.elements.some(entry => entry.element === element)) return;
        transaction.elements.push({ element, index, dependencies: [] });
    }

    private recordCreatedHistoryLayer(layer: DesignLayer, index: number): void {
        const transaction = this.activeHistoryTransaction;
        if (transaction?.kind !== 'creation' || transaction.layers.some(entry => entry.layer === layer)) return;
        transaction.layers.push({ layer, index });
    }

    public deleteDesignElementUndoably(element: DesignElement): boolean {
        return this.performUndoableDeletion(() => this.deleteDesignElementInternal(element));
    }

    public deleteTransformOperationUndoably(operation: TransformOperationElement): boolean {
        return this.performUndoableDeletion(() => this.deleteTransformOperationInternal(operation));
    }

    private performUndoableDeletion(action: () => boolean): boolean {
        if (!appConfig.features.undoRedo.enabled || this.replayingHistory || this.activeHistoryTransaction) return action();
        if (!this.currentDesignFile) return false;
        const beforeSelection = (this.selectedDesignElements ?? []).map(element => element.id);
        const transaction: HistoryTransaction = { kind: 'deletion', elements: [], layers: [] };
        this.activeHistoryTransaction = transaction;
        let result: boolean;
        try {
            result = action();
        } catch (error) {
            const rollbackFailures = this.rollbackDeletionTransaction(transaction, beforeSelection);
            if (rollbackFailures.length) {
                this.invalidateUndoRedoHistory(`Deletion failed; rollback incomplete. ${rollbackFailures.join(' ')}`);
            }
            this.activeHistoryTransaction = undefined;
            if (rollbackFailures.length) {
                const cause = error instanceof Error ? error.message : 'The deletion failed.';
                throw new Error(`Deletion failed: ${cause} Rollback incomplete: ${rollbackFailures.join(' ')}`);
            }
            throw error;
        } finally {
            this.activeHistoryTransaction = undefined;
        }
        if (!result) {
            if (transaction.elements.length) {
                const rollbackFailures = this.rollbackDeletionTransaction(transaction, beforeSelection);
                if (rollbackFailures.length) {
                    this.invalidateUndoRedoHistory(`Deletion failed; rollback incomplete. ${rollbackFailures.join(' ')}`);
                    throw new Error(`Deletion failed; rollback incomplete. ${rollbackFailures.join(' ')}`);
                }
            }
            return false;
        }
        if (!transaction.elements.length) return false;
        this.pushHistory({
            kind: 'deleted',
            elements: transaction.elements,
            beforeSelection,
            afterSelection: (this.selectedDesignElements ?? []).map(element => element.id)
        });
        return true;
    }

    private rollbackCreationTransaction(transaction: HistoryTransaction, selection: string[]): string[] {
        const failures: string[] = [];
        for (const { element } of [...transaction.elements].reverse()) {
            if (this.currentDesignFile?.designElements.includes(element) &&
                !this.deleteDesignElementInternal(element)) {
                failures.push(`Could not remove created element "${element.id}".`);
            }
        }
        for (const { layer } of [...transaction.layers].reverse()) {
            const index = this.currentDesignFile?.layers.indexOf(layer) ?? -1;
            if (index >= 0) {
                this.currentDesignFile!.layers.splice(index, 1);
            }
        }
        try {
            this.restoreSelection(selection);
        } catch (error) {
            failures.push(error instanceof Error ? error.message : 'Could not restore selection.');
        }
        if (transaction.elements.some(({ element }) => this.currentDesignFile?.designElements.includes(element))) {
            failures.push('One or more created elements remain in the design.');
        }
        if (transaction.layers.some(({ layer }) => this.currentDesignFile?.layers.includes(layer))) {
            failures.push('One or more created layers remain in the design.');
        }
        return failures;
    }

    private rollbackDeletionTransaction(transaction: HistoryTransaction, selection: string[]): string[] {
        const failures: string[] = [];
        try {
            this.restoreHistoryElements(transaction.elements);
        } catch (error) {
            failures.push(error instanceof Error ? error.message : 'Could not restore deleted elements.');
        }
        try {
            this.restoreSelection(selection);
        } catch (error) {
            failures.push(error instanceof Error ? error.message : 'Could not restore selection.');
        }
        if (transaction.elements.some(({ element }) => !this.currentDesignFile?.designElements.includes(element))) {
            failures.push('One or more deleted elements could not be restored.');
        }
        return failures;
    }

    private getOriginalHistoryElementIndex(transaction: HistoryTransaction, currentIndex: number): number {
        // Account for all earlier removals that shifted this element left.
        let originalIndex = currentIndex;
        while (true) {
            const removedBefore = transaction.elements.filter(entry => entry.index <= originalIndex).length;
            const nextOriginalIndex = currentIndex + removedBefore;
            if (nextOriginalIndex === originalIndex) return originalIndex;
            originalIndex = nextOriginalIndex;
        }
    }

    private pushHistory(command: UndoRedoCommand): void {
        if (!appConfig.features.undoRedo.enabled || this.replayingHistory) return;
        this.undoHistory ??= [];
        this.redoHistory ??= [];
        this.undoHistory.push(command);
        while (this.undoHistory.length > appConfig.features.undoRedo.historyLimit) this.undoHistory.shift();
        this.redoHistory = [];
        this.emitUndoRedoState();
    }

    private emitUndoRedoState(): void {
        this.designServices.emitter.emit('UndoRedo:StateChanged', this.getUndoRedoState());
    }

    private applyHistoryCommand(command: UndoRedoCommand, undo: boolean): boolean {
        const designFile = this.currentDesignFile;
        if (!designFile) {
            this.emitHistoryActionFailed('Undo/redo is unavailable because there is no active design.');
            return false;
        }
        const elementsBefore = command.elements.map(entry => ({
            entry,
            present: designFile.designElements.includes(entry.element)
        }));
        const layersBefore = (command.layers ?? []).map(entry => ({
            entry,
            present: designFile.layers.includes(entry.layer)
        }));
        const selectionBefore = (this.selectedDesignElements ?? []).map(element => element.id);
        this.replayingHistory = true;
        try {
            if (command.kind === 'created') {
                if (undo) {
                    this.refreshHistoryDependencies(command.elements);
                    this.assertCanRemoveHistoryLayers(command.layers ?? [], command.elements);
                    this.removeHistoryElements(command.elements);
                    this.removeHistoryLayers(command.layers ?? []);
                    this.restoreSelection(command.beforeSelection);
                } else {
                    this.restoreHistoryLayers(command.layers ?? []);
                    this.restoreHistoryElements(command.elements);
                    this.restoreSelection(command.afterSelection);
                }
            } else {
                if (undo) {
                    this.restoreHistoryElements(command.elements);
                    this.restoreSelection(command.beforeSelection);
                } else {
                    this.refreshHistoryDependencies(command.elements);
                    this.removeHistoryElements(command.elements);
                    this.restoreSelection(command.afterSelection);
                }
            }
            return true;
        } catch (error) {
            this.replayingHistory = false;
            const rollbackFailures: string[] = [];
            try {
                this.restoreHistoryLayers(layersBefore
                    .filter(({ entry, present }) => present && !designFile.layers.includes(entry.layer))
                    .map(({ entry }) => entry));
            } catch (rollbackError) {
                rollbackFailures.push(rollbackError instanceof Error ? rollbackError.message : 'Could not restore layers.');
            }
            const elementsToRemove = elementsBefore
                .filter(({ entry, present }) => !present && designFile.designElements.includes(entry.element))
                .map(({ entry }) => entry);
            try {
                this.removeHistoryElements(elementsToRemove);
            } catch (rollbackError) {
                rollbackFailures.push(rollbackError instanceof Error ? rollbackError.message : 'Could not remove partially restored elements.');
            }
            const elementsToRestore = elementsBefore
                .filter(({ entry, present }) => present && !designFile.designElements.includes(entry.element))
                .map(({ entry }) => entry);
            try {
                this.restoreHistoryElements(elementsToRestore);
            } catch (rollbackError) {
                rollbackFailures.push(rollbackError instanceof Error ? rollbackError.message : 'Could not restore removed elements.');
            }
            try {
                const layersToRemove = layersBefore
                    .filter(({ entry, present }) => !present && designFile.layers.includes(entry.layer))
                    .map(({ entry }) => entry);
                this.removeHistoryLayers(layersToRemove);
            } catch (rollbackError) {
                rollbackFailures.push(rollbackError instanceof Error ? rollbackError.message : 'Could not remove partially restored layers.');
            }
            try {
                this.restoreSelection(selectionBefore);
            } catch (rollbackError) {
                rollbackFailures.push(rollbackError instanceof Error ? rollbackError.message : 'Could not restore selection.');
            }
            const message = error instanceof Error ? error.message : 'The operation failed.';
            if (rollbackFailures.length) {
                this.invalidateUndoRedoHistory(`Undo/redo failed; rollback incomplete. ${rollbackFailures.join(' ')}`);
            } else {
                this.emitHistoryActionFailed(`Undo/redo was refused: ${message}`);
            }
            return false;
        } finally {
            this.replayingHistory = false;
        }
    }

    private emitHistoryActionFailed(reason: string): void {
        this.designServices.emitter.emit('UndoRedo:ActionFailed', { reason });
    }

    private removeHistoryElements(elements: IndexedHistoryElement[]): void {
        this.assertCanRemoveHistoryElements(elements);
        const ordered = [...elements].sort((left, right) => right.index - left.index);
        for (const { element } of ordered) {
            const current = this.currentDesignFile?.designElements.includes(element) ? element : undefined;
            if (current && !this.deleteDesignElementInternal(current)) {
                throw new Error(`Element "${element.id}" can no longer be removed safely.`);
            }
        }
    }

    private assertCanRemoveHistoryElements(elements: IndexedHistoryElement[]): void {
        const groupIds = new Set(elements.map(({ element }) => element.id));
        for (const { element } of elements) {
            const externalDependant = this.designServices.designElementGraph
                .getDependants(element.id)
                .find(dependant => !groupIds.has(dependant.id));
            if (externalDependant) {
                throw new Error(`Cannot remove "${element.id}" because "${externalDependant.id}" now depends on it.`);
            }
        }
    }

    private refreshHistoryDependencies(elements: IndexedHistoryElement[]): void {
        for (const entry of elements) {
            if (this.currentDesignFile?.designElements.includes(entry.element)) {
                entry.dependencies = [...this.designServices.designElementGraph.getDependencies(entry.element.id)];
            }
        }
    }

    private restoreHistoryElements(elements: IndexedHistoryElement[]): void {
        const designFile = this.currentDesignFile;
        if (!designFile) throw new Error('No current design file set.');
        const groupIds = new Set(elements.map(({ element }) => element.id));
        for (const { element, dependencies } of elements) {
            const duplicate = designFile.designElements.find(candidate =>
                candidate.id === element.id && candidate !== element
            );
            if (duplicate) throw new Error(`Element ID "${element.id}" is already in use.`);
            for (const dependency of dependencies) {
                if (!groupIds.has(dependency.id) && !designFile.designElements.includes(dependency)) {
                    throw new Error(`Cannot restore "${element.id}" because dependency "${dependency.id}" no longer exists.`);
                }
            }
        }
        const ordered = [...elements].sort((left, right) => left.index - right.index);
        for (const { element, index } of ordered) {
            if (designFile.designElements.includes(element)) continue;
            element.designServices = this.designServices;
            designFile.designElements.splice(Math.min(index, designFile.designElements.length), 0, element);
        }
        this.designServices.designElements = designFile.designElements;
        this.designServices.scopeResolver.designElements = designFile.designElements;
        for (const { element } of ordered) {
            element.executeOrderedUpdate(false);
            this.renderDesignElement(element);
        }
    }

    private assertCanRemoveHistoryLayers(
        layers: IndexedHistoryLayer[],
        groupedElements: IndexedHistoryElement[]
    ): void {
        const groupIds = new Set(groupedElements.map(({ element }) => element.id));
        for (const { layer } of layers) {
            const externalUser = this.currentDesignFile?.designElements.find(element =>
                element instanceof DrawnDesignElement &&
                element.designLayers?.includes(layer) &&
                !groupIds.has(element.id)
            );
            if (externalUser) {
                throw new Error(`Cannot remove layer "${layer.layerName}" because "${externalUser.id}" uses it.`);
            }
        }
    }

    private removeHistoryLayers(layers: IndexedHistoryLayer[]): void {
        const designFile = this.currentDesignFile;
        if (!designFile) return;
        for (const { layer } of [...layers].reverse()) {
            const index = designFile.layers.indexOf(layer);
            if (index >= 0) designFile.layers.splice(index, 1);
        }
    }

    private restoreHistoryLayers(layers: IndexedHistoryLayer[]): void {
        const designFile = this.currentDesignFile;
        if (!designFile) throw new Error('No current design file set.');
        for (const { layer, index } of [...layers].sort((left, right) => left.index - right.index)) {
            if (designFile.layers.includes(layer)) continue;
            designFile.layers.splice(Math.min(index, designFile.layers.length), 0, layer);
        }
    }

    private restoreSelection(ids: string[]): void {
        const selected = ids.map(id => this.currentDesignFile?.designElements.find(element => element.id === id))
            .filter((element): element is DrawnDesignElement =>
                element instanceof DrawnDesignElement && !!element.outputShape
            );
        this.setSelectedDesignElements(selected);
        this.designServices.emitter.emit('User:ElementsSelected', { designElements: selected });
    }

    private getElementDescription(element: DesignElement): string {
        const name = element.name?.trim();
        const kind = element instanceof DesignParameterElement ? 'design parameter' : 'design element';
        return name
            ? `${kind} "${name}" (${element.id})`
            : `${kind} "${element.id}"`;
    }

    private getInvalidExpressionFailure(element: DesignElement): string | undefined {
        const failureForExpression = (label: string, expression: ValueExpression): string | undefined =>
            expression.isExpressionValid()
                ? undefined
                : `${label} expression failed: ${expression.errorMessage || 'Expression could not be evaluated.'}`;

        if (element instanceof DesignParameterElement) {
            return failureForExpression('Value', element.valueExpression);
        }

        if (element instanceof DrawnDesignElement) {
            for (const input of element.inputParameters) {
                if (!(input.value instanceof ValueExpression)) continue;
                const parameterName = element.drawingTool?.getToolParameters()
                    .find(parameter => parameter.id === input.id)?.name ?? input.id;
                const failure = failureForExpression(`Input "${parameterName}"`, input.value);
                if (failure) return failure;
            }
        } else if (element instanceof TransformOperationElement) {
            const tool = element.designServices?.toolLibrary.find(
                candidate => candidate.id === element.operationToolId
            );
            for (const [parameterId, value] of Object.entries(element.parameters)) {
                if (!(value instanceof ValueExpression)) continue;
                const parameterName = tool?.getToolParameters()
                    .find(parameter => parameter.id === parameterId)?.name ?? parameterId;
                const failure = failureForExpression(`Parameter "${parameterName}"`, value);
                if (failure) return failure;
            }
        }
        return undefined;
    }

    public refreshDesignElementRendering(): void {
        for (const element of this.designServices.designElements) {
            if (element instanceof DrawnDesignElement) this.renderDesignElement(element);
        }
    }

    public setReferencePointLabelsVisible(visible: boolean): void {
        if (this.referencePointLabelsVisible === visible) return;
        this.referencePointLabelsVisible = visible;
        this.refreshDesignElementRendering();
    }

    public saveDesignStyle(
        styleName: string,
        styleDescriptor: LineStyleDescriptor,
        existingName?: string
    ): DesignStyle {
        if (!this.currentDesignFile) throw new Error("No current design file set.");
        const normalizedName = styleName.trim();
        if (!normalizedName) throw new Error("A design style name is required.");
        if (!Number.isFinite(styleDescriptor.lineWidth) || styleDescriptor.lineWidth <= 0) {
            throw new Error("Line width must be a positive number.");
        }

        const styles = this.currentDesignFile.styles;
        const existingStyle = existingName
            ? styles.find(style => style.styleName === existingName)
            : undefined;
        if (existingName && !existingStyle) throw new Error(`Design style "${existingName}" no longer exists.`);
        const duplicate = styles.find(style => style.styleName === normalizedName && style !== existingStyle);
        if (duplicate) throw new Error(`A design style named "${normalizedName}" already exists.`);

        if (existingStyle &&
            existingStyle.styleName === normalizedName &&
            existingStyle.styleDescriptor.lineColor === styleDescriptor.lineColor &&
            existingStyle.styleDescriptor.lineWidth === styleDescriptor.lineWidth &&
            existingStyle.styleDescriptor.dashStyle === styleDescriptor.dashStyle) return existingStyle;

        const savedStyle = existingStyle ?? new DesignStyle();
        savedStyle.styleName = normalizedName;
        savedStyle.styleDescriptor = new LineStyleDescriptor(styleDescriptor);
        if (!existingStyle) this.currentDesignFile.addStyle(savedStyle);

        for (const element of this.currentDesignFile.designElements) {
            if (element instanceof PatternPieceElement && existingName && element.boundaryStyleName === existingName) {
                element.boundaryStyleName = normalizedName;
            }
            if (element instanceof DrawnDesignElement && element.designStyle === savedStyle) {
                this.renderDesignElement(element);
            }
        }
        return savedStyle;
    }

    public deleteDesignStyle(styleName: string): boolean {
        if (!this.currentDesignFile) return false;
        const style = this.currentDesignFile.styles.find(item => item.styleName === styleName);
        if (!style) return false;

        for (const element of this.currentDesignFile.designElements) {
            if (element instanceof PatternPieceElement && element.boundaryStyleName === styleName) {
                element.boundaryStyleName = '';
            }
            if (element instanceof DrawnDesignElement && element.designStyle === style) {
                element.localStyle = new LineStyleDescriptor(style.styleDescriptor);
                element.designStyle = undefined;
                this.renderDesignElement(element);
            }
        }
        this.currentDesignFile.deleteStyle(styleName);
        return true;
    }

    public saveDesignLayer(layerName: string, existingName?: string): DesignLayer {
        if (!this.currentDesignFile) throw new Error("No current design file set.");
        const normalizedName = layerName.trim();
        if (!normalizedName) throw new Error("A layer name is required.");

        const layers = this.currentDesignFile.layers;
        const existingLayer = existingName
            ? layers.find(layer => layer.layerName === existingName)
            : undefined;
        if (existingName && !existingLayer) throw new Error(`Layer "${existingName}" no longer exists.`);
        if (layers.some(layer => layer.layerName === normalizedName && layer !== existingLayer)) {
            throw new Error(`A layer named "${normalizedName}" already exists.`);
        }

        const savedLayer = existingLayer ?? new DesignLayer({ visible: true });
        savedLayer.layerName = normalizedName;
        if (!existingLayer) {
            this.currentDesignFile.addLayer(savedLayer);
            this.recordCreatedHistoryLayer(savedLayer, this.currentDesignFile.layers.length - 1);
        }
        return savedLayer;
    }

    public deleteDesignLayer(layerName: string): boolean {
        if (!this.currentDesignFile) return false;
        const layer = this.currentDesignFile.layers.find(item => item.layerName === layerName);
        if (!layer) return false;

        for (const element of this.currentDesignFile.designElements) {
            if (!(element instanceof DrawnDesignElement) || !element.designLayers?.includes(layer)) continue;
            element.designLayers = element.designLayers.filter(item => item !== layer);
            if (!element.designLayers.length) element.designLayers = undefined;
            this.updateRenderedLayerVisibility(element);
        }
        this.currentDesignFile.deleteLayer(layerName);
        return true;
    }

    public assignDesignLayer(element: DrawnDesignElement, layerName?: string): void {
        if (!this.currentDesignFile?.designElements.includes(element)) {
            throw new Error("The design element does not belong to the current design.");
        }
        const layer = layerName
            ? this.currentDesignFile.layers.find(item => item.layerName === layerName)
            : undefined;
        if (layerName && !layer) throw new Error(`Layer "${layerName}" no longer exists.`);
        element.designLayers = layer ? [layer] : undefined;
        this.updateRenderedLayerVisibility(element);
    }

    public setDesignLayerVisibility(layerName: string, visible: boolean): boolean {
        const layer = this.currentDesignFile?.layers.find(item => item.layerName === layerName);
        if (!layer) return false;
        layer.visible = visible;
        for (const element of this.currentDesignFile!.designElements) {
            if (element instanceof DrawnDesignElement && element.designLayers?.includes(layer)) {
                this.updateRenderedLayerVisibility(element);
            }
        }
        return true;
    }

    private isDesignElementLayerVisible(element: DrawnDesignElement): boolean {
        return !element.designLayers?.some(layer => layer.visible === false);
    }

    private areReferencePointLabelsVisible(element: DrawnDesignElement): boolean {
        return this.referencePointLabelsVisible ||
            (!!this.currentDesignBoard &&
                !!element.designBoard &&
                element.designBoard !== this.currentDesignBoard);
    }

    private updateRenderedLayerVisibility(element: DrawnDesignElement): void {
        const visible = this.isDesignElementLayerVisible(element);
        this.renderedElementGroups.get(element.id)?.attr(
            "visibility",
            visible ? "visible" : "hidden"
        ).attr("display", visible ? "inline" : "none");
    }

    public setDrawnDesignElementName(id: string, name: string): DrawnDesignElement {
        const designFile = this.currentDesignFile;
        if (!designFile) throw new Error("No current design file set.");
        const element = designFile.designElements.find(candidate => candidate.id === id);
        if (!(element instanceof DrawnDesignElement)) {
            throw new Error(`Drawn design element "${id}" was not found.`);
        }

        const normalizedName = name.trim();
        const reservedNameError = getReservedExpressionNameError(normalizedName);
        if (reservedNameError) throw new Error(reservedNameError);
        if (/^[A-Z]-\d+$/i.test(normalizedName)) {
            throw new Error('A drawn design element name cannot match the ID format (for example, "A-1").');
        }
        const normalizedNameKey = normalizedName.toLowerCase();
        const duplicate = normalizedName
            ? designFile.designElements.find(candidate =>
                candidate instanceof DrawnDesignElement &&
                candidate.id !== id &&
                candidate.name?.trim().toLowerCase() === normalizedNameKey
            )
            : undefined;
        if (duplicate) {
            throw new Error(`The name "${normalizedName}" is already used by another drawn design element.`);
        }

        element.name = normalizedName;
        if (element.outputShape) this.renderDesignElement(element);
        return element;
    }

    public getNextDesignParameterId(): string {
        if (!this.currentDesignFile) throw new Error("No current design file set.");
        return this.currentDesignFile.getNextDesignParameterId();
    }

    public saveDesignParameterElement(
        id: string,
        name: string,
        description: string,
        expression: string
    ): DesignParameterElement {
        if (!this.currentDesignFile) throw new Error("No current design file set.");
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
            throw new Error("Use a name beginning with a letter or underscore, followed by letters, numbers, or underscores.");
        }
        const reservedNameError = getReservedExpressionNameError(name);
        if (reservedNameError) throw new Error(reservedNameError);
        const existingElement = this.designServices.designElements.find(element => element.id === id);
        if (existingElement && !(existingElement instanceof DesignParameterElement)) {
            throw new Error(`The ID "${id}" belongs to another design element.`);
        }

        const parameter = existingElement instanceof DesignParameterElement ? existingElement : undefined;
        const duplicateName = this.currentDesignFile.getDesignParameters().find(
            item => item.id !== id && item.name === name
        );
        if (duplicateName) throw new Error(`A design parameter named "${name}" already exists.`);

        const scopeElements = parameter
            ? this.designServices.getElementsInScopeForElementId(parameter.id)
            : this.designServices.designElements.filter(
                (element): element is DesignParameterElement => element instanceof DesignParameterElement
            );
        const scope = parameter
            ? this.designServices.getExpressionScopeForElementId(parameter.id)
            : this.designServices.getExpressionScopeForElements(scopeElements);
        const candidateExpression = new ValueExpression(expression, { designServices: this.designServices });
        if (candidateExpression.evaluate(scope) === undefined) {
            const reason = candidateExpression.errorMessage || "Enter a valid value expression.";
            throw new Error(`Could not update design parameter "${name}" (${id}): Value expression failed: ${reason}`);
        }
        if (parameter &&
            parameter.name === name &&
            parameter.description === description &&
            parameter.valueExpression.getExpressionString() === candidateExpression.getExpressionString()) return parameter;

        const graph = this.designServices.designElementGraph;
        const renamedDependants = parameter && parameter.name !== name
            ? graph.getDependants(parameter.id)
                .map(dependant => this.designServices.designElements.find(element => element.id === dependant.id))
                .filter((element): element is DesignElement => element !== undefined)
            : [];
        for (const dependant of renamedDependants) {
            if (dependant instanceof DesignParameterElement) {
                dependant.valueExpression.renameParameterReference(parameter!.name, name);
            } else if (dependant instanceof DrawnDesignElement) {
                for (const input of dependant.inputParameters) {
                    const toolParameter = dependant.drawingTool?.getToolParameters().find(item => item.id === input.id);
                    if (toolParameter?.acceptsParameterTemplates && typeof input.value === "string") {
                        input.value = renameParameterTextTemplateReference(input.value, parameter!.name, name);
                        continue;
                    }
                    if (toolParameter?.inputType !== "NUMBER" || !toolParameter.acceptsExpression) continue;
                    if (input.value instanceof ValueExpression) {
                        input.value.renameParameterReference(parameter!.name, name);
                    } else if (typeof input.value === "string" && ValueExpression.isExpressionString(input.value)) {
                        const valueExpression = ValueExpression.fromInputString(input.value, { designServices: this.designServices });
                        if (valueExpression.renameParameterReference(parameter!.name, name)) input.value = valueExpression;
                    }
                }
            } else if (dependant instanceof TransformOperationElement) {
                for (const value of Object.values(dependant.parameters)) {
                    if (value instanceof ValueExpression) value.renameParameterReference(parameter!.name, name);
                }
            }
        }

        const savedParameter = parameter ?? this.currentDesignFile.addDesignParameterElement(id, name, description, expression);
        savedParameter.name = name;
        savedParameter.description = description;
        savedParameter.valueExpression.designServices = this.designServices;
        savedParameter.setExpressionString(expression);
        savedParameter.executeOrderedUpdate();

        for (const dependant of renamedDependants) {
            if (dependant instanceof DesignParameterElement) {
                dependant.executeOrderedUpdate();
                graph.clearDependencies(dependant.id);
                for (const dependency of this.designServices.getExpressionDependenciesForElementId(
                    dependant.id,
                    dependant.valueExpression.dependsOnElements()
                )) graph.addDependency(dependant.id, dependency);
            } else if (dependant instanceof DrawnDesignElement) {
                dependant.updateInputParameters();
            } else if (dependant instanceof TransformOperationElement) {
                dependant.executeOrderedUpdate();
            }
        }

        this.applyDataChange(savedParameter);
        return savedParameter;
    }

    public moveDesignParameterElement(id: string, direction: 'up' | 'down'): boolean {
        const parameters = this.currentDesignFile?.getDesignParameters();
        const currentIndex = parameters?.findIndex(parameter => parameter.id === id) ?? -1;
        if (currentIndex < 0) return false;
        return this.moveDesignParameterElementToIndex(
            id,
            currentIndex + (direction === 'up' ? -1 : 1)
        );
    }

    public canMoveDesignParameterElementToLimit(id: string, direction: 'up' | 'down'): boolean {
        const target = this.getDesignParameterMoveLimit(id, direction);
        return !!target && target.targetIndex !== target.currentIndex;
    }

    public moveDesignParameterElementToLimit(id: string, direction: 'up' | 'down'): boolean {
        const target = this.getDesignParameterMoveLimit(id, direction);
        if (!target || target.targetIndex === target.currentIndex) return false;
        return this.moveDesignParameterElementToIndex(id, target.targetIndex);
    }

    private getDesignParameterMoveLimit(id: string, direction: 'up' | 'down') {
        if (!this.currentDesignFile) return undefined;
        const parameters = this.currentDesignFile.getDesignParameters();
        const currentIndex = parameters.findIndex(parameter => parameter.id === id);
        if (currentIndex < 0) return undefined;

        let targetIndex = direction === 'up' ? 0 : parameters.length - 1;
        if (direction === 'up') {
            for (const dependency of this.designServices.designElementGraph.getDependencies(id)) {
                const dependencyIndex = parameters.findIndex(parameter => parameter.id === dependency.id);
                if (dependencyIndex >= 0) targetIndex = Math.max(targetIndex, dependencyIndex + 1);
            }
        } else {
            for (const dependant of this.designServices.designElementGraph.getDependants(id)) {
                const dependantIndex = parameters.findIndex(parameter => parameter.id === dependant.id);
                if (dependantIndex >= 0) targetIndex = Math.min(targetIndex, dependantIndex - 1);
            }
        }

        return { parameters, currentIndex, targetIndex };
    }

    private moveDesignParameterElementToIndex(id: string, targetIndex: number): boolean {
        if (!this.currentDesignFile) return false;
        const parameters = this.currentDesignFile.getDesignParameters();
        const currentIndex = parameters.findIndex(parameter => parameter.id === id);
        if (currentIndex < 0 || targetIndex < 0 || targetIndex >= parameters.length || targetIndex === currentIndex) return false;

        const reorderedParameters = [...parameters];
        const [movingParameter] = reorderedParameters.splice(currentIndex, 1);
        reorderedParameters.splice(targetIndex, 0, movingParameter);
        const reorderedIndexes = new Map(reorderedParameters.map((parameter, index) => [parameter.id, index]));
        for (const parameter of reorderedParameters) {
            const parameterIndex = reorderedIndexes.get(parameter.id)!;
            for (const dependency of this.designServices.designElementGraph.getDependencies(parameter.id)) {
                const dependencyIndex = reorderedIndexes.get(dependency.id);
                if (dependencyIndex !== undefined && dependencyIndex >= parameterIndex) return false;
            }
        }

        const elements = this.currentDesignFile.designElements;
        const currentElementIndex = elements.findIndex(element => element.id === id);
        if (currentElementIndex < 0) return false;
        const [element] = elements.splice(currentElementIndex, 1);
        const nextParameterId = reorderedParameters[targetIndex + 1]?.id;
        const previousParameterId = reorderedParameters[targetIndex - 1]?.id;
        const nextElementIndex = nextParameterId
            ? elements.findIndex(item => item.id === nextParameterId)
            : -1;
        const previousElementIndex = previousParameterId
            ? elements.findIndex(item => item.id === previousParameterId)
            : -1;
        const insertionIndex = nextElementIndex >= 0
            ? nextElementIndex
            : previousElementIndex + 1;
        if (insertionIndex < 0) return false;
        elements.splice(insertionIndex, 0, element);

        for (const element of elements) {
            element.executeOrderedUpdate(false);
            this.renderDesignElement(element);
        }
        return true;
    }

    public deleteDesignParameterElement(parameter: DesignParameterElement): boolean {
        return this.deleteDesignElementInternal(parameter);
    }

    private getTransformOperationCreatedElements(
        operation: TransformOperationElement
    ): DrawnDesignElement[] | undefined {
        const registeredOperation = this.designServices.designElements.find(
            element => element.id === operation.id
        );
        if (!(registeredOperation instanceof TransformOperationElement)) return undefined;

        const dependantIds = new Set(
            this.designServices.designElementGraph.getDependants(registeredOperation.id).map(element => element.id)
        );
        const dependants = [...dependantIds].map(id =>
            this.designServices.designElements.find(element => element.id === id)
        );
        if (dependants.some(element => !(element instanceof DrawnDesignElement) ||
            !element.inputParameters.some(input => input.id === 'Operation' && input.value === registeredOperation))) {
            return undefined;
        }
        return dependants as DrawnDesignElement[];
    }

    public canDeleteTransformOperation(operation: TransformOperationElement): boolean {
        const createdElements = this.getTransformOperationCreatedElements(operation);
        return createdElements !== undefined && createdElements.every(element =>
            this.designServices.designElementGraph.getDependants(element.id).length === 0
        );
    }

    public deleteTransformOperation(operation: TransformOperationElement): boolean {
        const deleted = this.deleteTransformOperationInternal(operation);
        if (deleted) this.invalidateUndoRedoHistory('A design element was deleted outside undo/redo.');
        return deleted;
    }

    private deleteTransformOperationInternal(operation: TransformOperationElement): boolean {
        const createdElements = this.getTransformOperationCreatedElements(operation);
        if (createdElements === undefined || !createdElements.every(element =>
            this.designServices.designElementGraph.getDependants(element.id).length === 0
        )) {
            return false;
        }

        if (createdElements.length === 0) return this.deleteDesignElementInternal(operation);
        for (const element of createdElements) {
            if (!this.deleteDesignElementInternal(element)) return false;
        }
        return !this.designServices.designElements.some(element => element.id === operation.id);
    }

    public deleteDesignElement(designElement: DesignElement): boolean {
        const deleted = this.deleteDesignElementInternal(designElement);
        if (deleted && (designElement instanceof DrawnDesignElement ||
            designElement instanceof TransformOperationElement)) {
            this.invalidateUndoRedoHistory('A design element was deleted outside undo/redo.');
        }
        return deleted;
    }

    private deleteDesignElementInternal(designElement: DesignElement): boolean {
        const registeredElement = this.designServices.designElements.find(element => element.id === designElement.id);
        if (!registeredElement) return false;
        const fileElements = this.currentDesignFile?.designElements ?? this.designServices.designElements;
        const index = fileElements.indexOf(registeredElement);
        const dependencies = [...this.designServices.designElementGraph.getDependencies(designElement.id)];
        if (!this.designServices.designElementGraph.removeElement(designElement.id)) {
            return false;
        }
        const transaction = this.activeHistoryTransaction;
        if (index >= 0 && transaction?.kind === 'deletion') {
            transaction.elements.push({
                element: registeredElement,
                index: this.getOriginalHistoryElementIndex(transaction, index),
                dependencies
            });
        }
        const transformOperation = registeredElement instanceof DrawnDesignElement
            ? registeredElement.inputParameters.find(input => input.value instanceof TransformOperationElement)?.value
            : undefined;

        const removeFromCollection = (elements: DesignElement[] | undefined) => {
            if (!elements) return;
            const elementIndex = elements.indexOf(registeredElement);
            if (elementIndex >= 0) elements.splice(elementIndex, 1);
        };
        removeFromCollection(this.designServices.designElements);
        if (this.currentDesignFile?.designElements !== this.designServices.designElements) {
            removeFromCollection(this.currentDesignFile?.designElements);
        }

        this.renderedElementGroups.get(designElement.id)?.remove();
        this.renderedElementGroups.delete(designElement.id);
        const selectedDesignElements = this.selectedDesignElements ?? [];
        if (selectedDesignElements.some(element => element.id === designElement.id)) {
            this.setSelectedDesignElements(selectedDesignElements.filter(element => element.id !== designElement.id));
        }
        if (this.selectedDesignElement?.id === designElement.id) {
            this.selectedDesignElement = this.selectedDesignElements?.[0];
        }
        if (this.hoveredDesignElementId === designElement.id) this.hoveredDesignElementId = undefined;
        if (this.activeDesignAreaSelection?.scope) {
            this.activeDesignAreaSelection.scope = this.activeDesignAreaSelection.scope.filter(
                element => element.id !== designElement.id
            );
        }

        this.designServices.emitter.emit('DesignElement:Deleted', registeredElement);
        if (
            transformOperation instanceof TransformOperationElement &&
            this.designServices.designElementGraph.getDependants(transformOperation.id).length === 0
        ) {
            this.deleteDesignElementInternal(transformOperation);
        }
        return true;
    }

    public beginDesignAreaSelection(
        mode: DesignAreaSelectMode,
        onSelect: (selection: DesignAreaSelection) => void,
        scope?: DesignElement[],
        options: DesignAreaSelectionOptions = {}
    ): void {
        this.cancelDesignAreaSelection();
        this.activeDesignAreaSelection = {
            mode,
            onSelect,
            scope,
            allowMultiple: options.allowMultiple ?? false,
            locationModifierKey: options.locationModifierKey ?? 'shiftKey'
        };
        for (const [elementId, elementGroup] of this.renderedElementGroups?.entries() ?? []) {
            this.updateDesignElementSelectableClass(elementId, elementGroup);
        }
        this.canvas.node.style.cursor = mode === DesignAreaSelectMode.REFERENCE_POINT ? "pointer" : "crosshair";
    }

    public beginDesignElementsSelection(
        onSelect: (elements: DrawnDesignElement[]) => void,
        initialElements: DrawnDesignElement[] = [],
        scope?: DesignElement[]
    ): void {
        this.cancelDesignAreaSelection();
        const selectedElements = [...new Map(initialElements.map(element => [element.id, element])).values()];
        this.activeDesignAreaSelection = {
            mode: DesignAreaSelectMode.DESIGN_ELEMENTS,
            onSelectMultiple: onSelect,
            selectedElements,
            scope,
            allowMultiple: true,
            locationModifierKey: 'shiftKey'
        };
        for (const [elementId, elementGroup] of this.renderedElementGroups?.entries() ?? []) {
            this.updateDesignElementSelectableClass(elementId, elementGroup);
        }
        this.setSelectedDesignElements(selectedElements);
        this.canvas.node.style.cursor = "crosshair";
    }

    public completeDesignElementsSelection(): boolean {
        const selection = this.activeDesignAreaSelection;
        if (!selection?.onSelectMultiple) return false;
        const selectedElements = [...(selection.selectedElements ?? [])];
        this.cancelDesignAreaSelection();
        selection.onSelectMultiple(selectedElements);
        return true;
    }

    public cancelDesignElementsSelection(): boolean {
        if (!this.activeDesignAreaSelection?.onSelectMultiple) return false;
        this.cancelDesignAreaSelection();
        return true;
    }

    public cancelDesignAreaSelection(): void {
        this.activeDesignAreaSelection = undefined;
        this.selectionOverlayGroup?.clear();
        for (const elementGroup of this.renderedElementGroups?.values() ?? []) {
            elementGroup.removeClass("design-element-selectable");
        }
        if (this.canvas?.node) this.canvas.node.style.cursor = "grab";
    }

    private isDesignElementSelectable(element: DesignElement): boolean {
        const selection = this.activeDesignAreaSelection;
        return !!selection &&
            element instanceof DrawnDesignElement &&
            this.isDesignElementLayerVisible(element) &&
            (selection.mode === DesignAreaSelectMode.DESIGN_ELEMENTS
                ? !!element.outputShape
                : element.hasReferencePoint()) &&
            (!selection.scope || selection.scope.includes(element));
    }

    private updateDesignElementSelectableClass(elementId: string, elementGroup: G): void {
        const designElement = this.designServices.designElements.find(element => element.id === elementId);
        if (designElement && this.isDesignElementSelectable(designElement)) {
            elementGroup.addClass("design-element-selectable");
        } else {
            elementGroup.removeClass("design-element-selectable");
        }
    }

    private handleDesignAreaSelection(event: MouseEvent): boolean {
        const activeSelection = this.activeDesignAreaSelection;
        if (activeSelection?.onSelectMultiple) {
            const { designElement } = this.resolveDesignElementTarget(event.target, true);
            if (designElement && this.isDesignElementSelectable(designElement)) {
                const selectedElements = activeSelection.selectedElements ?? [];
                const selectedIndex = selectedElements.findIndex(element => element.id === designElement.id);
                activeSelection.selectedElements = selectedIndex < 0
                    ? [...selectedElements, designElement as DrawnDesignElement]
                    : selectedElements.filter(element => element.id !== designElement.id);
                this.setSelectedDesignElements(activeSelection.selectedElements);
            }
            return true;
        }
        if (!activeSelection || activeSelection.allowMultiple) return false;

        const { elementGroup, designElement } = this.resolveDesignElementTarget(event.target, true);
        if (activeSelection.mode === DesignAreaSelectMode.DESIGN_ELEMENTS) {
            if (designElement && this.isDesignElementSelectable(designElement)) {
                this.cancelDesignAreaSelection();
                activeSelection.onSelect?.(designElement as DrawnDesignElement);
            }
            return true;
        }
        const referencePoint = designElement && this.isDesignElementSelectable(designElement)
            ? (designElement as DrawnDesignElement).getReferencePointShape()
            : undefined;

        if (referencePoint) {
            this.cancelDesignAreaSelection();
            activeSelection.onSelect?.(referencePoint);
        } else if (
            !elementGroup &&
            activeSelection.mode === DesignAreaSelectMode.REFERENCE_POINT_OR_LOCATION &&
            event[activeSelection.locationModifierKey]
        ) {
            const point = this.canvas.point(event.clientX, event.clientY);
            this.cancelDesignAreaSelection();
            activeSelection.onSelect?.(new Point2D(point.x, point.y));
        }

        return true;
    }

    public designElementClick(e : MouseEvent): void {
        if (this.suppressNextClick) {
            this.suppressNextClick = false;
            this.pendingClickElementId = undefined;
            return;
        }
        const target = e.target as Element | null;
        if (this.previewLayer?.isEnabled() &&
            target?.closest?.('[data-pattern-piece-preview-id]')?.getAttribute('data-pattern-piece-preview-id')) return;
        const clickedElement = this.resolveDesignElementTarget(target).designElement;
        if (clickedElement instanceof DrawnDesignElement && !this.isDesignElementLayerVisible(clickedElement)) return;
        if (this.handleDesignAreaSelection(e)) return;
        const { elementId, designElement } = this.resolveDesignElementTarget(target, true);
        if (!elementId) {
            this.setSelectedDesignElements([]);
            this.designServices.emitter.emit("User:ElementsSelected", { designElements: [] });
            return;
        }

        if (!(designElement instanceof DrawnDesignElement) || !designElement.outputShape) return;
        if (this.activeDesignAreaSelection?.allowMultiple && !this.isDesignElementSelectable(designElement)) return;

        this.setSelectedDesignElements([designElement]);
        this.designServices.emitter.emit("User:ElementClicked", { e, designElement });
    }

    public designElementHover(e: PointerEvent, entering: boolean): void {
        const target = e.target as Element | null;
        const relatedTarget = e.relatedTarget as Element | null;
        const elementGroup = target?.closest?.("[data-design-element-id]");
        const relatedGroup = relatedTarget?.closest?.("[data-design-element-id]");
        const elementId = elementGroup?.getAttribute("data-design-element-id");
        const relatedElementId = relatedGroup?.getAttribute("data-design-element-id");
        if (!elementId || elementId === relatedElementId) return;

        if (entering) {
            if (this.hoveredDesignElementId) {
                this.renderedElementGroups.get(this.hoveredDesignElementId)?.removeClass("design-element-hovered");
            }
            this.hoveredDesignElementId = elementId;
            this.renderedElementGroups.get(elementId)?.addClass("design-element-hovered");
        } else if (this.hoveredDesignElementId === elementId) {
            this.renderedElementGroups.get(elementId)?.removeClass("design-element-hovered");
            this.hoveredDesignElementId = undefined;
        }
    }

    public setCurrentDesignFile(designFile: DesignFile): void {
        if (this.currentDesignFile !== designFile) this.invalidateUndoRedoHistory('The design was replaced.');
        this.currentDesignFile = designFile;
    }

    public setCurrentDesignBoardIdPrefix(idPrefix: string): void {
        if (!this.currentDesignFile || !this.currentDesignBoard) {
            throw new Error('No current design board set.');
        }
        this.currentDesignFile.setDesignBoardIdPrefix(this.currentDesignBoard, idPrefix);
    }

    public getCurrentDesignFile(): DesignFile | undefined {
        return this.currentDesignFile;
    }   

    public getDesignBounds(): BoundingBox2D | undefined {
        const shapes = (this.currentDesignFile?.designElements ?? [])
            .filter((element): element is DrawnDesignElement =>
                element instanceof DrawnDesignElement && !!element.outputShape
            )
            .map(element => element.outputShape!.getBoundingBox())
            .filter(bounds => [bounds.min.x, bounds.min.y, bounds.max.x, bounds.max.y].every(Number.isFinite));
        if (!shapes.length) return undefined;
        return new BoundingBox2D(
            new Point2D(Math.min(...shapes.map(bounds => bounds.min.x)), Math.min(...shapes.map(bounds => bounds.min.y))),
            new Point2D(Math.max(...shapes.map(bounds => bounds.max.x)), Math.max(...shapes.map(bounds => bounds.max.y)))
        );
    }

    public zoomToFitAll(paddingRatio = 0.2): boolean {
        const bounds = this.getDesignBounds();
        if (!bounds) return false;

        return this.zoomToBounds({
            minX: bounds.min.x,
            minY: bounds.min.y,
            maxX: bounds.max.x,
            maxY: bounds.max.y
        }, paddingRatio);
    }

    public zoomToDesignElements(elementIds: string[], paddingRatio = 0.2): boolean {
        const bounds = [...new Set(elementIds)].flatMap(elementId => {
            const node = this.renderedElementGroups.get(elementId)?.node;
            if (!node) return [];
            try {
                const box = node.getBBox();
                if (![box.x, box.y, box.width, box.height].every(Number.isFinite)) return [];
                return [{ minX: box.x, minY: box.y, maxX: box.x + box.width, maxY: box.y + box.height }];
            } catch {
                return [];
            }
        });
        if (!bounds.length) return false;

        return this.zoomToBounds({
            minX: Math.min(...bounds.map(box => box.minX)),
            minY: Math.min(...bounds.map(box => box.minY)),
            maxX: Math.max(...bounds.map(box => box.maxX)),
            maxY: Math.max(...bounds.map(box => box.maxY))
        }, paddingRatio);
    }

    private zoomToBounds(
        bounds: { minX: number; minY: number; maxX: number; maxY: number },
        paddingRatio: number
    ): boolean {
        if (!this.canvas?.node) return false;

        const viewport = this.canvas.node.getBoundingClientRect();
        const viewportWidth = viewport.width || this.defaultViewBox.width;
        const viewportHeight = viewport.height || this.defaultViewBox.height;
        if (viewportWidth <= 0 || viewportHeight <= 0) return false;

        const centerX = (bounds.minX + bounds.maxX) / 2;
        const centerY = (bounds.minY + bounds.maxY) / 2;
        const padding = Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, 1) *
            (Number.isFinite(paddingRatio) ? Math.max(0, paddingRatio) : 0);
        let width = Math.max(bounds.maxX - bounds.minX + padding * 2, 1);
        let height = Math.max(bounds.maxY - bounds.minY + padding * 2, 1);
        const viewportAspect = viewportWidth / viewportHeight;
        if (width / height < viewportAspect) width = height * viewportAspect;
        else height = width / viewportAspect;

        this.canvas.viewbox(centerX - width / 2, centerY - height / 2, width, height);
        this.updateDesignGrid();
        return true;
    }

    public getValueExpressionContextForElementId(elementId: string): expressionContext.ValueExpressionContext | undefined {
        return expressionContext.getValueExpressionContextForElementId(this.designServices, elementId);
    }

    public getExpressionScopeForElementId(elementId: string): Record<string, any>[] {
        return this.designServices.getExpressionScopeForElementId(elementId);
    }

    public getExpressionBuilderContextForElementId(elementId: string): expressionContext.ExpressionBuilderContext | undefined {
        return expressionContext.getExpressionBuilderContextForElementId(this.designServices, elementId);
    }

    public getExpressionBuilderContextForNewDesignParameter(): expressionContext.ExpressionBuilderContext {
        return expressionContext.getExpressionBuilderContextForNewDesignParameter(this.designServices);
    }

    public registerExpressionFunction(definition: ExpressionFunctionDefinition): void {
        this.designServices.expressionFunctionRegistry.register(definition);
    }

    private resetDesignServices(): void {
        //snapshot the tool library before resetting the design services
        const toolLibrarySnapshot = this.designServices ? [...this.designServices.toolLibrary] : undefined;
        const expressionFunctionRegistry = this.designServices?.expressionFunctionRegistry ??
            createStandardExpressionFunctionRegistry();
        const emitter = this.designServices?.emitter;
        this.designServices = new DesignServicesContainer({ expressionFunctionRegistry });
        if (toolLibrarySnapshot) {
            this.designServices.toolLibrary = toolLibrarySnapshot;
        }
        for (const tool of this.designServices.toolLibrary) {
            tool.designServices = this.designServices;
        }
        if (emitter) {
            this.designServices.emitter = emitter;
        }
    }

    public newDesignFile(): DesignFile {
        this.invalidateUndoRedoHistory('The design was replaced.');
        this.resetDesignServices();
        const designFile = new DesignFile({
            designName: createShortDesignName(),
            designServices: this.designServices,
            layers: createDefaultLayers(),
            styles: createDefaultStyles()
        });
        this.currentDesignFile = designFile;
        this.selectedDesignElement = undefined;
        this.selectedDesignElements = [];
        this.hoveredDesignElementId = undefined;
        //Default to the first design board in the new design file (which by default is created)
        this.currentDesignBoard = designFile.designBoards[0];

        this.primaryGroup.clear();
        this.selectionOverlayGroup?.clear();
        this.renderedElementGroups.clear();
        this.canvas.viewbox(this.defaultViewBox);
        this.updateDesignGrid();
        for (const element of designFile.designElements) {
            element.executeOrderedUpdate(false);
            this.renderDesignElement(element);
        }

        return designFile;
    }

    public saveDesignFileToJSON(): string {
        if (!this.currentDesignFile) throw new Error("No current design file set.");
        return this.currentDesignFile.toJSONForSave();
    }

    public loadDesignFileFromJSON(json: string): DesignFile {
        const previousServices = this.designServices;
        const previousDesignFile = this.currentDesignFile;
        const toolLibrary = [...previousServices.toolLibrary];
        const nextServices = new DesignServicesContainer({ toolLibrary });
        nextServices.expressionFunctionRegistry = previousServices.expressionFunctionRegistry;
        nextServices.emitter = previousServices.emitter;

        try {
            const designFile = DesignFile.fromJSONForLoad(json, nextServices);
            for (const tool of toolLibrary) tool.designServices = nextServices;
            this.designServices = nextServices;
            this.currentDesignFile = designFile;
            this.currentDesignBoard = designFile.designBoards[0];
            this.selectedDesignElement = undefined;
            this.selectedDesignElements = [];
            this.hoveredDesignElementId = undefined;
            this.primaryGroup.clear();
            this.selectionOverlayGroup?.clear();
            this.renderedElementGroups.clear();
            for (const element of designFile.designElements) this.renderDesignElement(element);
            this.invalidateUndoRedoHistory('The design was replaced.');
            return designFile;
        } catch (error) {
            for (const tool of toolLibrary) tool.designServices = previousServices;
            this.designServices = previousServices;
            this.currentDesignFile = previousDesignFile;
            throw error;
        }
    }

    private renderDesignElement(element: DesignElement): void {
        if (!(element instanceof DrawnDesignElement)) return;

        this.renderedElementGroups.get(element.id)?.remove();
        const elementGroup = this.primaryGroup.group()
            .attr("data-design-element-id", element.id);
        elementGroup.addClass("design-element");
        const visible = this.isDesignElementLayerVisible(element);
        elementGroup.attr("visibility", visible ? "visible" : "hidden")
            .attr("display", visible ? "inline" : "none");
        if (this.selectedDesignElement?.id === element.id) {
            elementGroup.addClass("design-element-selected");
        }
        if (this.hoveredDesignElementId === element.id) {
            elementGroup.addClass("design-element-hovered");
        }
        this.updateDesignElementSelectableClass(element.id, elementGroup);
        this.renderedElementGroups.set(element.id, elementGroup);
        if (element.outputShape instanceof ImageReference2D) elementGroup.back();
        const labelOffset = appConfig.features.draggableReferencePointLabels
            ? element.referencePointLabelOffset
            : new Point2D();
        if (element.outputShape) {
            if (element.outputShape instanceof ReferencePoint2D) {
                const labelFormat = this.currentDesignFile?.elementLabelFontFormat;
                if (labelFormat) {
                    element.outputShape.applyElementLabelStyle(
                        labelFormat.sizeMm,
                        labelFormat.color,
                        this.currentDesignFile?.referencePointMarkerSizeRatio,
                        this.currentDesignFile?.referencePointMarkerStrokeWidth
                    );
                }
                const output = element.outputShape.createSvgOutput(
                    element.getEffectiveStyle(),
                    labelOffset,
                    element.getDisplayName(),
                    this.areReferencePointLabelsVisible(element)
                );
                elementGroup.add(output);
                element.outputShape.addLabelLeaderLine(
                    output,
                    this.currentDesignFile?.referencePointLeaderLineWidth
                );
            } else {
                elementGroup.add(this.createDesignShapeSvgOutput(element.outputShape, element.getEffectiveStyle()));
            }
        }
    }

    private createDesignShapeSvgOutput(shape: Shape2D, style: LineStyleDescriptor): G {
        return buildShapeSvgOutput(shape, style, this.currentDesignFile?.textElementFontFormat);
    }


    public addToolToLibrary(tool: DrawingTool): void {
        tool.designServices = this.designServices;
        this.designServices.toolLibrary.push(tool);
    }

    public getToolLibrary(): DrawingTool[] {
        return this.designServices.toolLibrary;
    }

    public startNewDesignElement(withDrawingTool: DrawingTool, onBoard: DesignBoard | undefined): DesignElement { 
        if (!this.currentDesignFile) {
            throw new Error("No current design file set.");
        }
        if (!onBoard) {
            onBoard = this.currentDesignBoard;
        }
        const element = this.currentDesignFile.addNewDrawnDesignElement(withDrawingTool, onBoard!);
        this.recordCreatedHistoryElement(element, this.currentDesignFile.designElements.length - 1);
        return element;
    }

    public createTranslatedCopies(
        sources: DrawnDesignElement[],
        deltaX: number,
        deltaY: number,
        transformId = "TTRANSLATE"
    ): DrawnDesignElement[] {
        return this.createTransformedCopies(transformId, sources, { DeltaX: deltaX, DeltaY: deltaY });
    }

    public createTransformedCopies(
        operationToolId: string,
        sources: DrawnDesignElement[],
        parameters: Record<string, number | boolean | string | ValueExpression>,
        referenceElements: DrawnDesignElement[] = []
    ): DrawnDesignElement[] {
        return createTransformedCopies(this, operationToolId, sources, parameters, referenceElements);
    }

    public loadTools(): void {
        for (const tool of createDefaultDrawingTools()) this.addToolToLibrary(tool);
    }
}