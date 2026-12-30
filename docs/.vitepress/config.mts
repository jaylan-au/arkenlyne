import { defineConfig } from 'vitepress';
import { readAppBuildConfig } from '../../scripts/read-app-build-config';

export default defineConfig(() => {
    const appHostingUrl = readAppBuildConfig().appHostingUrl || '/';

    return {
        title: 'Arkenlyne Documentation',
        description: 'Guides and references for Arkenlyne.',
        base: '/docs/',
        outDir: '../dist/docs',
        srcExclude: ['tools/fragments/**'],
        vite: {
            define: { __APP_HOSTING_URL__: JSON.stringify(appHostingUrl) }
        },
        transformPageData(pageData) {
            if (pageData.relativePath !== 'index.md') return;
            const actions = pageData.frontmatter.hero?.actions;
            const appAction = actions?.find((action: { text?: string }) => action.text === 'Return to Arkenlyne');
            if (appAction) appAction.link = appHostingUrl;
        },
        themeConfig: {
            nav: [
                { text: 'User Guide', link: '/user-guide' },
                { text: 'Command Line', link: '/command-line' }
            ],
            sidebar: [
            {
                text: 'Getting Started',
                items: [
                    { text: 'User Guide', link: '/user-guide' },
                    { text: 'Command Line', link: '/command-line' },
                    { text: 'Drawing Tools', link: '/tools/' },
                    { text: 'Design Files', link: '/design-files' },
                ]
            },
            {
                text: 'Expressions',
                items: [
                    { text: 'Expressions', link: '/expressions' },
                    { text: 'Expression Builder', link: '/expression-builder' },
                    { text: 'Custom Functions', link: '/expression-functions' },
                ]
            },
            {
                text: 'Design Workflows',
                items: [
                    { text: 'Pattern Pieces', link: '/pattern-pieces' },
                    { text: 'Design Boards and Dependencies', link: '/design-boards' },
                    { text: 'Design Parameters', link: '/design-parameters' },
                    { text: 'Design Styles and Setup', link: '/design-setup' },
                ]
            },
            {
                text: 'Technical',
                items: [
                    { text: 'Design File Format', link: '/design-file-technical' },
                    { text: 'Browser Agent API', link: '/browser-agent-api' }
                ]
            },
            
            ]
        }
    };
});