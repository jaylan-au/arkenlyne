import { afterEach, describe, expect, it, vi } from 'vitest';
import { DesignParametersPage } from './design-parameters-page';
import { serializeDesignParameters } from './design-parameters-io';
import { PatternEngine } from '../model/engine';
import { DesignFile, DesignServicesContainer } from '../model/model';

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('parameter import', () => {
    it('merges matching rows, retains their saved identity, and appends new names', async () => {
        const getNextDesignParameterId = vi.fn()
            .mockReturnValueOnce('3')
            .mockReturnValueOnce('4');
        const parameter = (id: string, name: string, expression: string) => ({
            id, name, description: `Original ${name}`,
            getExpressionString: () => expression,
            getValue: () => Number(expression)
        });
        const page = new DesignParametersPage({
            patternEngine: {
                currentDesignFile: { getDesignParameters: () => [
                    parameter('1', 'waist', '90'),
                    parameter('2', 'ease', '5')
                ] },
                getNextDesignParameterId
            } as never
        });
        page.setState = ((update: any) => {
            page.state = { ...page.state, ...(typeof update === 'function' ? update(page.state, page.props) : update) };
        }) as typeof page.setState;
        const importParameters = (page as any).importParameters;
        const importFile = (parameters: { name: string; description: string; expression: string }[]) =>
            ({ text: async () => serializeDesignParameters(parameters) }) as File;

        page.state.rows[0].name = 'unsavedRename';
        page.state.rows[0].error = 'Old error';
        await importParameters(importFile([
            { name: 'waist', description: 'Imported', expression: '100' },
            { name: 'length', description: '', expression: '120' },
            { name: 'length', description: 'Latest', expression: '125' },
            { name: 'Waist', description: '', expression: '80' }
        ]));

        expect(page.state.rows).toMatchObject([
            { id: '1', name: 'waist', description: 'Imported', expression: '100', savedName: 'waist', savedExpression: '90', isNew: false, error: undefined },
            { id: '2', name: 'ease', description: 'Original ease', expression: '5', isNew: false },
            { id: '3', name: 'length', description: 'Latest', expression: '125', isNew: true },
            { id: '4', name: 'Waist', expression: '80', isNew: true }
        ]);
        expect(getNextDesignParameterId).toHaveBeenCalledTimes(2);

        await importParameters(importFile([{ name: 'length', description: 'Again', expression: '130' }]));
        expect(page.state.rows).toHaveLength(4);
        expect(page.state.rows[2]).toMatchObject({ id: '3', description: 'Again', expression: '130' });
        expect(getNextDesignParameterId).toHaveBeenCalledTimes(2);
    });

    it('leaves existing rows unchanged when the file is invalid', async () => {
        const page = new DesignParametersPage({
            patternEngine: {
                currentDesignFile: { getDesignParameters: () => [] },
                getNextDesignParameterId: vi.fn()
            } as never
        });
        page.setState = ((update: any) => {
            page.state = { ...page.state, ...(typeof update === 'function' ? update(page.state, page.props) : update) };
        }) as typeof page.setState;

        await (page as any).importParameters({ text: async () => '{}' });

        expect(page.state.rows).toEqual([]);
        expect(page.state.importMessage).toMatchObject({ isError: true, text: expect.stringContaining('not a supported') });
    });
});

describe('parameter description tags', () => {
    it('shows unique case-insensitive tags from saved descriptions after saving', () => {
        const savedParameter = {
            id: '1',
            name: 'width',
            description: 'Source value #input',
            expression: '100',
            getExpressionString() { return this.expression; },
            getValue() { return Number(this.expression); }
        };
        const page = new DesignParametersPage({
            patternEngine: {
                currentDesignFile: { getDesignParameters: () => [savedParameter] },
                getNextDesignParameterId: vi.fn(),
                saveDesignParameterElement: vi.fn((_id, name, description, expression) => {
                    Object.assign(savedParameter, { name, description, expression });
                })
            } as never
        });
        page.setState = ((update: any) => {
            page.state = { ...page.state, ...(typeof update === 'function' ? update(page.state, page.props) : update) };
        }) as typeof page.setState;

        (page as any).updateRow('1', 'description', 'Source value #INPUT and #derived');
        expect((page as any).getQuickSearchTags()).toEqual([{ key: 'input', label: 'input' }]);

        (page as any).saveRow(page.state.rows[0]);
        expect((page as any).getQuickSearchTags()).toEqual([
            { key: 'input', label: 'input' },
            { key: 'derived', label: 'derived' }
        ]);
    });
});

describe('parameter ordering', () => {
    it('highlights a row after a successful move', () => {
        const page = new DesignParametersPage({
            patternEngine: {
                currentDesignFile: { getDesignParameters: () => [] },
                getNextDesignParameterId: vi.fn(),
                moveDesignParameterElement: vi.fn(() => true)
            } as never
        });
        page.setState = ((update: any) => {
            page.state = { ...page.state, ...(typeof update === 'function' ? update(page.state, page.props) : update) };
        }) as typeof page.setState;

        (page as any).moveRow({ id: '1' }, 'up');

        expect(page.state.movedRowId).toBe('1');
        expect(page.state.moveHighlightSequence).toBe(1);
    });

    it('uses the jump highlight after moving to the furthest allowed position', () => {
        const moveDesignParameterElementToLimit = vi.fn(() => true);
        const page = new DesignParametersPage({
            patternEngine: {
                currentDesignFile: { getDesignParameters: () => [] },
                getNextDesignParameterId: vi.fn(),
                moveDesignParameterElementToLimit
            } as never
        });
        page.setState = ((update: any) => {
            page.state = { ...page.state, ...(typeof update === 'function' ? update(page.state, page.props) : update) };
        }) as typeof page.setState;

        (page as any).moveRow({ id: '1' }, 'down', true);

        expect(moveDesignParameterElementToLimit).toHaveBeenCalledWith('1', 'down');
        expect(page.state.movedRowId).toBe('1');
        expect(page.state.moveWasJump).toBe(true);
    });
});

describe('parameter editing shortcuts', () => {
    it('focuses the new parameter name after adding a row', () => {
        const page = new DesignParametersPage({
            patternEngine: {
                currentDesignFile: { getDesignParameters: () => [] },
                getNextDesignParameterId: vi.fn(() => '3')
            } as never
        });
        const focus = vi.fn();
        (page as any).parameterNameInputs.set('3', { focus });
        page.setState = ((update: any, callback?: () => void) => {
            page.state = { ...page.state, ...(typeof update === 'function' ? update(page.state, page.props) : update) };
            callback?.();
        }) as typeof page.setState;

        (page as any).addRow();

        expect(focus).toHaveBeenCalledOnce();
        expect(page.state.rows).toMatchObject([{ id: '3', name: 'parameter3', isNew: true }]);
        expect(page.state.searchQuery).toBe('');
        expect(page.state.activeTag).toBeUndefined();
    });

    it('attempts to save every dirty row and skips unchanged rows', () => {
        const saveDesignParameterElement = vi.fn();
        const page = new DesignParametersPage({
            patternEngine: {
                currentDesignFile: { getDesignParameters: () => [] },
                getNextDesignParameterId: vi.fn(),
                saveDesignParameterElement
            } as never
        });
        page.setState = ((update: any) => {
            page.state = { ...page.state, ...(typeof update === 'function' ? update(page.state, page.props) : update) };
        }) as typeof page.setState;
        page.state.rows = [
            { id: '1', name: 'unchanged', description: '', expression: '1', savedName: 'unchanged', savedDescription: '', savedExpression: '1', isNew: false },
            { id: '2', name: 'edited', description: '', expression: '2', savedName: 'edited', savedDescription: '', savedExpression: '1', isNew: false },
            { id: '3', name: 'newParameter', description: '', expression: '3', savedName: '', savedDescription: '', savedExpression: '', isNew: true }
        ];

        (page as any).saveAllUnsavedRows();

        expect(saveDesignParameterElement.mock.calls.map(([id]) => id)).toEqual(['2', '3']);
    });

    it('runs save all from the Control/Command+Shift+Enter shortcut while editing a row', () => {
        class EditableTarget {
            matches() { return true; }
            closest() { return { dataset: { parameterId: '1' } }; }
        }
        vi.stubGlobal('HTMLElement', EditableTarget);
        const page = new DesignParametersPage({
            patternEngine: {
                currentDesignFile: { getDesignParameters: () => [] },
                getNextDesignParameterId: vi.fn()
            } as never
        });
        page.state.rows = [
            { id: '1', name: 'draft', description: '', expression: '1', savedName: '', savedDescription: '', savedExpression: '', isNew: true }
        ];
        const saveAllUnsavedRows = vi.fn();
        (page as any).saveAllUnsavedRows = saveAllUnsavedRows;
        const event = {
            ctrlKey: true,
            metaKey: false,
            altKey: false,
            shiftKey: true,
            key: 'Enter',
            target: new EditableTarget(),
            preventDefault: vi.fn()
        };

        (page as any).handleKeyDown(event);

        expect(saveAllUnsavedRows).toHaveBeenCalledOnce();
        expect(event.preventDefault).toHaveBeenCalledOnce();
    });

    it('saves dirty drafts once in list order and leaves failed rows for the user to fix', () => {
        const designServices = new DesignServicesContainer();
        const designFile = new DesignFile({ designServices }, false);
        const patternEngine = Object.create(PatternEngine.prototype) as PatternEngine;
        patternEngine.designServices = designServices;
        patternEngine.currentDesignFile = designFile;
        patternEngine.applyDataChange = vi.fn();
        const page = new DesignParametersPage({ patternEngine });
        page.setState = ((update: any) => {
            page.state = { ...page.state, ...(typeof update === 'function' ? update(page.state, page.props) : update) };
        }) as typeof page.setState;
        page.state.rows = [
            { id: '2', name: 'derived', description: '', expression: 'params.base * 2', savedName: '', savedDescription: '', savedExpression: '', isNew: true },
            { id: '1', name: 'base', description: '', expression: '20', savedName: '', savedDescription: '', savedExpression: '', isNew: true }
        ];

        (page as any).saveAllUnsavedRows();

        expect(designFile.getDesignParameters().map(parameter => parameter.name)).toEqual(['base']);
        expect(page.state.rows.find(row => row.id === '2')?.error).toContain('Could not update design parameter "derived"');
        expect(page.state.rows.find(row => row.id === '1')?.error).toBeUndefined();
    });

    it('marks all successfully batch-saved parameter rows clean in the interface', () => {
        const designServices = new DesignServicesContainer();
        const designFile = new DesignFile({ designServices }, false);
        const patternEngine = Object.create(PatternEngine.prototype) as PatternEngine;
        patternEngine.designServices = designServices;
        patternEngine.currentDesignFile = designFile;
        patternEngine.applyDataChange = vi.fn();
        const page = new DesignParametersPage({ patternEngine });
        page.setState = ((update: any) => {
            page.state = { ...page.state, ...(typeof update === 'function' ? update(page.state, page.props) : update) };
        }) as typeof page.setState;
        page.state.rows = [
            { id: '1', name: 'base', description: '', expression: '20', savedName: '', savedDescription: '', savedExpression: '', isNew: true },
            { id: '2', name: 'derived', description: '', expression: '40', savedName: '', savedDescription: '', savedExpression: '', isNew: true }
        ];

        (page as any).saveAllUnsavedRows();

        expect(page.state.rows).toMatchObject([
            { id: '1', name: 'base', savedName: 'base', isNew: false },
            { id: '2', name: 'derived', savedName: 'derived', isNew: false }
        ]);
        expect(page.state.rows.every(row => !(page as any).isDirty(row))).toBe(true);
    });
});
