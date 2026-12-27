import {
    DesignLayer,
    DesignParameterElement,
    DesignServicesContainer,
    DesignStyle,
    DrawnDesignElement,
    DrawingTool,
    DrawingToolParameter,
    DummyFallbackDrawingTool,
    FontFaceProperties,
    IdGenerator,
    IdPrefixGenerator,
    LineStyleDescriptor,
    PrintedOutputOptions,
    ToolInputParameterType,
    TransformOperationElement,
} from "./model";
import { Point2D } from "./geometry";
import { Arc2D, Circle2D, isBezierPathShape, isPrintedMarkerPointShape, Line2D, Polyline2D, ReferencePoint2D, Shape2D, ShapeGroup2D, Text2D } from "./shapes";
import { ValueExpression } from "./value-expression";
import type { DesignElement, DesignElementJSON } from "./design-element";
import { normalizePatternPieceItemKind, PatternPieceElement } from "./pattern-piece-model";
import type { PatternPiecePathItem } from "./pattern-piece-model";
import { restoreDesignValue, restoreOutputShape, serializeDesignValue, serializeOutputShape } from "./model-serialization";
import { assertValidDesignFileData } from "./design-file-validation";
import { getReservedExpressionNameError } from "./expression-reserved-names";

export const DEFAULT_AUTO_SAVE_INTERVAL_MINUTES = 10;
export const MIN_AUTO_SAVE_INTERVAL_MINUTES = 5;
export const DEFAULT_ELEMENT_LABEL_SIZE_MM = 1.5;
export const DEFAULT_REFERENCE_POINT_MARKER_SIZE_RATIO = 2;
export const DEFAULT_REFERENCE_POINT_MARKER_STROKE_WIDTH = 0.4;
export const DEFAULT_REFERENCE_POINT_LEADER_LINE_WIDTH = 0.4;

function parseDesignFileJSON(json: string): unknown {
    try {
        return JSON.parse(json);
    } catch {
        throw new Error('Invalid design file. The file is not valid JSON.');
    }
}

export class DesignBoard {
    id!: string;
    boardName!: string;
    idPrefix!: string;
    idGenerator: IdGenerator;

    constructor(init?: Partial<DesignBoard>) {
        Object.assign(this, init);
        this.id = init?.id ?? DesignBoard.createId();
        this.idGenerator = new IdGenerator(this.idPrefix);
    }

    private static createId(): string {
        const randomValues = new Uint8Array(16);
        if (globalThis.crypto?.getRandomValues) {
            globalThis.crypto.getRandomValues(randomValues);
        } else {
            randomValues.forEach((_value, index) => {
                randomValues[index] = Math.floor(Math.random() * 256);
            });
        }
        const suffix = Array.from(randomValues, value => value.toString(16).padStart(2, '0')).join('');
        return `board-${suffix}`;
    }

    public getNextElementId(): string {
        return this.idGenerator.generateId();
    }

    public setIdPrefix(idPrefix: string, designElements: DesignElement[] = []): void {
        this.idPrefix = idPrefix;
        this.idGenerator.setIdPrefix(idPrefix);
        this.idGenerator.calculateNextIdFromElements(designElements);
    }

    public toJSONForSave(): { id: string; boardName: string; idPrefix: string } {
        return { id: this.id, boardName: this.boardName, idPrefix: this.idPrefix };
    }

    public static fromJSONForLoad(data: { id?: string; boardName: string; idPrefix: string }): DesignBoard {
        return new DesignBoard({ id: data.id, boardName: data.boardName, idPrefix: data.idPrefix });
    }
}

/**
 *  The design file representation in the application.
 *  This is the outer object for the user's design
 *  It may contain multiple design elements, layers, and metadata related to the user's project configuration.
 */
export class DesignFile {
    designName!: string;
    layers!: DesignLayer[];
    styles!: DesignStyle[];
    designBoards!: DesignBoard[];
    designElements!: DesignElement[];
    designServices!: DesignServicesContainer;
    missingDrawingToolIds: string[] = [];
    elementLabelFontFormat: FontFaceProperties = new FontFaceProperties({ sizeMm: DEFAULT_ELEMENT_LABEL_SIZE_MM });
    textElementFontFormat: FontFaceProperties = new FontFaceProperties({ sizeMm: 5 });
    referencePointMarkerSizeRatio = DEFAULT_REFERENCE_POINT_MARKER_SIZE_RATIO;
    referencePointMarkerStrokeWidth = DEFAULT_REFERENCE_POINT_MARKER_STROKE_WIDTH;
    referencePointLeaderLineWidth = DEFAULT_REFERENCE_POINT_LEADER_LINE_WIDTH;
    autoSaveIntervalMinutes = DEFAULT_AUTO_SAVE_INTERVAL_MINUTES;
    lengthExpressionOutputsEnabled = true;
    printedOutputOptions: PrintedOutputOptions = new PrintedOutputOptions();
    designDescription = '';
    assemblyInstructions: string[] = [];
    assemblyNotes = '';
    includeDesignParametersInAssemblyPdf = false;
    boardPrefixGenerator: IdPrefixGenerator;
    private nextDesignParameterIndex = 1;

    constructor(init?: Partial<DesignFile>, initializeDefaultBoard = true) {
        //Initialize with any provided values from the init object
        Object.assign(this, init);
        //setup the id generator
        this.boardPrefixGenerator = new IdPrefixGenerator();

        //if not provided then initialise these as empty arrays or new instances
        // TODO fix this so it checks if the arrays are already initialized before assigning new instances - this current approach is naive and may overwrite existing data
        this.designServices = this.designServices ?? new DesignServicesContainer();
        this.lengthExpressionOutputsEnabled = this.lengthExpressionOutputsEnabled !== false;
        this.designServices.lengthExpressionOutputsEnabled = this.lengthExpressionOutputsEnabled;
        this.layers = this.layers ?? new Array<DesignLayer>();
        this.styles = this.styles ?? new Array<DesignStyle>();
        this.designBoards = this.designBoards ?? new Array<DesignBoard>();
        this.designElements = this.designElements ?? new Array<DesignElement>();
        this.assemblyInstructions = Array.isArray(this.assemblyInstructions)
            ? this.assemblyInstructions.filter((instruction): instruction is string => typeof instruction === 'string')
            : [];
        this.assemblyNotes = typeof this.assemblyNotes === 'string' ? this.assemblyNotes : '';
        this.designDescription = typeof this.designDescription === 'string' ? this.designDescription : '';
        this.includeDesignParametersInAssemblyPdf = this.includeDesignParametersInAssemblyPdf === true;
        const parameters = this.designElements.filter(element => element instanceof DesignParameterElement);
        const otherElements = this.designElements.filter(element => !(element instanceof DesignParameterElement));
        this.designElements.splice(0, this.designElements.length, ...parameters, ...otherElements);
        this.elementLabelFontFormat = new FontFaceProperties({
            type: this.elementLabelFontFormat?.type ?? 'sans-serif',
            sizeMm: this.elementLabelFontFormat?.sizeMm ?? DEFAULT_ELEMENT_LABEL_SIZE_MM,
            color: this.elementLabelFontFormat?.color ?? '#172321'
        });
        this.textElementFontFormat = new FontFaceProperties({
            type: this.textElementFontFormat?.type ?? 'sans-serif',
            sizeMm: this.textElementFontFormat?.sizeMm ?? 5,
            color: this.textElementFontFormat?.color ?? '#172321'
        });
        if (!Number.isFinite(this.referencePointMarkerSizeRatio) || this.referencePointMarkerSizeRatio <= 0) {
            this.referencePointMarkerSizeRatio = DEFAULT_REFERENCE_POINT_MARKER_SIZE_RATIO;
        }
        if (!Number.isFinite(this.referencePointMarkerStrokeWidth) || this.referencePointMarkerStrokeWidth <= 0) {
            this.referencePointMarkerStrokeWidth = DEFAULT_REFERENCE_POINT_MARKER_STROKE_WIDTH;
        }
        if (!Number.isFinite(this.referencePointLeaderLineWidth) || this.referencePointLeaderLineWidth <= 0) {
            this.referencePointLeaderLineWidth = DEFAULT_REFERENCE_POINT_LEADER_LINE_WIDTH;
        }
        if (!Number.isFinite(this.autoSaveIntervalMinutes) || this.autoSaveIntervalMinutes < 0 ||
            (this.autoSaveIntervalMinutes > 0 && this.autoSaveIntervalMinutes < MIN_AUTO_SAVE_INTERVAL_MINUTES)) {
            this.autoSaveIntervalMinutes = 0;
        }
        this.printedOutputOptions = new PrintedOutputOptions(this.printedOutputOptions);
        this.designServices.designElements = this.designElements;
        this.designServices.scopeResolver.designElements = this.designElements;
        const parameterIndexes = this.designElements
            .map(element => /^(\d+)$/.exec(element.id)?.[1])
            .filter((index): index is string => index !== undefined)
            .map(Number);
        if (parameterIndexes.length) this.nextDesignParameterIndex = Math.max(...parameterIndexes) + 1;
        //Design Parameters are just DesignElements that don't have a board 

        //Do not reset design services here - this is done by the PatternEngine when creating a new design file - otherwise we lose the tool library and other important state
    

        //Reset the boardPrefixGenerator based on the current design boards
        this.boardPrefixGenerator.calculateNextPrefix(this.designBoards.map(board => board.idPrefix));

        // Initialize the design content, ensuring at least one design board exists
        if (initializeDefaultBoard) this.initializeDesignContent();
    }

    private initializeDesignContent(): void {
        // Add atleast 1 board
        if (this.designBoards.length < 1) {
            this.newDesignBoard("Board 1");
        }
    }

    public getLayers(): DesignLayer[] {
        return this.layers;
    }

    public updateLayers(layers: DesignLayer[]): void {
        this.layers = layers;
    }

    public setLengthExpressionOutputsEnabled(enabled: boolean): void {
        this.lengthExpressionOutputsEnabled = enabled;
        this.designServices.lengthExpressionOutputsEnabled = enabled;
    }

    public addLayer(layer: DesignLayer): void {
        this.layers.push(layer);
    }

    public deleteLayer(layerName: string): void {
        //TODO Consider handling cases where the layer is in use by design elements before deletion
        this.layers = this.layers.filter(layer => layer.layerName !== layerName);
    }

    public getStyles(): DesignStyle[] {
        return this.styles;
    }

    public updateStyles(styles: DesignStyle[]): void {
        this.styles = styles;
    }
    
    public addStyle(style: DesignStyle): void {
        this.styles.push(style);
    }

    public deleteStyle(styleName: string): void {
        //TODO Consider handling cases where the style is in use by design elements before deletion
        this.styles = this.styles.filter(style => style.styleName !== styleName);
    }
    
    public getDesignBoards(): DesignBoard[] {
        return this.designBoards;
    }
    
    public addDesignBoard(designBoard: DesignBoard): void {
        this.designBoards.push(designBoard);
        this.boardPrefixGenerator.calculateNextPrefix(this.designBoards.map(board => board.idPrefix));
    }

    public setDesignBoardIdPrefix(board: DesignBoard, idPrefix: string): void {
        if (!/^[A-Z]$/.test(idPrefix)) throw new Error('A board ID prefix must be a capital letter from A to Z.');
        if (!this.designBoards.includes(board)) throw new Error('The board does not belong to this design.');
        if (this.designBoards.some(otherBoard => otherBoard !== board && otherBoard.idPrefix === idPrefix)) {
            throw new Error(`The board ID prefix "${idPrefix}" is already in use.`);
        }

        const boardElements = this.designElements.filter(element => element.designBoard === board);
        board.setIdPrefix(idPrefix, boardElements);
        this.boardPrefixGenerator.calculateNextPrefix(this.designBoards.map(item => item.idPrefix));
    }

    public deleteDesignBoard(designBoardName: string): void {
        this.designBoards = this.designBoards.filter(board => board.boardName !== designBoardName);
        //Update the boardPrefixGenerator after deletion
        this.boardPrefixGenerator.calculateNextPrefix(this.designBoards.map(board => board.idPrefix));
    }


    public newDesignBoard(name: string): DesignBoard {
        let prefix = this.boardPrefixGenerator.generatePrefix();
        const newBoard = new DesignBoard({ boardName: name, idPrefix: prefix });
        this.addDesignBoard(newBoard);
        let tpaTool = this.designServices.toolLibrary.find(tool => tool.id === 'TPA');
        if (tpaTool) {
            this.addNewDrawnDesignElement(tpaTool, newBoard);
        } else {
            throw new Error("TPA tool not found in the tool library.");
        }
        return newBoard;
    }

    public getDesignParameters(): DesignParameterElement[] {
        // NB need to hint to TypeScript that the filtered elements are of type DesignParameterElement
        return this.designElements.filter(element => !element.designBoard && element instanceof DesignParameterElement) as DesignParameterElement[];
    }

    public getNextDesignParameterId(): string {
        let id: string;
        do {
            id = String(this.nextDesignParameterIndex++);
        } while (this.designElements.some(element => element.id === id));
        return id;
    }

    public addDesignParameterElement(id: string, name: string, description = '', expression = ''): DesignParameterElement {
        if (this.designElements.some(element => element.id === id)) {
            throw new Error(`A design element with ID "${id}" already exists.`);
        }
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
            throw new Error("Use a name beginning with a letter or underscore, followed by letters, numbers, or underscores.");
        }
        const reservedNameError = getReservedExpressionNameError(name);
        if (reservedNameError) throw new Error(reservedNameError);
        if (this.getDesignParameters().some(parameter => parameter.name === name)) {
            throw new Error(`A design parameter named "${name}" already exists.`);
        }

        const parameter = new DesignParameterElement({
            id,
            name,
            description,
            designServices: this.designServices,
            valueExpression: new ValueExpression(expression, { designServices: this.designServices })
        });
        this.addDesignElement(parameter);
        return parameter;
    }

    public addNewDrawnDesignElement(withDrawingTool: DrawingTool, onBoard: DesignBoard): DesignElement { 
        // TODO consider if this needs to be done in the design file instead
        const designElement = withDrawingTool.createNewDesignElement(onBoard);
        this.addDesignElement(designElement);
        return designElement;
    }

    public addTransformOperationElement(
        operationToolId: string,
        sourceElements: DrawnDesignElement[],
        parameters: Record<string, number | boolean | string | ValueExpression>,
        onBoard: DesignBoard,
        referenceElements: DrawnDesignElement[] = [],
        referenceElementParameterIds: string[] = []
    ): TransformOperationElement {
        const operation = new TransformOperationElement({
            id: onBoard.getNextElementId(),
            name: operationToolId,
            description: "Associative transform operation",
            designBoard: onBoard,
            designServices: this.designServices,
            operationToolId,
            sourceElements,
            referenceElements,
            referenceElementParameterIds,
            parameters
        });
        this.addDesignElement(operation);
        operation.executeOrderedUpdate(false);
        return operation;
    }

    public addPatternPieceElement(name: string, onBoard: DesignBoard): PatternPieceElement {
        const patternPiece = new PatternPieceElement({
            id: onBoard.getNextElementId(),
            name,
            description: 'Printable pattern piece',
            designBoard: onBoard,
            designServices: this.designServices
        });
        this.addDesignElement(patternPiece);
        return patternPiece;
    }

    public toJSONDataForSave(): Record<string, any> {
        const usedToolIds = new Set<string>();
        for (const element of this.designElements) {
            if (element instanceof DrawnDesignElement) {
                usedToolIds.add(element.drawingToolId);
            } else if (element instanceof TransformOperationElement) {
                usedToolIds.add(element.operationToolId);
            }
        }

        const toolVersions: Record<string, number> = {};
        for (const toolId of usedToolIds) {
            const tool = this.designServices.toolLibrary.find(candidate => candidate.id === toolId);
            if (tool && !tool.isMissingTool) {
                toolVersions[toolId] = tool.version;
            }
        }

        return {
            formatVersion: 2,
            toolVersions,
            designName: this.designName,
            layers: this.layers.map(layer => ({ layerName: layer.layerName, visible: layer.visible })),
            styles: this.styles.map(style => ({
                styleName: style.styleName,
                styleDescriptor: serializeDesignValue(style.styleDescriptor, 0)
            })),
            elementLabelFontFormat: { ...this.elementLabelFontFormat },
            textElementFontFormat: { ...this.textElementFontFormat },
            referencePointMarkerSizeRatio: this.referencePointMarkerSizeRatio,
            referencePointMarkerStrokeWidth: this.referencePointMarkerStrokeWidth,
            referencePointLeaderLineWidth: this.referencePointLeaderLineWidth,
            autoSaveIntervalMinutes: this.autoSaveIntervalMinutes,
            lengthExpressionOutputsEnabled: this.lengthExpressionOutputsEnabled,
            printedOutputOptions: {
                ...this.printedOutputOptions,
                margins: { ...this.printedOutputOptions.margins }
            },
            designDescription: this.designDescription,
            assemblyInstructions: [...this.assemblyInstructions],
            assemblyNotes: this.assemblyNotes,
            includeDesignParametersInAssemblyPdf: this.includeDesignParametersInAssemblyPdf,
            designBoards: this.designBoards.map(board => board.toJSONForSave()),
            designElements: this.designElements.map((element, index) => {
                element.updateOrderIndex = index;
                return element.toJSONForSave(index);
            })
        };
    }

    public toJSONForSave(): string {
        return JSON.stringify(this.toJSONDataForSave());
    }

    public static fromJSONForLoad(
        json: string | Record<string, any>,
        designServices: DesignServicesContainer
    ): DesignFile {
        const data: any = typeof json === 'string' ? parseDesignFileJSON(json) : json;
        assertValidDesignFileData(data);
        const designBoards: DesignBoard[] = (data.designBoards ?? []).map((board: any) => DesignBoard.fromJSONForLoad(board));
        const boardsById = new Map<string, DesignBoard>(designBoards.map(board => [board.id, board]));
        const legacyBoardsByPrefix = new Map<string, DesignBoard>(
            data.formatVersion === undefined || data.formatVersion < 2
                ? designBoards.map(board => [board.idPrefix, board])
                : []
        );
        const getDesignBoard = (boardId?: string | null): DesignBoard | null => boardId
            ? boardsById.get(boardId) ?? legacyBoardsByPrefix.get(boardId) ?? null
            : null;
        const layers: DesignLayer[] = (data.layers ?? []).map((layer: any) => new DesignLayer(layer));
        const styles: DesignStyle[] = (data.styles ?? []).map((style: any) => new DesignStyle({
            styleName: style.styleName,
            styleDescriptor: new LineStyleDescriptor(style.styleDescriptor)
        }));
        const stylesByName = new Map<string, DesignStyle>(styles.map(style => [style.styleName, style]));
        const layersByName = new Map<string, DesignLayer>(layers.map(layer => [layer.layerName, layer]));
        const orderedRecords: { element: any; originalOrder: number }[] = (data.designElements ?? [])
            .map((element: any, originalOrder: number) => ({ element, originalOrder }))
            .sort((left: any, right: any) =>
                (left.element.orderInDesign ?? left.originalOrder) - (right.element.orderInDesign ?? right.originalOrder)
            );
        const missingDrawingToolIds = new Set<string>();

        const elements: DesignElement[] = orderedRecords.map(({ element, originalOrder }) => {
            const orderInDesign = element.orderInDesign ?? originalOrder;
            if (element.type === 'design-parameter-element') {
                const expressionData = element.valueExpression;
                const valueExpression = expressionData?.type === 'value-expression'
                    ? ValueExpression.fromJSONForLoad(expressionData, { designServices })
                    : new ValueExpression(String(expressionData ?? ''), { designServices, orderInDesign });
                return new DesignParameterElement({
                    id: element.id,
                    name: element.name,
                    description: element.description,
                    updateOrderIndex: orderInDesign,
                    designServices,
                    valueExpression
                });
            }
            if (element.type === 'transform-operation-element') {
                if (!designServices.toolLibrary.some(tool => tool.id === element.operationToolId && !tool.isMissingTool)) {
                    missingDrawingToolIds.add(element.operationToolId);
                }
                return new TransformOperationElement({
                    id: element.id,
                    name: element.name,
                    description: element.description,
                    updateOrderIndex: orderInDesign,
                    designBoard: getDesignBoard(element.boardId),
                    designServices,
                    operationToolId: element.operationToolId,
                    sourceElementIds: element.sourceElementIds ?? [],
                    referenceElementIds: element.referenceElementIds ?? [],
                    referenceElementParameterIds: element.referenceElementParameterIds ?? [],
                    parameters: element.parameters ?? {}
                });
            }
            if (element.type === 'pattern-piece-element') {
                return new PatternPieceElement({
                    id: element.id,
                    name: element.name,
                    description: element.description,
                    updateOrderIndex: orderInDesign,
                    designBoard: getDesignBoard(element.boardId),
                    designServices,
                    boundarySegments: (element.boundarySegments ?? []).map((segment: any) => ({
                        elementId: segment.elementId,
                        kind: segment.kind,
                        direction: segment.direction
                    })),
                    boundaryStyleName: element.boundaryStyleName ?? '',
                    quantity: element.quantity ?? 1,
                    visible: element.visible ?? true,
                    includeInPrint: element.includeInPrint ?? true,
                    allowCompactionSlicing: element.allowCompactionSlicing ?? false,
                    translationX: element.translationX ?? 0,
                    translationY: element.translationY ?? 0,
                    seamAllowanceEnabled: element.seamAllowanceEnabled ?? false,
                    seamAllowanceMm: element.seamAllowanceMm ?? 0,
                    seamAllowanceCornerRadiusMm: element.seamAllowanceCornerRadiusMm ?? 0,
                    seamAllowanceStyleName: element.seamAllowanceStyleName ?? 'Black',
                    mirrorCopy: element.mirrorCopy ?? false,
                    features: (element.features ?? []).map((feature: any) => ({
                        id: feature.id,
                        role: feature.role,
                        styleName: feature.styleName,
                        pathItems: (feature.pathItems ?? []).map((item: any) => ({
                            elementId: item.elementId,
                            kind: item.kind,
                            direction: item.direction
                        }))
                    }))
                });
            }
            if (element.type !== 'drawn-design-element') {
                throw new Error(`Unknown design element type "${element.type}".`);
            }

            let drawingTool = designServices.toolLibrary.find(tool =>
                tool.id === element.drawingToolId && !tool.isMissingTool
            );
            if (!drawingTool) {
                missingDrawingToolIds.add(element.drawingToolId);
                drawingTool = designServices.toolLibrary.find(tool =>
                    tool.id === element.drawingToolId && tool.isMissingTool
                );
                const parameters = (element.inputParameters ?? []).map((input: any) => new DrawingToolParameter({
                    id: input.id,
                    name: input.name ?? input.id,
                    inputType: input.inputType ?? ToolInputParameterType.STRING,
                    required: false
                }));
                if (!drawingTool) {
                    drawingTool = new DummyFallbackDrawingTool(element.drawingToolId, parameters, designServices);
                    designServices.toolLibrary.push(drawingTool);
                } else {
                    drawingTool.toolParameters = parameters;
                }
            }
            const savedReferencePoint = Number.isFinite(element.referencePoint?.x) && Number.isFinite(element.referencePoint?.y)
                ? new Point2D(element.referencePoint.x, element.referencePoint.y)
                : undefined;
            const outputShape = restoreOutputShape(element.outputShape);
            return new DrawnDesignElement({
                id: element.id,
                name: element.name,
                description: element.description,
                updateOrderIndex: orderInDesign,
                designBoard: getDesignBoard(element.boardId),
                designServices,
                drawingToolId: element.drawingToolId,
                drawingTool,
                referencePoint: savedReferencePoint,
                outputShape,
                outputShapeType: element.outputShape?.type,
                designStyle: element.designStyleName ? stylesByName.get(element.designStyleName) : undefined,
                designLayers: element.designLayerNames
                    ?.map((name: string) => layersByName.get(name))
                    .filter((layer: DesignLayer | undefined): layer is DesignLayer => !!layer),
                referencePointLabelOffset: new Point2D(
                    Number.isFinite(element.referencePointLabelOffset?.x) ? element.referencePointLabelOffset.x : 0,
                    Number.isFinite(element.referencePointLabelOffset?.y) ? element.referencePointLabelOffset.y : 0
                ),
                localStyle: new LineStyleDescriptor(element.localStyle),
                inputParameters: []
            });
        });

        // Missing appearance settings in older files retain their original defaults.
        const legacyPositive = (value: number | undefined, fallback: number) =>
            typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
        const designFile = new DesignFile({
            designName: data.designName,
            layers,
            styles,
            elementLabelFontFormat: new FontFaceProperties({
                type: data.elementLabelFontFormat?.type ?? 'sans-serif',
                sizeMm: data.elementLabelFontFormat?.sizeMm ?? 3,
                color: data.elementLabelFontFormat?.color ?? '#172321'
            }),
            textElementFontFormat: data.textElementFontFormat,
            referencePointMarkerSizeRatio: legacyPositive(data.referencePointMarkerSizeRatio, 1.5),
            referencePointMarkerStrokeWidth: legacyPositive(data.referencePointMarkerStrokeWidth, 1),
            referencePointLeaderLineWidth: legacyPositive(data.referencePointLeaderLineWidth, 0.6),
            autoSaveIntervalMinutes: data.autoSaveIntervalMinutes ?? DEFAULT_AUTO_SAVE_INTERVAL_MINUTES,
            lengthExpressionOutputsEnabled: data.lengthExpressionOutputsEnabled !== false,
            printedOutputOptions: data.printedOutputOptions,
            designDescription: data.designDescription,
            assemblyInstructions: data.assemblyInstructions,
            assemblyNotes: data.assemblyNotes,
            includeDesignParametersInAssemblyPdf: data.includeDesignParametersInAssemblyPdf,
            designBoards,
            designElements: elements,
            designServices,
            missingDrawingToolIds: [...missingDrawingToolIds]
        }, false);
        const elementsById = new Map<string, DesignElement>(elements.map(element => [element.id, element]));
        const unavailableTransformIds = new Set(elements
            .filter((element): element is TransformOperationElement =>
                element instanceof TransformOperationElement && !designServices.toolLibrary.some(tool =>
                    tool.id === element.operationToolId && !tool.isMissingTool
                )
            ).map(element => element.id));
        const unavailableElementIds = new Set(elements
            .filter((element): element is DrawnDesignElement =>
                element instanceof DrawnDesignElement && !!element.drawingTool?.isMissingTool
            ).map(element => element.id));
        for (const id of unavailableTransformIds) unavailableElementIds.add(id);

        // Pieces only consume geometry, so restore them last; otherwise a piece ordered before a
        // marker it references sees an unexecuted source shape and fails validation.
        const restoreRecords = [
            ...orderedRecords.filter(({ element }) => element.type !== 'pattern-piece-element'),
            ...orderedRecords.filter(({ element }) => element.type === 'pattern-piece-element')
        ];
        restoreRecords.forEach(({ element }: { element: any; originalOrder: number }) => {
            const restoredElement = elementsById.get(element.id);
            if (restoredElement instanceof PatternPieceElement) {
                const restorePathItems = (items: PatternPiecePathItem[]) => items.map(item => {
                    const sourceElement = elementsById.get(item.elementId);
                    if (!(sourceElement instanceof DrawnDesignElement)) {
                        throw new Error(`Missing pattern piece geometry element "${item.elementId}".`);
                    }
                    const kind = sourceElement.outputShape instanceof ReferencePoint2D ? 'point'
                        : sourceElement.outputShape instanceof Arc2D ? 'arc'
                            : isBezierPathShape(sourceElement.outputShape) ? 'bezier'
                                : sourceElement.outputShape instanceof Text2D ? 'text'
                                    : isPrintedMarkerPointShape(sourceElement.outputShape) ? 'marker'
                                        : sourceElement.outputShape instanceof Polyline2D ? 'polyline'
                                            : undefined;
                    const savedKind = normalizePatternPieceItemKind(item.kind);
                    if ((!kind || kind !== savedKind) && !unavailableElementIds.has(sourceElement.id)) {
                        throw new Error(`Unsupported pattern piece geometry element "${item.elementId}".`);
                    }
                    return { ...item, kind: savedKind, element: sourceElement };
                });
                restoredElement.boundarySegments = restorePathItems(restoredElement.boundarySegments);
                restoredElement.features = restoredElement.features.map(feature => ({
                    ...feature,
                    pathItems: restorePathItems(feature.pathItems)
                }));
                restoredElement.executeOrderedUpdate(false);
            } else if (restoredElement instanceof TransformOperationElement) {
                const sourceElements = restoredElement.sourceElementIds.map(sourceId => {
                    const source = elementsById.get(sourceId);
                    if (!(source instanceof DrawnDesignElement)) {
                        throw new Error(`Missing transform source design element "${sourceId}".`);
                    }
                    return source;
                });
                restoredElement.setSourceElements(sourceElements);
                const referenceElements = restoredElement.referenceElementIds.map(referenceId => {
                    const reference = elementsById.get(referenceId);
                    if (!(reference instanceof DrawnDesignElement) ||
                        (!reference.hasReferencePoint() && !unavailableElementIds.has(reference.id))) {
                        throw new Error(`Missing transform reference element "${referenceId}".`);
                    }
                    return reference;
                });
                restoredElement.setReferenceElements(referenceElements, restoredElement.referenceElementParameterIds);
                const parameters = element.parameters ?? {};
                const tool = designServices.toolLibrary.find(candidate =>
                    candidate.id === restoredElement.operationToolId && !candidate.isMissingTool
                );
                restoredElement.parameters = tool
                    ? tool.deserializeTransformParameters(structuredClone(parameters), elementsById, designServices)
                    : restoreDesignValue(parameters, elementsById, designServices);
                if (!tool) restoredElement.preserveUnavailableToolParameters(parameters);
            } else if (restoredElement instanceof DrawnDesignElement) {
                const inputs = element.inputParameters ?? [];
                const tool = restoredElement.drawingTool;
                restoredElement.inputParameters = tool
                    ? tool.deserializeInputParameters(structuredClone(inputs), elementsById, designServices)
                    : DrawingTool.deserializeInputParameters(inputs, elementsById, designServices);
            }
            if (restoredElement instanceof DrawnDesignElement) {
                restoredElement.updateInputParameters();
                const unavailableDependencies = designServices.designElementGraph
                    .getDependencies(restoredElement.id)
                    .filter(dependency => unavailableElementIds.has(dependency.id));
                const canRebuildLegacyOutput = !restoredElement.outputShape &&
                    unavailableDependencies.length > 0 &&
                    unavailableDependencies.every(dependency => unavailableTransformIds.has(dependency.id));
                if (unavailableDependencies.length && !restoredElement.drawingTool?.isMissingTool && !canRebuildLegacyOutput) {
                    unavailableElementIds.add(restoredElement.id);
                    return;
                }
                restoredElement.executeOrderedUpdate(false);
                if (unavailableDependencies.length) unavailableElementIds.add(restoredElement.id);
                if (restoredElement.drawingTool?.isMissingTool) {
                    restoredElement.preserveUnavailableToolInputs(element.inputParameters ?? []);
                    unavailableElementIds.add(restoredElement.id);
                }
                return;
            }
            restoredElement?.executeOrderedUpdate(false);
            if (restoredElement instanceof PatternPieceElement) {
                const sourceIds = [
                    ...restoredElement.boundarySegments,
                    ...restoredElement.features.flatMap(feature => feature.pathItems ?? [])
                ].map(item => item.elementId);
                if (sourceIds.some(sourceId => unavailableElementIds.has(sourceId))) {
                    unavailableElementIds.add(restoredElement.id);
                }
            } else if (restoredElement instanceof TransformOperationElement) {
                if ([...restoredElement.sourceElementIds, ...restoredElement.referenceElementIds]
                    .some(sourceId => unavailableElementIds.has(sourceId))) {
                    unavailableElementIds.add(restoredElement.id);
                }
            }
        });

        for (const board of designBoards) {
            const boardElements = elements.filter(element => element.designBoard === board);
            if (boardElements.length) board.idGenerator.calculateNextIdFromElements(boardElements);
        }
        return designFile;
    }

    public addDesignElement(designElement: DesignElement): void {
        // TODO Consider what else needs to happen here
        // TODO Add in assignment of the design element's ID based on its design board (if not already done)
        // TODO if we assign an ID update the board's next element ID accordingly
        if (designElement) {
            if (!this.designElements.includes(designElement)) {
                if (designElement instanceof DesignParameterElement) {
                    const firstNonParameterIndex = this.designElements.findIndex(
                        element => !(element instanceof DesignParameterElement)
                    );
                    const insertIndex = firstNonParameterIndex < 0
                        ? this.designElements.length
                        : firstNonParameterIndex;
                    this.designElements.splice(insertIndex, 0, designElement);
                } else {
                    this.designElements.push(designElement);
                }
            }
        }
        
    }

}
