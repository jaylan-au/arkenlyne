import { Component, h } from 'preact';
import {
    DesignStyle,
    FontFaceProperties,
    FontFaceType,
    LineStyleDescriptor,
    PatternPrintLayoutAlgorithm,
    PrintedOutputOptions,
    PrintedPageSize,
    TilingOrder
} from '../model/model';
import { PatternEngine } from '../model/engine';
import {
    DEFAULT_AUTO_SAVE_INTERVAL_MINUTES,
    MIN_AUTO_SAVE_INTERVAL_MINUTES,
    DEFAULT_ELEMENT_LABEL_SIZE_MM,
    DEFAULT_REFERENCE_POINT_MARKER_SIZE_RATIO,
    DEFAULT_REFERENCE_POINT_MARKER_STROKE_WIDTH,
    DEFAULT_REFERENCE_POINT_LEADER_LINE_WIDTH
} from '../model/design-file';
import type { UiTheme } from './theme';
import { parseDesignSettings, serializeDesignSettings } from './design-settings-io';
import { mergeDesignSetupCollections } from './design-settings-import';
import { ColorSwatchPicker } from './components/color-swatch-picker';

type StyleDraft = {
    key: string;
    originalName?: string;
    name: string;
    lineColor: string;
    lineWidth: string;
    dashStyle: string;
    savedName: string;
    savedLineColor: string;
    savedLineWidth: number;
    savedDashStyle: string;
    isNew: boolean;
    error?: string;
};

type LayerDraft = {
    key: string;
    originalName?: string;
    name: string;
    savedName: string;
    isNew: boolean;
    error?: string;
};

type FontFormatDraft = {
    type: FontFaceType;
    sizeMm: string;
    color: string;
};

type PrintedOutputDraft = {
    pageSize: PrintedPageSize;
    customPageWidthMm: string;
    customPageHeightMm: string;
    margins: { top: string; bottom: string; left: string; right: string };
    tileOverlapMm: string;
    tilingOrder: TilingOrder;
    layoutAlgorithm: PatternPrintLayoutAlgorithm;
    packingGapMm: string;
    printPieceCopies: boolean;
    printPieceNames: boolean;
    allowLargePatternPieceGaps: boolean;
};

export function syncElementLabelCss(patternEngine: PatternEngine): void {
    const format = patternEngine.currentDesignFile?.elementLabelFontFormat;
    if (!format) return;

    const renderView = patternEngine.displayElement;
    renderView.style.setProperty('--element-label-font-family', format.type);
    renderView.style.setProperty('--element-label-font-size', `${format.sizeMm}mm`);
    renderView.style.setProperty('--element-label-color', format.color);
}

export class DesignSetupPage extends Component<
    {
        patternEngine: PatternEngine;
        agentApiEnabled: boolean;
        onAgentApiEnabledChange: (enabled: boolean) => void;
        deviceAutosaveEnabled: boolean;
        onDeviceAutosaveEnabledChange: (enabled: boolean) => void;
        onDesignFileSettingsChange: () => void;
        onDesignLayerRenamed: (oldName: string, newName: string) => void;
        onDesignLayerDeleted: (layerName: string) => void;
        uiTheme: UiTheme;
        onUiThemeChange: (theme: UiTheme) => void;
    },
    {
        rows: StyleDraft[];
        layerRows: LayerDraft[];
        elementLabelFontFormat: FontFormatDraft;
        textElementFontFormat: FontFormatDraft;
        referencePointMarkerSizeRatio: string;
        referencePointMarkerStrokeWidth: string;
        referencePointLeaderLineWidth: string;
        designName: string;
        autoSaveIntervalMinutes: string;
        lengthExpressionOutputsEnabled: boolean;
        printedOutputOptions: PrintedOutputDraft;
        importMessage?: { text: string; isError: boolean };
    }
> {
    private nextDraftId = 1;
    private nextLayerDraftId = 1;
    private settingsFileInput?: HTMLInputElement;

    constructor(props: DesignSetupPage['props']) {
        super(props);
        const designFile = props.patternEngine.currentDesignFile;
        this.state = {
            rows: this.getSavedRows(),
            layerRows: this.getSavedLayerRows(),
            elementLabelFontFormat: this.toFontFormatDraft(
                designFile?.elementLabelFontFormat ?? new FontFaceProperties({ sizeMm: DEFAULT_ELEMENT_LABEL_SIZE_MM })
            ),
            textElementFontFormat: this.toFontFormatDraft(
                designFile?.textElementFontFormat ?? new FontFaceProperties({ sizeMm: 5 })
            ),
            referencePointMarkerSizeRatio: String(designFile?.referencePointMarkerSizeRatio ?? DEFAULT_REFERENCE_POINT_MARKER_SIZE_RATIO),
            referencePointMarkerStrokeWidth: String(designFile?.referencePointMarkerStrokeWidth ?? DEFAULT_REFERENCE_POINT_MARKER_STROKE_WIDTH),
            referencePointLeaderLineWidth: String(designFile?.referencePointLeaderLineWidth ?? DEFAULT_REFERENCE_POINT_LEADER_LINE_WIDTH),
            designName: designFile?.designName ?? '',
            autoSaveIntervalMinutes: String(designFile?.autoSaveIntervalMinutes ?? DEFAULT_AUTO_SAVE_INTERVAL_MINUTES),
            lengthExpressionOutputsEnabled: designFile?.lengthExpressionOutputsEnabled ?? true,
            printedOutputOptions: this.toPrintedOutputDraft(
                designFile?.printedOutputOptions ?? new PrintedOutputOptions()
            )
        };
    }

    componentDidMount(): void {
        syncElementLabelCss(this.props.patternEngine);
    }

    private commitDesignName = () => {
        const designFile = this.props.patternEngine.currentDesignFile;
        const designName = this.state.designName.trim();
        if (!designName) {
            this.setState({ designName: designFile?.designName ?? '' });
            return;
        }
        this.setState({ designName });
        if (!designFile || designFile.designName === designName) return;
        designFile.designName = designName;
        this.props.onDesignFileSettingsChange();
    };

    private commitAutosaveInterval = () => {
        const designFile = this.props.patternEngine.currentDesignFile;
        const value = this.state.autoSaveIntervalMinutes.trim();
        let intervalMinutes = value && Number.isFinite(Number(value)) && Number(value) >= 0
            ? Number(value)
            : 0;
        if (intervalMinutes > 0 && intervalMinutes < MIN_AUTO_SAVE_INTERVAL_MINUTES) intervalMinutes = 0;
        this.setState({ autoSaveIntervalMinutes: String(intervalMinutes) });
        if (!designFile || designFile.autoSaveIntervalMinutes === intervalMinutes) return;
        designFile.autoSaveIntervalMinutes = intervalMinutes;
        this.props.onDesignFileSettingsChange();
    };

    private updateLengthExpressionOutputsEnabled = (enabled: boolean) => {
        const designFile = this.props.patternEngine.currentDesignFile;
        if (!designFile || designFile.lengthExpressionOutputsEnabled === enabled) return;
        designFile.setLengthExpressionOutputsEnabled(enabled);
        this.setState({ lengthExpressionOutputsEnabled: enabled });
        this.props.onDesignFileSettingsChange();
    };

    private exportSettings = () => {
        try {
            const designFile = this.props.patternEngine.currentDesignFile;
            if (!designFile) throw new Error('There is no design to export settings from.');
            const json = serializeDesignSettings({
                uiTheme: this.props.uiTheme,
                agentApiEnabled: this.props.agentApiEnabled,
                deviceAutosaveEnabled: this.props.deviceAutosaveEnabled,
                elementLabelFontFormat: { ...designFile.elementLabelFontFormat },
                textElementFontFormat: { ...designFile.textElementFontFormat },
                referencePointMarkerSizeRatio: designFile.referencePointMarkerSizeRatio,
                referencePointMarkerStrokeWidth: designFile.referencePointMarkerStrokeWidth,
                referencePointLeaderLineWidth: designFile.referencePointLeaderLineWidth,
                autoSaveIntervalMinutes: designFile.autoSaveIntervalMinutes,
                lengthExpressionOutputsEnabled: designFile.lengthExpressionOutputsEnabled,
                printedOutputOptions: {
                    ...designFile.printedOutputOptions,
                    margins: { ...designFile.printedOutputOptions.margins }
                },
                styles: designFile.styles.map(style => ({
                    styleName: style.styleName,
                    lineColor: style.styleDescriptor.lineColor,
                    lineWidth: style.styleDescriptor.lineWidth,
                    dashStyle: style.styleDescriptor.dashStyle
                })),
                layers: designFile.layers.map(layer => ({
                    layerName: layer.layerName,
                    visible: layer.visible
                }))
            });
            const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
            const link = document.createElement('a');
            link.href = url;
            link.download = 'design-settings.json';
            document.body.appendChild(link);
            link.click();
            link.remove();
            URL.revokeObjectURL(url);
            this.setState({ importMessage: { text: 'Design settings exported.', isError: false } });
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Could not export design settings.';
            this.setState({ importMessage: { text: message, isError: true } });
        }
    };

    private importSettings = async (file?: File) => {
        if (!file) return;
        try {
            const settings = parseDesignSettings(await file.text());
            const patternEngine = this.props.patternEngine;
            const designFile = patternEngine.currentDesignFile;
            if (!designFile) throw new Error('There is no design to import settings into.');

            designFile.elementLabelFontFormat = new FontFaceProperties(settings.elementLabelFontFormat);
            designFile.textElementFontFormat = new FontFaceProperties(settings.textElementFontFormat);
            designFile.referencePointMarkerSizeRatio = settings.referencePointMarkerSizeRatio;
            designFile.referencePointMarkerStrokeWidth = settings.referencePointMarkerStrokeWidth;
            designFile.referencePointLeaderLineWidth = settings.referencePointLeaderLineWidth;
            designFile.autoSaveIntervalMinutes = settings.autoSaveIntervalMinutes;
            designFile.setLengthExpressionOutputsEnabled(settings.lengthExpressionOutputsEnabled);
            designFile.printedOutputOptions = new PrintedOutputOptions(settings.printedOutputOptions);
            mergeDesignSetupCollections(patternEngine, settings);

            this.props.onUiThemeChange(settings.uiTheme);
            this.props.onAgentApiEnabledChange(settings.agentApiEnabled);
            this.props.onDeviceAutosaveEnabledChange(settings.deviceAutosaveEnabled);
            syncElementLabelCss(patternEngine);
            patternEngine.refreshDesignElementRendering();
            this.props.onDesignFileSettingsChange();
            this.setState({
                rows: this.getSavedRows(),
                layerRows: this.getSavedLayerRows(),
                elementLabelFontFormat: this.toFontFormatDraft(designFile.elementLabelFontFormat),
                textElementFontFormat: this.toFontFormatDraft(designFile.textElementFontFormat),
                referencePointMarkerSizeRatio: String(designFile.referencePointMarkerSizeRatio),
                referencePointMarkerStrokeWidth: String(designFile.referencePointMarkerStrokeWidth),
                referencePointLeaderLineWidth: String(designFile.referencePointLeaderLineWidth),
                autoSaveIntervalMinutes: String(designFile.autoSaveIntervalMinutes),
                lengthExpressionOutputsEnabled: designFile.lengthExpressionOutputsEnabled,
                printedOutputOptions: this.toPrintedOutputDraft(designFile.printedOutputOptions),
                importMessage: { text: 'Design settings imported.', isError: false }
            });
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Could not import design settings.';
            this.setState({ importMessage: { text: message, isError: true } });
        } finally {
            if (this.settingsFileInput) this.settingsFileInput.value = '';
        }
    };

    private toPrintedOutputDraft(options: PrintedOutputOptions): PrintedOutputDraft {
        return {
            pageSize: options.pageSize,
            customPageWidthMm: String(options.customPageWidthMm),
            customPageHeightMm: String(options.customPageHeightMm),
            margins: {
                top: String(options.margins.top),
                bottom: String(options.margins.bottom),
                left: String(options.margins.left),
                right: String(options.margins.right)
            },
            tileOverlapMm: String(options.tileOverlapMm),
            tilingOrder: options.tilingOrder,
            layoutAlgorithm: options.layoutAlgorithm,
            packingGapMm: String(options.packingGapMm),
            printPieceCopies: options.printPieceCopies ?? true,
            printPieceNames: options.printPieceNames ?? true,
            allowLargePatternPieceGaps: options.allowLargePatternPieceGaps ?? true
        };
    }

    private updatePrintedPageSize = (pageSize: PrintedPageSize) => {
        const designFile = this.props.patternEngine.currentDesignFile;
        if (designFile) designFile.printedOutputOptions.pageSize = pageSize;
        this.setState(state => ({
            printedOutputOptions: { ...state.printedOutputOptions, pageSize }
        }));
    };

    private updateCustomPageDimension = (
        field: 'customPageWidthMm' | 'customPageHeightMm',
        value: string
    ) => {
        this.setState(state => ({
            printedOutputOptions: { ...state.printedOutputOptions, [field]: value }
        }));
        const numericValue = Number(value);
        if (!value.trim() || !Number.isFinite(numericValue) || numericValue <= 0) return;
        const options = this.props.patternEngine.currentDesignFile?.printedOutputOptions;
        if (options) options[field] = numericValue;
    };

    private restoreCustomPageDimension = (field: 'customPageWidthMm' | 'customPageHeightMm') => {
        const value = this.props.patternEngine.currentDesignFile?.printedOutputOptions[field];
        if (value === undefined) return;
        this.setState(state => ({
            printedOutputOptions: { ...state.printedOutputOptions, [field]: String(value) }
        }));
    };

    private updateTilingOrder = (tilingOrder: TilingOrder) => {
        const designFile = this.props.patternEngine.currentDesignFile;
        if (designFile) designFile.printedOutputOptions.tilingOrder = tilingOrder;
        this.setState(state => ({
            printedOutputOptions: { ...state.printedOutputOptions, tilingOrder }
        }));
    };

    private updateLayoutAlgorithm = (layoutAlgorithm: PatternPrintLayoutAlgorithm) => {
        const designFile = this.props.patternEngine.currentDesignFile;
        if (designFile) designFile.printedOutputOptions.layoutAlgorithm = layoutAlgorithm;
        this.setState(state => ({
            printedOutputOptions: { ...state.printedOutputOptions, layoutAlgorithm }
        }));
    };

    private updatePrintPieceCopies = (printPieceCopies: boolean) => {
        const designFile = this.props.patternEngine.currentDesignFile;
        if (designFile) designFile.printedOutputOptions.printPieceCopies = printPieceCopies;
        this.setState(state => ({
            printedOutputOptions: { ...state.printedOutputOptions, printPieceCopies }
        }));
    };

    private updatePrintPieceNames = (printPieceNames: boolean) => {
        const designFile = this.props.patternEngine.currentDesignFile;
        if (designFile) designFile.printedOutputOptions.printPieceNames = printPieceNames;
        this.setState(state => ({
            printedOutputOptions: { ...state.printedOutputOptions, printPieceNames }
        }));
    };

    private updateLargePatternPieceGaps = (allowLargePatternPieceGaps: boolean) => {
        const designFile = this.props.patternEngine.currentDesignFile;
        if (designFile) designFile.printedOutputOptions.allowLargePatternPieceGaps = allowLargePatternPieceGaps;
        this.setState(state => ({
            printedOutputOptions: { ...state.printedOutputOptions, allowLargePatternPieceGaps }
        }));
    };

    private updatePrintedNumber = (
        field: 'tileOverlapMm' | 'packingGapMm' | keyof PrintedOutputDraft['margins'],
        value: string
    ) => {
        this.setState(state => ({
            printedOutputOptions: field in state.printedOutputOptions.margins
                ? {
                    ...state.printedOutputOptions,
                    margins: { ...state.printedOutputOptions.margins, [field]: value }
                }
                : { ...state.printedOutputOptions, [field]: value }
        }));

        const numericValue = Number(value);
        if (!value.trim() || !Number.isFinite(numericValue) || numericValue < 0) return;
        const options = this.props.patternEngine.currentDesignFile?.printedOutputOptions;
        if (!options) return;
        if (field in options.margins) {
            options.margins[field as keyof PrintedOutputDraft['margins']] = numericValue;
        } else if (field === 'tileOverlapMm' || field === 'packingGapMm') {
            options[field] = numericValue;
        }
    };

    private restorePrintedNumber = (field: 'tileOverlapMm' | 'packingGapMm' | keyof PrintedOutputDraft['margins']) => {
        const options = this.props.patternEngine.currentDesignFile?.printedOutputOptions;
        if (!options) return;
        const value = field in options.margins
            ? options.margins[field as keyof PrintedOutputDraft['margins']]
            : options[field as 'tileOverlapMm' | 'packingGapMm'];
        this.setState(state => ({
            printedOutputOptions: field in state.printedOutputOptions.margins
                ? {
                    ...state.printedOutputOptions,
                    margins: { ...state.printedOutputOptions.margins, [field]: String(value) }
                }
                : { ...state.printedOutputOptions, [field]: String(value) }
        }));
    };

    private toFontFormatDraft(format: FontFaceProperties): FontFormatDraft {
        return { type: format.type, sizeMm: String(format.sizeMm), color: format.color };
    }

    private updateFontFormat = (
        formatKey: 'elementLabelFontFormat' | 'textElementFontFormat',
        property: 'type' | 'sizeMm' | 'color',
        value: string
    ) => {
        const designFile = this.props.patternEngine.currentDesignFile;
        if (designFile) {
            if (property === 'type') {
                designFile[formatKey] = new FontFaceProperties({ ...designFile[formatKey], type: value as FontFaceType });
            } else if (property === 'color') {
                designFile[formatKey] = new FontFaceProperties({ ...designFile[formatKey], color: value });
            } else {
                const sizeMm = Number(value);
                if (value.trim() && Number.isFinite(sizeMm) && sizeMm > 0) {
                    designFile[formatKey] = new FontFaceProperties({ ...designFile[formatKey], sizeMm });
                }
            }
        }
        if (formatKey === 'elementLabelFontFormat') syncElementLabelCss(this.props.patternEngine);

        this.setState(state => ({
            [formatKey]: { ...state[formatKey], [property]: value }
        } as Pick<typeof state, typeof formatKey>));
    };

    private updateReferencePointMarkerSetting = (
        field: 'referencePointMarkerSizeRatio' | 'referencePointMarkerStrokeWidth' | 'referencePointLeaderLineWidth',
        value: string
    ) => {
        this.setState({ [field]: value } as Pick<typeof this.state, typeof field>);
        const numericValue = Number(value);
        if (!value.trim() || !Number.isFinite(numericValue) || numericValue <= 0) return;
        const designFile = this.props.patternEngine.currentDesignFile;
        if (!designFile) return;
        designFile[field] = numericValue;
        this.props.patternEngine.refreshDesignElementRendering();
    };

    private restoreReferencePointMarkerSetting = (
        field: 'referencePointMarkerSizeRatio' | 'referencePointMarkerStrokeWidth' | 'referencePointLeaderLineWidth'
    ) => {
        const value = this.props.patternEngine.currentDesignFile?.[field];
        if (value !== undefined) this.setState({ [field]: String(value) } as Pick<typeof this.state, typeof field>);
    };

    private renderFontFormat = (
        title: string,
        formatKey: 'elementLabelFontFormat' | 'textElementFontFormat'
    ) => {
        const format = this.state[formatKey];
        return (
            <div class="design-font-format">
                <h3>{title}</h3>
                <div class="design-font-fields">
                    <label class="design-font-field">
                        <span>Typeface</span>
                        <select
                            value={format.type}
                            aria-label={`${title} typeface`}
                            onChange={event => this.updateFontFormat(formatKey, 'type', (event.currentTarget as HTMLSelectElement).value)}
                        >
                            <option value="sans-serif">Sans serif</option>
                            <option value="serif">Serif</option>
                            <option value="monospace">Monospace</option>
                            <option value="cursive">Cursive</option>
                            <option value="fantasy">Fantasy</option>
                        </select>
                    </label>
                    <label class="design-font-field">
                        <span>Text size (mm)</span>
                        <input
                            type="number"
                            min="0.1"
                            step="0.1"
                            value={format.sizeMm}
                            aria-label={`${title} text size in millimeters`}
                            onInput={event => this.updateFontFormat(formatKey, 'sizeMm', (event.currentTarget as HTMLInputElement).value)}
                            onBlur={() => {
                                const designFile = this.props.patternEngine.currentDesignFile;
                                const sizeMm = Number(format.sizeMm);
                                if (!format.sizeMm.trim() || !Number.isFinite(sizeMm) || sizeMm <= 0) {
                                    this.setState({
                                        [formatKey]: {
                                            ...this.state[formatKey],
                                            sizeMm: String(designFile?.[formatKey].sizeMm ?? '')
                                        }
                                    } as Pick<typeof this.state, typeof formatKey>);
                                }
                            }}
                        />
                    </label>
                    <div class="design-font-field">
                        <span>Text color</span>
                        <ColorSwatchPicker
                            label={`${title} text color`}
                            value={format.color}
                            onChange={color => this.updateFontFormat(formatKey, 'color', color)}
                        />
                    </div>
                </div>
            </div>
        );
    };

    private getSavedRows(): StyleDraft[] {
        return (this.props.patternEngine.currentDesignFile?.styles ?? []).map(style => ({
            key: `style:${style.styleName}`,
            originalName: style.styleName,
            name: style.styleName,
            lineColor: style.styleDescriptor.lineColor,
            lineWidth: String(style.styleDescriptor.lineWidth),
            dashStyle: style.styleDescriptor.dashStyle,
            savedName: style.styleName,
            savedLineColor: style.styleDescriptor.lineColor,
            savedLineWidth: style.styleDescriptor.lineWidth,
            savedDashStyle: style.styleDescriptor.dashStyle,
            isNew: false
        }));
    }

    private getSavedLayerRows(): LayerDraft[] {
        return (this.props.patternEngine.currentDesignFile?.layers ?? []).map(layer => ({
            key: `layer:${layer.layerName}`,
            originalName: layer.layerName,
            name: layer.layerName,
            savedName: layer.layerName,
            isNew: false
        }));
    }

    private addLayerRow = () => {
        const id = this.nextLayerDraftId++;
        const name = `Layer ${id}`;
        this.setState(state => ({
            layerRows: [...state.layerRows, {
                key: `new-layer:${id}`,
                name,
                savedName: '',
                isNew: true
            }]
        }));
    };

    private updateLayerRow = (key: string, name: string) => {
        this.setState(state => ({
            layerRows: state.layerRows.map(row => row.key === key ? { ...row, name, error: undefined } : row)
        }));
    };

    private isLayerDirty(row: LayerDraft): boolean {
        return row.isNew || row.name !== row.savedName;
    }

    private syncLayerRows = (savedKey?: string) => {
        const existingRows = this.state.layerRows;
        const layers = this.props.patternEngine.currentDesignFile?.layers ?? [];
        const rows = layers.map(layer => {
            const draft = existingRows.find(row => row.originalName === layer.layerName || row.key === savedKey);
            if (draft && draft.key !== savedKey && this.isLayerDirty(draft)) return draft;
            return {
                key: `layer:${layer.layerName}`,
                originalName: layer.layerName,
                name: layer.layerName,
                savedName: layer.layerName,
                isNew: false
            };
        });
        const unsavedRows = existingRows.filter(row => row.isNew && !layers.some(layer => layer.layerName === row.name));
        this.setState({ layerRows: [...rows, ...unsavedRows] });
    };

    private saveLayerRow = (row: LayerDraft) => {
        try {
            const layer = this.props.patternEngine.saveDesignLayer(row.name, row.originalName);
            if (row.originalName && row.originalName !== layer.layerName) {
                this.props.onDesignLayerRenamed(row.originalName, layer.layerName);
            }
            this.syncLayerRows(row.key);
            this.props.onDesignFileSettingsChange();
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Could not save this layer.';
            this.setState(state => ({
                layerRows: state.layerRows.map(item => item.key === row.key ? { ...item, error: message } : item)
            }));
        }
    };

    private deleteLayerRow = (row: LayerDraft) => {
        if (row.isNew) {
            this.setState(state => ({ layerRows: state.layerRows.filter(item => item.key !== row.key) }));
            return;
        }
        if (!row.originalName || !this.props.patternEngine.deleteDesignLayer(row.originalName)) return;
        this.props.onDesignLayerDeleted(row.originalName);
        this.syncLayerRows();
        this.props.onDesignFileSettingsChange();
    };

    private isDirty(row: StyleDraft): boolean {
        return row.isNew ||
            row.name !== row.savedName ||
            row.lineColor !== row.savedLineColor ||
            Number(row.lineWidth) !== row.savedLineWidth ||
            row.dashStyle !== row.savedDashStyle;
    }

    private addRow = () => {
        const id = this.nextDraftId++;
        const name = `Style ${id}`;
        const descriptor = new LineStyleDescriptor();
        this.setState(state => ({
            rows: [...state.rows, {
                key: `new:${id}`,
                name,
                lineColor: descriptor.lineColor,
                lineWidth: String(descriptor.lineWidth),
                dashStyle: descriptor.dashStyle,
                savedName: '',
                savedLineColor: '',
                savedLineWidth: 0,
                savedDashStyle: '',
                isNew: true
            }]
        }));
    };

    private updateRow = (key: string, field: 'name' | 'lineColor' | 'lineWidth' | 'dashStyle', value: string | number) => {
        this.setState(state => ({
            rows: state.rows.map(row => row.key === key ? { ...row, [field]: value, error: undefined } : row)
        }));
    };

    private syncRows = (savedKey?: string) => {
        const existingRows = this.state.rows;
        const styles = this.props.patternEngine.currentDesignFile?.styles ?? [];
        const rows = styles.map(style => {
            const draft = existingRows.find(row => row.originalName === style.styleName || row.key === savedKey);
            if (draft && draft.key !== savedKey && this.isDirty(draft)) return draft;
            return {
                key: `style:${style.styleName}`,
                originalName: style.styleName,
                name: style.styleName,
                lineColor: style.styleDescriptor.lineColor,
                lineWidth: String(style.styleDescriptor.lineWidth),
                dashStyle: style.styleDescriptor.dashStyle,
                savedName: style.styleName,
                savedLineColor: style.styleDescriptor.lineColor,
                savedLineWidth: style.styleDescriptor.lineWidth,
                savedDashStyle: style.styleDescriptor.dashStyle,
                isNew: false
            };
        });
        const unsavedRows = existingRows.filter(row => row.isNew && !styles.some(style => style.styleName === row.name));
        this.setState({ rows: [...rows, ...unsavedRows] });
    };

    private saveRow = (row: StyleDraft) => {
        try {
            this.props.patternEngine.saveDesignStyle(
                row.name,
                new LineStyleDescriptor({
                    lineColor: row.lineColor,
                    lineWidth: Number(row.lineWidth),
                    dashStyle: row.dashStyle
                }),
                row.originalName
            );
            this.syncRows(row.key);
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Could not save this design style.';
            this.setState(state => ({
                rows: state.rows.map(item => item.key === row.key ? { ...item, error: message } : item)
            }));
        }
    };

    private deleteRow = (row: StyleDraft) => {
        if (row.isNew) {
            this.setState(state => ({ rows: state.rows.filter(item => item.key !== row.key) }));
            return;
        }

        if (row.originalName && this.props.patternEngine.deleteDesignStyle(row.originalName)) {
            this.syncRows();
        }
    };

    render() {
        const { rows, layerRows, printedOutputOptions } = this.state;
        return (
            <main class="parameters-page design-setup-page">
                <header class="parameters-page-header">
                    <div>
                        <div class="parameters-eyebrow">DESIGN DATA</div>
                        <h1>Design Setup</h1>
                    </div>
                    <div class="parameter-file-actions">
                        <button
                            type="button"
                            class="parameter-file-button"
                            onClick={() => this.settingsFileInput?.click()}
                        >
                            Import settings
                        </button>
                        <input
                            ref={element => { this.settingsFileInput = element ?? undefined; }}
                            class="json-file-input"
                            type="file"
                            accept=".json,application/json"
                            aria-label="Choose a design settings JSON file"
                            onChange={event => {
                                void this.importSettings((event.currentTarget as HTMLInputElement).files?.[0]);
                            }}
                        />
                        <button type="button" class="parameter-file-button" onClick={this.exportSettings}>
                            Export settings
                        </button>
                    </div>
                </header>
                {this.state.importMessage && (
                    <p class={this.state.importMessage.isError ? 'parameter-import-message is-error' : 'parameter-import-message'} role={this.state.importMessage.isError ? 'alert' : 'status'}>
                        {this.state.importMessage.text}
                    </p>
                )}
                <div class="design-setup-layout">
                    <nav class="design-setup-index" aria-label="Design Setup sections">
                        <h2>Sections</h2>
                        <a href="#setup-design-file">Design file</a>
                        <a href="#setup-interface-theme">Interface theme</a>
                        <a href="#setup-browser-agent">Browser agent API</a>
                        <a href="#setup-typography">Typography</a>
                        <a href="#setup-reference-markers">Reference-point markers</a>
                        <a href="#setup-printed-output">Printed Output</a>
                        <a href="#setup-design-styles">Design styles</a>
                        <a href="#setup-layers">Layers</a>
                        <a href="#setup-performance">Performance</a>
                    </nav>
                    <div class="design-setup-content">
                <details id="setup-design-file" class="design-setup-disclosure" open>
                    <summary><h2 id="design-file-settings-title">Design file</h2></summary>
                    <section class="autosave-settings" aria-labelledby="design-file-settings-title">
                    <div class="autosave-fields">
                        <label class="design-font-field">
                            <span>Design name</span>
                            <input
                                type="text"
                                value={this.state.designName}
                                aria-label="Design name"
                                onInput={event => this.setState({ designName: (event.currentTarget as HTMLInputElement).value })}
                                onBlur={this.commitDesignName}
                            />
                        </label>
                        <label class="design-font-field">
                            <span>Auto-save interval (minutes; below {MIN_AUTO_SAVE_INTERVAL_MINUTES} disables)</span>
                            <input
                                type="number"
                                min="0"
                                step={MIN_AUTO_SAVE_INTERVAL_MINUTES}
                                value={this.state.autoSaveIntervalMinutes}
                                aria-label="Auto-save interval in minutes"
                                onInput={event => this.setState({ autoSaveIntervalMinutes: (event.currentTarget as HTMLInputElement).value })}
                                onBlur={this.commitAutosaveInterval}
                            />
                        </label>
                    </div>
                    <label class="autosave-device-toggle">
                        <input
                            type="checkbox"
                            checked={this.props.deviceAutosaveEnabled}
                            onChange={event => this.props.onDeviceAutosaveEnabledChange((event.currentTarget as HTMLInputElement).checked)}
                        />
                        <span>Allow auto-save in this browser</span>
                    </label>
                    </section>
                </details>
                <details id="setup-interface-theme" class="design-setup-disclosure" open>
                    <summary><h2 id="ui-theme-settings-title">Interface theme</h2></summary>
                    <section class="ui-theme-settings" aria-labelledby="ui-theme-settings-title">
                    <label class="ui-theme-field">
                        <span>Theme</span>
                        <select
                            value={this.props.uiTheme}
                            aria-label="Interface theme"
                            onChange={event => this.props.onUiThemeChange((event.currentTarget as HTMLSelectElement).value as UiTheme)}
                        >
                            <option value="light">Modern light</option>
                            <option value="dark">Modern dark</option>
                            <option value="solarized">Solarized Light</option>
                            <option value="solarized-dark">Solarized Dark</option>
                            <option value="cyberpunk">Cyberpunk</option>
                        </select>
                    </label>
                    </section>
                </details>
                <details id="setup-browser-agent" class="design-setup-disclosure" open>
                    <summary><h2 id="browser-agent-opt-in-title">Browser agent API</h2></summary>
                    <section class="browser-agent-opt-in" aria-labelledby="browser-agent-opt-in-title">
                    <label>
                        <input
                            type="checkbox"
                            checked={this.props.agentApiEnabled}
                            onChange={event => this.props.onAgentApiEnabledChange((event.currentTarget as HTMLInputElement).checked)}
                        />
                        <span>Enable window.arkenlyne</span>
                    </label>
                    </section>
                </details>
                <details id="setup-typography" class="design-setup-disclosure" open>
                    <summary><h2 id="design-font-settings-title">Typography</h2></summary>
                    <section class="design-font-settings" aria-labelledby="design-font-settings-title">
                    <div class="design-font-format-grid">
                        {this.renderFontFormat('Element labels', 'elementLabelFontFormat')}
                        {this.renderFontFormat('Text elements', 'textElementFontFormat')}
                    </div>
                    </section>
                </details>
                <details id="setup-reference-markers" class="design-setup-disclosure" open>
                    <summary><h2 id="reference-point-marker-settings-title">Reference-point markers</h2></summary>
                    <section class="design-font-settings" aria-labelledby="reference-point-marker-settings-title">
                    <div class="design-font-fields">
                        <label class="design-font-field">
                            <span>Diameter relative to label size</span>
                            <input
                                type="number"
                                min="0.1"
                                step="0.1"
                                value={this.state.referencePointMarkerSizeRatio}
                                aria-label="Reference-point marker diameter relative to element label size"
                                onInput={event => this.updateReferencePointMarkerSetting(
                                    'referencePointMarkerSizeRatio',
                                    (event.currentTarget as HTMLInputElement).value
                                )}
                                onBlur={() => this.restoreReferencePointMarkerSetting('referencePointMarkerSizeRatio')}
                            />
                        </label>
                        <label class="design-font-field">
                            <span>Outline width (mm)</span>
                            <input
                                type="number"
                                min="0.1"
                                step="0.1"
                                value={this.state.referencePointMarkerStrokeWidth}
                                aria-label="Reference-point marker outline width in millimeters"
                                onInput={event => this.updateReferencePointMarkerSetting(
                                    'referencePointMarkerStrokeWidth',
                                    (event.currentTarget as HTMLInputElement).value
                                )}
                                onBlur={() => this.restoreReferencePointMarkerSetting('referencePointMarkerStrokeWidth')}
                            />
                        </label>
                        <label class="design-font-field design-font-field-new-row">
                            <span>Leader line width (mm)</span>
                            <input
                                type="number"
                                min="0.1"
                                step="any"
                                value={this.state.referencePointLeaderLineWidth}
                                aria-label="Reference-point label leader line width in millimeters"
                                onInput={event => this.updateReferencePointMarkerSetting(
                                    'referencePointLeaderLineWidth',
                                    (event.currentTarget as HTMLInputElement).value
                                )}
                                onBlur={() => this.restoreReferencePointMarkerSetting('referencePointLeaderLineWidth')}
                            />
                        </label>
                    </div>
                    </section>
                </details>
                <details id="setup-printed-output" class="design-setup-disclosure" open>
                    <summary><h2 id="printed-output-title">Printed Output</h2></summary>
                    <section class="printed-output-settings" aria-labelledby="printed-output-title">
                    <div class="printed-output-sections">
                        <fieldset class="printed-output-group">
                            <legend>Page and margins</legend>
                            <label class="printed-output-field printed-page-size-field">
                                <span>Page size</span>
                                <select
                                    value={printedOutputOptions.pageSize}
                                    aria-label="Printed page size"
                                    onChange={event => this.updatePrintedPageSize((event.currentTarget as HTMLSelectElement).value as PrintedPageSize)}
                                >
                                    <option value="A4">A4 · 210 × 297 mm</option>
                                    <option value="A3">A3 · 297 × 420 mm</option>
                                    <option value="custom">Custom</option>
                                </select>
                            </label>
                            {printedOutputOptions.pageSize === 'custom' && (
                                <div class="printed-custom-size-grid" aria-label="Custom page dimensions in millimeters">
                                    {([
                                        ['customPageWidthMm', 'Page width (mm)'],
                                        ['customPageHeightMm', 'Page height (mm)']
                                    ] as const).map(([field, label]) => (
                                        <label class="printed-output-field" key={field}>
                                            <span>{label}</span>
                                            <input
                                                type="number"
                                                min="0.1"
                                                step="any"
                                                value={printedOutputOptions[field]}
                                                aria-label={label}
                                                onInput={event => this.updateCustomPageDimension(
                                                    field,
                                                    (event.currentTarget as HTMLInputElement).value
                                                )}
                                                onBlur={() => this.restoreCustomPageDimension(field)}
                                            />
                                        </label>
                                    ))}
                                </div>
                            )}
                            <div class="printed-margin-grid" aria-label="Non-printing margins in millimeters">
                                {(['top', 'bottom', 'left', 'right'] as const).map(side => (
                                    <label class="printed-output-field" key={side}>
                                        <span>{side[0].toUpperCase() + side.slice(1)} margin (mm)</span>
                                        <input
                                            type="number"
                                            min="0"
                                            step="0.5"
                                            value={printedOutputOptions.margins[side]}
                                            aria-label={`${side[0].toUpperCase() + side.slice(1)} print margin in millimeters`}
                                            onInput={event => this.updatePrintedNumber(side, (event.currentTarget as HTMLInputElement).value)}
                                            onBlur={() => this.restorePrintedNumber(side)}
                                        />
                                    </label>
                                ))}
                            </div>
                        </fieldset>
                        <fieldset class="printed-output-group">
                            <legend>Tiling</legend>
                            <label class="printed-output-field">
                                <span>Sheet overlap (mm)</span>
                                <input
                                    type="number"
                                    min="0"
                                    step="0.5"
                                    value={printedOutputOptions.tileOverlapMm}
                                    aria-label="Tiled sheet overlap in millimeters"
                                    onInput={event => this.updatePrintedNumber('tileOverlapMm', (event.currentTarget as HTMLInputElement).value)}
                                    onBlur={() => this.restorePrintedNumber('tileOverlapMm')}
                                />
                            </label>
                            <label class="printed-output-field">
                                <span>Tile expansion order</span>
                                <select
                                    value={printedOutputOptions.tilingOrder}
                                    aria-label="Tiling expansion order"
                                    onChange={event => this.updateTilingOrder((event.currentTarget as HTMLSelectElement).value as TilingOrder)}
                                >
                                    <option value="width-first">Expand width first</option>
                                    <option value="height-first">Expand height first</option>
                                </select>
                            </label>
                        </fieldset>
                        <fieldset class="printed-output-group">
                            <legend>Packing</legend>
                            <label class="printed-output-field">
                                <span>Layout algorithm</span>
                                <select
                                    value={printedOutputOptions.layoutAlgorithm}
                                    aria-label="Pattern piece layout algorithm"
                                    onChange={event => this.updateLayoutAlgorithm((event.currentTarget as HTMLSelectElement).value as PatternPrintLayoutAlgorithm)}
                                >
                                    <option value="maxrects">MaxRects</option>
                                    <option value="multi-start-maxrects">Multi-start MaxRects</option>
                                    <option value="skyline">Skyline</option>
                                </select>
                            </label>
                            <label class="printed-output-field">
                                <span>Space between shapes (mm)</span>
                                <input
                                    type="number"
                                    min="0"
                                    step="0.5"
                                    value={printedOutputOptions.packingGapMm}
                                    aria-label="Space between packed shapes in millimeters"
                                    onInput={event => this.updatePrintedNumber('packingGapMm', (event.currentTarget as HTMLInputElement).value)}
                                    onBlur={() => this.restorePrintedNumber('packingGapMm')}
                                />
                            </label>
                            <label class="printed-output-toggle">
                                <input
                                    type="checkbox"
                                    checked={printedOutputOptions.printPieceCopies}
                                    aria-label="Print each piece's requested copies"
                                    onChange={event => this.updatePrintPieceCopies((event.currentTarget as HTMLInputElement).checked)}
                                />
                                <span>Print requested piece copies</span>
                            </label>
                            <p class="printed-output-note">When off, each piece prints once regardless of its quantity.</p>
                            <label class="printed-output-toggle">
                                <input
                                    type="checkbox"
                                    checked={printedOutputOptions.printPieceNames}
                                    aria-label="Print piece names"
                                    onChange={event => this.updatePrintPieceNames((event.currentTarget as HTMLInputElement).checked)}
                                />
                                <span>Print piece names</span>
                            </label>
                            <p class="printed-output-note">Piece names are centered inside each printed piece.</p>
                            <label class="printed-output-toggle">
                                <input
                                    type="checkbox"
                                    checked={printedOutputOptions.allowLargePatternPieceGaps}
                                    aria-label="Allow large gaps between pattern piece elements"
                                    onChange={event => this.updateLargePatternPieceGaps((event.currentTarget as HTMLInputElement).checked)}
                                />
                                <span>Allow large gaps between piece elements</span>
                            </label>
                            <p class="printed-output-note">Gaps at arc junctions are joined with straight cut lines.</p>
                        </fieldset>
                    </div>
                    </section>
                </details>
                <details id="setup-design-styles" class="design-setup-disclosure" open>
                    <summary><h2 id="design-style-list-title">Design styles</h2></summary>
                    <section class="design-style-list" aria-labelledby="design-style-list-title">
                    <div class="design-style-list-header">
                        <button type="button" class="add-parameter-button" onClick={this.addRow}>
                            Add design style
                        </button>
                    </div>
                    <div class="parameter-table-scroll">
                        {rows.length ? (
                            <table class="parameter-table design-style-table">
                            <thead>
                                <tr>
                                    <th scope="col">Style name</th>
                                    <th scope="col">Line color</th>
                                    <th scope="col">Line width</th>
                                    <th scope="col">Dash pattern</th>
                                    <th scope="col">Actions</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map(row => (
                                    <tr key={row.key} class={row.error ? 'parameter-row has-error' : 'parameter-row'}>
                                        <td>
                                            <input
                                                type="text"
                                                value={row.name}
                                                aria-label="Design style name"
                                                aria-invalid={!!row.error}
                                                onInput={event => this.updateRow(row.key, 'name', (event.currentTarget as HTMLInputElement).value)}
                                            />
                                            {row.error && <div class="parameter-row-error">{row.error}</div>}
                                        </td>
                                        <td>
                                            <ColorSwatchPicker
                                                label={`${row.name} line color`}
                                                value={row.lineColor}
                                                onChange={color => this.updateRow(row.key, 'lineColor', color)}
                                            />
                                        </td>
                                        <td>
                                            <input
                                                type="number"
                                                min="0.1"
                                                step="any"
                                                value={row.lineWidth}
                                                aria-label={`${row.name} line width`}
                                                onInput={event => this.updateRow(row.key, 'lineWidth', (event.currentTarget as HTMLInputElement).value)}
                                            />
                                        </td>
                                        <td>
                                            <input
                                                type="text"
                                                value={row.dashStyle}
                                                placeholder="Solid"
                                                aria-label={`${row.name} dash pattern`}
                                                onInput={event => this.updateRow(row.key, 'dashStyle', (event.currentTarget as HTMLInputElement).value)}
                                            />
                                        </td>
                                        <td>
                                            <div class="parameter-row-actions">
                                                {this.isDirty(row) && (
                                                    <button type="button" class="parameter-save-button" onClick={() => this.saveRow(row)}>
                                                        Save
                                                    </button>
                                                )}
                                                <button type="button" class="parameter-delete-button" onClick={() => this.deleteRow(row)}>
                                                    Delete
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                            </table>
                        ) : (
                            <div class="parameter-list-empty">
                                <p>No design styles yet. Add one to reuse line appearance across elements.</p>
                            </div>
                        )}
                    </div>
                    </section>
                </details>
                <details id="setup-layers" class="design-setup-disclosure" open>
                    <summary><h2 id="design-layer-list-title">Layers</h2></summary>
                    <section class="design-style-list" aria-labelledby="design-layer-list-title">
                    <div class="design-style-list-header">
                        <button type="button" class="add-parameter-button" onClick={this.addLayerRow}>
                            Add layer
                        </button>
                    </div>
                    <div class="parameter-table-scroll">
                        {layerRows.length ? (
                            <table class="parameter-table design-style-table">
                                <thead>
                                    <tr>
                                        <th scope="col">Layer name</th>
                                        <th scope="col">Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {layerRows.map(row => (
                                        <tr key={row.key} class={row.error ? 'parameter-row has-error' : 'parameter-row'}>
                                            <td>
                                                <input
                                                    type="text"
                                                    value={row.name}
                                                    aria-label="Design layer name"
                                                    aria-invalid={!!row.error}
                                                    onInput={event => this.updateLayerRow(
                                                        row.key,
                                                        (event.currentTarget as HTMLInputElement).value
                                                    )}
                                                />
                                                {row.error && <div class="parameter-row-error">{row.error}</div>}
                                            </td>
                                            <td>
                                                <div class="parameter-row-actions">
                                                    {this.isLayerDirty(row) && (
                                                        <button
                                                            type="button"
                                                            class="parameter-save-button"
                                                            onClick={() => this.saveLayerRow(row)}
                                                        >
                                                            Save
                                                        </button>
                                                    )}
                                                    <button
                                                        type="button"
                                                        class="parameter-delete-button"
                                                        onClick={() => this.deleteLayerRow(row)}
                                                    >
                                                        Delete
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        ) : (
                            <div class="parameter-list-empty">
                                <p>No layers yet. Add layers to group design elements for visibility control.</p>
                            </div>
                        )}
                    </div>
                    </section>
                </details>
                <details id="setup-performance" class="design-setup-disclosure" open>
                    <summary><h2 id="performance-settings-title">Performance</h2></summary>
                    <section class="performance-settings" aria-labelledby="performance-settings-title">
                        <label class="autosave-device-toggle">
                            <input
                                type="checkbox"
                                checked={this.state.lengthExpressionOutputsEnabled}
                                aria-label="Enable path and arc length values in expressions"
                                onChange={event => this.updateLengthExpressionOutputsEnabled((event.currentTarget as HTMLInputElement).checked)}
                            />
                            <span>Enable path and arc length values in expressions</span>
                        </label>
                        <p class="printed-output-note">Turn this off if length calculations slow down a large design. Expressions using length values will be invalid when next evaluated.</p>
                    </section>
                </details>
                    </div>
                </div>
            </main>
        );
    }
}
