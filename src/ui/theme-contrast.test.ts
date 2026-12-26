import { compile } from 'sass-embedded';
import { describe, expect, it } from 'vitest';

function luminance(hex: string): number {
    const channels = hex.match(/[0-9a-f]{2}/gi)!.map(channel => {
        const value = parseInt(channel, 16) / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

describe('filled button colours', () => {
    const css = compile('src/styles/_theme.scss').css;

    for (const theme of ['light', 'dark', 'solarized', 'solarized-dark', 'cyberpunk']) {
        it(`provides readable contrasting text in ${theme}`, () => {
            const block = css.match(new RegExp(`:root\\[data-theme=${theme}\\] \\{([^}]+)\\}`))?.[1];
            expect(block).toBeDefined();
            for (const colour of ['accent', 'info', 'danger']) {
                const backgroundName = colour === 'accent' ? 'button-accent' : colour;
                const background = block!.match(new RegExp(`--ui-${backgroundName}: (#[0-9a-f]{6});`))?.[1];
                const foreground = block!.match(new RegExp(`--ui-on-${colour}: (#[0-9a-f]{6});`))?.[1];
                expect(background).toBeDefined();
                expect(foreground).toBeDefined();
                if (theme === 'light' && colour === 'accent') expect(foreground).toBe('#ffffff');
                const values = [luminance(background!), luminance(foreground!)].sort((a, b) => a - b);
                expect((values[1] + 0.05) / (values[0] + 0.05)).toBeGreaterThanOrEqual(4.5);
            }
        });
    }

    it('keeps cyberpunk text readable across the dark canvas and glass interface', () => {
        const block = css.match(/:root\[data-theme=cyberpunk\] \{([^}]+)\}/)?.[1];
        expect(block).toBeDefined();

        const token = (name: string) => block!.match(new RegExp(`--${name}: (#[0-9a-f]{6});`))?.[1];
        const contrast = (foreground: string, background: string) => {
            const values = [luminance(foreground), luminance(background)].sort((a, b) => a - b);
            return (values[1] + 0.05) / (values[0] + 0.05);
        };

        const base = token('ui-surface-base')!;
        const raised = token('ui-surface-raised')!;
        const label = token('ui-canvas-label')!;
        const canvas = token('design-area-background')!;

        for (const text of [token('ui-text-primary')!, token('ui-text-secondary')!]) {
            expect(contrast(text, base)).toBeGreaterThanOrEqual(4.5);
        }
        expect(contrast(token('ui-border')!, raised)).toBeGreaterThanOrEqual(3);
        expect(contrast(token('ui-accent')!, raised)).toBeGreaterThanOrEqual(3);
        expect(contrast(label, canvas)).toBeGreaterThanOrEqual(4.5);
        expect(luminance(canvas)).toBeLessThan(luminance(base));
        expect(block).toContain('--design-area-grid: rgba(73, 200, 255, 0.46);');
        expect(block).toContain('--design-area-grid-fine: rgba(34, 114, 184, 0.1);');
        expect(css).toContain('background-color: rgba(6, 15, 31, 0.36);');
        expect(css).toContain('background-color: rgba(6, 15, 31, 0.29);');
        expect(css).toContain('background-color: rgba(6, 15, 31, 0.46);');
        expect(css).toContain(':root[data-theme=cyberpunk] .file-menu-popup {');
        expect(css).toContain('background-color: rgba(6, 15, 31, 0.9);');
        expect(css).toContain('backdrop-filter: blur(16px) saturate(135%);');
        expect(css).toMatch(/:root\[data-theme=cyberpunk\] \.app-navigation \{\s*position: relative;\s*z-index: 1000;/);
        expect(css).toContain('linear-gradient(140deg, rgba(54, 183, 255, 0.16), transparent 38%)');
        expect(css).toContain('rgba(255, 70, 205, 0.1)');
        expect(css).toContain('backdrop-filter: blur(18px) saturate(145%);');
        expect(css).toContain('border-color: rgba(96, 226, 255, 0.82);');
        expect(css).toContain('0 0 0 1px rgba(255, 79, 200, 0.38)');
        expect(css).toContain('0 0 16px rgba(27, 169, 255, 0.34)');
        expect(css).toContain('drop-shadow(0 0 3px rgba(28, 159, 255, 0.72))');
        expect(css).toContain('.reference-point-label {');
        expect(css).toContain('fill: var(--ui-canvas-label);');
        expect(css).toContain('drop-shadow(0 0 2px rgba(88, 232, 255, 0.78))');
        expect(css).toContain('paint-order: stroke fill;');
    });
});
