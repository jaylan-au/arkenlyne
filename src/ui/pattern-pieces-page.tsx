import { Component, h } from 'preact';
import { DesignAreaSelectMode, PatternEngine } from '../model/engine';
import { ElementSearch, SidebarSection, ZoomToFitButton } from './ui-components';
import {
    DesignStyle,
    DrawnDesignElement,
    LineStyleDescriptor,
    PatternPieceElement,
    PatternPiecePathItem
} from '../model/model';
import {
    getPatternPieceBoundaryEndpoints,
    inferPatternPieceBoundaryDirection,
    reversePatternPieceBoundarySegment,
    validatePatternPieceBoundary,
    validatePatternPieceFeaturePath
} from '../model/pattern-piece-geometry';
import { Arc2D, isBezierPathShape, isPrintedMarkerPointShape, Polyline2D, ReferencePoint2D, Text2D } from '../model/shapes';
import { exportPatternPieceSvg } from '../model/pattern-piece-export';
import { LayersPanel } from './components/layers-panel';

type FeaturePickingState = {
    styleName: string;
    pathItems: PatternPiecePathItem[];
};

type PatternPiecesPageState = {
    selectedPieceId?: string;
    selectedFeatureId?: string;
    selectedItemIds: string[];
    selectingBoundary: boolean;
    featurePicking?: FeaturePickingState;
    featureStyleName: string;
    designOpacity: number;
    revision: number;
    message?: string;
};

const DEFAULT_INTERNAL_LINE_STYLE = new DesignStyle({
    styleName: 'Black',
    styleDescriptor: new LineStyleDescriptor({ lineWidth: 0.25, lineColor: '#000000' })
});

function getPathItemLabel(kind: PatternPiecePathItem['kind']): string {
    if (kind === 'bezier') return 'Bézier';
    if (kind === 'polyline') return 'Path';
    return 'Arc';
}

function isReversiblePathItem(kind: PatternPiecePathItem['kind']): boolean {
    return kind === 'arc' || kind === 'polyline' || kind === 'bezier';
}

export class PatternPiecesPage extends Component<
    { patternEngine: PatternEngine; onDesignFileSettingsChange?: () => void },
    PatternPiecesPageState
> {
    private nextFeatureId = 1;
    private hoveredFeature?: { pieceId: string; featureId: string };

    constructor(props: { patternEngine: PatternEngine }) {
        super(props);
        const styles = props.patternEngine.currentDesignFile?.getStyles() ?? [];
        this.state = {
            selectedItemIds: [],
            selectingBoundary: false,
            featureStyleName: styles[0]?.styleName ?? DEFAULT_INTERNAL_LINE_STYLE.styleName,
            designOpacity: 0.25,
            revision: 0
        };
    }

    componentWillUnmount(): void {
        window.removeEventListener('keydown', this.handleWindowKeyDown);
        this.props.patternEngine.cancelDesignAreaSelection();
        this.props.patternEngine.setPatternPiecePreviewMode(false);
    }

    componentDidMount(): void {
        window.addEventListener('keydown', this.handleWindowKeyDown);
        this.syncPatternPiecePreviews();
    }

    componentDidUpdate(_previousProps: PatternPiecesPage['props'], previousState: PatternPiecesPageState): void {
        if (previousState.designOpacity !== this.state.designOpacity) {
            this.props.patternEngine.setPatternPiecePreviewMode(true, this.state.designOpacity);
            return;
        }
        this.syncPatternPiecePreviews();
    }

    private syncPatternPiecePreviews = () => {
        this.props.patternEngine.setPatternPiecePreviewMode(true, this.state.designOpacity);
        this.props.patternEngine.renderPatternPiecePreviews(
            this.getPreviewPieces(),
            this.state.selectedPieceId,
            () => this.refresh(),
            this.handleFeatureHover
        );
        this.updateHoveredFeatureRow();
    }

    private handleFeatureHover = (pieceId?: string, featureId?: string) => {
        this.hoveredFeature = pieceId && featureId ? { pieceId, featureId } : undefined;
        this.updateHoveredFeatureRow();
    };

    private updateHoveredFeatureRow = () => {
        if (!(this.base instanceof HTMLElement)) return;
        for (const row of this.base.querySelectorAll<HTMLElement>('[data-pattern-piece-feature-id]')) {
            row.classList.toggle('is-hovered',
                row.getAttribute('data-pattern-piece-id') === this.hoveredFeature?.pieceId &&
                row.getAttribute('data-pattern-piece-feature-id') === this.hoveredFeature?.featureId
            );
        }
    };

    private handleWindowKeyDown = (event: KeyboardEvent) => {
        if (event.key !== 'Escape') return;
        if (!this.state.selectingBoundary && !this.state.featurePicking) return;
        this.props.patternEngine.cancelDesignAreaSelection();
        this.refresh({ selectingBoundary: false, featurePicking: undefined, message: undefined });
    };

    private getPieces(): PatternPieceElement[] {
        return (this.props.patternEngine.currentDesignFile?.designElements ?? [])
            .filter((element): element is PatternPieceElement => element instanceof PatternPieceElement);
    }

    private getPreviewPieces(): PatternPieceElement[] {
        const pieces = this.getPieces();
        const selectedPiece = this.getSelectedPiece();
        const pendingFeature = this.state.featurePicking;
        if (!selectedPiece || !pendingFeature?.pathItems.length) return pieces;

        return pieces.map(piece => {
            if (piece.id !== selectedPiece.id) return piece;
            const previewPiece = Object.assign(Object.create(Object.getPrototypeOf(piece)), piece) as PatternPieceElement;
            previewPiece.features = [...piece.features, {
                id: '__pending-feature-preview__',
                styleName: pendingFeature.styleName,
                pathItems: pendingFeature.pathItems
            }];
            return previewPiece;
        });
    }

    private getSelectedPiece(): PatternPieceElement | undefined {
        return this.getPieces().find(piece => piece.id === this.state.selectedPieceId);
    }

    private getAvailableFeatureStyles(): DesignStyle[] {
        const styles = this.props.patternEngine.currentDesignFile?.getStyles() ?? [];
        return styles.length ? styles : [DEFAULT_INTERNAL_LINE_STYLE];
    }

    private refresh = (changes: Partial<PatternPiecesPageState> = {}) => {
        this.setState(state => ({ ...changes, revision: state.revision + 1 }));
    };

    private createPiece = () => {
        const file = this.props.patternEngine.currentDesignFile;
        const board = this.props.patternEngine.currentDesignBoard;
        if (!file || !board) {
            this.refresh({ message: 'Create or select a design board first.' });
            return;
        }
        const name = `Piece ${this.getPieces().length + 1}`;
        const piece = file.addPatternPieceElement(name, board);
        this.refresh({ selectedPieceId: piece.id, selectedFeatureId: undefined, selectedItemIds: [], message: undefined });
    };

    private deletePiece = (piece: PatternPieceElement) => {
        if (!this.props.patternEngine.deleteDesignElement(piece)) {
            this.refresh({ message: 'This piece cannot be deleted while other design elements depend on it.' });
            return;
        }
        this.refresh({
            selectedPieceId: this.state.selectedPieceId === piece.id ? undefined : this.state.selectedPieceId,
            selectedFeatureId: undefined,
            selectedItemIds: [],
            message: undefined
        });
    };

    private updatePieceName = (value: string) => {
        const piece = this.getSelectedPiece();
        if (!piece) return;
        piece.name = value;
        this.refresh();
    };

    private updateQuantity = (value: string) => {
        const piece = this.getSelectedPiece();
        if (!piece) return;
        const quantity = Number(value);
        if (value.trim() && Number.isInteger(quantity) && quantity > 0) {
            piece.quantity = quantity;
            this.refresh({ message: undefined });
        }
    };

    private updatePieceTranslation = (axis: 'x' | 'y', value: string) => {
        const piece = this.getSelectedPiece();
        const coordinate = Number(value);
        if (!piece || !value.trim() || !Number.isFinite(coordinate)) return;
        if (axis === 'x') piece.translationX = coordinate;
        else piece.translationY = coordinate;
        this.refresh();
    };

    private updatePieceVisibility = (visible: boolean) => {
        const piece = this.getSelectedPiece();
        if (!piece) return;
        piece.visible = visible;
        this.refresh();
    };

    private updatePiecePrintInclusion = (includeInPrint: boolean) => {
        const piece = this.getSelectedPiece();
        if (!piece) return;
        piece.includeInPrint = includeInPrint;
        this.refresh();
    };

    private updateCompactionSlicing = (allow: boolean) => {
        const piece = this.getSelectedPiece();
        if (!piece) return;
        piece.allowCompactionSlicing = allow;
        this.refresh();
    };

    private updatePieceMirrorCopy = (mirrorCopy: boolean) => {
        const piece = this.getSelectedPiece();
        if (!piece) return;
        piece.mirrorCopy = mirrorCopy;
        this.refresh();
    };

    private updateBoundaryStyle = (styleName: string) => {
        const piece = this.getSelectedPiece();
        if (!piece) return;
        piece.boundaryStyleName = styleName;
        this.refresh();
    };

    private updateSeamAllowanceEnabled = (enabled: boolean) => {
        const piece = this.getSelectedPiece();
        if (!piece) return;
        piece.seamAllowanceEnabled = enabled;
        if (enabled && !this.getAvailableFeatureStyles().some(style => style.styleName === piece.seamAllowanceStyleName)) {
            piece.seamAllowanceStyleName = this.getAvailableFeatureStyles()[0].styleName;
        }
        this.refresh();
    };

    private updateSeamAllowanceMeasurement = (field: 'seamAllowanceMm' | 'seamAllowanceCornerRadiusMm', value: string) => {
        const piece = this.getSelectedPiece();
        const measurement = Number(value);
        if (!piece || !value.trim() || !Number.isFinite(measurement) || measurement < 0) return;
        piece[field] = measurement;
        this.refresh();
    };

    private updateSeamAllowanceStyle = (styleName: string) => {
        const piece = this.getSelectedPiece();
        if (!piece) return;
        piece.seamAllowanceStyleName = styleName;
        this.refresh();
    };

    private getEligibleGeometry(): DrawnDesignElement[] {
        return (this.props.patternEngine.currentDesignFile?.designElements ?? []).filter(
            (element): element is DrawnDesignElement =>
                element instanceof DrawnDesignElement &&
                (!element.designBoard || element.designBoard === this.props.patternEngine.currentDesignBoard) &&
                element.hasReferencePoint() &&
                (element.outputShape instanceof ReferencePoint2D || element.outputShape instanceof Arc2D ||
                    element.outputShape instanceof Polyline2D || isBezierPathShape(element.outputShape))
        );
    }

    private getEligibleFeatureElements(): DrawnDesignElement[] {
        return (this.props.patternEngine.currentDesignFile?.designElements ?? []).filter(
            (element): element is DrawnDesignElement =>
                element instanceof DrawnDesignElement &&
                (!element.designBoard || element.designBoard === this.props.patternEngine.currentDesignBoard) &&
                element.hasReferencePoint() &&
                (element.outputShape instanceof ReferencePoint2D ||
                    element.outputShape instanceof Arc2D ||
                    element.outputShape instanceof Polyline2D ||
                    isBezierPathShape(element.outputShape) ||
                    element.outputShape instanceof Text2D ||
                    isPrintedMarkerPointShape(element.outputShape))
        );
    }

    private createPathItem(element: DrawnDesignElement, pathItems: PatternPiecePathItem[]): PatternPiecePathItem | undefined {
        const kind = element.outputShape instanceof ReferencePoint2D ? 'point'
            : element.outputShape instanceof Arc2D ? 'arc'
                : isBezierPathShape(element.outputShape) ? 'bezier'
                : element.outputShape instanceof Polyline2D ? 'polyline'
                : undefined;
        if (!kind || pathItems.some(item => item.elementId === element.id)) return undefined;
        const previous = pathItems.length
            ? getPatternPieceBoundaryEndpoints(pathItems[pathItems.length - 1])?.end
            : undefined;
        const direction = (kind === 'arc' || kind === 'polyline' || kind === 'bezier') && previous
            ? inferPatternPieceBoundaryDirection(previous, element) ?? 'forward'
            : 'forward';
        return { elementId: element.id, kind, direction, element };
    }

    private createFeaturePathItem(
        element: DrawnDesignElement,
        pathItems: PatternPiecePathItem[]
    ): PatternPiecePathItem | undefined {
        const kind = element.outputShape instanceof ReferencePoint2D ? 'point'
            : element.outputShape instanceof Arc2D ? 'arc'
                : isBezierPathShape(element.outputShape) ? 'bezier'
                : element.outputShape instanceof Polyline2D ? 'polyline'
                : element.outputShape instanceof Text2D ? 'text'
                    : isPrintedMarkerPointShape(element.outputShape) ? 'marker'
                        : undefined;
        if (!kind || (kind !== 'point' && pathItems.some(item => item.elementId === element.id))) return undefined;
        const hasStandaloneItem = pathItems.some(item => item.kind === 'text' || item.kind === 'marker');
        if (hasStandaloneItem || ((kind === 'text' || kind === 'marker') && pathItems.length)) return undefined;
        const previous = pathItems.length
            ? getPatternPieceBoundaryEndpoints(pathItems[pathItems.length - 1])?.end
            : undefined;
        const direction = (kind === 'arc' || kind === 'polyline' || kind === 'bezier') && previous
            ? inferPatternPieceBoundaryDirection(previous, element) ?? 'forward'
            : 'forward';
        return { elementId: element.id, kind, direction, element };
    }

    private appendBoundaryElement = (referencePoint: ReferencePoint2D) => {
        const piece = this.getSelectedPiece();
        if (!piece) return;
        const element = this.getEligibleGeometry().find(candidate =>
            candidate.id === referencePoint.label || candidate.outputShape === referencePoint
        );
        if (!element) {
            this.refresh({ message: 'Select a point or path design element.' });
            this.startBoundarySelection();
            return;
        }
        const item = this.createPathItem(element, piece.boundarySegments);
        if (!item) {
            this.refresh({ message: 'That design element is already in this boundary.' });
            this.startBoundarySelection();
            return;
        }
        piece.setBoundarySegments([...piece.boundarySegments, item]);
        piece.executeOrderedUpdate(false);
        this.refresh({
            selectingBoundary: true,
            selectedItemIds: [...this.state.selectedItemIds, item.elementId],
            message: undefined
        });
        this.startBoundarySelection();
    };

    private startBoundarySelection = () => {
        this.props.patternEngine.beginDesignAreaSelection(
            DesignAreaSelectMode.REFERENCE_POINT,
            selection => this.appendBoundaryElement(selection as ReferencePoint2D),
            this.getEligibleGeometry()
        );
    };

    private beginBoundarySelection = () => {
        if (!this.getSelectedPiece()) return;
        this.setState({ selectingBoundary: true, selectedItemIds: [], message: undefined });
        this.startBoundarySelection();
    };

    private addCurrentSelection = () => {
        const piece = this.getSelectedPiece();
        if (!piece) return;
        const items = [...piece.boundarySegments];
        const addedIds: string[] = [];
        for (const element of this.props.patternEngine.selectedDesignElements ?? []) {
            const item = this.createPathItem(element, items);
            if (!item) continue;
            items.push(item);
            addedIds.push(item.elementId);
        }
        piece.setBoundarySegments(items);
        piece.executeOrderedUpdate(false);
        this.refresh({
            selectedItemIds: addedIds,
            message: addedIds.length ? undefined : 'Select point or path design elements on the canvas first.'
        });
    };

    private finishBoundarySelection = () => {
        this.props.patternEngine.cancelDesignAreaSelection();
        this.refresh({ selectingBoundary: false, selectedItemIds: [] });
    };

    private cancelBoundarySelection = () => {
        this.props.patternEngine.cancelDesignAreaSelection();
        this.refresh({ selectingBoundary: false, selectedItemIds: [], message: undefined });
    };

    private moveBoundarySegment = (index: number, offset: number) => {
        const piece = this.getSelectedPiece();
        if (!piece) return;
        const destination = index + offset;
        if (destination < 0 || destination >= piece.boundarySegments.length) return;
        const segments = [...piece.boundarySegments];
        [segments[index], segments[destination]] = [segments[destination], segments[index]];
        piece.setBoundarySegments(segments);
        piece.executeOrderedUpdate(false);
        this.refresh();
    };

    private reverseBoundarySegment = (index: number) => {
        const piece = this.getSelectedPiece();
        if (!piece) return;
        const segments = [...piece.boundarySegments];
        segments[index] = reversePatternPieceBoundarySegment(segments[index]);
        piece.setBoundarySegments(segments);
        piece.executeOrderedUpdate(false);
        this.refresh();
    };

    private removeBoundarySegment = (index: number) => {
        const piece = this.getSelectedPiece();
        if (!piece) return;
        const segments = [...piece.boundarySegments];
        segments.splice(index, 1);
        piece.setBoundarySegments(segments);
        piece.executeOrderedUpdate(false);
        this.refresh();
    };

    private beginFeaturePointPick = (styleName: string, pathItems: PatternPiecePathItem[] = []) => {
        this.setState({ featurePicking: { styleName, pathItems }, message: undefined });
        this.props.patternEngine.beginDesignAreaSelection(
            DesignAreaSelectMode.DESIGN_ELEMENTS,
            selection => {
                const selectedId = selection instanceof ReferencePoint2D
                    ? selection.label
                    : 'id' in selection ? selection.id : undefined;
                const element = this.getEligibleFeatureElements().find(candidate =>
                    candidate.id === selectedId || candidate.outputShape === selection
                );
                const item = element ? this.createFeaturePathItem(element, pathItems) : undefined;
                if (!item) {
                    this.refresh({ message: 'Select a point or an unused path, text label, or printed marker. Text and markers must be used alone.' });
                    this.beginFeaturePointPick(styleName, pathItems);
                    return;
                }
                const nextPathItems = [...pathItems, item];
                this.refresh({
                    featurePicking: { styleName, pathItems: nextPathItems },
                    message: undefined
                });
                this.beginFeaturePointPick(styleName, nextPathItems);
            },
            this.getEligibleFeatureElements()
        );
    };

    private finishFeaturePointPick = () => {
        const piece = this.getSelectedPiece();
        const pending = this.state.featurePicking;
        if (!piece || !pending) return;
        const allowLargeGaps = this.props.patternEngine.currentDesignFile?.printedOutputOptions.allowLargePatternPieceGaps ?? true;
        const validation = validatePatternPieceFeaturePath(pending.pathItems, 1, allowLargeGaps);
        if (!validation.valid) {
            this.refresh({ message: validation.errors.join(' ') });
            return;
        }
        piece.features = [...piece.features, {
            id: this.nextFeatureIdFor(piece),
            styleName: pending.styleName,
            pathItems: pending.pathItems
        }];
        piece.executeOrderedUpdate(false);
        this.props.patternEngine.cancelDesignAreaSelection();
        this.refresh({ featurePicking: undefined, message: undefined });
    };

    private nextFeatureIdFor(piece: PatternPieceElement): string {
        let id: string;
        do {
            id = `feature-${this.nextFeatureId++}`;
        } while (piece.features.some(feature => feature.id === id));
        return id;
    }

    private cancelFeaturePointPick = () => {
        this.props.patternEngine.cancelDesignAreaSelection();
        this.refresh({ featurePicking: undefined });
    };

    private removeFeature = (featureId: string) => {
        const piece = this.getSelectedPiece();
        if (!piece) return;
        piece.features = piece.features.filter(feature => feature.id !== featureId);
        piece.executeOrderedUpdate(false);
        this.refresh({ selectedFeatureId: this.state.selectedFeatureId === featureId ? undefined : this.state.selectedFeatureId });
    };

    private toggleFeatureEditor = (featureId: string) => {
        this.refresh({ selectedFeatureId: this.state.selectedFeatureId === featureId ? undefined : featureId });
    };

    private updateFeaturePathItems = (featureId: string, pathItems: PatternPiecePathItem[]) => {
        const piece = this.getSelectedPiece();
        if (!piece) return;
        piece.features = pathItems.length
            ? piece.features.map(feature => feature.id === featureId ? { ...feature, pathItems } : feature)
            : piece.features.filter(feature => feature.id !== featureId);
        piece.executeOrderedUpdate(false);
        this.refresh({ selectedFeatureId: pathItems.length ? featureId : undefined });
    };

    private moveFeaturePathItem = (featureId: string, index: number, offset: number) => {
        const feature = this.getSelectedPiece()?.features.find(item => item.id === featureId);
        if (!feature) return;
        const destination = index + offset;
        if (destination < 0 || destination >= feature.pathItems.length) return;
        const pathItems = [...feature.pathItems];
        [pathItems[index], pathItems[destination]] = [pathItems[destination], pathItems[index]];
        this.updateFeaturePathItems(featureId, pathItems);
    };

    private reverseFeaturePathItem = (featureId: string, index: number) => {
        const feature = this.getSelectedPiece()?.features.find(item => item.id === featureId);
        if (!feature || !feature.pathItems[index] || !isReversiblePathItem(feature.pathItems[index].kind)) return;
        const pathItems = [...feature.pathItems];
        pathItems[index] = reversePatternPieceBoundarySegment(pathItems[index]);
        this.updateFeaturePathItems(featureId, pathItems);
    };

    private removeFeaturePathItem = (featureId: string, index: number) => {
        const feature = this.getSelectedPiece()?.features.find(item => item.id === featureId);
        if (!feature) return;
        const pathItems = [...feature.pathItems];
        pathItems.splice(index, 1);
        this.updateFeaturePathItems(featureId, pathItems);
    };

    private changeFeatureStyle = (featureId: string, styleName: string) => {
        const piece = this.getSelectedPiece();
        if (!piece) return;
        piece.features = piece.features.map(feature => feature.id === featureId ? { ...feature, styleName } : feature);
        piece.executeOrderedUpdate(false);
        this.refresh();
    };

    private downloadSvg = () => {
        const piece = this.getSelectedPiece();
        if (!piece) return;
        try {
            const file = this.props.patternEngine.currentDesignFile;
            const allowLargeGaps = file?.printedOutputOptions.allowLargePatternPieceGaps ?? true;
            const svg = exportPatternPieceSvg(piece, allowLargeGaps, file?.getStyles() ?? [], file?.textElementFontFormat);
            const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.download = `${piece.name.trim().replace(/[^a-z0-9_-]+/gi, '-') || 'pattern-piece'}.svg`;
            anchor.click();
            URL.revokeObjectURL(url);
            this.refresh({ message: undefined });
        } catch (error) {
            this.refresh({ message: error instanceof Error ? error.message : 'Could not export this pattern piece.' });
        }
    };

    render() {
        const pieces = this.getPieces();
        const piece = this.getSelectedPiece();
        const boundaryStyles = this.props.patternEngine.currentDesignFile?.getStyles() ?? [];
        const featureStyles = this.getAvailableFeatureStyles();
        const selectedFeatureStyleName = featureStyles.some(style => style.styleName === this.state.featureStyleName)
            ? this.state.featureStyleName
            : featureStyles[0].styleName;
        const allowLargeGaps = this.props.patternEngine.currentDesignFile?.printedOutputOptions.allowLargePatternPieceGaps ?? true;
        const validation = piece
            ? validatePatternPieceBoundary(piece.boundarySegments, 1, allowLargeGaps, !piece.mirrorCopy)
            : undefined;
        const seamAllowanceResult = piece?.getSeamAllowanceResult();
        const selectedSeamAllowanceStyleName = piece && featureStyles.some(
            style => style.styleName === piece.seamAllowanceStyleName
        ) ? piece.seamAllowanceStyleName : featureStyles[0].styleName;
        const selectedItems = new Set(this.state.selectedItemIds);
        const pending = this.state.featurePicking;
        return (
            <main class="pattern-pieces-page">
                <header class="pattern-pieces-header">
                    <div>
                        <div class="parameters-eyebrow">PRINTABLE PARTS</div>
                        <h1>Pattern Pieces</h1>
                    </div>
                    <label class="pattern-design-opacity-control">
                        <span>Design opacity</span>
                        <input
                            type="range"
                            min="0"
                            max="100"
                            step="1"
                            value={Math.round(this.state.designOpacity * 100)}
                            aria-label="Underlying design opacity"
                            onInput={event => this.setState({
                                designOpacity: Number((event.currentTarget as HTMLInputElement).value) / 100
                            })}
                        />
                        <output>{Math.round(this.state.designOpacity * 100)}%</output>
                    </label>
                    <button type="button" class="pattern-primary-button" onClick={this.createPiece}>New piece</button>
                </header>
                <div class="pattern-piece-navigation-sections">
                    <SidebarSection title="Find Element" initiallyOpen={false}>
                        <div class="element-search-controls">
                            <ElementSearch
                                elements={(this.props.patternEngine.currentDesignFile?.designElements ?? []).filter(
                                    (element): element is DrawnDesignElement =>
                                        element instanceof DrawnDesignElement && !!element.outputShape
                                )}
                                onZoomToElement={elementId => this.props.patternEngine.zoomToDesignElements([elementId])}
                            />
                            <ZoomToFitButton onZoomToFit={() => this.props.patternEngine.zoomToFitAll()} />
                        </div>
                    </SidebarSection>
                    <SidebarSection title="Layers" initiallyOpen={false}>
                        <LayersPanel
                            patternEngine={this.props.patternEngine}
                            onDesignFileSettingsChange={this.props.onDesignFileSettingsChange}
                        />
                    </SidebarSection>
                </div>
                <section class="pattern-piece-list" aria-label="Pattern pieces">
                    {pieces.length ? pieces.map(item => (
                        <div class={`pattern-piece-list-row${item.id === piece?.id ? ' is-active' : ''}`} key={item.id}>
                            <button type="button" class="pattern-piece-select" onClick={() => this.refresh({ selectedPieceId: item.id, selectedFeatureId: undefined, selectedItemIds: [] })}>
                                <span>{item.name || 'Untitled piece'}</span>
                                <small>{item.quantity} {item.quantity === 1 ? 'copy' : 'copies'}</small>
                            </button>
                            <button type="button" class="pattern-piece-delete" aria-label={`Delete ${item.name || 'pattern piece'}`} title="Delete piece" onClick={() => this.deletePiece(item)}>Delete</button>
                        </div>
                    )) : <p class="pattern-piece-empty">No pattern pieces yet.</p>}
                </section>
                {piece && (
                    <div class="pattern-piece-editor">
                        <label class="pattern-piece-field">
                            <span>Piece name</span>
                            <input type="text" value={piece.name} onInput={event => this.updatePieceName((event.currentTarget as HTMLInputElement).value)} />
                        </label>
                        <label class="pattern-piece-field">
                            <span>Print quantity</span>
                            <input type="number" min="1" step="1" value={piece.quantity} onInput={event => this.updateQuantity((event.currentTarget as HTMLInputElement).value)} />
                        </label>
                        <label class="pattern-piece-visibility">
                            <input type="checkbox" checked={piece.visible} onChange={event => this.updatePieceVisibility((event.currentTarget as HTMLInputElement).checked)} />
                            <span>Show piece on canvas</span>
                        </label>
                        <label class="pattern-piece-visibility">
                            <input type="checkbox" checked={piece.includeInPrint} onChange={event => this.updatePiecePrintInclusion((event.currentTarget as HTMLInputElement).checked)} />
                            <span>Include in print layout</span>
                        </label>
                        <label class="pattern-piece-visibility">
                            <input type="checkbox" checked={piece.allowCompactionSlicing} onChange={event => this.updateCompactionSlicing((event.currentTarget as HTMLInputElement).checked)} />
                            <span>Allow compaction slicing</span>
                        </label>
                        <label class="pattern-piece-visibility">
                            <input type="checkbox" checked={piece.mirrorCopy} onChange={event => this.updatePieceMirrorCopy((event.currentTarget as HTMLInputElement).checked)} />
                            <span>Mirror copy across Start/End points</span>
                        </label>
                        {piece.mirrorCopy && (
                            <p class="pattern-piece-prompt">List one half-outline from its start point to its end point. The endpoints define the mirror line; internal lines and details are mirrored too.</p>
                        )}
                        <label class="pattern-piece-field">
                            <span>Workspace X (mm)</span>
                            <input type="number" step="any" value={piece.translationX} onInput={event => this.updatePieceTranslation('x', (event.currentTarget as HTMLInputElement).value)} />
                        </label>
                        <label class="pattern-piece-field">
                            <span>Workspace Y (mm)</span>
                            <input type="number" step="any" value={piece.translationY} onInput={event => this.updatePieceTranslation('y', (event.currentTarget as HTMLInputElement).value)} />
                        </label>
                        <p class="pattern-piece-prompt">Drag a visible piece on the canvas to reposition it.</p>
                        <section class="pattern-piece-section">
                            <div class="pattern-piece-section-heading">
                                <h2>Cut boundary</h2>
                                <div class="pattern-piece-actions">
                                    {this.state.selectingBoundary ? (
                                        <>
                                            <button type="button" onClick={this.finishBoundarySelection}>Done</button>
                                            <button type="button" onClick={this.cancelBoundarySelection}>Stop picking</button>
                                        </>
                                    ) : (
                                        <>
                                            <button type="button" onClick={this.beginBoundarySelection}>Pick points / arcs</button>
                                            <button
                                                type="button"
                                                disabled={!this.props.patternEngine.selectedDesignElements?.length}
                                                onClick={this.addCurrentSelection}
                                            >Add canvas selection</button>
                                        </>
                                    )}
                                    {this.state.selectingBoundary && (
                                        <span class="pattern-piece-prompt">Click point vertices and paths in order.</span>
                                    )}
                                </div>
                            </div>
                            <label class="pattern-piece-field">
                                <span>Boundary line style</span>
                                <select value={piece.boundaryStyleName} aria-label="Boundary line style" onChange={event => this.updateBoundaryStyle((event.currentTarget as HTMLSelectElement).value)}>
                                    <option value="">Default</option>
                                    {piece.boundaryStyleName && !boundaryStyles.some(style => style.styleName === piece.boundaryStyleName) && (
                                        <option value={piece.boundaryStyleName}>{piece.boundaryStyleName} (unavailable)</option>
                                    )}
                                    {boundaryStyles.map(style => <option key={style.styleName} value={style.styleName}>{style.styleName}</option>)}
                                </select>
                            </label>
                            {piece.boundaryStyleName && !boundaryStyles.some(style => style.styleName === piece.boundaryStyleName) && (
                                <div class="pattern-boundary-status has-errors" role="alert">The selected boundary line style is unavailable. Choose another style before exporting.</div>
                            )}
                            {piece.boundarySegments.length ? (
                                <ol class="pattern-boundary-list">
                                    {piece.boundarySegments.map((segment, index) => (
                                        <li key={`${segment.elementId}:${index}`} class={selectedItems.has(segment.elementId) ? 'is-selected' : ''}>
                                            <span class="pattern-boundary-index">{index + 1}</span>
                                            <span class="pattern-boundary-name">{segment.element?.name || segment.elementId}</span>
                                            <span class="pattern-boundary-direction">{segment.kind === 'point' ? 'Point' : `${getPathItemLabel(segment.kind)} ${segment.direction === 'forward' ? '→' : '←'}`}</span>
                                            <div class="pattern-boundary-actions">
                                                <button type="button" aria-label={`Move item ${index + 1} up`} title="Move up" disabled={index === 0} onClick={() => this.moveBoundarySegment(index, -1)}>Up</button>
                                                <button type="button" aria-label={`Move item ${index + 1} down`} title="Move down" disabled={index === piece.boundarySegments.length - 1} onClick={() => this.moveBoundarySegment(index, 1)}>Down</button>
                                                {isReversiblePathItem(segment.kind) && <button type="button" aria-label={`Reverse path ${index + 1}`} title="Reverse path" onClick={() => this.reverseBoundarySegment(index)}>Reverse</button>}
                                                <button type="button" aria-label={`Remove item ${index + 1}`} title="Remove item" onClick={() => this.removeBoundarySegment(index)}>Remove</button>
                                            </div>
                                        </li>
                                    ))}
                                </ol>
                            ) : <p class="pattern-piece-empty">No point or path elements in this boundary.</p>}
                            <div class={`pattern-boundary-status${validation?.valid ? ' is-valid' : ' has-errors'}`}>
                                {validation?.valid
                                    ? piece.mirrorCopy ? 'Valid mirrored boundary' : 'Closed boundary'
                                    : validation?.errors.map(error => <span key={error}>{error}</span>)}
                            </div>
                        </section>
                        <section class="pattern-piece-section" aria-label="Seam allowance">
                            <div class="pattern-piece-section-heading">
                                <h2>Seam allowance</h2>
                            </div>
                            <label class="pattern-piece-visibility">
                                <input
                                    type="checkbox"
                                    checked={piece.seamAllowanceEnabled}
                                    onChange={event => this.updateSeamAllowanceEnabled((event.currentTarget as HTMLInputElement).checked)}
                                />
                                <span>Enable seam allowance</span>
                            </label>
                            {piece.seamAllowanceEnabled && (
                                <>
                                    <label class="pattern-piece-field">
                                        <span>Allowance (mm)</span>
                                        <input
                                            type="number"
                                            min="0"
                                            step="any"
                                            value={piece.seamAllowanceMm}
                                            onInput={event => this.updateSeamAllowanceMeasurement('seamAllowanceMm', (event.currentTarget as HTMLInputElement).value)}
                                        />
                                    </label>
                                    <label class="pattern-piece-field">
                                        <span>Corner radius (mm)</span>
                                        <input
                                            type="number"
                                            min="0"
                                            step="any"
                                            value={piece.seamAllowanceCornerRadiusMm}
                                            onInput={event => this.updateSeamAllowanceMeasurement('seamAllowanceCornerRadiusMm', (event.currentTarget as HTMLInputElement).value)}
                                        />
                                    </label>
                                    <label class="pattern-piece-field">
                                        <span>Line style</span>
                                        <select
                                            value={selectedSeamAllowanceStyleName}
                                            aria-label="Seam allowance line style"
                                            onChange={event => this.updateSeamAllowanceStyle((event.currentTarget as HTMLSelectElement).value)}
                                        >
                                            {featureStyles.map(style => <option key={style.styleName} value={style.styleName}>{style.styleName}</option>)}
                                        </select>
                                    </label>
                                    <p class="pattern-piece-prompt">The source boundary remains the seamline; the outward outline is the cutting line. A zero allowance leaves the boundary unchanged.</p>
                                    {seamAllowanceResult?.error && (
                                        <div class="pattern-boundary-status has-errors" role="alert">{seamAllowanceResult.error}</div>
                                    )}
                                </>
                            )}
                        </section>
                        <section class="pattern-piece-section">
                            <div class="pattern-piece-section-heading">
                                <button type="button" class="pattern-piece-section-title" aria-expanded={!!this.state.selectedFeatureId} onClick={() => this.refresh({ selectedFeatureId: undefined })}>Internal lines</button>
                                {pending ? (
                                    <div class="pattern-piece-feature-controls">
                                        <span class="pattern-piece-prompt">{pending.pathItems.length} item{pending.pathItems.length === 1 ? '' : 's'}</span>
                                        <button type="button" onClick={this.finishFeaturePointPick}>Done</button>
                                        <button type="button" onClick={this.cancelFeaturePointPick}>Stop picking</button>
                                    </div>
                                ) : (
                                    <div class="pattern-piece-feature-controls">
                                        <select value={selectedFeatureStyleName} aria-label="Internal line style" onChange={event => this.setState({ featureStyleName: (event.currentTarget as HTMLSelectElement).value })}>
                                            {featureStyles.map(style => <option key={style.styleName} value={style.styleName}>{style.styleName}</option>)}
                                        </select>
                                        <button type="button" onClick={() => this.beginFeaturePointPick(selectedFeatureStyleName)}>Pick feature elements</button>
                                    </div>
                                )}
                            </div>
                            {pending && <p class="pattern-piece-prompt">Click points and paths in order, or choose one text label or marker, then choose Done.</p>}
                            {piece.features.length ? (
                                <ul class="pattern-feature-list">
                                    {piece.features.map(feature => (
                                        <li
                                            key={feature.id}
                                            class={this.state.selectedFeatureId === feature.id ? 'is-selected' : ''}
                                            data-pattern-piece-id={piece.id}
                                            data-pattern-piece-feature-id={feature.id}
                                        >
                                            <button type="button" class="pattern-feature-select" aria-expanded={this.state.selectedFeatureId === feature.id} onClick={() => this.toggleFeatureEditor(feature.id)}>
                                                <span>Internal line · {feature.styleName ?? 'Legacy style'} · {feature.pathItems.length} items</span>
                                            </button>
                                            <button type="button" aria-label="Remove internal line" onClick={() => this.removeFeature(feature.id)}>Remove</button>
                                            {this.state.selectedFeatureId === feature.id && (
                                                <div class="pattern-feature-editor">
                                                    <label class="pattern-piece-field">
                                                        <span>Line style</span>
                                                        <select value={feature.styleName ?? ''} onChange={event => this.changeFeatureStyle(feature.id, (event.currentTarget as HTMLSelectElement).value)}>
                                                            {featureStyles.map(style => <option key={style.styleName} value={style.styleName}>{style.styleName}</option>)}
                                                        </select>
                                                    </label>
                                                    {feature.pathItems.length ? (
                                                        <ol class="pattern-feature-path-list">
                                                            {feature.pathItems.map((item, index) => (
                                                                <li key={`${item.elementId}:${index}`}>
                                                                    <span class="pattern-boundary-index">{index + 1}</span>
                                                                    <span class="pattern-boundary-name">{item.element?.name || item.elementId}</span>
                                                                    <span class="pattern-boundary-direction">{item.kind === 'point' ? 'Point' : isReversiblePathItem(item.kind) ? `${getPathItemLabel(item.kind)} ${item.direction === 'forward' ? '→' : '←'}` : item.kind}</span>
                                                                    <div class="pattern-boundary-actions">
                                                                        <button type="button" aria-label={`Move internal line item ${index + 1} up`} disabled={index === 0} onClick={() => this.moveFeaturePathItem(feature.id, index, -1)}>Up</button>
                                                                        <button type="button" aria-label={`Move internal line item ${index + 1} down`} disabled={index === feature.pathItems.length - 1} onClick={() => this.moveFeaturePathItem(feature.id, index, 1)}>Down</button>
                                                                        {isReversiblePathItem(item.kind) && <button type="button" aria-label={`Reverse internal line path ${index + 1}`} onClick={() => this.reverseFeaturePathItem(feature.id, index)}>Reverse</button>}
                                                                        <button type="button" aria-label={`Remove internal line item ${index + 1}`} onClick={() => this.removeFeaturePathItem(feature.id, index)}>Remove</button>
                                                                    </div>
                                                                </li>
                                                            ))}
                                                        </ol>
                                                    ) : <p class="pattern-piece-empty">No items in this line.</p>}
                                                </div>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            ) : <p class="pattern-piece-empty">No piece-specific lines.</p>}
                        </section>
                        {this.state.message && <p class="pattern-piece-message" role="status">{this.state.message}</p>}
                        <button type="button" class="pattern-export-button" disabled={!validation?.valid || !!seamAllowanceResult?.error} onClick={this.downloadSvg}>Download full-size SVG</button>
                    </div>
                )}
            </main>
        );
    }
}
