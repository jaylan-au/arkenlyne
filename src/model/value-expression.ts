import { DesignServicesContainer } from "./model";
import * as math from 'mathjs/number';

export interface ValueExpressionJSON {
    type: 'value-expression';
    expression: string;
    orderInDesign: number;
}

export class ValueExpression {
    private static expressionIdentifier = "=";
    private static parameterIdentifier = "$";

    expressionString: string = "";
    evaluatedSuccessfully: boolean = false;
    // Indicates whether the expression needs to be evaluated, i.e., if it has changed since the last evaluation (successfully or not)
    needsEvaluation: boolean = true;
    lastEvaluatedValue?: number | undefined;
    errorMessage?: string;
    designServices!: DesignServicesContainer;
    // TODO remove the local depends on and post into the designService container (or push up to the design element)
    dependsOn!: string[];
    orderInDesign = 0;

    public static setExpressionIdentifier(identifier: string): void {
        if (!identifier) {
            throw new Error("The expression identifier must not be empty.");
        }
        this.expressionIdentifier = identifier;
    }

    public static getExpressionIdentifier(): string {
        return this.expressionIdentifier;
    }

    public static setParameterIdentifier(identifier: string): void {
        if (identifier.length !== 1) {
            throw new Error("The parameter identifier must be a single character.");
        }
        this.parameterIdentifier = identifier;
    }

    public static getParameterIdentifier(): string {
        return this.parameterIdentifier;
    }

    public static getParameterVariableName(name: string): string {
        return `${this.parameterIdentifier}${name}`;
    }

    public static getParameterName(variableName: string): string | undefined {
        return variableName.startsWith(this.parameterIdentifier)
            ? variableName.slice(this.parameterIdentifier.length)
            : undefined;
    }

    public static getElementOutputDependency(reference: string): { elementId: string; output: 'x' | 'y' } | undefined {
        const match = /^elements\[("(?:[^"\\]|\\.)*")\]\.([xy])$/.exec(reference);
        if (!match) return undefined;
        try {
            const elementId = JSON.parse(match[1]);
            return typeof elementId === 'string'
                ? { elementId, output: match[2] as 'x' | 'y' }
                : undefined;
        } catch {
            return undefined;
        }
    }

    public static isExpressionString(value: unknown): boolean {
        return typeof value === "string" && value.startsWith(this.expressionIdentifier);
    }

    public static fromInputString(value: string, init?: Partial<ValueExpression>): ValueExpression {
        const expression = this.isExpressionString(value)
            ? value.slice(this.expressionIdentifier.length)
            : value;
        return new ValueExpression(expression, init);
    }

    constructor(expressionString: string, init?: Partial<ValueExpression>) {
        Object.assign(this, init);
        this.dependsOn = new Array<string>();
        this.expressionString = ValueExpression.isExpressionString(expressionString)
            ? expressionString.slice(ValueExpression.getExpressionIdentifier().length)
            : expressionString;
        this.needsEvaluation = true;
    }

    public getExpressionString(): string {
        return `${ValueExpression.getExpressionIdentifier()}${this.expressionString}`;
    }

    public toJSONForSave(orderInDesign = this.orderInDesign): ValueExpressionJSON {
        this.orderInDesign = orderInDesign;
        return {
            type: 'value-expression',
            expression: this.expressionString,
            orderInDesign
        };
    }

    public static fromJSONForLoad(data: ValueExpressionJSON, init?: Partial<ValueExpression>): ValueExpression {
        const valueExpression = new ValueExpression(data.expression, init);
        valueExpression.orderInDesign = data.orderInDesign;
        return valueExpression;
    }

    public setExpressionString(expressionString: string): void {
        this.expressionString = ValueExpression.isExpressionString(expressionString)
            ? expressionString.slice(ValueExpression.getExpressionIdentifier().length)
            : expressionString;
        this.needsEvaluation = true;
        this.errorMessage = undefined;
    }

    public renameParameterReference(previousName: string, nextName: string): boolean {
        if (!previousName || previousName === nextName) return false;

        const previousVariable = ValueExpression.getParameterVariableName(previousName);
        const nextVariable = ValueExpression.getParameterVariableName(nextName);
        let changed = false;
        try {
            const renamedExpression = math.parse(this.expressionString).transform((node: any) => {
                if (node.type !== 'SymbolNode' || node.name !== previousVariable) return node;
                const replacement = node.clone();
                replacement.name = nextVariable;
                changed = true;
                return replacement;
            });
            if (changed) this.setExpressionString(renamedExpression.toString());
        } catch {
            return false;
        }
        return changed;
    }

    public setExpressionStringAndEvaluate(expressionString: string, scope: Record<string, any>[]): number | undefined {
        this.setExpressionString(expressionString);
        return this.evaluate(scope);
    }

    public evaluate(scope: Record<string, any>[]): number | undefined {
        const combinedScope: Record<string, any> = {};
        for (const scopeObj of scope) {
            Object.assign(combinedScope, scopeObj);
        }
        this.dependsOn = this.extractVariablesFromExpression(this.expressionString, combinedScope);
        this.errorMessage = undefined;

        try {
            const result = math.evaluate(this.expressionString, combinedScope);
            if (typeof result !== 'number' || !Number.isFinite(result)) {
                throw new Error('Expression must evaluate to a finite number.');
            }

            this.lastEvaluatedValue = result;
            this.evaluatedSuccessfully = true;
        } catch (error) {
            this.evaluatedSuccessfully = false;
            this.lastEvaluatedValue = undefined;
            this.errorMessage = error instanceof Error ? error.message : 'Expression could not be evaluated.';
        }

        this.needsEvaluation = false;
        return this.lastEvaluatedValue;
    }

    private extractVariablesFromExpression(expression: string, scope: Record<string, any>): string[] {
        try {
            const variables = new Set<string>();
            math.parse(expression).traverse((node: any) => {
                if (node.type === 'SymbolNode' &&
                    ValueExpression.getParameterName(node.name) !== undefined &&
                    Object.prototype.hasOwnProperty.call(scope, node.name)) {
                    variables.add(node.name);
                    return;
                }

                if (node.type !== 'AccessorNode' || node.object?.type !== 'AccessorNode' ||
                    node.object.object?.type !== 'SymbolNode' || node.object.object.name !== 'elements') return;

                const elementIdNode = node.object.index?.dimensions?.[0];
                const outputNode = node.index?.dimensions?.[0];
                if (elementIdNode?.type !== 'ConstantNode' || typeof elementIdNode.value !== 'string' ||
                    outputNode?.type !== 'ConstantNode' || !['x', 'y'].includes(outputNode.value)) return;

                const outputScope = scope.elements?.[elementIdNode.value];
                if (outputScope && Object.prototype.hasOwnProperty.call(outputScope, outputNode.value)) {
                    variables.add(`elements[${JSON.stringify(elementIdNode.value)}].${outputNode.value}`);
                }
            });
            return [...variables];
        } catch (error) {
            // If we can't extract variables, return empty array
            return [];
        }
    }

    public getValue(): number | undefined {
        return this.lastEvaluatedValue;
    }

    public isExpressionValid(): boolean {
        return !this.needsEvaluation && this.evaluatedSuccessfully;
    }

    public dependsOnElements(): string[] {
        return this.dependsOn;
    }
}
