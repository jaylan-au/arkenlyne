import { afterEach, describe, expect, it, vi } from 'vitest';
import { App, loadAutosavePreference } from './app';
import { syncElementLabelCss } from './design-setup-page';

describe('autosave preference', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('defaults the browser-wide autosave preference to off', () => {
        vi.stubGlobal('localStorage', { getItem: () => null });

        expect(loadAutosavePreference()).toBe(false);
    });
});

describe('design route rendering', () => {
    it('updates label styles without rendering the design view', () => {
        const refreshDesignElementRendering = vi.fn();
        const patternEngine = {
            currentDesignFile: {
                elementLabelFontFormat: { type: 'serif', sizeMm: 4, color: '#123456' }
            },
            displayElement: { style: { setProperty: vi.fn() } },
            refreshDesignElementRendering
        } as any;

        syncElementLabelCss(patternEngine);

        expect(patternEngine.displayElement.style.setProperty).toHaveBeenCalledTimes(3);
        expect(refreshDesignElementRendering).not.toHaveBeenCalled();
    });

    it('refreshes design labels after returning to the visible design route', () => {
        const refreshDesignElementRendering = vi.fn();
        const app = Object.create(App.prototype) as any;
        app.props = { patternEngine: { refreshDesignElementRendering } };
        vi.stubGlobal('document', { body: { classList: { toggle: vi.fn() } } });

        app.setRouteClass('/setup');
        app.setRouteClass('/design');

        expect(refreshDesignElementRendering).toHaveBeenCalledOnce();
    });
});