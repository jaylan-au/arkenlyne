import { DesignParameterElement, DesignServicesContainer } from "../model";
import { type ExpressionScopeItem } from "../expression-functions";
import { type ValueExpression } from "../value-expression";

export interface ValueExpressionContext {
    valueExpression: ValueExpression;
    scope: Record<string, any>[];
}

export interface ExpressionBuilderContext {
    scope: Record<string, any>[];
    items: ExpressionScopeItem[];
}

export function getValueExpressionContextForElementId(
    designServices: DesignServicesContainer,
    elementId: string
): ValueExpressionContext | undefined {
    const designElement = designServices.designElements.find(element => element.id === elementId);
    if (!(designElement instanceof DesignParameterElement)) return undefined;

    return {
        valueExpression: designElement.valueExpression,
        scope: designServices.getExpressionScopeForElementId(elementId)
    };
}

export function getExpressionBuilderContextForElementId(
    designServices: DesignServicesContainer,
    elementId: string
): ExpressionBuilderContext | undefined {
    const designElement = designServices.designElements.find(element => element.id === elementId);
    if (!designElement) return undefined;
    return {
        scope: designServices.getExpressionScopeForElementId(elementId),
        items: designServices.getExpressionItemsInScopeForElementId(elementId)
    };
}

export function getExpressionBuilderContextForNewDesignParameter(
    designServices: DesignServicesContainer
): ExpressionBuilderContext {
    const parameters = designServices.designElements.filter(
        (element): element is DesignParameterElement => element instanceof DesignParameterElement
    );
    return {
        scope: designServices.getExpressionScopeForElements(parameters),
        items: designServices.getExpressionItemsForElements(parameters)
    };
}
