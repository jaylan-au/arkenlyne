import { h } from 'vue';
import DefaultTheme from 'vitepress/theme';
import type { Theme } from 'vitepress';
import './style.css';

declare const __APP_HOSTING_URL__: string;

export default {
    extends: DefaultTheme,
    Layout: () => h(DefaultTheme.Layout, null, {
        'nav-bar-content-after': () => h(
            'a',
            { class: 'pattern-cad-root-link', href: __APP_HOSTING_URL__ },
            'Open Pattern CAD'
        ),
        'nav-screen-content-after': () => h(
            'a',
            { class: 'pattern-cad-root-link-mobile', href: __APP_HOSTING_URL__ },
            'Open Pattern CAD'
        )
    })
} satisfies Theme;