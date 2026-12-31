import { describe, expect, it } from 'vitest';
import { parseDesignSettings, serializeDesignSettings, type DesignSettingsData } from './design-settings-io';

const settings: DesignSettingsData = {
    uiTheme: 'solarized-dark',
    agentApiEnabled: true,
    deviceAutosaveEnabled: false,
    elementLabelFontFormat: { type: 'serif', sizeMm: 3.5, color: '#123456' },
    textElementFontFormat: { type: 'monospace', sizeMm: 5, color: '#654321' },
    referencePointMarkerSizeRatio: 1.8,
    referencePointMarkerStrokeWidth: 0.8,
    referencePointLeaderLineWidth: 0.5,
    autoSaveIntervalMinutes: 15,
    lengthExpressionOutputsEnabled: true,
    printedOutputOptions: {
        pageSize: 'custom',
        customPageWidthMm: 250,
        customPageHeightMm: 350,
        margins: { top: 5, bottom: 6, left: 7, right: 8 },
        tileOverlapMm: 12,
        tilingOrder: 'height-first',
        layoutAlgorithm: 'skyline',
        packingGapMm: 4,
        printPieceCopies: false,
        printPieceNames: false,
        allowLargePatternPieceGaps: false
    },
    styles: [{ styleName: 'Cut line', lineColor: '#123456', lineWidth: 0.7, dashStyle: '4 2' }],
    layers: [{ layerName: 'Draft', visible: false }]
};

describe('design settings import/export', () => {
    it('round-trips setup values without including a design name', () => {
        const json = serializeDesignSettings(settings);

        expect(parseDesignSettings(json)).toEqual(settings);
        expect(JSON.parse(json)).not.toHaveProperty('settings.designName');
    });

    it('defaults the length-expression setting to enabled for older settings files', () => {
        const legacyFile = JSON.parse(serializeDesignSettings(settings));
        delete legacyFile.settings.lengthExpressionOutputsEnabled;
        delete legacyFile.settings.printedOutputOptions.printPieceNames;

        expect(parseDesignSettings(JSON.stringify(legacyFile)).lengthExpressionOutputsEnabled).toBe(true);
        expect(parseDesignSettings(JSON.stringify(legacyFile)).printedOutputOptions.printPieceNames).toBe(true);
    });

    it('rejects unsupported files and invalid settings', () => {
        expect(() => parseDesignSettings('{}')).toThrow('not a supported Arkenlyne settings file');

        const invalid = {
            format: 'arkenlyne-settings',
            version: 1,
            settings: {
                ...settings,
                styles: [
                    ...settings.styles,
                    { ...settings.styles[0] }
                ]
            }
        };
        expect(() => parseDesignSettings(JSON.stringify(invalid))).toThrow('Style names must be unique');
    });

    it('rejects invalid numeric settings before they can be applied', () => {
        const invalid = {
            format: 'arkenlyne-settings',
            version: 1,
            settings: {
                ...settings,
                referencePointMarkerSizeRatio: -1
            }
        };
        expect(() => parseDesignSettings(JSON.stringify(invalid))).toThrow('referencePointMarkerSizeRatio');
    });
});
