export type AutosaveEntry = {
    key: string;
    designName: string;
    savedAt: number;
    sizeBytes: number;
};

type AutosaveRecord = AutosaveEntry & { json: string };

const DATABASE_NAME = 'pattern-cad-autosaves';
const DATABASE_VERSION = 1;
const STORE_NAME = 'designs';
const AVAILABILITY_PROBE_KEY = '__availability_probe__';

export class DesignAutosaveStore {
    private database?: Promise<IDBDatabase>;

    constructor(private readonly indexedDBFactory: IDBFactory | null = globalThis.indexedDB ?? null) {}

    async checkAvailable(): Promise<void> {
        const database = await this.openDatabase();
        await this.runTransaction(database, 'readwrite', store => store.get(AVAILABILITY_PROBE_KEY));
    }

    async save(designName: string, json: string): Promise<void> {
        const name = designName.trim();
        const key = this.createKey(name);
        const record: AutosaveRecord = {
            key,
            designName: name,
            savedAt: Date.now(),
            sizeBytes: new TextEncoder().encode(json).byteLength,
            json
        };
        const database = await this.openDatabase();
        await this.runTransaction(database, 'readwrite', store => store.put(record));
    }

    async list(): Promise<AutosaveEntry[]> {
        const database = await this.openDatabase();
        const records = await this.runTransaction<AutosaveRecord[]>(database, 'readonly', store => store.getAll());
        return records
            .map(({ key, designName, savedAt, sizeBytes }) => ({ key, designName, savedAt, sizeBytes }))
            .sort((first, second) => second.savedAt - first.savedAt);
    }

    async load(key: string): Promise<string | undefined> {
        const database = await this.openDatabase();
        const record = await this.runTransaction<AutosaveRecord | undefined>(database, 'readonly', store => store.get(key));
        return record?.json;
    }

    async delete(key: string): Promise<void> {
        const database = await this.openDatabase();
        await this.runTransaction(database, 'readwrite', store => store.delete(key));
    }

    async clear(): Promise<void> {
        const database = await this.openDatabase();
        await this.runTransaction(database, 'readwrite', store => store.clear());
    }

    private createKey(designName: string): string {
        if (!designName) throw new Error('A design name is required for autosave.');
        return designName.toLowerCase();
    }

    private openDatabase(): Promise<IDBDatabase> {
        if (this.database) return this.database;
        if (!this.indexedDBFactory) return Promise.reject(new Error('IndexedDB is unavailable in this browser.'));

        const databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
            let request: IDBOpenDBRequest;
            let blocked = false;
            try {
                request = this.indexedDBFactory!.open(DATABASE_NAME, DATABASE_VERSION);
            } catch (error) {
                this.database = undefined;
                reject(error);
                return;
            }
            request.onupgradeneeded = () => {
                if (!request.result.objectStoreNames.contains(STORE_NAME)) {
                    request.result.createObjectStore(STORE_NAME, { keyPath: 'key' });
                }
            };
            request.onblocked = () => {
                blocked = true;
                this.database = undefined;
                reject(new Error('IndexedDB access is blocked by another browser tab.'));
            };
            request.onerror = () => {
                this.database = undefined;
                reject(request.error ?? new Error('Could not open IndexedDB.'));
            };
            request.onsuccess = () => {
                if (blocked) {
                    request.result.close();
                    return;
                }
                request.result.onversionchange = () => {
                    request.result.close();
                    this.database = undefined;
                };
                resolve(request.result);
            };
        });
        this.database = databasePromise;
        void databasePromise.catch(() => {
            if (this.database === databasePromise) this.database = undefined;
        });
        return databasePromise;
    }

    private runTransaction<T>(
        database: IDBDatabase,
        mode: IDBTransactionMode,
        requestFactory: (store: IDBObjectStore) => IDBRequest
    ): Promise<T> {
        return new Promise((resolve, reject) => {
            let result: T;
            let transaction: IDBTransaction;
            try {
                transaction = database.transaction(STORE_NAME, mode);
                const request = requestFactory(transaction.objectStore(STORE_NAME));
                request.onsuccess = () => { result = request.result as T; };
                request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed.'));
                transaction.oncomplete = () => resolve(result);
                transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB transaction failed.'));
                transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction was aborted.'));
            } catch (error) {
                reject(error);
            }
        });
    }
}