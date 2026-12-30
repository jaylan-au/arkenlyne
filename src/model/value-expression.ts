import { DesignServicesContainer } from "./model";
import * as math from 'mathjs/number';

const reservedMathJsExpressionMembers = new Set([
    'all', 'compile', 'config', 'create', 'derivative', 'evaluate', 'help', 'import',
    'parse', 'parser', 'resolve', 'simplify', 'typed'
]);
const mathNamespace: Record<string, unknown> = {};
for (const [name, value] of Object.entries(math)) {
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !reservedMathJsExpressionMembers.has(name) &&
        (typeof value === 'function' || typeof value === 'number')) {
        mathNamespace[name] = value;
    }
}
Object.assign(mathNamespace, {
    PI: math.pi,
    E: math.e,
    Infinity,
    NaN,
    true: true,
    false: false
});

export interface ValueExpressionJSON {
    type: 'value-expression';
    expression: string;
    orderInDesign: number;
}

export class ValueExpression {
    private static expressionIdentifier = "=";
    private static parameterNamespace = "params";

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

    public static getParameterVariableName(name: string): string {
        return `${this.parameterNamespace}.${name}`;
    }

    public static getParameterName(variableName: string): string | undefined {
        const match = /^params\.([A-Za-z_][A-Za-z0-9_]*)$/.exec(variableName);
        return match?.[1];
    }

    public static getElementOutputDependency(reference: string): { elementId: string; output: 'x' | 'y' | 'length' | 'count' } | undefined {
        const match = /^elements\[("(?:[^"\\]|\\.)*")\]\.(x|y|length|count)$/.exec(reference);
        if (!match) return undefined;
        try {
            const elementId = JSON.parse(match[1]);
            return typeof elementId === 'string'
                ? { elementId, output: match[2] as 'x' | 'y' | 'length' | 'count' }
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
                if (node.type !== 'AccessorNode' || node.object?.type !== 'SymbolNode' ||
                    node.object.name !== ValueExpression.parameterNamespace ||
                    node.index?.dimensions?.length !== 1 ||
                    node.index.dimensions[0]?.type !== 'ConstantNode' ||
                    ValueExpression.getParameterVariableName(node.index.dimensions[0].value) !== previousVariable) return node;
                changed = true;
                return math.parse(nextVariable);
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
        const evaluatedExpression = this.expressionString.replace(/[\u0000-\u001F\u007F]/g, '');
        const combinedScope: Record<string, any> = { params: {} };
        for (const scopeObj of scope) {
            const { params, ...otherValues } = scopeObj;
            Object.assign(combinedScope, otherValues);
            if (scopeObj.params) {
                combinedScope.params = { ...combinedScope.params, ...params };
            }
        }
        combinedScope.math = mathNamespace;
        combinedScope.pi = math.pi;
        this.dependsOn = this.extractVariablesFromExpression(evaluatedExpression, combinedScope);
        this.errorMessage = undefined;

        try {
            const unresolvedParameter = this.getUnresolvedParameter(evaluatedExpression, combinedScope);
            if (unresolvedParameter) {
                throw new Error(`Undefined parameter ${unresolvedParameter}`);
            }
            this.validateUnqualifiedMathConstants(evaluatedExpression);
            const result = math.evaluate(evaluatedExpression, combinedScope);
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

    private validateUnqualifiedMathConstants(expression: string): void {
        let unqualifiedConstant: string | undefined;
        math.parse(expression).traverse((node: any) => {
            if (node.type === 'SymbolNode' && node.name !== 'pi' &&
                Object.prototype.hasOwnProperty.call(mathNamespace, node.name) &&
                typeof mathNamespace[node.name] !== 'function') {
                unqualifiedConstant ??= node.name;
            }
            if (node.type === 'ConstantNode' &&
                ((typeof node.value === 'number' && !Number.isFinite(node.value)) ||
                    typeof node.value === 'boolean')) {
                unqualifiedConstant ??= String(node.value);
            }
        });
        if (unqualifiedConstant) {
            throw new Error(`Math.js constants must use the math namespace, except for pi. Use math.${unqualifiedConstant}.`);
        }
    }

    private extractVariablesFromExpression(expression: string, scope: Record<string, any>): string[] {
        try {
            const variables = new Set<string>();
            math.parse(expression).traverse((node: any) => {
                if (node.type === 'AccessorNode' && node.object?.type === 'SymbolNode' &&
                    node.object.name === ValueExpression.parameterNamespace &&
                    node.index?.dimensions?.length === 1 && node.index.dimensions[0]?.type === 'ConstantNode' &&
                    typeof node.index.dimensions[0].value === 'string') {
                    const parameterName = node.index.dimensions[0].value;
                    if (Object.prototype.hasOwnProperty.call(scope.params ?? {}, parameterName)) {
                        variables.add(ValueExpression.getParameterVariableName(parameterName));
                    }
                    return;
                }

                if (node.type !== 'AccessorNode' || node.object?.type !== 'AccessorNode' ||
                    node.object.object?.type !== 'SymbolNode' || node.object.object.name !== 'elements') return;

                const elementIdNode = node.object.index?.dimensions?.[0];
                const outputNode = node.index?.dimensions?.[0];
                if (elementIdNode?.type !== 'ConstantNode' || typeof elementIdNode.value !== 'string' ||
                    outputNode?.type !== 'ConstantNode' || !['x', 'y', 'length', 'count'].includes(outputNode.value)) return;

                const outputScope = scope.elements?.[elementIdNode.value];
                if (outputNode.value === 'length' || outputNode.value === 'count' ||
                    (outputScope && Object.prototype.hasOwnProperty.call(outputScope, outputNode.value))) {
                    variables.add(`elements[${JSON.stringify(elementIdNode.value)}].${outputNode.value}`);
                }
            });
            return [...variables];
        } catch (error) {
            // If we can't extract variables, return empty array
            return [];
        }
    }

    private getUnresolvedParameter(expression: string, scope: Record<string, any>): string | undefined {
        try {
            let unresolvedParameter: string | undefined;
            math.parse(expression).traverse((node: any) => {
                if (unresolvedParameter || node.type !== 'AccessorNode' || node.object?.type !== 'SymbolNode' ||
                    node.object.name !== ValueExpression.parameterNamespace ||
                    node.index?.dimensions?.length !== 1 || node.index.dimensions[0]?.type !== 'ConstantNode' ||
                    typeof node.index.dimensions[0].value !== 'string') return;
                const parameterName = node.index.dimensions[0].value;
                if (!Object.prototype.hasOwnProperty.call(scope.params ?? {}, parameterName)) {
                    unresolvedParameter = parameterName;
                }
            });
            return unresolvedParameter;
        } catch {
            return undefined;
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
