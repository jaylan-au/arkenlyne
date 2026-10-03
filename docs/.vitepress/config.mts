import { defineConfig } from 'vitepress';

export default defineConfig({
    title: 'Pattern CAD Documentation',
    description: 'Guides and references for Pattern CAD.',
    base: '/docs/',
    outDir: '../dist/docs',
    srcExclude: ['tools/fragments/**'],
    themeConfig: {
        nav: [
            { text: 'User Guide', link: '/user-guide' },
            { text: 'Open Pattern CAD', link: '../' }
        ],
        sidebar: [
            {
                text: 'Getting Started',
                items: [
                    { text: 'User Guide', link: '/user-guide' },
                    { text: 'Drawing Tools', link: '/tools/' },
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
            
            { text: 'Browser Agent API', link: '/browser-agent-api' },
        ]
    }
});