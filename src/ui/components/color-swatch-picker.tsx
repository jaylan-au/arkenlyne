import { Component, h } from 'preact';
import { appConfig } from '../../app-config';

export type ColorSwatch = { name: string; value: string };

export function normalizeHexColor(value: string): string {
    return value.slice(0, 7).toLowerCase();
}

export function hexToHsl(value: string): { hue: number; saturation: number; lightness: number } {
    const hex = normalizeHexColor(value);
    const red = parseInt(hex.slice(1, 3), 16) / 255;
    const green = parseInt(hex.slice(3, 5), 16) / 255;
    const blue = parseInt(hex.slice(5, 7), 16) / 255;
    const max = Math.max(red, green, blue);
    const min = Math.min(red, green, blue);
    const delta = max - min;
    const lightness = (max + min) / 2;
    let hue = 0;
    let saturation = 0;

    if (delta !== 0) {
        saturation = delta / (1 - Math.abs(2 * lightness - 1));
        if (max === red) hue = 60 * (((green - blue) / delta) % 6);
        else if (max === green) hue = 60 * ((blue - red) / delta + 2);
        else hue = 60 * ((red - green) / delta + 4);
    }

    return {
        hue: Math.round((hue + 360) % 360),
        saturation: Math.round(saturation * 100),
        lightness: Math.round(lightness * 100)
    };
}

export function hslToHex(hue: number, saturation: number, lightness: number): string {
    const normalizedSaturation = saturation / 100;
    const normalizedLightness = lightness / 100;
    const chroma = (1 - Math.abs(2 * normalizedLightness - 1)) * normalizedSaturation;
    const section = ((hue % 360) + 360) % 360 / 60;
    const secondary = chroma * (1 - Math.abs(section % 2 - 1));
    const offset = normalizedLightness - chroma / 2;
    const [red, green, blue] = section < 1 ? [chroma, secondary, 0]
        : section < 2 ? [secondary, chroma, 0]
            : section < 3 ? [0, chroma, secondary]
                : section < 4 ? [0, secondary, chroma]
                    : section < 5 ? [secondary, 0, chroma]
                        : [chroma, 0, secondary];

    return `#${[red, green, blue]
        .map(channel => Math.round((channel + offset) * 255).toString(16).padStart(2, '0'))
        .join('')}`;
}

export function findSwatchIndex(palette: readonly ColorSwatch[], value: string): number {
    const normalized = normalizeHexColor(value);
    return palette.findIndex(swatch => normalizeHexColor(swatch.value) === normalized);
}

export function stepSwatchIndex(current: number, count: number, step: number): number {
    return (current + step + count) % count;
}

/**
 * Trigger button showing the current colour. Opens a popover with the configured palette and a
 * custom HSL slider picker. Emits 7-character lowercase hex values.
 */
export class ColorSwatchPicker extends Component<{
    label: string;
    value: string;
    palette?: readonly ColorSwatch[];
    onChange: (hex: string) => void;
}> {
    state = { open: false };
    private swatchElements: (HTMLButtonElement | null)[] = [];
    private rootElement?: HTMLDivElement;
    private triggerElement?: HTMLButtonElement;

    private get palette(): readonly ColorSwatch[] {
        return this.props.palette ?? appConfig.colorPalette;
    }

    componentDidUpdate(_previousProps: Readonly<typeof this.props>, previousState: Readonly<typeof this.state>) {
        if (!previousState.open && this.state.open) {
            document.addEventListener('mousedown', this.handleDocumentMouseDown);
            const selectedIndex = findSwatchIndex(this.palette, this.props.value);
            this.swatchElements[selectedIndex === -1 ? 0 : selectedIndex]?.focus();
        } else if (previousState.open && !this.state.open) {
            document.removeEventListener('mousedown', this.handleDocumentMouseDown);
        }
    }

    componentWillUnmount() {
        document.removeEventListener('mousedown', this.handleDocumentMouseDown);
    }

    private close(restoreFocus: boolean) {
        this.setState({ open: false });
        if (restoreFocus) this.triggerElement?.focus();
    }

    private handleDocumentMouseDown = (event: MouseEvent) => {
        if (event.target instanceof Node && this.rootElement?.contains(event.target)) return;
        this.close(false);
    };

    private selectSwatch(index: number) {
        this.props.onChange(this.palette[index].value);
        this.close(true);
    }

    private updateCustomColor(channel: 'hue' | 'saturation' | 'lightness', value: number) {
        const hsl = hexToHsl(this.props.value);
        hsl[channel] = value;
        this.props.onChange(hslToHex(hsl.hue, hsl.saturation, hsl.lightness));
    }

    private handleKeyDown = (event: KeyboardEvent) => {
        const palette = this.palette;
        const current = Math.max(0, findSwatchIndex(palette, this.props.value));
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        if (step === undefined) return;
        event.preventDefault();
        const next = stepSwatchIndex(current, palette.length, step);
        this.props.onChange(palette[next].value);
        this.swatchElements[next]?.focus();
    };

    render() {
        const palette = this.palette;
        const selectedIndex = findSwatchIndex(palette, this.props.value);
        const customValue = normalizeHexColor(this.props.value);
        const hsl = hexToHsl(customValue);
        const hueColor = `hsl(${hsl.hue}, 100%, 50%)`;
        const { open } = this.state;

        return (
            <div class="color-swatch-picker" ref={element => { this.rootElement = element ?? undefined; }}>
                <button
                    ref={element => { this.triggerElement = element ?? undefined; }}
                    type="button"
                    class="color-swatch-trigger"
                    aria-label={this.props.label}
                    aria-haspopup="dialog"
                    aria-expanded={open}
                    title={this.props.label}
                    style={{ '--swatch-color': customValue } as any}
                    onClick={() => this.setState({ open: !open })}
                />
                {open && (
                    <div
                        class="color-swatch-popover"
                        role="dialog"
                        aria-label={this.props.label}
                        onKeyDown={event => {
                            if (event.key !== 'Escape') return;
                            event.preventDefault();
                            this.close(true);
                        }}
                    >
                        <div
                            class="color-swatch-grid"
                            role="radiogroup"
                            aria-label={this.props.label}
                            onKeyDown={this.handleKeyDown}
                        >
                            {palette.map((swatch, index) => {
                                const selected = index === selectedIndex;
                                const focusable = selected || (selectedIndex === -1 && index === 0);
                                return (
                                    <button
                                        key={swatch.value}
                                        ref={element => { this.swatchElements[index] = element; }}
                                        type="button"
                                        role="radio"
                                        class="color-swatch"
                                        aria-checked={selected}
                                        aria-label={swatch.name}
                                        title={swatch.name}
                                        tabIndex={focusable ? 0 : -1}
                                        style={{ '--swatch-color': swatch.value } as any}
                                        onClick={() => this.selectSwatch(index)}
                                    />
                                );
                            })}
                        </div>
                        <div
                            class={`custom-color-picker${selectedIndex === -1 ? ' is-selected' : ''}`}
                            aria-label="Custom colour"
                        >
                            <div
                                class="custom-color-preview"
                                title={`Custom colour ${customValue}`}
                                style={{ '--swatch-color': customValue } as any}
                            />
                            {([
                                { key: 'hue', label: 'Hue', value: hsl.hue, max: 359, suffix: '°' },
                                { key: 'saturation', label: 'Saturation', value: hsl.saturation, max: 100, suffix: '%' },
                                { key: 'lightness', label: 'Lightness', value: hsl.lightness, max: 100, suffix: '%' }
                            ] as const).map(control => (
                                <label class="custom-color-control" key={control.key}>
                                    <span>{control.label}</span>
                                    <input
                                        class={`custom-color-slider custom-color-slider-${control.key}`}
                                        type="range"
                                        min="0"
                                        max={control.max}
                                        value={control.value}
                                        aria-label={`${this.props.label} ${control.label.toLowerCase()}`}
                                        style={{
                                            '--hue-color': hueColor,
                                            '--range-background': control.key === 'saturation'
                                                ? `linear-gradient(to right, hsl(${hsl.hue}, 0%, 50%), ${hueColor})`
                                                : control.key === 'lightness'
                                                    ? `linear-gradient(to right, #000, hsl(${hsl.hue}, ${hsl.saturation}%, 50%), #fff)`
                                                    : undefined
                                        } as any}
                                        onInput={event => this.updateCustomColor(
                                            control.key,
                                            Number((event.currentTarget as HTMLInputElement).value)
                                        )}
                                    />
                                    <output>{control.value}{control.suffix}</output>
                                </label>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        );
    }
}
