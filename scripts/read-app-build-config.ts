// @ts-expect-error Node typings are intentionally omitted from the application type-check.
import { existsSync, readFileSync } from 'node:fs';
// @ts-expect-error Node typings are intentionally omitted from the application type-check.
import { resolve } from 'node:path';

type AppBuildConfig = {
    splashTemplateFile: string;
    splashGuideUrl: string;
    legalPageEnabled: boolean;
    commandLineEnabled: boolean;
    undoRedoEnabled: boolean;
    undoRedoHistoryLimit: number;
    appHostingUrl: string;
    selectionHitStrokeWidth: number;
};

function readJson(filePath: string): unknown {
    try {
        return JSON.parse(readFileSync(filePath, 'utf8'));
    } catch (error) {
        const reason = error instanceof Error ? error.message : 'Invalid JSON.';
        throw new Error(`Could not read build configuration "${filePath}": ${reason}`);
    }
}

function readConfigRecord(filePath: string): Record<string, unknown> {
    const config = readJson(filePath);
    if (!config || typeof config !== 'object' || Array.isArray(config)) {
        throw new Error(`Build configuration "${filePath}" must contain a JSON object.`);
    }
    return config as Record<string, unknown>;
}

export function readAppBuildConfig(
    // @ts-expect-error Node typings are intentionally omitted from the application type-check.
    root: string = process.cwd()
): AppBuildConfig {
    const configDirectory = resolve(root, 'config');
    const defaults = readConfigRecord(resolve(configDirectory, 'app-config.example.json'));
    const localPath = resolve(configDirectory, 'app-config.json');
    const local = existsSync(localPath) ? readConfigRecord(localPath) : {};

    const config = { ...defaults, ...local };
    const allowedKeys = Object.keys(defaults);
    for (const key of Object.keys(local)) {
        if (!allowedKeys.includes(key)) throw new Error(`Unknown build configuration option "${key}".`);
    }
    const stringOption = (key: 'splashTemplateFile' | 'splashGuideUrl' | 'appHostingUrl'): string => {
        const value = config[key];
        if (typeof value !== 'string') throw new Error(`Invalid build configuration option "${key}".`);
        return value;
    };
    const booleanOption = (key: 'legalPageEnabled' | 'commandLineEnabled' | 'undoRedoEnabled'): boolean => {
        const value = config[key];
        if (typeof value !== 'boolean') throw new Error(`Invalid build configuration option "${key}".`);
        return value;
    };
    const selectionHitStrokeWidth = config.selectionHitStrokeWidth;
    if (typeof selectionHitStrokeWidth !== 'number' ||
        !Number.isFinite(selectionHitStrokeWidth) || selectionHitStrokeWidth <= 0) {
        throw new Error('Invalid build configuration option "selectionHitStrokeWidth".');
    }
    const undoRedoHistoryLimit = config.undoRedoHistoryLimit;
    if (!Number.isSafeInteger(undoRedoHistoryLimit) || (undoRedoHistoryLimit as number) < 1) {
        throw new Error('Invalid build configuration option "undoRedoHistoryLimit".');
    }

    return {
        splashTemplateFile: stringOption('splashTemplateFile'),
        splashGuideUrl: stringOption('splashGuideUrl'),
        legalPageEnabled: booleanOption('legalPageEnabled'),
        commandLineEnabled: booleanOption('commandLineEnabled'),
        undoRedoEnabled: booleanOption('undoRedoEnabled'),
        undoRedoHistoryLimit: undoRedoHistoryLimit as number,
        appHostingUrl: stringOption('appHostingUrl'),
        selectionHitStrokeWidth
    };
}
