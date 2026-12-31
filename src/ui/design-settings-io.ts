import { MIN_AUTO_SAVE_INTERVAL_MINUTES } from '../model/design-file';
import type {
    FontFaceType,
    PatternPrintLayoutAlgorithm,
    PrintedPageSize,
    TilingOrder
} from '../model/model';
import { uiThemes, type UiTheme } from './theme';

export interface DesignSettingsData {
    uiTheme: UiTheme;
    agentApiEnabled: boolean;
    deviceAutosaveEnabled: boolean;
    elementLabelFontFormat: { type: FontFaceType; sizeMm: number; color: string };
    textElementFontFormat: { type: FontFaceType; sizeMm: number; color: string };
    referencePointMarkerSizeRatio: number;
    referencePointMarkerStrokeWidth: number;
    referencePointLeaderLineWidth: number;
    autoSaveIntervalMinutes: number;
    lengthExpressionOutputsEnabled: boolean;
    printedOutputOptions: {
        pageSize: PrintedPageSize;
        customPageWidthMm: number;
        customPageHeightMm: number;
        margins: { top: number; bottom: number; left: number; right: number };
        tileOverlapMm: number;
        tilingOrder: TilingOrder;
        layoutAlgorithm: PatternPrintLayoutAlgorithm;
        packingGapMm: number;
        printPieceCopies: boolean;
        printPieceNames: boolean;
        allowLargePatternPieceGaps: boolean;
    };
    styles: { styleName: string; lineColor: string; lineWidth: number; dashStyle: string }[];
    layers: { layerName: string; visible: boolean }[];
}

interface DesignSettingsFile {
    format: 'arkenlyne-settings';
    version: 1;
    settings: DesignSettingsData;
}

const fontTypes: FontFaceType[] = ['sans-serif', 'serif', 'monospace', 'cursive', 'fantasy'];
const pageSizes: PrintedPageSize[] = ['A4', 'A3', 'custom'];
const tilingOrders: TilingOrder[] = ['width-first', 'height-first'];
const layoutAlgorithms: PatternPrintLayoutAlgorithm[] = ['maxrects', 'multi-start-maxrects', 'skyline'];

function isRecord(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}

function requiredRecord(value: unknown, name: string): Record<string, unknown> {
    if (!isRecord(value)) throw new Error(`${name} must be an object.`);
    return value;
}

function requiredString(value: unknown, name: string): string {
    if (typeof value !== 'string') throw new Error(`${name} must be a string.`);
    return value;
}

function requiredBoolean(value: unknown, name: string): boolean {
    if (typeof value !== 'boolean') throw new Error(`${name} must be a boolean.`);
    return value;
}

function requiredNumber(value: unknown, name: string, minimum: number, exclusive = false): number {
    if (typeof value !== 'number' || !Number.isFinite(value) ||
        (exclusive ? value <= minimum : value < minimum)) {
        throw new Error(`${name} must be a finite number ${exclusive ? 'greater than' : 'at least'} ${minimum}.`);
    }
    return value;
}

function requiredChoice<T extends string>(value: unknown, name: string, choices: readonly T[]): T {
    if (typeof value !== 'string' || !choices.includes(value as T)) {
        throw new Error(`${name} has an unsupported value.`);
    }
    return value as T;
}

function parseFontFormat(value: unknown, name: string): DesignSettingsData['elementLabelFontFormat'] {
    const format = requiredRecord(value, name);
    return {
        type: requiredChoice(format.type, `${name}.type`, fontTypes),
        sizeMm: requiredNumber(format.sizeMm, `${name}.sizeMm`, 0, true),
        color: requiredString(format.color, `${name}.color`)
    };
}

export function serializeDesignSettings(settings: DesignSettingsData): string {
    const file: DesignSettingsFile = {
        format: 'arkenlyne-settings',
        version: 1,
        settings
    };
    return JSON.stringify(file, null, 2);
}

export function parseDesignSettings(json: string): DesignSettingsData {
    const file: unknown = JSON.parse(json);
    if (!isRecord(file)) {
        throw new Error('The file must contain an Arkenlyne settings object.');
    }
    if (file.format !== 'arkenlyne-settings' || file.version !== 1) {
        throw new Error('This is not a supported Arkenlyne settings file.');
    }

    const settings = requiredRecord(file.settings, 'The settings property');
    const printed = requiredRecord(settings.printedOutputOptions, 'printedOutputOptions');
    const margins = requiredRecord(printed.margins, 'printedOutputOptions.margins');
    const autoSaveIntervalMinutes = requiredNumber(settings.autoSaveIntervalMinutes, 'autoSaveIntervalMinutes', 0);
    if (autoSaveIntervalMinutes > 0 && autoSaveIntervalMinutes < MIN_AUTO_SAVE_INTERVAL_MINUTES) {
        throw new Error(`autoSaveIntervalMinutes must be 0 or at least ${MIN_AUTO_SAVE_INTERVAL_MINUTES}.`);
    }
    if (!Array.isArray(settings.styles)) throw new Error('styles must be an array.');
    if (!Array.isArray(settings.layers)) throw new Error('layers must be an array.');

    const styles = settings.styles.map((value, index) => {
        const style = requiredRecord(value, `Style ${index + 1}`);
        const styleName = requiredString(style.styleName, `Style ${index + 1}.styleName`).trim();
        if (!styleName) throw new Error(`Style ${index + 1}.styleName cannot be empty.`);
        return {
            styleName,
            lineColor: requiredString(style.lineColor, `Style ${index + 1}.lineColor`),
            lineWidth: requiredNumber(style.lineWidth, `Style ${index + 1}.lineWidth`, 0, true),
            dashStyle: requiredString(style.dashStyle, `Style ${index + 1}.dashStyle`)
        };
    });
    if (new Set(styles.map(style => style.styleName)).size !== styles.length) {
        throw new Error('Style names must be unique.');
    }

    const layers = settings.layers.map((value, index) => {
        const layer = requiredRecord(value, `Layer ${index + 1}`);
        const layerName = requiredString(layer.layerName, `Layer ${index + 1}.layerName`).trim();
        if (!layerName) throw new Error(`Layer ${index + 1}.layerName cannot be empty.`);
        return {
            layerName,
            visible: requiredBoolean(layer.visible, `Layer ${index + 1}.visible`)
        };
    });
    if (new Set(layers.map(layer => layer.layerName)).size !== layers.length) {
        throw new Error('Layer names must be unique.');
    }

    return {
        uiTheme: requiredChoice(settings.uiTheme, 'uiTheme', uiThemes),
        agentApiEnabled: requiredBoolean(settings.agentApiEnabled, 'agentApiEnabled'),
        deviceAutosaveEnabled: requiredBoolean(settings.deviceAutosaveEnabled, 'deviceAutosaveEnabled'),
        elementLabelFontFormat: parseFontFormat(settings.elementLabelFontFormat, 'elementLabelFontFormat'),
        textElementFontFormat: parseFontFormat(settings.textElementFontFormat, 'textElementFontFormat'),
        referencePointMarkerSizeRatio: requiredNumber(settings.referencePointMarkerSizeRatio, 'referencePointMarkerSizeRatio', 0, true),
        referencePointMarkerStrokeWidth: requiredNumber(settings.referencePointMarkerStrokeWidth, 'referencePointMarkerStrokeWidth', 0, true),
        referencePointLeaderLineWidth: requiredNumber(settings.referencePointLeaderLineWidth, 'referencePointLeaderLineWidth', 0, true),
        autoSaveIntervalMinutes,
        lengthExpressionOutputsEnabled: settings.lengthExpressionOutputsEnabled === undefined
            ? true
            : requiredBoolean(settings.lengthExpressionOutputsEnabled, 'lengthExpressionOutputsEnabled'),
        printedOutputOptions: {
            pageSize: requiredChoice(printed.pageSize, 'printedOutputOptions.pageSize', pageSizes),
            customPageWidthMm: requiredNumber(printed.customPageWidthMm, 'printedOutputOptions.customPageWidthMm', 0, true),
            customPageHeightMm: requiredNumber(printed.customPageHeightMm, 'printedOutputOptions.customPageHeightMm', 0, true),
            margins: {
                top: requiredNumber(margins.top, 'printedOutputOptions.margins.top', 0),
                bottom: requiredNumber(margins.bottom, 'printedOutputOptions.margins.bottom', 0),
                left: requiredNumber(margins.left, 'printedOutputOptions.margins.left', 0),
                right: requiredNumber(margins.right, 'printedOutputOptions.margins.right', 0)
            },
            tileOverlapMm: requiredNumber(printed.tileOverlapMm, 'printedOutputOptions.tileOverlapMm', 0),
            tilingOrder: requiredChoice(printed.tilingOrder, 'printedOutputOptions.tilingOrder', tilingOrders),
            layoutAlgorithm: requiredChoice(printed.layoutAlgorithm, 'printedOutputOptions.layoutAlgorithm', layoutAlgorithms),
            packingGapMm: requiredNumber(printed.packingGapMm, 'printedOutputOptions.packingGapMm', 0),
            printPieceCopies: requiredBoolean(printed.printPieceCopies, 'printedOutputOptions.printPieceCopies'),
            printPieceNames: printed.printPieceNames === undefined
                ? true
                : requiredBoolean(printed.printPieceNames, 'printedOutputOptions.printPieceNames'),
            allowLargePatternPieceGaps: requiredBoolean(printed.allowLargePatternPieceGaps, 'printedOutputOptions.allowLargePatternPieceGaps')
        },
        styles,
        layers
    };
}
