import { DesignServicesContainer } from "./model";
import * as math from 'mathjs/number';


export class ValueExpression {
    private static expressionIdentifier = "=";

    expressionString: string = "";
    evaluatedSuccessfully: boolean = false;
    // Indicates whether the expression needs to be evaluated, i.e., if it has changed since the last evaluation (successfully or not)
    needsEvaluation: boolean = true;
    lastEvaluatedValue?: number | undefined;
    errorMessage?: string;
    designServices!: DesignServicesContainer;
    // TODO remove the local depends on and post into the designService container (or push up to the design element)
    dependsOn!: string[];

    public static setExpressionIdentifier(identifier: string): void {
        if (!identifier) {
            throw new Error("The expression identifier must not be empty.");
        }
        this.expressionIdentifier = identifier;
    }

    public static getExpressionIdentifier(): string {
        return this.expressionIdentifier;
    }

    public static isExpressionString(value: unknown): value is string {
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

    public setExpressionString(expressionString: string): void {
        this.expressionString = ValueExpression.isExpressionString(expressionString)
            ? expressionString.slice(ValueExpression.getExpressionIdentifier().length)
            : expressionString;
        this.needsEvaluation = true;
        this.errorMessage = undefined;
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
            const variables = math.parse(expression)
                .filter((node: any) => node.type === 'SymbolNode' && Object.prototype.hasOwnProperty.call(scope, node.name))
                .map((node: any) => node.name);
            return [...new Set(variables)]; // Remove duplicates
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
