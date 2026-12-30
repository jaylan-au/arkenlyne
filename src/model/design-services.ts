import mitt from "mitt";
import type { DrawingTool } from "./model";
import type { DesignElement } from "./design-element";
import { DrawnDesignElement, DesignParameterElement } from "./model";
import { ExpressionFunctionRegistry, type ExpressionScopeItem } from "./expression-functions";
import { ValueExpression } from "./value-expression";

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
        const affectedIds: string[] = [];
        const affected = new Set<string>();
        const elementsById = new Map(designElements.map(element => [element.id, element]));

        const collectAffected = (id: string) => {
            if (affected.has(id)) return;
            affected.add(id);
            affectedIds.push(id);
            for (const dependant of this.getDependants(id)) collectAffected(dependant.id);
        };
        collectAffected(elementId);

        const pendingDependencies = new Map<string, number>();
        for (const id of affectedIds) {
            const dependencies = new Set(
                this.getDependencies(id)
                    .filter(dependency => affected.has(dependency.id))
                    .map(dependency => dependency.id)
            );
            pendingDependencies.set(id, dependencies.size);
        }

        const ready = affectedIds.filter(id => pendingDependencies.get(id) === 0);
        const result: DesignElement[] = [];
        const processed = new Set<string>();
        for (let index = 0; index < ready.length; index++) {
            const id = ready[index];
            if (processed.has(id)) continue;
            processed.add(id);
            const element = elementsById.get(id);
            if (element) result.push(element);

            const updatedDependants = new Set(this.getDependants(id).map(dependant => dependant.id));
            for (const dependantId of updatedDependants) {
                if (!affected.has(dependantId) || processed.has(dependantId)) continue;
                const pendingCount = pendingDependencies.get(dependantId)! - 1;
                pendingDependencies.set(dependantId, pendingCount);
                if (pendingCount === 0) ready.push(dependantId);
            }
        }

        // Keep cyclic or incomplete graph entries deterministic; valid designs are acyclic.
        for (const id of affectedIds) {
            if (processed.has(id)) continue;
            const element = elementsById.get(id);
            if (element) result.push(element);
        }
        return result;
    }

    public getOrderedUpdateListForElement(designElement: DesignElement, designElements: DesignElement[] = []): DesignElement[] {
        return this.getOrderedUpdateListForId(designElement.id, [designElement, ...designElements]);
    }
}

/**
 * Resolves the available scope for a given design element within the design environment.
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
    'UndoRedo:StateChanged': { undoAvailable: boolean; redoAvailable: boolean };
    'UndoRedo:HistoryInvalidated': { reason: string };
    'UndoRedo:ActionFailed': { reason: string };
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
    lengthExpressionOutputsEnabled = true;

    //TODO Add a mathjs reference here so we only create it once and reuse it throughout the design environment.
    emitter: ReturnType<typeof mitt<DesignServicesEvents>> = mitt<DesignServicesEvents>();

    constructor(init?: Partial<DesignServicesContainer>) {
        this.designElements = init?.designElements ?? [];
        this.toolLibrary = init?.toolLibrary ?? [];
        this.expressionFunctionRegistry = init?.expressionFunctionRegistry ?? new ExpressionFunctionRegistry();
        this.lengthExpressionOutputsEnabled = init?.lengthExpressionOutputsEnabled ?? true;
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
                value: element.getValue(),
                formula: element.getExpressionString()
            }));
        const outputs: ExpressionScopeItem[] = elements.flatMap(element => {
            if (!(element instanceof DrawnDesignElement)) return [];
            return element.getNumericExpressionOutputs().map(output => ({
                kind: 'element-output' as const,
                path: `elements[${JSON.stringify(element.id)}].${output.name}`,
                expression: `elements[${JSON.stringify(element.id)}].${output.name}`,
                displayName: `${element.getDisplayName()} - ${output.displayName}`,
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
