import { DesignElement, type DesignElementJSON } from "./design-element";
import type { DesignBoard } from "./design-file";
import type { DesignServicesContainer } from "./design-services";
import { restoreDesignValue, restoreOutputShape, serializeDesignValue, serializeOutputShape } from "./model-serialization";
import { Point2D, BoundingBox2D } from "./geometry";
import { Arc2D, Circle2D, getShapeBoundingBox, ImageReference2D, isBezierPathShape, isPrintedMarkerPointShape, Line2D, Polyline2D, ReferencePoint2D, Shape2D, ShapeGroup2D, Text2D } from "./shapes";
import { ValueExpression } from "./value-expression";
import { getParameterTextTemplateReferences, getParameterValuesFromScope, resolveParameterTextTemplate } from "./text-templates";
import { getPathLength } from "./path-length";


export class DesignLayer {
    layerName!: string;
    visible: boolean = true;
    constructor(init?: Partial<DesignLayer>) {
        Object.assign(this, init);
        this.visible = init?.visible ?? true;
    }
}
export class LineStyleDescriptor {
    //Some sensible defaults for line style
    lineWidth: number = 1;
    lineColor: string = "#000000";
    dashStyle: string = "";
    constructor(init?: Partial<LineStyleDescriptor>) {
        Object.assign(this, init);
    }
}

export type FontFaceType = 'sans-serif' | 'serif' | 'monospace' | 'cursive' | 'fantasy';

export class FontFaceProperties {
    type: FontFaceType = 'sans-serif';
    sizeMm: number = 4;
    color: string = '#172321';

    constructor(init?: Partial<FontFaceProperties>) {
        Object.assign(this, init);
    }
}

export type PrintedPageSize = 'A4' | 'A3' | 'custom';
export type TilingOrder = 'width-first' | 'height-first';
export type PatternPrintLayoutAlgorithm = 'maxrects' | 'multi-start-maxrects' | 'skyline';

export type PrintMargins = {
    top: number;
    bottom: number;
    left: number;
    right: number;
};

export class PrintedOutputOptions {
    pageSize: PrintedPageSize = 'A4';
    customPageWidthMm = 210;
    customPageHeightMm = 297;
    margins: PrintMargins = { top: 10, bottom: 10, left: 10, right: 10 };
    tileOverlapMm = 10;
    tilingOrder: TilingOrder = 'width-first';
    layoutAlgorithm: PatternPrintLayoutAlgorithm = 'maxrects';
    packingGapMm = 5;
    printPieceCopies = true;
    printPieceNames = true;
    allowLargePatternPieceGaps = true;

    constructor(init?: Partial<PrintedOutputOptions>) {
        Object.assign(this, init);
        this.printPieceNames = init?.printPieceNames ?? true;
        this.margins = {
            top: 10,
            bottom: 10,
            left: 10,
            right: 10,
            ...(init?.margins ?? {})
        };
    }
}

// @ts-expect-error Custom dimensions come from PrintedOutputOptions and are resolved separately.
export const PRINTED_PAGE_SIZES: Record<PrintedPageSize, { widthMm: number; heightMm: number }> = {
    A4: { widthMm: 210, heightMm: 297 },
    A3: { widthMm: 297, heightMm: 420 }
};

export class DesignStyle {
    styleName!: string;
    styleDescriptor: LineStyleDescriptor = new LineStyleDescriptor();

    constructor(init?: Partial<DesignStyle>) {
        Object.assign(this, init);
    }   
}


export class IdGenerator {
    private idPrefix: string;
    private currentId: number = 1;

    constructor(idPrefix: string) {
        this.idPrefix = idPrefix;
    }

    public generateId(): string {
        return `${this.idPrefix}-${this.currentId++}`;
    }

    public reset(): void {
        this.currentId = 0;
    }

    public setIdPrefix(idPrefix: string): void {
        this.idPrefix = idPrefix;
    }

    public getIdPrefix(): string {
        return this.idPrefix;
    }

    public setNextId(nextId: number): void {
        this.currentId = nextId;
    }

    public peekNextId(): number {
        return this.currentId;
    }

    
    public calculateNextId(existingIds: string[]): void {
        const prefix = `${this.idPrefix}-`;
        const matchingIds = existingIds
            .filter(id => id.startsWith(prefix))
            .map(id => id.slice(prefix.length))
            .filter(id => /^\d+$/.test(id))
            .map(Number);
        this.currentId = matchingIds.length ? Math.max(...matchingIds) + 1 : 1;
    }


    public calculateNextIdFromElements(designElements: DesignElement[]): void {
        const existingIds = designElements.map(el => el.id);
        this.calculateNextId(existingIds);
    }

    public updateNextIdFromElement(designElement: DesignElement): void {
        const id = designElement.id;
        if (!id) return;
        const numericId = parseInt(id.replace(`${this.idPrefix}-`, ""), 10);
        if (!isNaN(numericId) && numericId >= this.currentId) {
            this.currentId = numericId + 1;
        }
    }

}


/**
 *  The IDPrefixGenerator is responsible for generating sequential ID prefixes.
 *  It maintains the current prefix and provides methods to get and set the prefix.
 *  Prefixs are alphabetic characters that increment sequentially, wrapping around from 'Z' to 'A'.
 */
export class IdPrefixGenerator {
    private currentPrefix = "A";

    public generatePrefix(): string {
        const prefix = this.currentPrefix;
        this.currentPrefix = this.incrementPrefix(this.currentPrefix);
        return prefix;
    }

    private incrementPrefix(prefix: string): string {
        if (prefix === "Z") {
            this.currentPrefix = "A";
            return "A";
        }
        return String.fromCharCode(prefix.charCodeAt(0) + 1);
    }

    public peekCurrentPrefix(): string {
        return this.currentPrefix;
    }

    public setCurrentPrefix(prefix: string): void {
        this.currentPrefix = prefix;
    }

    public resetPrefix(): void {
        this.currentPrefix = "A";
    }

    public calculateNextPrefix(existingPrefixes: string[]): string {
        if (existingPrefixes.length === 0) {
            this.currentPrefix = "A";
            return this.currentPrefix;
        }
        const maxPrefix = existingPrefixes
            .map(prefix => prefix.charCodeAt(0))
            .reduce((max, code) => Math.max(max, code), "A".charCodeAt(0));
        this.currentPrefix = String.fromCharCode(maxPrefix + 1);
        if (this.currentPrefix > "Z") {
            this.currentPrefix = "A";
        }
        return this.currentPrefix;
    }
}

 export const ToolInputParameterType = {
    REFERENCEPOINT: "REFERENCEPOINT",
     DESIGN_ELEMENT: "DESIGN_ELEMENT",
    DESIGN_ELEMENTS: "DESIGN_ELEMENTS",
    NUMBER: "NUMBER",
    STRING: "STRING",
    SELECT: "SELECT",
    BOOLEAN: "BOOLEAN"
 } as const

export type DesignInputParameterType = typeof ToolInputParameterType[keyof typeof ToolInputParameterType];

export type DrawnDesignElementOutputShapeType = 'Arc' | 'Bezier' | 'Circle' | 'Group' | 'ImageReference' | 'Line' | 'Point' | 'Polyline' | 'Text';

export type NumericExpressionOutput = {
    name: 'x' | 'y' | 'length' | 'count';
    displayName: string;
    description: string;
    value: number;
};

export function getDrawnDesignElementOutputShapeType(shape: Shape2D | undefined): DrawnDesignElementOutputShapeType | undefined {
    if (shape instanceof Arc2D) return 'Arc';
    if (isBezierPathShape(shape)) return 'Bezier';
    if (shape instanceof Circle2D) return 'Circle';
    if (shape instanceof ImageReference2D) return 'ImageReference';
    if (shape instanceof Line2D) return 'Line';
    if (shape instanceof Polyline2D) return 'Polyline';
    if (shape instanceof ReferencePoint2D) return 'Point';
    if (shape instanceof ShapeGroup2D) return 'Group';
    if (shape instanceof Text2D) return 'Text';
    return undefined;
}

export class DrawingToolParameter {
    id!: string;
    name!: string;
    inputType!: DesignInputParameterType;
    required: boolean = false;
    defaultValue?: any;
    description?: string;
    acceptsExpression: boolean = true;
    acceptsParameterTemplates: boolean = false;
    options?: any[] | null = [];
    acceptedOutputShapeType?: DrawnDesignElementOutputShapeType;

    constructor(init?: Partial<DrawingToolParameter>) {
        Object.assign(this, init);
    }
}

export type SerializedToolInput = { id: string; value?: unknown; [key: string]: unknown };
export type TransformParameters = Record<string, number | boolean | string | ValueExpression>;
export type SerializedTransformParameters = Record<string, unknown>;

function fingerprintUnavailableToolData(value: object): string {
    return JSON.stringify(value, (_key, item) =>
        item instanceof DesignElement || item instanceof ValueExpression || item instanceof ReferencePoint2D
            ? serializeDesignValue(item, 0)
            : item
    );
}












/**
 * Represents a generic drawing tool that can be executed on design elements within the design environment.
 * Provides the base structure and functionality for all drawing tools, including parameter management and execution logic.
 * 
 * Drawing Tools are stateless executable stores.
 * DrawnDesignElements call their associated drawing tools to perform operations and generate shapes.
 */
export abstract class DrawingTool {
    id: string;
    version = 1;
    name!: string;
    description!: string;
    icon!: string;
    category!: string;
    toolParameters!: DrawingToolParameter[];
    designServices!: DesignServicesContainer;
    isPaletteVisible = true;
    isMissingTool = false;
    styleSourceParameterId?: string;


    constructor(id: string, init?: Partial<DrawingTool>) {
        this.id = id;
        Object.assign(this, init);
    }

    public static serializeInputParameters(inputs: DesignInputParameter[], orderInDesign: number): SerializedToolInput[] {
        return inputs.map(input => ({
            ...Object.fromEntries(Object.entries(input).map(([key, value]) => [key, serializeDesignValue(value, orderInDesign)])),
            id: input.id
        }));
    }

    public static deserializeInputParameters(
        inputs: SerializedToolInput[],
        elementsById: Map<string, DesignElement>,
        designServices: DesignServicesContainer
    ): DesignInputParameter[] {
        return inputs.map(input => {
            const restored = Object.fromEntries(Object.entries(input).map(([key, value]) => [
                key, restoreDesignValue(value, elementsById, designServices)
            ]));
            return { ...restored, id: input.id, value: restored.value };
        });
    }

    public serializeInputParameters(inputs: DesignInputParameter[], orderInDesign: number): SerializedToolInput[] {
        return DrawingTool.serializeInputParameters(inputs, orderInDesign);
    }

    public deserializeInputParameters(
        inputs: SerializedToolInput[],
        elementsById: Map<string, DesignElement>,
        designServices: DesignServicesContainer
    ): DesignInputParameter[] {
        return DrawingTool.deserializeInputParameters(inputs, elementsById, designServices);
    }

    public serializeTransformParameters(parameters: TransformParameters, orderInDesign: number): SerializedTransformParameters {
        return serializeDesignValue(parameters, orderInDesign);
    }

    public deserializeTransformParameters(
        parameters: SerializedTransformParameters,
        elementsById: Map<string, DesignElement>,
        designServices: DesignServicesContainer
    ): TransformParameters {
        return restoreDesignValue(parameters, elementsById, designServices);
    }

    resolveInputParameterValue(inputParameter: any, toolParameterId: string, elementId: string): any {
        // Find the tool parameter definition to check its type and expression support
        const toolParam = this.toolParameters?.find(p => p.id === toolParameterId);
        
        if (!toolParam) {
            return inputParameter;
        }

        if (toolParam.inputType === ToolInputParameterType.REFERENCEPOINT && inputParameter instanceof DrawnDesignElement) {
            return inputParameter.getReferencePointShape();
        }

        if (
            toolParam.inputType === ToolInputParameterType.STRING &&
            toolParam.acceptsParameterTemplates &&
            typeof inputParameter === 'string'
        ) {
            const scope = this.designServices?.getExpressionScopeForElementId(elementId) || [];
            return resolveParameterTextTemplate(
                inputParameter,
                getParameterValuesFromScope(scope)
            ).value;
        }

        // Only evaluate expressions for NUMBER type parameters that accept expressions
        if (toolParam.inputType === ToolInputParameterType.NUMBER && toolParam.acceptsExpression) {
            // If the input is a ValueExpression, evaluate it with the current scope
            if (inputParameter instanceof ValueExpression) {
                const scope = this.designServices?.getExpressionScopeForElementId(elementId) || [];
                return inputParameter.evaluate(scope);
            }
            // If the input is a string, it might be an expression - try to evaluate it
            else if (typeof inputParameter === 'string' && ValueExpression.isExpressionString(inputParameter)) {
                try {
                    const scope = this.designServices?.getExpressionScopeForElementId(elementId) || [];
                    const tempExpression = ValueExpression.fromInputString(inputParameter, { designServices: this.designServices });
                    return tempExpression.evaluate(scope);
                } catch {
                    return undefined;
                }
            }
            else if (typeof inputParameter === 'string') {
                const numericValue = Number(inputParameter);
                return Number.isFinite(numericValue) ? numericValue : inputParameter;
            }
            // For numeric inputs, return as-is
            return inputParameter;
        }

        // For non-NUMBER parameters, return as-is (no expression evaluation)
        return inputParameter;
    }

    addReferencePointParameter(id: string = "ReferencePoint", name: string = "Reference Point"): void {
        if (!this.toolParameters) {
            this.toolParameters = [];
        }
        this.toolParameters.push(new DrawingToolParameter({
            id: id,
            name: name,
            inputType: ToolInputParameterType.REFERENCEPOINT,
            required: true,
            description: "Reference point for the drawing tool",
        }));
    }

    addDesignElementParameter(id: string, name: string, acceptedOutputShapeType?: DrawnDesignElementOutputShapeType): void {
        this.addDrawingToolParameter(new DrawingToolParameter({
            id,
            name,
            inputType: ToolInputParameterType.DESIGN_ELEMENT,
            required: true,
            acceptedOutputShapeType,
            description: "Source design element"
        }));
    }

    addDesignElementsParameter(id: string, name: string, acceptedOutputShapeType?: DrawnDesignElementOutputShapeType): void {
        this.addDrawingToolParameter(new DrawingToolParameter({
            id,
            name,
            inputType: ToolInputParameterType.DESIGN_ELEMENTS,
            required: true,
            acceptedOutputShapeType,
            description: "Design elements to use as reference points"
        }));
    }

    addDrawingToolParameter(drawingToolParameter: DrawingToolParameter): void {
        if (!this.toolParameters) {
            this.toolParameters = [];
        }
        this.toolParameters.push(drawingToolParameter);
    }

    public getToolParameters(): DrawingToolParameter[] {
        return this.toolParameters;
    }

    /**
     * Executes the drawing tool on the specified design element using the provided input parameters and design services. Returns the resulting Shape2D object.
     * 
     * TODO Implement pre-execution validation and setup logic for the input parameters and design services. Pre-parse or update all the parameters as needed before executing the tool.
     * 
     * @param designElement The design element on which the tool is being executed.
     * @param inputParameters The input parameters provided for the tool execution.
     * @param designServices The design services container providing necessary services for the tool execution.
     */
    public abstract execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D;

    public getNumericExpressionOutputs(outputShape: Shape2D): NumericExpressionOutput[] {
        if (this.designServices?.lengthExpressionOutputsEnabled === false) return [];
        const length = getPathLength(outputShape);
        return length !== undefined && Number.isFinite(length)
            ? [{ name: 'length', displayName: 'Length', description: 'Length of the path or arc', value: length }]
            : [];
    }

    public validateCreationInputParameters(_inputParameters: Record<string, any>): string | undefined {
        return undefined;
    }

    /**
     * Initializes the input parameters required by the drawing tool. Returns an array of DesignInputParameter objects, with default values if applicable.
     * Override this method in derived classes if custom initialization of input parameters is needed.
     * @returns An array of DesignInputParameter objects representing the initialized input parameters for the drawing tool.
     */ 
    public initializeInputParameters(): DesignInputParameter[] {
        // TODO Check if this works with the referencepoint parameter having no default value
        return this.toolParameters.filter(param => param.required || param.defaultValue !== undefined).map(param => ({
            id: param.id,
            inputType: param.inputType,
            value: param.defaultValue
        }));
    }

    public createNewDesignElement(onBoard: DesignBoard): DrawnDesignElement {
        const newElement = new DrawnDesignElement();
        newElement.designBoard = onBoard;
        newElement.id = onBoard.getNextElementId();
        newElement.drawingToolId = this.id;
        newElement.drawingTool = this;
        newElement.designServices = this.designServices;
        newElement.inputParameters = this.initializeInputParameters();
        
        const hasAllRequiredInputs = this.toolParameters?.every(parameter =>
            !parameter.required || newElement.inputParameters.some(input => input.id === parameter.id && input.value !== undefined)
        ) ?? true;
        if (hasAllRequiredInputs) newElement.executeOrderedUpdate();
        return newElement;
    }

}

export class DrawingToolLocalError extends Error {}

export class DummyFallbackDrawingTool extends DrawingTool {
    constructor(id: string, parameters: DrawingToolParameter[], designServices: DesignServicesContainer) {
        super(id, { designServices });
        this.name = `Missing Tool (${id})`;
        this.description = 'The original drawing tool is unavailable. Saved geometry is being preserved.';
        this.icon = '';
        this.category = 'Unavailable';
        this.isPaletteVisible = false;
        this.isMissingTool = true;
        this.toolParameters = parameters;
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        const centerInput = inputParameters.Center;
        const center = centerInput instanceof DrawnDesignElement
            ? centerInput.getReferencePointShape()
            : centerInput instanceof ReferencePoint2D ? centerInput : undefined;
        const radius = Number(inputParameters.Radius);
        const startAngle = Number(inputParameters.StartAngle);
        const endAngle = Number(inputParameters.EndAngle);
        if (!designElement.outputShape && center && Number.isFinite(radius) && radius > 0) {
            if (Number.isFinite(startAngle) && Number.isFinite(endAngle)) {
                designElement.setReferencePoint(Point2D.fromPoint2D(center.point));
                designElement.setOutputShape(new Arc2D(center.point, radius, startAngle, endAngle));
            } else {
                designElement.setReferencePoint(Point2D.fromPoint2D(center.point));
                designElement.setOutputShape(new Circle2D(center.point, radius));
            }
        }
        if (designElement.outputShape) {
            if (!designElement.hasReferencePoint()) {
                const shape = designElement.outputShape;
                const referencePoint = shape instanceof Arc2D || shape instanceof Circle2D
                    ? shape.center
                    : shape instanceof ReferencePoint2D
                        ? shape.point
                        : shape instanceof Line2D
                            ? new Point2D((shape.start.x + shape.end.x) / 2, (shape.start.y + shape.end.y) / 2)
                            : shape instanceof Polyline2D
                                ? shape.start
                                : isBezierPathShape(shape)
                                    ? shape.start
                                    : undefined;
                designElement.setReferencePoint(referencePoint ?? new Point2D());
            }
            return designElement.outputShape;
        }

        const point = designElement.hasReferencePoint() ? designElement.getReferencePoint() : new Point2D();
        designElement.setReferencePoint(point);
        const output = new ReferencePoint2D(Point2D.fromPoint2D(point), designElement.id);
        designElement.setOutputShape(output);
        return output;
    }
}

export type DesignInputParameterValue = string | number | boolean | ValueExpression | DesignElement | DesignElement[] | ReferencePoint2D | null | undefined;

export type DesignInputParameter = {
    id: string;
    value: DesignInputParameterValue;
    inputType?: DesignInputParameterType;
    [key: string]: any;
};











export class DrawnDesignElement extends DesignElement {
    // Additional properties and methods specific to drawn design elements can be added here
    drawingToolId!: string;
    drawingTool: DrawingTool | undefined;
    inputParameters!: DesignInputParameter[];
    private unavailableToolInputs?: SerializedToolInput[];
    private unavailableToolInputFingerprint?: string;
    referencePoint!: Point2D;
    referencePointLabelOffset: Point2D;
    designStyle: DesignStyle | undefined;
    designLayers: DesignLayer[] | undefined;
    localStyle: LineStyleDescriptor;
    outputShape: Shape2D | undefined;
    private toolExpressionOutputs: NumericExpressionOutput[] = [];
    localError?: string;
    private storedOutputShapeType?: DrawnDesignElementOutputShapeType;
    get outputShapeType(): DrawnDesignElementOutputShapeType | undefined {
        return this.storedOutputShapeType ?? getDrawnDesignElementOutputShapeType(this.outputShape);
    }
    set outputShapeType(type: DrawnDesignElementOutputShapeType | undefined) {
        this.storedOutputShapeType = type;
    }
    outputShapeChanged: boolean = false;
    //TODO Consider adding references to the associated layer and style if needed

    constructor(init?: Partial<DrawnDesignElement>) {
        super(init);
        this.storedOutputShapeType = init?.outputShapeType;
        this.drawingToolId = init?.drawingToolId ?? "";
        this.drawingTool = init?.drawingTool;
        this.inputParameters = init?.inputParameters ?? [];
        const labelOffset = init?.referencePointLabelOffset;
        const offsetX = labelOffset?.x;
        const offsetY = labelOffset?.y;
        this.referencePointLabelOffset = new Point2D(
            typeof offsetX === 'number' && Number.isFinite(offsetX) ? offsetX : 0,
            typeof offsetY === 'number' && Number.isFinite(offsetY) ? offsetY : 0
        );
        this.designStyle = init?.designStyle;
        this.designLayers = init?.designLayers;
        this.localStyle = init?.localStyle ?? new LineStyleDescriptor({
            lineWidth: 1,
            lineColor: "#000000",
            dashStyle: ""
        });

        //NB Output shapes are not immediately calculated upon construction, they should be computed based on the drawing tool and input parameters when needed.
    }

    public getDisplayName(): string {
        return this.name?.trim() || this.id;
    }

    public getFullDisplayName(): string {
        const name = this.name?.trim();
        return name ? `${this.id} (${name})` : this.id;
    }

    public setReferencePoint(point: Point2D) {
        this.referencePoint = point;
    };

    public setOutputShape(shape: Shape2D): void {
        this.outputShape = shape;
        this.outputShapeType = getDrawnDesignElementOutputShapeType(shape);
        this.toolExpressionOutputs = [];
        this.localError = undefined;
    }

    public getReferencePoint(): Point2D {
        if (this.outputShape instanceof ReferencePoint2D) return this.outputShape.point;
        return this.referencePoint;
    }

    public getReferencePointShape(): ReferencePoint2D | undefined {
        if (!this.hasReferencePoint()) return undefined;
        const point = this.getReferencePoint();
        const sourceShape = this.outputShape instanceof ReferencePoint2D ? this.outputShape : undefined;
        if (sourceShape?.label === this.id) return sourceShape;
        const referencePoint = new ReferencePoint2D(Point2D.fromPoint2D(point), this.id);
        if (sourceShape) {
            referencePoint.pointRadius = sourceShape.pointRadius;
            referencePoint.constructionShapes = sourceShape.constructionShapes;
        }
        return referencePoint;
    }

    public getNumericExpressionOutputs(): NumericExpressionOutput[] {
        const outputs = this.designServices?.lengthExpressionOutputsEnabled === false
            ? this.toolExpressionOutputs.filter(output => output.name !== 'length')
            : [...this.toolExpressionOutputs];
        if (this.hasReferencePoint()) {
            const point = this.getReferencePoint();
            outputs.unshift(
                { name: 'x', displayName: 'X coordinate', description: 'Reference point X coordinate', value: point.x },
                { name: 'y', displayName: 'Y coordinate', description: 'Reference point Y coordinate', value: point.y }
            );
        }
        return outputs;
    }

    public hasReferencePoint(): boolean {
        const point = this.getReferencePoint();
        return !!point && Number.isFinite(point.x) && Number.isFinite(point.y);
    };

    public getEffectiveStyle(): LineStyleDescriptor {
        const styleSource = this.drawingTool?.styleSourceParameterId
            ? this.inputParameters.find(input => input.id === this.drawingTool?.styleSourceParameterId)?.value
            : undefined;
        if (styleSource instanceof DrawnDesignElement) return styleSource.getEffectiveStyle();
        return this.designStyle?.styleDescriptor ?? this.localStyle;
    }

    public getBoundingBox(): BoundingBox2D {
        // TODO Implement the logic to calculate and return the bounding box of the drawn design element
        return new BoundingBox2D(new Point2D(0, 0), new Point2D(0, 0));
    }

    public getCenterPoint(): Point2D {
        // TODO Implement the logic to calculate and return the center point of the drawn design element
        return new Point2D(0, 0);
    }

    public  getDrawnComponents(): any[] {
        // TODO Implement the logic to return the drawn components of the design element
        return [];
    }

    public setInputParameterValue(parameterId: string, value: any, executeUpdate: boolean = true): void {
        const parameter = this.inputParameters.find(input => input.id === parameterId);
        if (parameter) {
            parameter.value = value;
        } else {
            const toolParameter = this.drawingTool?.getToolParameters().find(item => item.id === parameterId);
            this.inputParameters.push({ id: parameterId, inputType: toolParameter?.inputType, value });
        }
        if (executeUpdate) {
            this.executeOrderedUpdate();
        }
    }

    private normalizeInputParameterValue(
        input: DesignInputParameter,
        toolParameter: DrawingToolParameter | undefined,
        valueScope: Record<string, any>[]
    ): void {
        if (
            typeof input.value === "string" &&
            ValueExpression.isExpressionString(input.value) &&
            toolParameter?.inputType === ToolInputParameterType.NUMBER &&
            toolParameter.acceptsExpression
        ) {
            input.value = ValueExpression.fromInputString(input.value, { designServices: this.designServices });
        } else if (
            typeof input.value === "string" &&
            toolParameter?.inputType === ToolInputParameterType.NUMBER &&
            input.value.trim() !== ""
        ) {
            const numericValue = Number(input.value);
            if (Number.isFinite(numericValue)) input.value = numericValue;
        }

        if (input.value instanceof ValueExpression) {
            input.value.designServices = this.designServices;
            input.value.evaluate(valueScope);
        }
    }

    private getInputParameterDependencies(
        input: DesignInputParameter,
        toolParameter: DrawingToolParameter | undefined,
        scopeElements: DesignElement[]
    ): DesignElement[] {
        if (input.value instanceof ValueExpression) {
            return this.designServices?.getExpressionDependenciesForElementId(
                this.id,
                input.value.dependsOnElements()
            ) ?? [];
        }

        if (toolParameter?.acceptsParameterTemplates && typeof input.value === "string") {
            return this.designServices?.getExpressionDependenciesForElementId(
                this.id,
                getParameterTextTemplateReferences(input.value)
            ) ?? [];
        }

        if (
            toolParameter?.inputType !== ToolInputParameterType.DESIGN_ELEMENT &&
            toolParameter?.inputType !== ToolInputParameterType.REFERENCEPOINT &&
            toolParameter?.inputType !== ToolInputParameterType.DESIGN_ELEMENTS
        ) {
            return [];
        }

        const values = Array.isArray(input.value) ? input.value : [input.value];
        return values.flatMap(value => {
            const ownerId = value instanceof ReferencePoint2D ? value.label : undefined;
            const dependency = scopeElements.find(element =>
                element.id === ownerId || element === value ||
                (value instanceof ReferencePoint2D && element instanceof DrawnDesignElement && element.outputShape === value)
            );
            return dependency ? [dependency] : [];
        });
    }

    public updateInputParameters(inputParameters?: DesignInputParameter[]): void {
        if (inputParameters) {
            this.inputParameters = inputParameters;
        }
        if (this.drawingTool && this.designServices) {
            this.drawingTool.designServices = this.designServices;
        }

        const dependencies = new Map<string, DesignElement>();
        const scopeElements = this.designServices?.getElementsInScopeForElementId(this.id) ?? [];
        const valueScope = this.designServices?.getExpressionScopeForElementId(this.id) ?? [];

        for (const input of this.inputParameters) {
            const toolParameter = this.drawingTool?.getToolParameters().find(parameter => parameter.id === input.id) ??
                (input.inputType ? new DrawingToolParameter({ id: input.id, inputType: input.inputType }) : undefined);
            const referencePoint = input.value;
            if (toolParameter?.inputType === ToolInputParameterType.REFERENCEPOINT && referencePoint instanceof ReferencePoint2D) {
                const owner = scopeElements.find(element => element.id === referencePoint.label);
                if (owner instanceof DrawnDesignElement) {
                    input.value = owner.getReferencePointShape() ?? referencePoint;
                }
            }
            this.normalizeInputParameterValue(input, toolParameter, valueScope);
            for (const dependency of this.getInputParameterDependencies(input, toolParameter, scopeElements)) {
                dependencies.set(dependency.id, dependency);
            }
        }

        const graph = this.designServices?.designElementGraph;
        if (graph) {
            graph.clearDependencies(this.id);
            for (const dependency of dependencies.values()) {
                graph.addDependency(this.id, dependency);
            }
        }
    }

    public executeOrderedUpdate(sendEvents: boolean = false): void {
        this.toolExpressionOutputs = [];
        if (this.drawingTool) {
            this.updateInputParameters();
            //TODO implement some property logic to determine if the output shape has actually changed before updating it
            // Convert inputParameters from array format [{id, value}] to Record format {id: value} for tool execution
            const paramsAsRecord = this.convertInputParametersToRecord();
            try {
                const newOutputShape = this.drawingTool.execute(this, paramsAsRecord);
                this.setOutputShape(newOutputShape);
                this.toolExpressionOutputs = this.drawingTool.getNumericExpressionOutputs(newOutputShape);
            } catch (error) {
                if (!(error instanceof DrawingToolLocalError)) throw error;
                this.outputShape = undefined;
                this.outputShapeType = undefined;
                this.referencePoint = new Point2D(Number.NaN, Number.NaN);
                this.localError = error.message;
            }
            this.outputShapeChanged = true;
            //TODO check if we need to send events and if so send them
        }
    }

    private convertInputParametersToRecord(): Record<string, any> {
        const result: Record<string, any> = {};
        if (Array.isArray(this.inputParameters)) {
            for (const param of this.inputParameters) {
                if (param && (param as any).id) {
                    result[(param as any).id] = (param as any).value;
                }
            }
        }
        return result;
    }

    public toJSONForSave(orderInDesign: number): DesignElementJSON {
        if (this.unavailableToolInputs && this.unavailableToolInputFingerprint !==
            fingerprintUnavailableToolData(this.inputParameters)) {
            throw new Error(`Cannot save changed inputs for unavailable tool "${this.drawingToolId}".`);
        }
        return {
            type: 'drawn-design-element',
            id: this.id,
            name: this.name,
            description: this.description,
            orderInDesign,
            boardId: this.designBoard?.id,
            drawingToolId: this.drawingTool?.id ?? this.drawingToolId,
            designStyleName: this.designStyle?.styleName,
            designLayerNames: this.designLayers?.map(layer => layer.layerName),
            referencePointLabelOffset: {
                x: this.referencePointLabelOffset.x,
                y: this.referencePointLabelOffset.y
            },
            referencePoint: this.hasReferencePoint()
                ? { x: this.getReferencePoint().x, y: this.getReferencePoint().y }
                : undefined,
            outputShape: serializeOutputShape(this.outputShape),
            localStyle: serializeDesignValue(this.localStyle, orderInDesign),
            inputParameters: this.unavailableToolInputs ? structuredClone(this.unavailableToolInputs) : (this.drawingTool
                ? this.drawingTool.serializeInputParameters(this.inputParameters, orderInDesign)
                : DrawingTool.serializeInputParameters(this.inputParameters, orderInDesign))
        };
    }

    public preserveUnavailableToolInputs(inputs: SerializedToolInput[]): void {
        this.unavailableToolInputs = structuredClone(inputs);
        this.unavailableToolInputFingerprint = fingerprintUnavailableToolData(this.inputParameters);
    }

}

export class TransformOperationElement extends DesignElement {
    operationToolId!: string;
    sourceElements: DrawnDesignElement[] = [];
    sourceElementIds: string[] = [];
    referenceElements: DrawnDesignElement[] = [];
    referenceElementIds: string[] = [];
    referenceElementParameterIds: string[] = [];
    parameters: TransformParameters = {};
    private unavailableToolParameters?: SerializedTransformParameters;
    private unavailableToolParameterFingerprint?: string;

    constructor(init?: Partial<TransformOperationElement>) {
        super(init);
        this.operationToolId = init?.operationToolId ?? "";
        this.sourceElements = init?.sourceElements ?? [];
        this.sourceElementIds = init?.sourceElementIds ?? this.sourceElements.map(element => element.id);
        this.referenceElements = init?.referenceElements ?? [];
        this.referenceElementIds = init?.referenceElementIds ?? this.referenceElements.map(element => element.id);
        this.referenceElementParameterIds = init?.referenceElementParameterIds ?? [];
        this.parameters = init?.parameters ?? {};
    }

    public setSourceElements(elements: DrawnDesignElement[]): void {
        this.sourceElements = [...elements];
        this.sourceElementIds = elements.map(element => element.id);
    }

    public setReferenceElements(elements: DrawnDesignElement[], parameterIds = this.referenceElementParameterIds): void {
        this.referenceElements = [...elements];
        this.referenceElementIds = elements.map(element => element.id);
        this.referenceElementParameterIds = [...parameterIds];
    }

    public setReferenceElement(parameterId: string, element: DrawnDesignElement): void {
        const referenceParameterIds = this.designServices?.toolLibrary
            .find(tool => tool.id === this.operationToolId)
            ?.getToolParameters()
            .filter(parameter => parameter.inputType === ToolInputParameterType.REFERENCEPOINT)
            .map(parameter => parameter.id) ?? this.referenceElementParameterIds;
        if (!referenceParameterIds.includes(parameterId)) {
            throw new Error(`Unknown transform reference parameter "${parameterId}".`);
        }
        if (!element.hasReferencePoint()) throw new Error("The selected element has no reference point.");
        if (!this.designServices?.getElementsInScopeForElementId(this.id).includes(element)) {
            throw new Error("Transform reference points must be earlier elements in scope.");
        }
        const references = new Map(this.referenceElementParameterIds.map((id, index) => [id, this.referenceElements[index]]));
        references.set(parameterId, element);
        const orderedEntries = referenceParameterIds
            .filter(id => references.has(id))
            .map(id => [id, references.get(id)!] as const);
        this.setReferenceElements(
            orderedEntries.map(([, reference]) => reference),
            orderedEntries.map(([id]) => id)
        );
    }

    public removeReferenceElement(parameterId: string): void {
        const toolParameter = this.designServices?.toolLibrary
            .find(tool => tool.id === this.operationToolId)
            ?.getToolParameters()
            .find(parameter => parameter.id === parameterId &&
                parameter.inputType === ToolInputParameterType.REFERENCEPOINT);
        if (!toolParameter) throw new Error(`Unknown transform reference parameter "${parameterId}".`);
        if (toolParameter.required) throw new Error(`Transform reference "${parameterId}" is required.`);
        const index = this.referenceElementParameterIds.indexOf(parameterId);
        if (index < 0) return;
        const references = [...this.referenceElements];
        const parameterIds = [...this.referenceElementParameterIds];
        references.splice(index, 1);
        parameterIds.splice(index, 1);
        this.setReferenceElements(references, parameterIds);
    }

    public setParameterValue(parameterId: string, value: number | boolean | string | ValueExpression): void {
        if (!(parameterId in this.parameters)) throw new Error(`Unknown transform parameter "${parameterId}".`);
        const toolParameter = this.designServices?.toolLibrary
            .find(tool => tool.id === this.operationToolId)
            ?.getToolParameters()
            .find(parameter => parameter.id === parameterId);
        if (toolParameter?.inputType === ToolInputParameterType.BOOLEAN) {
            if (typeof value !== 'boolean') throw new Error(`${parameterId} must be a boolean.`);
            this.parameters[parameterId] = value;
            return;
        }
        if (value instanceof ValueExpression || (typeof value === 'string' && ValueExpression.isExpressionString(value))) {
            if (toolParameter?.inputType !== ToolInputParameterType.NUMBER || !toolParameter.acceptsExpression) {
                throw new Error(`${parameterId} does not accept expressions.`);
            }
            const expression = value instanceof ValueExpression
                ? value
                : ValueExpression.fromInputString(value, { designServices: this.designServices });
            expression.designServices = this.designServices;
            this.parameters[parameterId] = expression;
            return;
        }
        if (typeof value === 'number') {
            if (!Number.isFinite(value)) throw new Error(`${parameterId} must be a finite number.`);
            this.parameters[parameterId] = value;
            return;
        }
        if (typeof value === 'string') {
            const numericValue = value.trim() === '' ? Number.NaN : Number(value);
            this.parameters[parameterId] = Number.isFinite(numericValue) ? numericValue : value;
            return;
        }
        throw new Error(`${parameterId} must be a finite number.`);
    }

    public getResolvedParameterValue(parameterId: string): number | boolean {
        const value = this.parameters[parameterId];
        if (value instanceof ValueExpression) {
            const resolved = value.evaluate(this.designServices?.getExpressionScopeForElementId(this.id) ?? []);
            if (typeof resolved !== 'number' || !Number.isFinite(resolved)) {
                throw new Error(value.errorMessage || `Transform parameter "${parameterId}" must resolve to a finite number.`);
            }
            return resolved;
        }
        if (typeof value === 'number' && Number.isFinite(value)) return value;
        if (typeof value === 'string' && value.trim() !== '') {
            const numericValue = Number(value);
            if (Number.isFinite(numericValue)) return numericValue;
        }
        if (typeof value === 'boolean') return value;
        throw new Error(`Transform parameter "${parameterId}" must be a finite number or boolean.`);
    }

    public executeOrderedUpdate(_sendEvents: boolean = false): void {
        const graph = this.designServices?.designElementGraph;
        if (!graph) return;
        graph.clearDependencies(this.id);
        const dependencies = new Map<string, DesignElement>();
        for (const source of [...this.sourceElements, ...this.referenceElements]) {
            if (this.designServices.designElements.includes(source)) dependencies.set(source.id, source);
        }
        const expressionScope = this.designServices.getExpressionScopeForElementId(this.id);
        for (const value of Object.values(this.parameters)) {
            if (!(value instanceof ValueExpression)) continue;
            value.designServices = this.designServices;
            value.evaluate(expressionScope);
            for (const dependency of this.designServices.getExpressionDependenciesForElementId(
                this.id,
                value.dependsOnElements()
            )) {
                dependencies.set(dependency.id, dependency);
            }
        }
        for (const source of dependencies.values()) {
            graph.addDependency(this.id, source);
        }
    }

    public toJSONForSave(orderInDesign: number): DesignElementJSON {
        const tool = this.designServices?.toolLibrary.find(candidate => candidate.id === this.operationToolId && !candidate.isMissingTool);
        if (this.unavailableToolParameters && this.unavailableToolParameterFingerprint !==
            fingerprintUnavailableToolData(this.parameters)) {
            throw new Error(`Cannot save changed parameters for unavailable tool "${this.operationToolId}".`);
        }
        return {
            type: 'transform-operation-element',
            id: this.id,
            name: this.name,
            description: this.description,
            orderInDesign,
            boardId: this.designBoard?.id,
            operationToolId: this.operationToolId,
            sourceElementIds: this.sourceElements.map(element => element.id),
            referenceElementIds: this.referenceElements.map(element => element.id),
            referenceElementParameterIds: this.referenceElementParameterIds,
            parameters: this.unavailableToolParameters ? structuredClone(this.unavailableToolParameters) : (tool
                ? tool.serializeTransformParameters(this.parameters, orderInDesign)
                : serializeDesignValue(this.parameters, orderInDesign))
        };
    }

    public preserveUnavailableToolParameters(parameters: SerializedTransformParameters): void {
        this.unavailableToolParameters = structuredClone(parameters);
        this.unavailableToolParameterFingerprint = fingerprintUnavailableToolData(this.parameters);
    }

}






/**
 *  Represents a design parameter within the design.
 *  Inherits from DesignElement and specifically surfaces an expression that defines its value.
 */
export class DesignParameterElement extends DesignElement{
    valueExpression!: ValueExpression;

    constructor(init?: Partial<DesignParameterElement>) {
        super(init);
        if (this.valueExpression === undefined) {
            this.valueExpression = new ValueExpression("", { designServices: this.designServices });
        }
    }

    public getValue() {
        return this.valueExpression.getValue();
    }

    public setExpressionString(expressionString: string): void {
        // TODO Add dependancies from the new expression string to the design element
        this.valueExpression.setExpressionString(expressionString);
    }

    public getExpressionString(): string {
        return this.valueExpression.getExpressionString();
    }

    public executeOrderedUpdate(sendEvents: boolean = false): void {
        this.valueExpression.designServices = this.designServices;
        this.valueExpression.evaluate(this.designServices.getExpressionScopeForElementId(this.id));
        const graph = this.designServices.designElementGraph;
        graph.clearDependencies(this.id);
        for (const dependency of this.designServices.getExpressionDependenciesForElementId(
            this.id,
            this.valueExpression.dependsOnElements()
        )) graph.addDependency(this.id, dependency);
    }

    public toJSONForSave(orderInDesign: number): DesignElementJSON {
        return {
            type: 'design-parameter-element',
            id: this.id,
            name: this.name,
            description: this.description,
            orderInDesign,
            valueExpression: this.valueExpression.toJSONForSave(orderInDesign)
        };
    }

}

export { DesignBoard, DesignFile } from "./design-file";
export { DesignElementGraph, ScopeResolver, DesignServicesContainer } from "./design-services";
export type { DesignServicesEvents } from "./design-services";
export { DesignElement } from "./design-element";
export type { DesignElementJSON } from "./design-element";
export { PatternPieceElement } from "./pattern-piece-model";
export type { PatternPieceBoundaryDirection, PatternPiecePathItem, PatternPieceFeatureRole, PatternPieceFeature } from "./pattern-piece-model";
