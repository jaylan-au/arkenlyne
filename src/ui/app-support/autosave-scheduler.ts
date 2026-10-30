import { MIN_AUTO_SAVE_INTERVAL_MINUTES, type DesignFile } from '../../model/design-file';
import type { DesignAutosaveStore } from '../../services/design-autosave-store';
import type { ToastType } from '../ui-components';

export interface AutosaveSchedulerHost {
    getDesignFile(): DesignFile | undefined;
    isEnabled(): boolean;
    serializeDesign(): string;
    store: Pick<DesignAutosaveStore, 'checkAvailable' | 'save'>;
    showToast(message: string, type?: ToastType): void;
}

const STORAGE_UNAVAILABLE_MESSAGE = 'Browser storage is unavailable or access was denied. Autosave was skipped.';
const MAX_TIMEOUT_MS = 2_147_000_000;

export class AutosaveScheduler {
    private timer?: ReturnType<typeof setTimeout>;
    private generation = 0;

    constructor(private readonly host: AutosaveSchedulerHost) {}

    reset(): void {
        this.generation++;
        const generation = this.generation;
        this.clearTimer();

        const designFile = this.host.getDesignFile();
        const intervalMinutes = designFile?.autoSaveIntervalMinutes ?? 0;
        if (!designFile || !this.host.isEnabled() || intervalMinutes < MIN_AUTO_SAVE_INTERVAL_MINUTES || !Number.isFinite(intervalMinutes)) return;

        void this.host.store.checkAvailable().catch(() => {
            this.host.showToast(STORAGE_UNAVAILABLE_MESSAGE, 'error');
        });
        this.schedule(generation, intervalMinutes);
    }

    cancel(): void {
        this.generation++;
        this.clearTimer();
    }

    hasPendingTimer(): boolean {
        return this.timer !== undefined;
    }

    private clearTimer(): void {
        if (this.timer) clearTimeout(this.timer);
        this.timer = undefined;
    }

    private schedule(generation: number, intervalMinutes: number): void {
        this.timer = setTimeout(async () => {
            if (generation !== this.generation) return;
            const designFile = this.host.getDesignFile();
            if (!designFile) return;
            try {
                await this.host.store.checkAvailable();
            } catch {
                this.host.showToast(STORAGE_UNAVAILABLE_MESSAGE, 'error');
                if (generation === this.generation) this.schedule(generation, intervalMinutes);
                return;
            }
            if (generation !== this.generation || designFile !== this.host.getDesignFile()) return;
            try {
                const json = this.host.serializeDesign();
                await this.host.store.save(designFile.designName, json);
                this.host.showToast(`Auto-saved ${designFile.designName}.`, 'success');
            } catch (error) {
                this.host.showToast(error instanceof Error ? `Autosave failed: ${error.message}` : 'Autosave failed.', 'error');
            }
            if (generation === this.generation) this.schedule(generation, intervalMinutes);
        }, Math.min(intervalMinutes * 60_000, MAX_TIMEOUT_MS));
    }
}
