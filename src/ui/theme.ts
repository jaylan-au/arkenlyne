export const uiThemes = ['light', 'dark', 'solarized', 'solarized-dark', 'cyberpunk'] as const;
export type UiTheme = typeof uiThemes[number];

const storageKey = 'arkenlyne-ui-theme';

export function loadUiTheme(): UiTheme {
    try {
        const savedTheme = window.localStorage.getItem(storageKey);
        if (uiThemes.includes(savedTheme as UiTheme)) return savedTheme as UiTheme;
    } catch {
        return 'light';
    }
    return 'light';
}

export function applyUiTheme(theme: UiTheme): void {
    document.documentElement.dataset.theme = theme;
    try {
        window.localStorage.setItem(storageKey, theme);
    } catch {
        // The theme still applies for this session when storage is unavailable.
    }
}