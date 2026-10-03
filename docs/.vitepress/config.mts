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
            { text: 'Drawing Tools', link: '/tools/' },
            { text: 'Open Pattern CAD', link: '/' }
        ],
        sidebar: [
            {
                text: 'Getting Started',
                items: [{ text: 'User Guide', link: '/user-guide' }]
            }
        ]
    }
});