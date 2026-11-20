export type ExpressionFunctionDefinition = {
    path: string;
    displayName: string;
    description?: string;
    signature: string;
    parameters?: Array<{
        name: string;
        type?: string;
        description: string;
        optional?: boolean;
        defaultValue?: string | number | boolean;
    }>;
    examples?: Array<{
        expression: string;
        description?: string;
    }>;
    implementation: (...args: number[]) => number;
};

export type ExpressionScopeItem = {
    kind: 'parameter' | 'element-output' | 'function';
    path: string;
    expression: string;
    displayName: string;
    description?: string;
    signature?: string;
    value?: number;
    formula?: string;
};

export type ExpressionFunctionItem = ExpressionScopeItem & {
    kind: 'function';
    signature: string;
};

const unsafePathSegments = new Set([
    '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__',
    '__proto__', 'constructor', 'hasOwnProperty', 'isPrototypeOf', 'propertyIsEnumerable',
    'toLocaleString', 'toString', 'valueOf'
]);

export class ExpressionFunctionRegistry {
    private readonly definitions = new Map<string, ExpressionFunctionDefinition>();

    public register(definition: ExpressionFunctionDefinition): void {
        const pathParts = definition.path.split('.');
        if (!pathParts.length || pathParts.some(part =>
            !/^[A-Za-z_][A-Za-z0-9_]*$/.test(part) || unsafePathSegments.has(part)
        )) {
            throw new Error('Expression function paths must contain safe identifier segments.');
        }
        if (!definition.displayName.trim() || !definition.signature.trim()) {
            throw new Error('Expression functions require a display name and signature.');
        }
        if (typeof definition.implementation !== 'function') {
            throw new Error('Expression function implementation must be callable.');
        }
        if ([...this.definitions.keys()].some(path => path === definition.path ||
            path.startsWith(`${definition.path}.`) || definition.path.startsWith(`${path}.`)
        )) {
            throw new Error(`Expression function path "${definition.path}" is already registered or conflicts with another path.`);
        }
        this.definitions.set(definition.path, { ...definition });
    }

    public getScope(): Record<string, unknown> {
        const scope: Record<string, any> = {};
        for (const definition of this.definitions.values()) {
            const parts = definition.path.split('.');
            let namespace = scope;
            for (const part of parts.slice(0, -1)) {
                namespace[part] ??= {};
                namespace = namespace[part];
            }
            namespace[parts[parts.length - 1]] = definition.implementation;
        }
        return scope;
    }

    public getItems(): ExpressionFunctionItem[] {
        return [...this.definitions.values()].map(definition => ({
            kind: 'function',
            path: definition.path,
            expression: `cad.${definition.path}(`,
            displayName: definition.displayName,
            description: definition.description,
            signature: definition.signature
        }));
    }
}