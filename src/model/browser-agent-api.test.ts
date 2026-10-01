import { describe, expect, it } from 'vitest';
import { PatternEngine } from './engine';
import { createBrowserAgentApi, shouldEnableBrowserAgentApi } from './browser-agent-api';
import { PatternPieceElement } from './model';

describe('browser agent API opt-in', () => {
    it('is enabled only by the exact agentapi=1 query value', () => {
        expect(shouldEnableBrowserAgentApi('?agentapi=1&nosplash=1')).toBe(true);
        expect(shouldEnableBrowserAgentApi('?agentapi=0')).toBe(false);
        expect(shouldEnableBrowserAgentApi('?agentapi=10')).toBe(false);
        expect(shouldEnableBrowserAgentApi('?nosplash=1')).toBe(false);
    });

    it('exposes versioned discovery results and live raw design references', () => {
        const engine = {
            currentDesignFile: {
                designName: 'Draft',
                designBoards: [],
                styles: [],
                designElements: []
            },
            getToolLibrary: () => [{
                id: 'TEST',
                name: 'Test tool',
                description: 'A test tool',
                category: 'Test',
                isPaletteVisible: true,
                getToolParameters: () => [{
                    id: 'Enabled',
                    name: 'Enabled',
                    inputType: 'BOOLEAN',
                    required: false,
                    defaultValue: false,
                    acceptsExpression: false,
                    options: []
                }]
            }]
        } as unknown as PatternEngine;
        const api = createBrowserAgentApi(engine);

        expect(api.version).toBe('1.0.0');
        expect(api.capabilities().ok).toBe(true);
        expect(api.tools.list()).toMatchObject({
            ok: true,
            value: [{ id: 'TEST', parameters: [{ id: 'Enabled', inputType: 'BOOLEAN', defaultValue: false }] }]
        });
        expect(api.design.get()).toMatchObject({ ok: true, value: { designName: 'Draft' } });

        const nextDesign = { designName: 'Loaded', designBoards: [], styles: [], designElements: [] };
        engine.currentDesignFile = nextDesign as never;
        expect(api.raw.design).toBe(nextDesign);
    });

    it('returns structured errors for invalid requests', () => {
        const engine = { currentDesignFile: { designElements: [] } } as unknown as PatternEngine;
        expect(createBrowserAgentApi(engine).elements.get('missing')).toEqual({
            ok: false,
            error: { name: 'Error', message: 'Design element "missing" was not found.' }
        });
    });

    it('does not partially apply invalid pattern-piece updates', () => {
        const piece = new PatternPieceElement({ id: 'A-1', name: 'Original', quantity: 1 });
        const engine = {
            currentDesignFile: {
                designElements: [piece],
                printedOutputOptions: { allowLargePatternPieceGaps: false }
            }
        } as unknown as PatternEngine;

        const result = createBrowserAgentApi(engine).pieces.update(piece.id, { name: 'Changed', quantity: 0 });
        expect(result.ok).toBe(false);
        expect(piece.name).toBe('Original');
        expect(piece.quantity).toBe(1);
    });
});