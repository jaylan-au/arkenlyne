import { afterEach, describe, expect, it, vi } from 'vitest';
import { AutosaveScheduler } from './autosave-scheduler';

function createScheduler(checkAvailable: () => Promise<void>, intervalMinutes = 5, enabled = true) {
    const designFile = { designName: 'design-test', autoSaveIntervalMinutes: intervalMinutes };
    const serializeDesign = vi.fn(() => '{"designName":"design-test"}');
    const save = vi.fn(async () => {});
    const showToast = vi.fn();
    const scheduler = new AutosaveScheduler({
        getDesignFile: () => designFile as any,
        isEnabled: () => enabled,
        serializeDesign,
        store: { checkAvailable, save },
        showToast
    });
    return { scheduler, designFile, serializeDesign, save, showToast };
}

describe('AutosaveScheduler', () => {
    afterEach(() => {
        vi.clearAllTimers();
        vi.useRealTimers();
    });

    it('skips serialization and reports unavailable storage on every interval', async () => {
        vi.useFakeTimers();
        const checkAvailable = vi.fn(async () => { throw new Error('Access denied'); });
        const { scheduler, serializeDesign, save, showToast } = createScheduler(checkAvailable);

        scheduler.reset();
        await vi.advanceTimersByTimeAsync(600_000);

        expect(checkAvailable).toHaveBeenCalledTimes(3);
        expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/unavailable|denied/i), 'error');
        expect(serializeDesign).not.toHaveBeenCalled();
        expect(save).not.toHaveBeenCalled();
    });

    it('checks storage and reports an error as soon as autosave is enabled', async () => {
        vi.useFakeTimers();
        const checkAvailable = vi.fn(async () => { throw new Error('Access denied'); });
        const { scheduler, showToast } = createScheduler(checkAvailable);

        scheduler.reset();
        await Promise.resolve();

        expect(checkAvailable).toHaveBeenCalledTimes(1);
        expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/unavailable|denied/i), 'error');
        expect(scheduler.hasPendingTimer()).toBe(true);
    });

    it('does not probe storage or schedule for an interval below five minutes', () => {
        const checkAvailable = vi.fn(async () => {});
        const { scheduler } = createScheduler(checkAvailable, 4);

        scheduler.reset();

        expect(checkAvailable).not.toHaveBeenCalled();
        expect(scheduler.hasPendingTimer()).toBe(false);
    });

    it('does not schedule when autosave is disabled', () => {
        const checkAvailable = vi.fn(async () => {});
        const { scheduler } = createScheduler(checkAvailable, 5, false);

        scheduler.reset();

        expect(checkAvailable).not.toHaveBeenCalled();
        expect(scheduler.hasPendingTimer()).toBe(false);
    });

    it('writes on every interval even when the serialized design is unchanged', async () => {
        vi.useFakeTimers();
        const { scheduler, serializeDesign, save, showToast } = createScheduler(async () => {});

        scheduler.reset();
        await vi.advanceTimersByTimeAsync(600_000);

        expect(serializeDesign).toHaveBeenCalledTimes(2);
        expect(save).toHaveBeenCalledTimes(2);
        expect(showToast).toHaveBeenNthCalledWith(1, 'Auto-saved design-test.', 'success');
        expect(showToast).toHaveBeenNthCalledWith(2, 'Auto-saved design-test.', 'success');
    });

    it('cancels pending writes on cancel', async () => {
        vi.useFakeTimers();
        const { scheduler, save } = createScheduler(async () => {});

        scheduler.reset();
        scheduler.cancel();
        await vi.advanceTimersByTimeAsync(600_000);

        expect(save).not.toHaveBeenCalled();
        expect(scheduler.hasPendingTimer()).toBe(false);
    });
});
