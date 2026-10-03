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
            { text: 'Open Pattern CAD', link: '/..' }
        ],
        sidebar: [
            {
                text: 'Getting Started',
                items: [
                    { text: 'User Guide', link: '/user-guide' },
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
});