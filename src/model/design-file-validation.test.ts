import { describe, expect, it } from 'vitest';
import { assertValidDesignFileData, validateDesignFileData } from './design-file-validation';
import { DesignBoard, DesignFile, DesignServicesContainer } from './model';

const validFile = () => ({
    formatVersion: 1,
    designName: 'Test',
    designBoards: [{ boardName: 'Main', idPrefix: 'A' }],
    designElements: [
        {
            type: 'drawn-design-element',
            id: 'A-1',
            boardId: 'A',
            drawingToolId: 'TPA',
            inputParameters: [],
            outputShape: { type: 'ReferencePoint' }
        },
        {
            type: 'pattern-piece-element',
            id: 'A-piece',
            boardId: 'A',
            boundarySegments: [{ elementId: 'A-1', kind: 'point', direction: 'forward' }],
            features: [{ id: 'f', pathItems: [{ elementId: 'A-1', kind: 'point' }] }]
        }
    ]
});

const validVersionTwoFile = () => ({
    ...validFile(),
    formatVersion: 2,
    designBoards: [{ id: 'board-stable-id', boardName: 'Main', idPrefix: 'A' }],
    designElements: validFile().designElements.map(element => ({
        ...element,
        boardId: 'board-stable-id'
    }))
});

const pathsOf = (data: unknown) => validateDesignFileData(data).map(issue => issue.path);

describe('validateDesignFileData', () => {
    it('accepts a well-formed file', () => {
        expect(validateDesignFileData(validFile())).toEqual([]);
    });

    it('accepts legacy pieces without seam allowance fields and validates optional settings', () => {
        const data = validFile();
        const piece = data.designElements[1] as any;
        piece.seamAllowanceEnabled = true;
        piece.seamAllowanceMm = 8;
        piece.seamAllowanceCornerRadiusMm = 2;
        piece.seamAllowanceStyleName = 'Black';
        piece.allowCompactionSlicing = true;
        piece.boundaryStyleName = 'Outline';
        expect(validateDesignFileData(data)).toEqual([]);

        piece.seamAllowanceMm = -1;
        piece.seamAllowanceCornerRadiusMm = Infinity;
        piece.seamAllowanceEnabled = 'true';
        piece.allowCompactionSlicing = 'true';
        piece.boundaryStyleName = 123;
        expect(pathsOf(data)).toEqual([
            'designElements[1].boundaryStyleName',
            'designElements[1].seamAllowanceEnabled',
            'designElements[1].allowCompactionSlicing',
            'designElements[1].seamAllowanceMm',
            'designElements[1].seamAllowanceCornerRadiusMm'
        ]);
    });

    it('accepts files without formatVersion (legacy format)', () => {
        const { formatVersion, ...legacy } = validFile();
        expect(validateDesignFileData(legacy)).toEqual([]);
    });

    it('requires version 2 board references to use unique persistent board IDs', () => {
        const data = validVersionTwoFile();
        expect(validateDesignFileData(data)).toEqual([]);

        data.designBoards[0].id = '';
        expect(pathsOf(data)).toContain('designBoards[0].id');
        data.designBoards[0].id = 'board-stable-id';
        data.designElements[0].boardId = 'A';
        expect(pathsOf(data)).toContain('designElements[0].boardId');
        data.designElements[0].boardId = 'board-stable-id';
        data.designBoards.push({ id: 'board-stable-id', boardName: 'Other', idPrefix: 'B' });
        expect(pathsOf(data)).toContain('designBoards.id[1]');
    });

    it('accepts a file that references an unknown drawing tool, keeping the missing-tool workaround', () => {
        const data = validFile();
        data.designElements[0].drawingToolId = 'NOT-A-TOOL';
        expect(validateDesignFileData(data)).toEqual([]);
    });

    it('rejects non-object input', () => {
        expect(pathsOf(null)).toEqual(['$']);
        expect(pathsOf([])).toEqual(['$']);
        expect(pathsOf('text')).toEqual(['$']);
    });

    it('rejects a missing or unsupported formatVersion', () => {
        expect(pathsOf({ ...validFile(), formatVersion: 'one' })).toEqual(['formatVersion']);
        expect(pathsOf({ ...validFile(), formatVersion: 99 })).toEqual(['formatVersion']);
    });

    it('requires designElements and designBoards to be lists', () => {
        const { designElements, ...noElements } = validFile();
        expect(pathsOf(noElements)).toEqual(['designElements']);
        expect(pathsOf({ ...validFile(), designBoards: 'A' })).toEqual(['designBoards']);
    });

    it('rejects unknown element types and missing ids', () => {
        const data = validFile();
        data.designElements[0].type = 'mystery';
        data.designElements[1].id = '';
        expect(pathsOf(data)).toEqual(['designElements[0].type', 'designElements[1].id']);
    });

    it('rejects duplicate element ids', () => {
        const data = validFile();
        data.designElements[1].id = 'A-1';
        expect(validateDesignFileData(data).map(issue => issue.message).join(' ')).toMatch(/Duplicate id "A-1"/);
    });

    it('rejects a board reference that the file does not define', () => {
        const data = validFile();
        data.designElements[0].boardId = 'Z';
        expect(pathsOf(data)).toEqual(['designElements[0].boardId']);
    });

    it('rejects a drawn element without a drawing tool id', () => {
        const data = validFile();
        delete (data.designElements[0] as any).drawingToolId;
        expect(pathsOf(data)).toEqual(['designElements[0].drawingToolId']);
    });

    it('rejects pattern-piece path items that point at missing elements', () => {
        const data = validFile();
        (data.designElements[1] as any).boundarySegments[0].elementId = 'missing';
        (data.designElements[1] as any).features[0].pathItems[0].elementId = 'also-missing';
        expect(pathsOf(data)).toEqual([
            'designElements[1].boundarySegments[0].elementId',
            'designElements[1].features[0].pathItems[0].elementId'
        ]);
    });

    it('rejects transform sources that are missing from the file', () => {
        const data = validFile();
        (data.designElements as any[]).push({
            type: 'transform-operation-element',
            id: 'A-2',
            operationToolId: 'TTRANSLATE',
            sourceElementIds: ['missing'],
            referenceElementIds: []
        });
        expect(pathsOf(data)).toEqual(['designElements[2].sourceElementIds[0]']);
    });

    it('rejects a parameter element without a value expression', () => {
        const data = validFile();
        (data.designElements as any[]).push({ type: 'design-parameter-element', id: 'P-1' });
        expect(pathsOf(data)).toEqual(['designElements[2].valueExpression']);
    });
});

describe('assertValidDesignFileData', () => {
    it('does nothing for a valid file', () => {
        expect(() => assertValidDesignFileData(validFile())).not.toThrow();
    });

    it('throws a message that names the problem path', () => {
        const data = validFile();
        data.designElements[0].type = 'mystery';
        expect(() => assertValidDesignFileData(data)).toThrow(/Invalid design file\. designElements\[0\]\.type/);
    });

    it('limits the number of reported issues', () => {
        const data = validFile();
        data.designElements = Array.from({ length: 8 }, (_, index) => ({ type: 'mystery', id: `bad-${index}` })) as any;
        expect(() => assertValidDesignFileData(data)).toThrow(/\(and 3 more\)/);
    });
});

describe('DesignFile validation on load', () => {
    it('validates a file produced by the app\'s own save format', () => {
        const designServices = new DesignServicesContainer();
        const designBoard = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const designFile = new DesignFile({ designName: 'Saved', designServices, designBoards: [designBoard] });
        designFile.addPatternPieceElement('Piece', designBoard);

        const saved = designFile.toJSONDataForSave();
        expect((saved.designElements[0] as any).boardId).toBe(designBoard.id);
        expect(validateDesignFileData(saved)).toEqual([]);
    });

    it('migrates version 1 board-prefix references to persistent board IDs on save', () => {
        const legacyFile = DesignFile.fromJSONForLoad(validFile(), new DesignServicesContainer());
        const board = legacyFile.designBoards[0];
        const drawnElement = legacyFile.designElements[0];
        const pieceElement = legacyFile.designElements[1];

        expect(board.id).not.toBe(board.idPrefix);
        expect(drawnElement.designBoard).toBe(board);
        expect(pieceElement.designBoard).toBe(board);

        const migratedFile = JSON.parse(legacyFile.toJSONForSave());
        expect(migratedFile.formatVersion).toBe(2);
        expect(migratedFile.designBoards[0].id).toBe(board.id);
        expect(migratedFile.designElements[0].boardId).toBe(board.id);
        expect(migratedFile.designElements[1].boardId).toBe(board.id);
    });

    it('rejects an invalid file before building any design state', () => {
        const designServices = new DesignServicesContainer();
        expect(() => DesignFile.fromJSONForLoad({ ...validFile(), designElements: 'nope' }, designServices))
            .toThrow(/Invalid design file\. designElements: Must be a list\./);
    });

    it('reports non-JSON text as an invalid design file', () => {
        expect(() => DesignFile.fromJSONForLoad('not json', new DesignServicesContainer()))
            .toThrow('Invalid design file. The file is not valid JSON.');
    });
});
