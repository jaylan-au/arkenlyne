import { DesignServicesContainer } from "./model";
import * as math from 'mathjs';


export class ValueExpression {
    private static expressionIdentifier = "=";

    expressionString: string = "";
    evaluatedSuccessfully: boolean = false;
    // Indicates whether the expression needs to be evaluated, i.e., if it has changed since the last evaluation (successfully or not)
    needsEvaluation: boolean = true;
    lastEvaluatedValue?: number | undefined;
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

        try {
            // Evaluate the expression using mathjs
            const result = math.evaluate(this.expressionString, combinedScope);
            
            // Ensure result is a number
            const numericResult = typeof result === 'number' ? result : Number(result);
            
            if (isNaN(numericResult)) {
                this.evaluatedSuccessfully = false;
                return undefined;
            }

            this.lastEvaluatedValue = numericResult;
            this.evaluatedSuccessfully = true;
            
        } catch (error) {
            // If evaluation fails, mark as unsuccessful but keep last known value
            this.evaluatedSuccessfully = false;
            this.lastEvaluatedValue = undefined;
        }

        this.needsEvaluation = false; // Mark as evaluated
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
