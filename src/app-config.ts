import licenseText from './legal/license.txt?raw';
import privacyPolicyText from './legal/privacy-policy.txt?raw';
import termsOfUseText from './legal/terms-of-use.txt?raw';

const templateDesignFiles = import.meta.glob('./assets/*.json', {
    eager: true,
    query: '?raw',
    import: 'default'
}) as Record<string, string>;

const configuredTemplateFile = import.meta.env.VITE_SPLASH_TEMPLATE_FILE;
const appHostingUrl = import.meta.env.VITE_APP_HOSTING_URL || '/';
const configuredSelectionHitStrokeWidth = import.meta.env.VITE_UI_SELECTION_HIT_STROKE_WIDTH;
const selectionHitStrokeWidth = configuredSelectionHitStrokeWidth === undefined
    ? 6
    : Number(configuredSelectionHitStrokeWidth);

if (!Number.isFinite(selectionHitStrokeWidth) || selectionHitStrokeWidth <= 0) {
    throw new Error('VITE_UI_SELECTION_HIT_STROKE_WIDTH must be a positive number.');
}

export const appConfig = {
    appHostingUrl,
    uiInteractions: {
        selectionHitStrokeWidth
    },
    legal: {
        enabled: import.meta.env.VITE_ENABLE_LEGAL_PAGE === 'true',
        licenseText,
        privacyPolicyText,
        termsOfUseText
    },
    features: {
        draggableReferencePointLabels: true,
        commandLine: {
            enabled: import.meta.env.VITE_ENABLE_COMMAND_LINE !== 'false'
        }
    },
    colorPalette: [
        { name: 'Black', value: '#000000' },
        { name: 'Dark grey', value: '#444444' },
        { name: 'Grey', value: '#888888' },
        { name: 'Light grey', value: '#cccccc' },
        { name: 'White', value: '#ffffff' },
        { name: 'Brown', value: '#6d4c41' },
        { name: 'Red', value: '#d32f2f' },
        { name: 'Pink', value: '#e91e63' },
        { name: 'Orange', value: '#f57c00' },
        { name: 'Yellow', value: '#fbc02d' },
        { name: 'Green', value: '#388e3c' },
        { name: 'Teal', value: '#00897b' },
        { name: 'Light blue', value: '#29b6f6' },
        { name: 'Blue', value: '#1976d2' },
        { name: 'Navy', value: '#1a237e' },
        { name: 'Purple', value: '#7b1fa2' }
    ],
    splash: {
        templateDesignName: configuredTemplateFile?.replace(/\.json$/i, ''),
        templateDesignJson: configuredTemplateFile
            ? templateDesignFiles[`./assets/${configuredTemplateFile}`]
            : undefined,
        guideUrl: import.meta.env.VITE_SPLASH_GUIDE_URL || '/docs/'
    }
} as const;