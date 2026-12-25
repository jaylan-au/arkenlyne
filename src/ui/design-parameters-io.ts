export interface DesignParameterData {
    name: string;
    description: string;
    expression: string;
}

interface DesignParameterFile {
    format: 'arkenlyne-parameters';
    version: 1;
    parameters: DesignParameterData[];
}

export function serializeDesignParameters(parameters: DesignParameterData[]): string {
    const file: DesignParameterFile = {
        format: 'arkenlyne-parameters',
        version: 1,
        parameters
    };
    return JSON.stringify(file, null, 2);
}

export function parseDesignParameters(json: string): DesignParameterData[] {
    const file: unknown = JSON.parse(json);
    if (!file || typeof file !== 'object' || Array.isArray(file)) {
        throw new Error('The file must contain an Arkenlyne parameters object.');
    }

    const candidate = file as Partial<DesignParameterFile>;
    if (candidate.format !== 'arkenlyne-parameters' || candidate.version !== 1) {
        throw new Error('This is not a supported Arkenlyne parameters file.');
    }
    if (!Array.isArray(candidate.parameters)) {
        throw new Error('The parameters property must be an array.');
    }

    return candidate.parameters.map((parameter, index) => {
        if (!parameter || typeof parameter !== 'object' || Array.isArray(parameter)) {
            throw new Error(`Parameter ${index + 1} must be an object.`);
        }
        const item = parameter as Partial<DesignParameterData>;
        if (
            typeof item.name !== 'string'
            || typeof item.expression !== 'string'
            || (item.description !== undefined && typeof item.description !== 'string')
        ) {
            throw new Error(`Parameter ${index + 1} must have a name and expression, with an optional description.`);
        }
        return {
            name: item.name,
            description: item.description ?? '',
            expression: item.expression
        };
    });
}
