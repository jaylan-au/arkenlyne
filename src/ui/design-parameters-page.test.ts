import { describe, expect, it, vi } from 'vitest';
import { DesignParametersPage } from './design-parameters-page';
import { serializeDesignParameters } from './design-parameters-io';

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
