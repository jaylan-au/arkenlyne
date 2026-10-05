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

export const appConfig = {
    appHostingUrl,
    legal: {
        enabled: import.meta.env.VITE_ENABLE_LEGAL_PAGE === 'true',
        licenseText,
        privacyPolicyText,
        termsOfUseText
    },
    features: {
        draggableReferencePointLabels: true
    },
    splash: {
        templateDesignName: configuredTemplateFile?.replace(/\.json$/i, ''),
        templateDesignJson: configuredTemplateFile
            ? templateDesignFiles[`./assets/${configuredTemplateFile}`]
            : undefined,
        guideUrl: import.meta.env.VITE_SPLASH_GUIDE_URL || '/docs/'
    }
} as const;