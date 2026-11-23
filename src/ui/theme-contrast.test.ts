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

    for (const theme of ['light', 'dark', 'solarized', 'solarized-dark']) {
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
});
