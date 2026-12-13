export const RESERVED_EXPRESSION_NAMES = ["cad", "math", "elements", "params"] as const;

const reservedExpressionNames = new Set<string>(RESERVED_EXPRESSION_NAMES);

export function getReservedExpressionNameError(name: string): string | undefined {
    const normalizedName = name.trim().toLowerCase();
    return reservedExpressionNames.has(normalizedName)
        ? `The name "${name.trim()}" is reserved for expressions.`
        : undefined;
}
