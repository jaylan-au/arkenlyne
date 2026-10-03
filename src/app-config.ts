const templateDesignFiles = import.meta.glob('./assets/*.json', {
    eager: true,
    query: '?raw',
    import: 'default'
}) as Record<string, string>;

const configuredTemplateFile = import.meta.env.VITE_SPLASH_TEMPLATE_FILE;
const appHostingUrl = import.meta.env.VITE_APP_HOSTING_URL || '/';

export const appConfig = {
    appHostingUrl,
    features: {
        draggableReferencePointLabels: true
    },
    splash: {
        templateDesignJson: configuredTemplateFile
            ? templateDesignFiles[`./assets/${configuredTemplateFile}`]
            : undefined,
        guideUrl: import.meta.env.VITE_SPLASH_GUIDE_URL || '/docs/'
    }
} as const;