import { afterEach, describe, expect, it, vi } from 'vitest';
import { App, loadAutosavePreference } from './app';
import { syncElementLabelCss } from './design-setup-page';

function createAutosaveScheduler(checkAvailable: () => Promise<void>) {
    const designFile = { designName: 'design-test' };
    const saveDesignFileToJSON = vi.fn(() => '{"designName":"design-test"}');
    const save = vi.fn(async () => {});
    const showToast = vi.fn();
    const app = Object.create(App.prototype) as any;
    app.props = { patternEngine: { currentDesignFile: designFile, saveDesignFileToJSON } };
    app.state = { deviceAutosaveEnabled: true };
    app.autosaveStore = { checkAvailable, save };
    app.autosaveGeneration = 1;
    app.showToast = showToast;
    return { app, saveDesignFileToJSON, save, showToast };
}

describe('App autosave scheduling', () => {
    afterEach(() => {
        vi.clearAllTimers();
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('defaults the browser-wide autosave preference to off', () => {
        vi.stubGlobal('localStorage', { getItem: () => null });

        expect(loadAutosavePreference()).toBe(false);
    });

    it('skips serialization and reports unavailable IndexedDB on every interval', async () => {
        vi.useFakeTimers();
        const checkAvailable = vi.fn(async () => { throw new Error('Access denied'); });
        const { app, saveDesignFileToJSON, save, showToast } = createAutosaveScheduler(checkAvailable);

        app.scheduleAutosave(1, 5);
        await vi.advanceTimersByTimeAsync(600_000);

        expect(checkAvailable).toHaveBeenCalledTimes(2);
        expect(showToast).toHaveBeenCalledTimes(2);
        expect(saveDesignFileToJSON).not.toHaveBeenCalled();
        expect(save).not.toHaveBeenCalled();
    });

    it('checks storage and reports an error as soon as autosave is enabled', async () => {
        vi.useFakeTimers();
        const checkAvailable = vi.fn(async () => { throw new Error('Access denied'); });
        const { app, showToast } = createAutosaveScheduler(checkAvailable);
        app.props.patternEngine.currentDesignFile.autoSaveIntervalMinutes = 5;
        app.autosaveGeneration = 0;
        app.scheduleAutosave = vi.fn();

        app.resetAutosaveTimer();
        await Promise.resolve();

        expect(checkAvailable).toHaveBeenCalledTimes(1);
        expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/unavailable|denied/i), 'error');
        expect(app.scheduleAutosave).toHaveBeenCalledTimes(1);
    });

    it('does not probe storage for an interval below five minutes', () => {
        const checkAvailable = vi.fn(async () => {});
        const { app } = createAutosaveScheduler(checkAvailable);
        app.props.patternEngine.currentDesignFile.autoSaveIntervalMinutes = 4;

        app.resetAutosaveTimer();

        expect(checkAvailable).not.toHaveBeenCalled();
        expect(app.autosaveTimer).toBeUndefined();
    });

    it('writes on every interval even when the serialized design is unchanged', async () => {
        vi.useFakeTimers();
        const { app, saveDesignFileToJSON, save } = createAutosaveScheduler(async () => {});

        app.scheduleAutosave(1, 5);
        await vi.advanceTimersByTimeAsync(600_000);

        expect(saveDesignFileToJSON).toHaveBeenCalledTimes(2);
        expect(save).toHaveBeenCalledTimes(2);
        expect(app.showToast).toHaveBeenNthCalledWith(1, 'Auto-saved design-test.', 'success');
        expect(app.showToast).toHaveBeenNthCalledWith(2, 'Auto-saved design-test.', 'success');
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