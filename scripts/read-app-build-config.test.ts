import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readAppBuildConfig } from './read-app-build-config';

let testRoot: string | undefined;

afterEach(() => {
    if (testRoot) rmSync(testRoot, { recursive: true, force: true });
    testRoot = undefined;
});

function createConfigRoot(localConfig?: unknown): string {
    testRoot = mkdtempSync(join(tmpdir(), 'arkenlyne-build-config-'));
    const configDirectory = join(testRoot, 'config');
    mkdirSync(configDirectory);
    writeFileSync(join(configDirectory, 'app-config.example.json'), JSON.stringify({
        splashTemplateFile: '',
        splashGuideUrl: '/docs/',
        legalPageEnabled: false,
        commandLineEnabled: true,
        undoRedoEnabled: true,
        undoRedoHistoryLimit: 10,
        appHostingUrl: '/',
        selectionHitStrokeWidth: 6
    }));
    if (localConfig !== undefined) {
        writeFileSync(join(configDirectory, 'app-config.json'), JSON.stringify(localConfig));
    }
    return testRoot;
}

describe('readAppBuildConfig', () => {
    it('enables undo and redo by default', () => {
        expect(readAppBuildConfig(createConfigRoot())).toMatchObject({
            undoRedoEnabled: true,
            undoRedoHistoryLimit: 10
        });
    });

    it('uses example defaults and merges local overrides', () => {
        const config = readAppBuildConfig(createConfigRoot({
            commandLineEnabled: false,
            undoRedoEnabled: false,
            undoRedoHistoryLimit: 3,
            appHostingUrl: 'https://example.test/arkenlyne/'
        }));

        expect(config).toMatchObject({
            commandLineEnabled: false,
            undoRedoEnabled: false,
            undoRedoHistoryLimit: 3,
            appHostingUrl: 'https://example.test/arkenlyne/',
            splashGuideUrl: '/docs/',
            selectionHitStrokeWidth: 6
        });
    });

    it('rejects invalid options instead of silently accepting them', () => {
        const root = createConfigRoot({ selectionHitStrokeWidth: 0 });

        expect(() => readAppBuildConfig(root))
            .toThrow('Invalid build configuration option "selectionHitStrokeWidth".');
    });

    it('rejects non-positive or fractional history limits', () => {
        for (const limit of [0, -1, 1.5]) {
            expect(() => readAppBuildConfig(createConfigRoot({ undoRedoHistoryLimit: limit })))
                .toThrow('Invalid build configuration option "undoRedoHistoryLimit".');
        }
    });
});
