const AUTOSAVE_PREFERENCE_KEY = 'pattern-cad-autosave-enabled';

export function loadAutosavePreference(): boolean {
    try {
        return localStorage.getItem(AUTOSAVE_PREFERENCE_KEY) === 'true';
    } catch {
        return false;
    }
}

export function saveAutosavePreference(enabled: boolean): boolean {
    try {
        localStorage.setItem(AUTOSAVE_PREFERENCE_KEY, String(enabled));
        return true;
    } catch {
        return false;
    }
}
