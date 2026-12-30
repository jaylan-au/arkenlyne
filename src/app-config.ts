import licenseText from './legal/license.txt?raw';
import privacyPolicyText from './legal/privacy-policy.txt?raw';
import termsOfUseText from './legal/terms-of-use.txt?raw';

type AppBuildConfig = {
    splashTemplateFile: string;
    splashGuideUrl: string;
    legalPageEnabled: boolean;
    commandLineEnabled: boolean;
    undoRedoEnabled: boolean;
    undoRedoHistoryLimit: number;
    appHostingUrl: string;
    selectionHitStrokeWidth: number;
};

declare const __APP_BUILD_CONFIG__: AppBuildConfig;

const templateDesignFiles = import.meta.glob('./assets/*.json', {
    eager: true,
    query: '?raw',
    import: 'default'
}) as Record<string, string>;

const configuredTemplateFile = __APP_BUILD_CONFIG__.splashTemplateFile;
const appHostingUrl = __APP_BUILD_CONFIG__.appHostingUrl || '/';

export const appConfig = {
    appHostingUrl,
    uiInteractions: {
        selectionHitStrokeWidth: __APP_BUILD_CONFIG__.selectionHitStrokeWidth
    },
    legal: {
        enabled: __APP_BUILD_CONFIG__.legalPageEnabled,
        licenseText,
        privacyPolicyText,
        termsOfUseText
    },
    features: {
        draggableReferencePointLabels: true,
        commandLine: {
            enabled: __APP_BUILD_CONFIG__.commandLineEnabled
        },
        undoRedo: {
            enabled: __APP_BUILD_CONFIG__.undoRedoEnabled,
            historyLimit: __APP_BUILD_CONFIG__.undoRedoHistoryLimit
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
        templateDesignName: configuredTemplateFile
            ? configuredTemplateFile.replace(/\.json$/i, '')
            : undefined,
        templateDesignJson: configuredTemplateFile
            ? templateDesignFiles[`./assets/${configuredTemplateFile}`]
            : undefined,
        guideUrl: __APP_BUILD_CONFIG__.splashGuideUrl || '/docs/'
    }
} as const;