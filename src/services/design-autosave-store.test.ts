import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { DesignAutosaveStore } from './design-autosave-store';

describe('DesignAutosaveStore', () => {
    it('upserts by normalized name and lists, loads, deletes, and clears records', async () => {
        const store = new DesignAutosaveStore(new IDBFactory());
        await store.checkAvailable();
        await store.save('  Jacket Draft ', '{"version":1}');
        await store.save('jacket draft', '{"version":2}');

        const entries = await store.list();
        expect(entries).toHaveLength(1);
        expect(entries[0]).toMatchObject({ key: 'jacket draft', designName: 'jacket draft' });
        expect(await store.load(entries[0].key)).toBe('{"version":2}');

        await store.delete(entries[0].key);
        expect(await store.list()).toHaveLength(0);
        await store.save('Coat', '{"version":3}');
        await store.clear();
        expect(await store.list()).toHaveLength(0);
    });

    it('rejects unavailable or denied IndexedDB access', async () => {
        const unavailableStore = new DesignAutosaveStore(null);
        await expect(unavailableStore.checkAvailable()).rejects.toThrow(/unavailable/i);

        let deniedAttempts = 0;
        const deniedFactory = {
            open: () => {
                deniedAttempts++;
                throw new DOMException('Access denied', 'SecurityError');
            }
        } as unknown as IDBFactory;
        const deniedStore = new DesignAutosaveStore(deniedFactory);
        await expect(deniedStore.checkAvailable()).rejects.toThrow(/denied/i);
        await expect(deniedStore.checkAvailable()).rejects.toThrow(/denied/i);
        expect(deniedAttempts).toBe(2);
    });
});