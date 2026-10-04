import mitt from "mitt";
import { Point2D, BoundingBox2D } from "./geometry";
import { Arc2D, Circle2D, getShapeBoundingBox, isPrintedMarkerPointShape, Line2D, Polyline2D, ReferencePoint2D, Shape2D, ShapeGroup2D, Text2D } from "./shapes";
import { ValueExpression } from "./value-expression";       
import { PatternEngine } from "./engine";
import { ExpressionFunctionRegistry, type ExpressionScopeItem } from "./expression-functions";


export class DesignLayer {
    layerName!: string;
    visible: boolean = true;
    constructor(init?: Partial<DesignLayer>) {
        Object.assign(this, init);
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
    allowLargePatternPieceGaps = true;

    constructor(init?: Partial<PrintedOutputOptions>) {
        Object.assign(this, init);
        this.margins = {
            top: 10,
            bottom: 10,
            left: 10,
            right: 10,
            ...(init?.margins ?? {})
        };
    }
}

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
        if (existingIds.length === 0) {
            this.currentId = 0;
            return;
        }
        const maxId = existingIds
            .map(id => parseInt(id.replace(`${this.idPrefix}-`, ""), 10))
            .reduce((max, id) => Math.max(max, id), 0);
        this.currentId = maxId + 1;
    }


    public calculateNextIdFromElements(designElements: DesignElement[]): void {
        const existingIds = designElements.map(el => el.id);
        this.calculateNextId(existingIds);
    }

    //TODO Come back here and update the function signature once the DesignElement object is created
    public updateNextIdFromElement(designElement: DesignElement): void {
        const id = designElement.id;
        if (!id) return;
        //TODO Come back and check here once the DesignElement objcet is created and Update here if the id format changes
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

export type DrawnDesignElementOutputShapeType = 'Arc' | 'Circle' | 'Group' | 'Line' | 'Point' | 'Polyline' | 'Text';

export function getDrawnDesignElementOutputShapeType(shape: Shape2D | undefined): DrawnDesignElementOutputShapeType | undefined {
    if (shape instanceof Arc2D) return 'Arc';
    if (shape instanceof Circle2D) return 'Circle';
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
    options?: any[] | null = [];
    acceptedOutputShapeType?: DrawnDesignElementOutputShapeType;

    constructor(init?: Partial<DrawingToolParameter>) {
        Object.assign(this, init);
    }
}

export class DesignElementGraph {
    dependancies: Map<string, DesignElement[]>;
    dependants: Map<string, DesignElement[]>;
    constructor() {
        this.dependancies = new Map<string, DesignElement[]>();
        this.dependants = new Map<string, DesignElement[]>();
    }

    public addDependency(elementId: string, dependency: DesignElement): void {
        if (!this.dependancies.has(elementId)) {
            this.dependancies.set(elementId, []);
        }
        this.dependancies.get(elementId)!.push(dependency);
        //also add this element as a dependant of the dependency
        if (!this.dependants.has(dependency.id)) {
            this.dependants.set(dependency.id, []);
        }
        this.dependants.get(dependency.id)!.push({ id: elementId } as DesignElement);
    }

    public addDependant(elementId: string, dependant: DesignElement): void {
        if (!this.dependants.has(elementId)) {
            this.dependants.set(elementId, []);
        }
        this.dependants.get(elementId)!.push(dependant);
        //also add this element as a dependency of the dependant
        if (!this.dependancies.has(dependant.id)) {
            this.dependancies.set(dependant.id, []);
        }
        this.dependancies.get(dependant.id)!.push({ id: elementId } as DesignElement);
    }

    public getDependencies(elementId: string): DesignElement[] {
        return this.dependancies.get(elementId) || [];
    }

    public getDependants(elementId: string): DesignElement[] {
        return this.dependants.get(elementId) || [];
    }

    public clearDependencies(elementId: string): void {
        this.dependancies.set(elementId, []);
        //also remove this element as a dependant from all its dependencies
        for (const [depId, dependants] of this.dependants) {
            this.dependants.set(
                depId,
                dependants.filter(d => d.id !== elementId)
            );
        }
    }

    public clearDependants(elementId: string): void {
        this.dependants.set(elementId, []);
        //also remove this element as a dependency from all its dependants
        for (const [depId, dependencies] of this.dependancies) {
            this.dependancies.set(
                depId,
                dependencies.filter(d => d.id !== elementId)
            );
        }
    }

    public clearElement(elementId: string): void {
        this.clearDependencies(elementId);
        this.clearDependants(elementId);
    }

    public removeElement(elementId: string): boolean {
        if (this.getDependants(elementId).length > 0) return false;

        this.clearElement(elementId);
        this.dependancies.delete(elementId);
        this.dependants.delete(elementId);
        return true;
    }

    public removeDependency(elementId: string, dependency: DesignElement): void {
        if (this.dependancies.has(elementId)) {
            this.dependancies.set(
                elementId,
                this.dependancies.get(elementId)!.filter(d => d !== dependency)
            );
        }
        //also remove this element as a dependant from the dependency
        if (this.dependants.has(dependency.id)) {
            this.dependants.set(
                dependency.id,
                this.dependants.get(dependency.id)!.filter(d => d.id !== elementId)
            );
        }
    }
    
    public removeDependant(elementId: string, dependant: DesignElement): void {
        if (this.dependants.has(elementId)) {
            this.dependants.set(
                elementId,
                this.dependants.get(elementId)!.filter(d => d !== dependant)
            );
        }
        //also remove this element as a dependency from the dependant
        if (this.dependancies.has(dependant.id)) {
            this.dependancies.set(
                dependant.id,
                this.dependancies.get(dependant.id)!.filter(d => d.id !== elementId)
            );
        }
    }

    public getOrderedUpdateListForId(elementId: string, designElements: DesignElement[] = []): DesignElement[] {
        const visited = new Set<string>();
        const result: DesignElement[] = [];
        const elementsById = new Map(designElements.map(element => [element.id, element]));

        const visit = (id: string) => {
            if (visited.has(id)) return;
            visited.add(id);

            const element = elementsById.get(id);
            if (element) result.push(element);

            for (const dependant of this.getDependants(id)) {
                visit(dependant.id);
            }
        };

        visit(elementId);
        return result;
    }

    public getOrderedUpdateListForElement(designElement: DesignElement, designElements: DesignElement[] = []): DesignElement[] {
        return this.getOrderedUpdateListForId(designElement.id, [designElement, ...designElements]);
    }
}


/**
 * Resolves the available scope for a given design element within the design environment.
 * 
 * TODO Implement the ScopeResolver class to handle the resolution of variable scopes within the design environment.
 * 
 * TODO Somehow this needs to see the list of all design parameters and design elements and boards to resolve scope
 * 
 */
export class ScopeResolver {
    designElements: DesignElement[];

    constructor(init?: Partial<ScopeResolver>) {
        this.designElements = init?.designElements ?? [];
    }
    
    /**
     * Determines the available scope for the specified design element based on its position in the design elements array and its associated design board.
     * 
     * This uses the logic that any designElement earlier in the array and on the same design board (or with no design board) is considered within the available scope.
     * 
     * TODO Validate the assumption that the designElement array will always be in the order we need.
     * 
     * @param elementId The ID of the design element for which to determine the available scope.
     * @returns An array of design elements that are within the available scope for the specified element.
     */
    private getRawScopeForElementId(elementId: string): DesignElement[] {
        let result: DesignElement[] = [];
        const elementIndex = this.designElements.findIndex(e => e.id === elementId);
        if (elementIndex > -1) {
            // Element must exist           
            let element = this.designElements.find(e => e.id === elementId);
            if (element) {
                //Filter for all elements earlier in the designElements array than the current element AND have the same design board or no design board assigned.
                result = this.designElements.filter((e, index) => index < elementIndex && (!e.designBoard || e.designBoard === element.designBoard));

                //TODO Update this to account for the output values from elements e.g. the reference value, other emitted values, and ParamterValues that emit only a value
            }           
        }
        return result;
    }

    
    public getElementsInScopeForElementId(elementId: string): DesignElement[] {
        return this.getRawScopeForElementId(elementId);
    }

    public getReferencePointsInScopeForElementId(elementId: string): DrawnDesignElement[] {
        return this.getRawScopeForElementId(elementId).filter(
            (element): element is DrawnDesignElement =>
                element instanceof DrawnDesignElement && element.hasReferencePoint()
        );
    }

    public getValuesInScopeForElementId(elementId: string): any[] {
        const parameters = this.getRawScopeForElementId(elementId)
            .filter((element): element is DesignParameterElement => element instanceof DesignParameterElement)
            .reduce((values, element) => {
                if (element.name) values[element.name] = element.getValue();
                return values;
            }, {} as Record<string, any>);
        return Object.keys(parameters).length ? [{ params: parameters }] : [];
    }
}

export type DesignServicesEvents = {
  'DesignElement:DataUpdate': DesignElement;
    'DesignElement:Deleted': DesignElement;
        'User:ElementsSelected': { designElements: DrawnDesignElement[] };
    'User:ElementClicked': { e: MouseEvent; designElement: DrawnDesignElement };
};


/**
 * Container for various design-related services, including the design element graph and scope resolver.
 * Ensures that these services are initialized once and reused throughout the design environment.
 * 
 * 
 */
export class DesignServicesContainer {
    designElementGraph: DesignElementGraph;
    scopeResolver: ScopeResolver;
    designElements: DesignElement[];
    toolLibrary: DrawingTool[];
    expressionFunctionRegistry: ExpressionFunctionRegistry;

    //TODO Add a mathjs reference here so we only create it once and reuse it throughout the design environment.
    //TODO add the event emitter here for handling updates etc
    emitter: ReturnType<typeof mitt<DesignServicesEvents>> = mitt<DesignServicesEvents>();

    constructor(init?: Partial<DesignServicesContainer>) {
        this.designElements = init?.designElements ?? [];
        this.toolLibrary = init?.toolLibrary ?? [];
        this.expressionFunctionRegistry = init?.expressionFunctionRegistry ?? new ExpressionFunctionRegistry();
        this.designElementGraph = new DesignElementGraph();
        this.scopeResolver = new ScopeResolver({ designElements: this.designElements });
    }

    public getElementsInScopeForElementId(elementId: string): DesignElement[] {
        return this.scopeResolver.getElementsInScopeForElementId(elementId);
    }

    public getReferencePointsInScopeForElementId(elementId: string): any[] {
        return this.scopeResolver.getReferencePointsInScopeForElementId(elementId);
    }

    public getValuesInScopeForElementId(elementId: string): any[] {
        return this.scopeResolver.getValuesInScopeForElementId(elementId);
    }

    public getExpressionScopeForElementId(elementId: string): Record<string, any>[] {
        const elements = this.getElementsInScopeForElementId(elementId);
        return this.getExpressionScopeForElements(elements);
    }

    public getExpressionScopeForElements(elements: DesignElement[]): Record<string, any>[] {
        const parameters = elements
            .filter((element): element is DesignParameterElement => element instanceof DesignParameterElement)
            .reduce((values, element) => {
                if (element.name) values[element.name] = element.getValue();
                return values;
            }, {} as Record<string, any>);
        const elementOutputs: Record<string, Record<string, number>> = {};
        for (const element of elements) {
            if (!(element instanceof DrawnDesignElement)) continue;
            const outputs = element.getNumericExpressionOutputs();
            if (outputs.length) elementOutputs[element.id] = Object.fromEntries(outputs.map(output => [output.name, output.value]));
        }
        return [{ params: parameters }, { elements: elementOutputs }, { cad: this.expressionFunctionRegistry.getScope() }];
    }

    public getExpressionItemsInScopeForElementId(elementId: string): ExpressionScopeItem[] {
        return this.getExpressionItemsForElements(this.getElementsInScopeForElementId(elementId));
    }

    public getExpressionItemsForElements(elements: DesignElement[]): ExpressionScopeItem[] {
        const parameters: ExpressionScopeItem[] = elements
            .filter((element): element is DesignParameterElement => element instanceof DesignParameterElement && !!element.name)
            .map(element => ({
                kind: 'parameter',
                path: ValueExpression.getParameterVariableName(element.name),
                expression: ValueExpression.getParameterVariableName(element.name),
                displayName: element.name,
                description: element.description,
                value: element.getValue()
            }));
        const outputs: ExpressionScopeItem[] = elements.flatMap(element => {
            if (!(element instanceof DrawnDesignElement)) return [];
            return element.getNumericExpressionOutputs().map(output => ({
                kind: 'element-output' as const,
                path: `elements[${JSON.stringify(element.id)}].${output.name}`,
                expression: `elements[${JSON.stringify(element.id)}].${output.name}`,
                displayName: `${element.name || element.id} - ${output.displayName}`,
                description: output.description,
                value: output.value
            }));
        });
        return [...parameters, ...outputs, ...this.expressionFunctionRegistry.getItems()];
    }

    public getExpressionDependenciesForElementId(elementId: string, references: string[]): DesignElement[] {
        const scopeElements = this.getElementsInScopeForElementId(elementId);
        const dependencies = new Map<string, DesignElement>();
        for (const reference of references) {
            const parameterName = ValueExpression.getParameterName(reference);
            const parameter = parameterName
                ? scopeElements.find((element): element is DesignParameterElement =>
                    element instanceof DesignParameterElement && element.name === parameterName
                )
                : undefined;
            if (parameter) {
                dependencies.set(parameter.id, parameter);
                continue;
            }
            const outputReference = ValueExpression.getElementOutputDependency(reference);
            const source = outputReference
                ? scopeElements.find(element => element.id === outputReference.elementId)
                : undefined;
            if (source) dependencies.set(source.id, source);
        }
        return [...dependencies.values()];
    }

    public getOrderedUpdateListForElement(designElement: DesignElement): DesignElement[] {
        return this.designElementGraph.getOrderedUpdateListForElement(designElement, this.designElements);
    }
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

    resolveInputParameterValue(inputParameter: any, toolParameterId: string, elementId: string): any {
        // Find the tool parameter definition to check its type and expression support
        const toolParam = this.toolParameters?.find(p => p.id === toolParameterId);
        
        if (!toolParam) {
            return inputParameter;
        }

        if (toolParam.inputType === ToolInputParameterType.REFERENCEPOINT && inputParameter instanceof DrawnDesignElement) {
            return inputParameter.getReferencePointShape();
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
        // TODO Implement the creation of a new drawn design element based on the current drawing tool and its input parameters.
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
                            : shape instanceof ShapeGroup2D
                                ? [...shape.shapes.values()].find(child => child instanceof Arc2D)?.center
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

export abstract class DesignElement {
    id!: string;
    name!: string;
    description!: string;
    designServices!: DesignServicesContainer;
    designBoard?: DesignBoard | null = null;
    /**
     * The order in which this design element should be updated relative to other elements.
     * Lower values indicate earlier updates, while higher values indicate later updates.
     * 
     * TODO This is only for saving and re-importing design elements in the correct order.
     */
    updateOrderIndex!: number;
    constructor(init?: Partial<DesignElement>) {
        Object.assign(this, init);
    }

    //TODO Consider how to get dependancies out of the deisgn element and into the dependency graph or other management system.

    // TODO Design elements need a specific command to trigger updating based on dependancies - without triggering more updates (since we alreayd know the list)

    public abstract executeOrderedUpdate(sendEvents: boolean): void;
    public abstract toJSONForSave(orderInDesign: number): DesignElementJSON;
}

export type DesignInputParameterValue = string | number | boolean | ValueExpression | DesignElement | DesignElement[] | ReferencePoint2D | null | undefined;

export type DesignInputParameter = {
    id: string;
    value: DesignInputParameterValue;
    inputType?: DesignInputParameterType;
    [key: string]: any;
};

export type DesignElementJSON = {
    type: 'drawn-design-element' | 'design-parameter-element' | 'transform-operation-element' | 'pattern-piece-element';
    id: string;
    name: string;
    description: string;
    orderInDesign: number;
    [key: string]: any;
};

function serializeDesignValue(value: any, orderInDesign: number, seen = new WeakSet<object>()): any {
    if (value === null || value === undefined || typeof value !== 'object') return value;
    if (value instanceof ValueExpression) return value.toJSONForSave(orderInDesign);
    if (value instanceof DesignElement) return { type: 'design-element-reference', id: value.id };
    if (value instanceof ReferencePoint2D) {
        return value.label
            ? { type: 'design-element-reference', id: value.label }
            : { type: 'reference-point', x: value.point.x, y: value.point.y };
    }
    if (typeof value.id === 'string') return { type: 'design-element-reference', id: value.id };
    if (seen.has(value)) throw new Error('Cannot serialize a cyclic object without an ID.');
    seen.add(value);
    if (Array.isArray(value)) {
        const result = value.map(item => serializeDesignValue(item, orderInDesign, seen));
        seen.delete(value);
        return result;
    }
    const result: Record<string, any> = {};
    for (const [key, item] of Object.entries(value)) {
        if (key === 'designServices' || key === 'drawingTool' || key === 'designBoard') continue;
        result[key] = serializeDesignValue(item, orderInDesign, seen);
    }
    seen.delete(value);
    return result;
}

function restoreDesignValue(value: any, elementsById: Map<string, DesignElement>, designServices: DesignServicesContainer): any {
    if (value === null || value === undefined || typeof value !== 'object') return value;
    if (value.type === 'value-expression') {
        return ValueExpression.fromJSONForLoad(value, { designServices });
    }
    if (value.type === 'design-element-reference') {
        const reference = elementsById.get(value.id);
        if (!reference) throw new Error(`Missing referenced design element "${value.id}".`);
        return reference;
    }
    if (value.type === 'reference-point') {
        return new ReferencePoint2D(new Point2D(value.x, value.y));
    }
    if (Array.isArray(value)) return value.map(item => restoreDesignValue(item, elementsById, designServices));
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [
        key,
        restoreDesignValue(item, elementsById, designServices)
    ]));
}

function serializeOutputShape(shape: Shape2D | undefined): Record<string, any> | undefined {
    if (shape instanceof Polyline2D) {
        return {
            type: 'Polyline',
            start: { x: shape.start.x, y: shape.start.y },
            end: { x: shape.end.x, y: shape.end.y },
            segments: shape.segments.map(segment => serializeOutputShape(segment))
        };
    }
    if (shape instanceof Arc2D) {
        return {
            type: 'Arc',
            center: { x: shape.center.x, y: shape.center.y },
            radius: shape.radius,
            startAngleD: shape.startAngleD,
            endAngleD: shape.endAngleD,
            sweepDirection: shape.sweepDirection,
            isFullCircle: shape.isFullCircle
        };
    }
    if (shape instanceof Circle2D) {
        return { type: 'Circle', center: { x: shape.center.x, y: shape.center.y }, radius: shape.radius };
    }
    if (shape instanceof Line2D) {
        return {
            type: 'Line',
            start: { x: shape.start.x, y: shape.start.y },
            end: { x: shape.end.x, y: shape.end.y }
        };
    }
    if (shape instanceof ReferencePoint2D) {
        return { type: 'Point', point: { x: shape.point.x, y: shape.point.y }, pointRadius: shape.pointRadius };
    }
    if (shape instanceof Text2D) {
        return {
            type: 'Text',
            position: { x: shape.position.x, y: shape.position.y },
            text: shape.text,
            rotationD: shape.rotationD,
            mirrored: shape.mirrored,
            rotationPivot: shape.rotationPivot && { x: shape.rotationPivot.x, y: shape.rotationPivot.y }
        };
    }
    if (shape instanceof ShapeGroup2D) {
        const arcs = [...shape.shapes.entries()].filter(([, child]) => child instanceof Arc2D);
        return arcs.length
            ? { type: 'Group', shapes: Object.fromEntries(arcs.map(([key, child]) => [key, serializeOutputShape(child)])) }
            : undefined;
    }
    return undefined;
}

function restoreOutputShape(data: any): Shape2D | undefined {
    const point = (value: any) => Number.isFinite(value?.x) && Number.isFinite(value?.y)
        ? new Point2D(value.x, value.y)
        : undefined;
    const center = point(data?.center);
    if (data?.type === 'Arc' && center && Number.isFinite(data.radius) &&
        Number.isFinite(data.startAngleD) && Number.isFinite(data.endAngleD)) {
        return new Arc2D(center, data.radius, data.startAngleD, data.endAngleD,
            data.sweepDirection === -1 ? -1 : 1, data.isFullCircle === true);
    }
    if (data?.type === 'Circle' && center && Number.isFinite(data.radius)) {
        return new Circle2D(center, data.radius);
    }
    if (data?.type === 'Line') {
        const start = point(data.start);
        const end = point(data.end);
        if (start && end) return new Line2D(start, end);
    }
    if (data?.type === 'Polyline' && Array.isArray(data.segments)) {
        const start = point(data.start);
        const end = point(data.end);
        const segments = data.segments.map((segment: any) => restoreOutputShape(segment));
        if (start && end && segments.length > 0 && segments.every(
            (segment: Shape2D | undefined): segment is Line2D | Arc2D => segment instanceof Line2D || segment instanceof Arc2D
        )) {
            return new Polyline2D(start, end, segments);
        }
    }
    if (data?.type === 'Point') {
        const position = point(data.point);
        if (position) {
            const output = new ReferencePoint2D(position);
            if (Number.isFinite(data.pointRadius)) output.pointRadius = data.pointRadius;
            return output;
        }
    }
    if (data?.type === 'Text') {
        const position = point(data.position);
        if (position && typeof data.text === 'string') {
            return new Text2D(position, data.text, Number.isFinite(data.rotationD) ? data.rotationD : 0,
                data.mirrored === true, point(data.rotationPivot));
        }
    }
    if (data?.type === 'Group' && data.shapes && typeof data.shapes === 'object') {
        const shapes = new Map<string, Shape2D>();
        for (const [key, childData] of Object.entries(data.shapes)) {
            const child = restoreOutputShape(childData);
            if (child instanceof Arc2D) shapes.set(key, child);
        }
        if (shapes.size) return new ShapeGroup2D(shapes);
    }
    return undefined;
}

export class DrawnDesignElement extends DesignElement {
    // Additional properties and methods specific to drawn design elements can be added here
    drawingToolId!: string;
    drawingTool: DrawingTool | undefined;
    inputParameters!: DesignInputParameter[];
    referencePoint!: Point2D;
    referencePointLabelOffset: Point2D;
    designStyle: DesignStyle | undefined;
    designLayers: DesignLayer[] | undefined;
    localStyle: LineStyleDescriptor;
    outputShape: Shape2D | undefined;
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
        this.referencePointLabelOffset = new Point2D(
            Number.isFinite(init?.referencePointLabelOffset?.x) ? init!.referencePointLabelOffset.x : 0,
            Number.isFinite(init?.referencePointLabelOffset?.y) ? init!.referencePointLabelOffset.y : 0
        );
        this.designStyle = init?.designStyle;
        this.designLayers = init?.designLayers;
        this.localStyle = init?.localStyle ?? new LineStyleDescriptor({
            lineWidth: 1,
            lineColor: "#000000",
            dashStyle: ""
        });

        //NB Output shapes are not immediately calculated upon construction, they should be computed based on the drawing tool and input parameters when needed.

        // TODO Initialize the output shape based on the drawing tool and input parameters if possible (using the tool)

        // TODO Calculate the reference point based on the drawing tool and input parameters.
    }

    public setReferencePoint(point: Point2D) {
        this.referencePoint = point;
    };

    public setOutputShape(shape: Shape2D): void {
        this.outputShape = shape;
        this.outputShapeType = getDrawnDesignElementOutputShapeType(shape);
    }

    public getReferencePoint(): Point2D {
        if (this.outputShape instanceof ReferencePoint2D) return this.outputShape.point;
        return this.referencePoint;
    }

    public getReferencePointShape(): ReferencePoint2D | undefined {
        const point = this.getReferencePoint();
        if (!point) return undefined;
        const sourceShape = this.outputShape instanceof ReferencePoint2D ? this.outputShape : undefined;
        if (sourceShape?.label === this.id) return sourceShape;
        const referencePoint = new ReferencePoint2D(Point2D.fromPoint2D(point), this.id);
        if (sourceShape) {
            referencePoint.pointRadius = sourceShape.pointRadius;
            referencePoint.constructionShapes = sourceShape.constructionShapes;
        }
        return referencePoint;
    }

    public getNumericExpressionOutputs(): Array<{
        name: 'x' | 'y';
        displayName: string;
        description: string;
        value: number;
    }> {
        if (!this.hasReferencePoint()) return [];
        const point = this.getReferencePoint();
        return [
            { name: 'x', displayName: 'X coordinate', description: 'Reference point X coordinate', value: point.x },
            { name: 'y', displayName: 'Y coordinate', description: 'Reference point Y coordinate', value: point.y }
        ];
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
        if (typeof input.value === "string" && ValueExpression.isExpressionString(input.value)) {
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
        if (this.drawingTool) {
            this.updateInputParameters();
            //TODO implement some property logic to determine if the output shape has actually changed before updating it
            // Convert inputParameters from array format [{id, value}] to Record format {id: value} for tool execution
            const paramsAsRecord = this.convertInputParametersToRecord();
            const newOutputShape = this.drawingTool.execute(this, paramsAsRecord);
            this.setOutputShape(newOutputShape);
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
        return {
            type: 'drawn-design-element',
            id: this.id,
            name: this.name,
            description: this.description,
            orderInDesign,
            boardId: this.designBoard?.idPrefix,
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
            inputParameters: this.inputParameters.map(input => Object.fromEntries(
                Object.entries(input).map(([key, value]) => [key, serializeDesignValue(value, orderInDesign)])
            ))
        };
    }
}

export class TransformOperationElement extends DesignElement {
    operationToolId!: string;
    sourceElements: DrawnDesignElement[] = [];
    sourceElementIds: string[] = [];
    referenceElements: DrawnDesignElement[] = [];
    referenceElementIds: string[] = [];
    referenceElementParameterIds: string[] = [];
    parameters: Record<string, number> = {};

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
        const index = this.referenceElementParameterIds.indexOf(parameterId);
        if (index < 0) throw new Error(`Unknown transform reference parameter "${parameterId}".`);
        if (!element.hasReferencePoint()) throw new Error("The selected element has no reference point.");
        if (!this.designServices?.getElementsInScopeForElementId(this.id).includes(element)) {
            throw new Error("Transform reference points must be earlier elements in scope.");
        }
        this.referenceElements[index] = element;
        this.referenceElementIds[index] = element.id;
    }

    public setParameterValue(parameterId: string, value: number | string): void {
        if (!(parameterId in this.parameters)) throw new Error(`Unknown transform parameter "${parameterId}".`);
        const numericValue = typeof value === 'number' ? value : Number(value);
        if (!Number.isFinite(numericValue)) throw new Error(`${parameterId} must be a finite number.`);
        this.parameters[parameterId] = numericValue;
    }

    public executeOrderedUpdate(_sendEvents: boolean = false): void {
        const graph = this.designServices?.designElementGraph;
        if (!graph) return;
        graph.clearDependencies(this.id);
        const dependencies = new Map<string, DrawnDesignElement>();
        for (const source of [...this.sourceElements, ...this.referenceElements]) {
            if (this.designServices.designElements.includes(source)) dependencies.set(source.id, source);
        }
        for (const source of dependencies.values()) {
            graph.addDependency(this.id, source);
        }
    }

    public toJSONForSave(orderInDesign: number): DesignElementJSON {
        return {
            type: 'transform-operation-element',
            id: this.id,
            name: this.name,
            description: this.description,
            orderInDesign,
            boardId: this.designBoard?.idPrefix,
            operationToolId: this.operationToolId,
            sourceElementIds: this.sourceElements.map(element => element.id),
            referenceElementIds: this.referenceElements.map(element => element.id),
            referenceElementParameterIds: this.referenceElementParameterIds,
            parameters: serializeDesignValue(this.parameters, orderInDesign)
        };
    }
}

export type PatternPieceBoundaryDirection = 'forward' | 'reverse';
export type PatternPiecePathItem = {
    elementId: string;
    kind: 'point' | 'arc' | 'polyline' | 'text' | 'marker';
    direction: PatternPieceBoundaryDirection;
    element?: DrawnDesignElement;
};
export type PatternPieceFeatureRole = 'fold' | 'stitch';
export type PatternPieceFeature = {
    id: string;
    styleName?: string;
    role?: PatternPieceFeatureRole;
    pathItems: PatternPiecePathItem[];
};

export class PatternPieceElement extends DesignElement {
    boundarySegments: PatternPiecePathItem[] = [];
    quantity = 1;
    visible = true;
    includeInPrint = true;
    translationX = 0;
    translationY = 0;
    features: PatternPieceFeature[] = [];

    constructor(init?: Partial<PatternPieceElement>) {
        super(init);
        this.boundarySegments = init?.boundarySegments ?? [];
        this.quantity = init?.quantity ?? 1;
        this.visible = init?.visible ?? true;
        this.includeInPrint = init?.includeInPrint ?? true;
        this.translationX = init?.translationX ?? 0;
        this.translationY = init?.translationY ?? 0;
        this.features = init?.features ?? [];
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

    public getBoundingBox(textFontSizeMm = 4): BoundingBox2D | undefined {
        const items = [
            ...this.boundarySegments,
            ...this.features.flatMap(feature => feature.pathItems ?? [])
        ];
        if (!items.length) return undefined;

        const bounds: BoundingBox2D[] = [];
        for (const item of items) {
            const shape = item.element?.outputShape;
            if (item.kind === 'point' && shape instanceof ReferencePoint2D && item.element) {
                const point = item.element.getReferencePoint();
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
            } else if (item.kind === 'text' && shape instanceof Text2D) {
                bounds.push(getShapeBoundingBox(shape, textFontSizeMm));
            } else if (item.kind === 'marker' && isPrintedMarkerPointShape(shape)) {
                bounds.push(getShapeBoundingBox(shape, textFontSizeMm));
            } else {
                return undefined;
            }
        }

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
            boardId: this.designBoard?.idPrefix,
            boundarySegments: this.boundarySegments.map(({ elementId, kind, direction }) => ({ elementId, kind, direction })),
            quantity: this.quantity,
            visible: this.visible,
            includeInPrint: this.includeInPrint,
            translationX: this.translationX,
            translationY: this.translationY,
            features: this.features.map(feature => ({
                id: feature.id,
                role: feature.role,
                styleName: feature.styleName,
                pathItems: feature.pathItems.map(({ elementId, kind, direction }) => ({ elementId, kind, direction }))
            }))
        };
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


export class DesignBoard {
    boardName!: string;
    idPrefix!: string;
    idGenerator: IdGenerator;

    constructor(init?: Partial<DesignBoard>) {
        Object.assign(this, init);
        this.idGenerator = new IdGenerator(this.idPrefix);
       
        // TODO initialise the idGenerator with the correct nextId (based on the existing design elements)
    }

    public getNextElementId(): string {
        return this.idGenerator.generateId();
    }

    public toJSONForSave(): { boardName: string; idPrefix: string } {
        return { boardName: this.boardName, idPrefix: this.idPrefix };
    }

    public static fromJSONForLoad(data: { boardName: string; idPrefix: string }): DesignBoard {
        return new DesignBoard({ boardName: data.boardName, idPrefix: data.idPrefix });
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
    elementLabelFontFormat: FontFaceProperties = new FontFaceProperties({ sizeMm: 3 });
    textElementFontFormat: FontFaceProperties = new FontFaceProperties({ sizeMm: 5 });
    printedOutputOptions: PrintedOutputOptions = new PrintedOutputOptions();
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
        this.layers = this.layers ?? new Array<DesignLayer>();
        this.styles = this.styles ?? new Array<DesignStyle>();
        this.designBoards = this.designBoards ?? new Array<DesignBoard>();
        this.designElements = this.designElements ?? new Array<DesignElement>();
        const parameters = this.designElements.filter(element => element instanceof DesignParameterElement);
        const otherElements = this.designElements.filter(element => !(element instanceof DesignParameterElement));
        this.designElements.splice(0, this.designElements.length, ...parameters, ...otherElements);
        this.elementLabelFontFormat = new FontFaceProperties({
            type: this.elementLabelFontFormat?.type ?? 'sans-serif',
            sizeMm: this.elementLabelFontFormat?.sizeMm ?? 3,
            color: this.elementLabelFontFormat?.color ?? '#172321'
        });
        this.textElementFontFormat = new FontFaceProperties({
            type: this.textElementFontFormat?.type ?? 'sans-serif',
            sizeMm: this.textElementFontFormat?.sizeMm ?? 5,
            color: this.textElementFontFormat?.color ?? '#172321'
        });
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

    public deleteDesignBoard(designBoardName: string): void {
        this.designBoards = this.designBoards.filter(board => board.boardName !== designBoardName);
        //Update the boardPrefixGenerator after deletion
        this.boardPrefixGenerator.calculateNextPrefix(this.designBoards.map(board => board.idPrefix));
    }


    public newDesignBoard(name: string): DesignBoard {
        let prefix = this.boardPrefixGenerator.generatePrefix();
        const newBoard = new DesignBoard({ boardName: name, idPrefix: prefix });
        this.addDesignBoard(newBoard);
        // TODO Add a Absolute point to serve as an initial reference point 
        let tpaTool = this.designServices.toolLibrary.find(tool => tool.id === 'TPA');
        if (tpaTool) {
            this.addNewDrawnDesignElement(tpaTool, newBoard);
        } else {
            console.log(this.designServices);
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

    //TODO Add in function to add/remove/create design elements
    public addNewDrawnDesignElement(withDrawingTool: DrawingTool, onBoard: DesignBoard): DesignElement { 
        // TODO consider if this needs to be done in the design file instead
        const designElement = withDrawingTool.createNewDesignElement(onBoard);
        this.addDesignElement(designElement);
        return designElement;
    }

    public addTransformOperationElement(
        operationToolId: string,
        sourceElements: DrawnDesignElement[],
        parameters: Record<string, number>,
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
        return {
            formatVersion: 1,
            designName: this.designName,
            layers: this.layers.map(layer => ({ layerName: layer.layerName, visible: layer.visible })),
            styles: this.styles.map(style => ({
                styleName: style.styleName,
                styleDescriptor: serializeDesignValue(style.styleDescriptor, 0)
            })),
            elementLabelFontFormat: { ...this.elementLabelFontFormat },
            textElementFontFormat: { ...this.textElementFontFormat },
            printedOutputOptions: {
                ...this.printedOutputOptions,
                margins: { ...this.printedOutputOptions.margins }
            },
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
        const data = typeof json === 'string' ? JSON.parse(json) : json;
        const designBoards: DesignBoard[] = (data.designBoards ?? []).map((board: any) => DesignBoard.fromJSONForLoad(board));
        const boardsById = new Map<string, DesignBoard>(designBoards.map(board => [board.idPrefix, board]));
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
                return new TransformOperationElement({
                    id: element.id,
                    name: element.name,
                    description: element.description,
                    updateOrderIndex: orderInDesign,
                    designBoard: element.boardId ? boardsById.get(element.boardId) ?? null : null,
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
                    designBoard: element.boardId ? boardsById.get(element.boardId) ?? null : null,
                    designServices,
                    boundarySegments: (element.boundarySegments ?? []).map((segment: any) => ({
                        elementId: segment.elementId,
                        kind: segment.kind,
                        direction: segment.direction
                    })),
                    quantity: element.quantity ?? 1,
                    visible: element.visible ?? true,
                    includeInPrint: element.includeInPrint ?? true,
                    translationX: element.translationX ?? 0,
                    translationY: element.translationY ?? 0,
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
                designBoard: element.boardId ? boardsById.get(element.boardId) ?? null : null,
                designServices,
                drawingToolId: element.drawingToolId,
                drawingTool,
                referencePoint: savedReferencePoint,
                outputShape,
                outputShapeType: element.outputShape?.type,
                designStyle: element.designStyleName ? stylesByName.get(element.designStyleName) : undefined,
                designLayers: (element.designLayerNames ?? []).map((name: string) => layersByName.get(name)).filter(Boolean),
                referencePointLabelOffset: new Point2D(
                    Number.isFinite(element.referencePointLabelOffset?.x) ? element.referencePointLabelOffset.x : 0,
                    Number.isFinite(element.referencePointLabelOffset?.y) ? element.referencePointLabelOffset.y : 0
                ),
                localStyle: new LineStyleDescriptor(element.localStyle),
                inputParameters: []
            });
        });

        const designFile = new DesignFile({
            designName: data.designName,
            layers,
            styles,
            elementLabelFontFormat: data.elementLabelFontFormat,
            textElementFontFormat: data.textElementFontFormat,
            printedOutputOptions: data.printedOutputOptions,
            designBoards,
            designElements: elements,
            designServices,
            missingDrawingToolIds: [...missingDrawingToolIds]
        }, false);
        const elementsById = new Map<string, DesignElement>(elements.map(element => [element.id, element]));
        const unavailableElementIds = new Set(elements
            .filter((element): element is DrawnDesignElement =>
                element instanceof DrawnDesignElement && !!element.drawingTool?.isMissingTool
            )
            .map(element => element.id));

        orderedRecords.forEach(({ element }: { element: any; originalOrder: number }) => {
            const restoredElement = elementsById.get(element.id);
            if (restoredElement instanceof PatternPieceElement) {
                const restorePathItems = (items: PatternPiecePathItem[]) => items.map(item => {
                    const sourceElement = elementsById.get(item.elementId);
                    if (!(sourceElement instanceof DrawnDesignElement)) {
                        throw new Error(`Missing pattern piece geometry element "${item.elementId}".`);
                    }
                    const kind = sourceElement.outputShape instanceof ReferencePoint2D ? 'point'
                        : sourceElement.outputShape instanceof Arc2D ? 'arc'
                            : sourceElement.outputShape instanceof Polyline2D ? 'polyline'
                            : undefined;
                    if ((!kind || kind !== item.kind) && !unavailableElementIds.has(sourceElement.id)) {
                        throw new Error(`Unsupported pattern piece geometry element "${item.elementId}".`);
                    }
                    return { ...item, element: sourceElement };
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
                restoredElement.parameters = restoreDesignValue(element.parameters ?? {}, elementsById, designServices);
            } else if (restoredElement instanceof DrawnDesignElement) {
                restoredElement.inputParameters = (element.inputParameters ?? []).map((input: any) =>
                    Object.fromEntries(Object.entries(input).map(([key, value]) => [
                        key,
                        restoreDesignValue(value, elementsById, designServices)
                    ]))
                );
            }
            if (restoredElement instanceof DrawnDesignElement) {
                restoredElement.updateInputParameters();
                const hasUnavailableDependency = designServices.designElementGraph
                    .getDependencies(restoredElement.id)
                    .some(dependency => unavailableElementIds.has(dependency.id));
                if (hasUnavailableDependency && !restoredElement.drawingTool?.isMissingTool) {
                    unavailableElementIds.add(restoredElement.id);
                    return;
                }
                restoredElement.executeOrderedUpdate(false);
                if (restoredElement.drawingTool?.isMissingTool) unavailableElementIds.add(restoredElement.id);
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