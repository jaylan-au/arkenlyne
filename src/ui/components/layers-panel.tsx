import { Component, h } from 'preact';
import { PatternEngine } from '../../model/engine';
import { DrawnDesignElement } from '../../model/model';

export class LayersPanel extends Component<{
    patternEngine: PatternEngine;
    onDesignFileSettingsChange?: () => void;
}, { revision: number }> {
    constructor(props: LayersPanel['props']) {
        super(props);
        this.state = { revision: 0 };
    }

    private toggleLayer = (layerName: string, visible: boolean) => {
        if (!this.props.patternEngine.setDesignLayerVisibility(layerName, visible)) return;
        this.setState(state => ({ revision: state.revision + 1 }));
        this.props.onDesignFileSettingsChange?.();
    };

    render() {
        const { patternEngine } = this.props;
        const layers = patternEngine.currentDesignFile?.layers ?? [];
        const elements = patternEngine.currentDesignFile?.designElements.filter(
            (element): element is DrawnDesignElement => element instanceof DrawnDesignElement
        ) ?? [];

        return (
            <div class="layers-panel">
                {layers.length ? layers.map(layer => {
                    const layerElements = elements.filter(element => element.designLayers?.includes(layer));
                    return (
                        <details class="layers-panel-layer" key={layer.layerName}>
                            <summary>
                                <span class="layers-panel-name">{layer.layerName}</span>
                                <span class="layers-panel-count">{layerElements.length}</span>
                                <button
                                    type="button"
                                    class="layers-panel-visibility"
                                    aria-label={`${layer.visible ? 'Hide' : 'Show'} layer ${layer.layerName}`}
                                    aria-pressed={layer.visible}
                                    title={`${layer.visible ? 'Hide' : 'Show'} layer`}
                                    onClick={event => {
                                        event.preventDefault();
                                        event.stopPropagation();
                                        this.toggleLayer(layer.layerName, !layer.visible);
                                    }}
                                >
                                    <svg viewBox="0 0 20 20" aria-hidden="true">
                                        {layer.visible ? (
                                            <>
                                                <path d="M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5Z" />
                                                <circle cx="10" cy="10" r="2" />
                                            </>
                                        ) : (
                                            <>
                                                <path d="M3 3l14 14M8.2 5.3A8 8 0 0 1 10 5c5 0 8 5 8 5a13 13 0 0 1-2.2 2.6M5.2 6.4A13 13 0 0 0 2 10s3 5 8 5a8 8 0 0 0 2.2-.3" />
                                                <path d="M8.6 8.6a2 2 0 0 0 2.8 2.8" />
                                            </>
                                        )}
                                    </svg>
                                </button>
                            </summary>
                            <ul class="layers-panel-elements">
                                {layerElements.length ? layerElements.map(element => (
                                    <li key={element.id}>
                                        <button
                                            type="button"
                                            class={patternEngine.selectedDesignElements.some(
                                                selected => selected.id === element.id
                                            ) ? 'is-selected' : ''}
                                            disabled={!element.outputShape}
                                            onClick={() => patternEngine.selectDesignElement(element)}
                                        >
                                            <span>{element.name || element.id}</span>
                                            {element.name && element.name !== element.id && <code>{element.id}</code>}
                                        </button>
                                    </li>
                                )) : (
                                    <li class="layers-panel-empty">No elements in this layer.</li>
                                )}
                            </ul>
                        </details>
                    );
                }) : <p class="layers-panel-empty">No layers yet. Add layers in Design Setup.</p>}
            </div>
        );
    }
}
