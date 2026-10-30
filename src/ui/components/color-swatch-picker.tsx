import { Component, h } from 'preact';
import { appConfig } from '../../app-config';

export type ColorSwatch = { name: string; value: string };

export function normalizeHexColor(value: string): string {
    return value.slice(0, 7).toLowerCase();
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
 * native colour input as a custom option. Emits 7-character lowercase hex values.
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
                        <label
                            class={`color-swatch-custom${selectedIndex === -1 ? ' is-selected' : ''}`}
                            title="Custom colour"
                            style={{ '--swatch-color': customValue } as any}
                        >
                            <input
                                type="color"
                                value={customValue}
                                aria-label={`${this.props.label} custom colour`}
                                onInput={event => this.props.onChange((event.currentTarget as HTMLInputElement).value)}
                            />
                        </label>
                    </div>
                )}
            </div>
        );
    }
}
