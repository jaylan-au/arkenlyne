import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadUiTheme } from './theme';

afterEach(() => vi.unstubAllGlobals());

describe('loadUiTheme', () => {
    it('defaults to light when no valid theme is saved', () => {
        const getItem = vi.fn().mockReturnValueOnce(null).mockReturnValueOnce('unknown');
        vi.stubGlobal('window', { localStorage: { getItem } });

        expect(loadUiTheme()).toBe('light');
        expect(loadUiTheme()).toBe('light');
    });

    it('preserves a saved theme', () => {
        vi.stubGlobal('window', { localStorage: { getItem: () => 'dark' } });

        expect(loadUiTheme()).toBe('dark');
    });

    it('preserves the cyberpunk theme', () => {
        vi.stubGlobal('window', { localStorage: { getItem: () => 'cyberpunk' } });

        expect(loadUiTheme()).toBe('cyberpunk');
    });

    it('defaults to light when storage is unavailable', () => {
        vi.stubGlobal('window', { localStorage: { getItem: () => { throw new Error('Unavailable'); } } });

        expect(loadUiTheme()).toBe('light');
    });
});
