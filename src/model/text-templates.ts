const parameterReferencePattern = /\{\{params\.([A-Za-z_][A-Za-z0-9_]*)\}\}/g;

export type ParameterTextTemplateResult = {
    value: string;
    errors: string[];
};

export function getParameterValuesFromScope(scope: Record<string, any>[]): Record<string, unknown> {
    return scope.reduce((values, scopeItem) => Object.assign(values, scopeItem.params), {});
}

export function getParameterTextTemplateReferences(template: string): string[] {
    const references = new Set<string>();
    for (const match of template.matchAll(parameterReferencePattern)) {
        references.add(`params.${match[1]}`);
    }
    return [...references];
}

export function resolveParameterTextTemplate(
    template: string,
    parameterValues: Record<string, unknown>
): ParameterTextTemplateResult {
    const errors = new Set<string>();
    const value = template.replace(parameterReferencePattern, (reference, name: string) => {
        const parameterValue = parameterValues[name];
        if (typeof parameterValue !== 'number' || !Number.isFinite(parameterValue)) {
            errors.add(`Parameter "${name}" is unavailable.`);
            return reference;
        }
        return String(parameterValue);
    });
    return { value, errors: [...errors] };
}

export function renameParameterTextTemplateReference(
    template: string,
    previousName: string,
    nextName: string
): string {
    if (!previousName || previousName === nextName) return template;
    return template.replace(parameterReferencePattern, (reference, name: string) =>
        name === previousName ? `{{params.${nextName}}}` : reference
    );
}
