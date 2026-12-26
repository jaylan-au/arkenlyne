import { describe, expect, it, vi } from 'vitest';
import { CommandService, completeCommandInput, getCommandCompletions, tokenizeCommand } from './command-service';
import type { PatternEngine } from '../../model/engine';
import { ToolPointAbsolute, ToolPointAtAngleAndDistance } from '../../model/point-tools';
import { DesignBoard, DesignLayer, DesignStyle, DrawnDesignElement } from '../../model/model';
import { ToolRotateCopy, ToolTranslateCopy } from '../../model/transform-tools';
import { Point2D } from '../../model/geometry';
import { ReferencePoint2D } from '../../model/shapes';

describe('command tokenization', () => {
    it('preserves quoted expressions and supports escaped quote characters', () => {
        expect(tokenizeCommand(`parameters add waist "=params.hip + 2" --description "body \\"ease\\""`))
            .toEqual(['parameters', 'add', 'waist', '=params.hip + 2', '--description', 'body "ease"']);
    });

    it('reports unclosed quotes', () => {
        expect(() => tokenizeCommand('elements add POINT --name "waist')).toThrow('Unclosed quote');
    });
});

describe('command completion', () => {
    it('completes command groups and context-specific tool arguments', () => {
        const tool = new ToolPointAbsolute('TPOINT');
        const engine = {
            currentDesignFile: { designElements: [], getDesignParameters: () => [] },
            getToolLibrary: () => [tool]
        } as unknown as PatternEngine;

        expect(getCommandCompletions('ele', engine)).toEqual(['elements']);
        expect(getCommandCompletions('elements ', engine)).toContain('elements dependencies');
        expect(getCommandCompletions('elements add ', engine)).toContain(`elements add ${tool.id}`);
    });

    it('completes a unique suggestion and extends shared prefixes', () => {
        expect(completeCommandInput('tools li', ['tools list'])).toBe('tools list ');
        expect(completeCommandInput('elements dep', ['elements dependencies', 'elements dependants']))
            .toBe('elements depend');
        expect(completeCommandInput('elements ', ['elements add', 'elements delete'])).toBeUndefined();
    });

    it('suggests transform tools after the transforms command', () => {
        const tool = new ToolTranslateCopy('TTRANSLATE');
        const engine = {
            currentDesignFile: { designElements: [], getDesignParameters: () => [] },
            getToolLibrary: () => [tool]
        } as unknown as PatternEngine;

        expect(getCommandCompletions('transforms create ', engine)).toContain('transforms create TTRANSLATE');
    });

    it('does not suggest relative references but still completes element IDs', () => {
        const elements = [
            new DrawnDesignElement({ id: 'A-1' }),
            new DrawnDesignElement({ id: 'A-2' })
        ];
        const engine = {
            currentDesignFile: { designElements: elements },
            getToolLibrary: () => []
        } as unknown as PatternEngine;

        expect(getCommandCompletions('elements show @-', engine)).toEqual([]);
        expect(getCommandCompletions('elements show A-', engine)).toEqual([
            'elements show A-1',
            'elements show A-2'
        ]);
    });

    it('completes grep after an output pipe', () => {
        const engine = {
            currentDesignFile: { designElements: [] },
            getToolLibrary: () => []
        } as unknown as PatternEngine;

        expect(getCommandCompletions('elements list | gr', engine))
            .toEqual(['elements list | grep']);
        expect(getCommandCompletions('elements list | grep ', engine)).toEqual([]);
    });
});

describe('command execution', () => {
    it('uses the existing parameter save operation and preserves quoted expressions', async () => {
        const saveDesignParameterElement = vi.fn((_id, name, description, expression) => ({
            id: '1', name, description, expression
        }));
        const engine = {
            currentDesignFile: { getDesignParameters: () => [] },
            getNextDesignParameterId: () => '1',
            saveDesignParameterElement
        } as unknown as PatternEngine;
        const service = new CommandService(engine);

        const output = await service.execute(
            'parameters add waist "params.hip + 2" --description "Body ease"',
            async () => ''
        );

        expect(saveDesignParameterElement).toHaveBeenCalledWith('1', 'waist', 'Body ease', 'params.hip + 2');
        expect(output).toEqual(['Saved parameter waist (1).']);
    });

    it('filters output lines by literal text and supports case-insensitive matching', async () => {
        const engine = {
            currentDesignFile: {
                designElements: [
                    new DrawnDesignElement({ id: 'A-1', name: 'Base | Point' }),
                    new DrawnDesignElement({ id: 'A-2', name: 'Top Point' })
                ]
            }
        } as unknown as PatternEngine;
        const service = new CommandService(engine);

        const quotedPipe = await service.execute('elements list | grep "Base | Point"', async () => '');
        const caseSensitive = await service.execute('elements list | grep "base"', async () => '');
        const caseInsensitive = await service.execute('elements list | grep -i "base"', async () => '');

        expect(quotedPipe).toHaveLength(1);
        expect(quotedPipe[0]).toContain('A-1');
        expect(caseSensitive).toEqual([]);
        expect(caseInsensitive).toHaveLength(1);
        expect(caseInsensitive[0]).toContain('A-1');
    });

    it('executes the source command even when grep filters out all output', async () => {
        const saveDesignParameterElement = vi.fn(() => ({
            id: '1',
            name: 'waist',
            description: '',
            expression: '96'
        }));
        const engine = {
            currentDesignFile: { getDesignParameters: () => [] },
            getNextDesignParameterId: () => '1',
            saveDesignParameterElement
        } as unknown as PatternEngine;
        const service = new CommandService(engine);

        await expect(service.execute('parameters add waist 96 | grep "not found"', async () => ''))
            .resolves.toEqual([]);
        expect(saveDesignParameterElement).toHaveBeenCalledWith('1', 'waist', '', '96');
    });

    it('keeps source-command errors visible and rejects multiple output filters', async () => {
        const service = new CommandService({
            currentDesignFile: { designElements: [] }
        } as unknown as PatternEngine);

        await expect(service.execute('unknown command | grep "text"', async () => ''))
            .rejects.toThrow('Unknown command or invalid arguments');
        await expect(service.execute('elements list | grep one | grep two', async () => ''))
            .rejects.toThrow('Only one output filter is supported');
    });

    it('lists a design element’s dependencies by stable ID and display name', async () => {
        const element = new DrawnDesignElement({ id: 'A-1', name: 'Copy' });
        const dependency = new DrawnDesignElement({ id: 'A-2', name: 'Base point' });
        const engine = {
            currentDesignFile: {
                designName: 'Draft',
                designBoards: [],
                styles: [],
                designElements: [element, dependency],
                getDesignParameters: () => []
            },
            designServices: {
                designElementGraph: {
                    getDependencies: () => [dependency],
                    getDependants: () => []
                }
            },
            getToolLibrary: () => []
        } as unknown as PatternEngine;
        const service = new CommandService(engine);

        await expect(service.execute('elements dependencies A-1', async () => ''))
            .resolves.toEqual(['A-2  Base point']);
    });

    it('resolves relative references against eligible elements in design order', async () => {
        const older = new DrawnDesignElement({
            id: 'A-1',
            outputShape: new ReferencePoint2D(new Point2D(0, 0), 'A-1')
        });
        older.setReferencePoint(new Point2D(0, 0));
        const notAReference = new DrawnDesignElement({ id: 'A-2' });
        const newer = new DrawnDesignElement({
            id: 'A-3',
            outputShape: new ReferencePoint2D(new Point2D(10, 0), 'A-3')
        });
        newer.setReferencePoint(new Point2D(10, 0));
        const copy = new DrawnDesignElement({ id: 'A-4' });
        const tool = new ToolRotateCopy('TROTATE');
        const createTransformedCopies = vi.fn(() => [copy]);
        const engine = {
            getToolLibrary: () => [tool],
            currentDesignFile: {
                designName: 'Draft',
                designBoards: [],
                styles: [],
                designElements: [older, notAReference, newer],
                getDesignParameters: () => []
            },
            createTransformedCopies
        } as unknown as PatternEngine;
        const service = new CommandService(engine);

        await service.execute(
            'transforms create TROTATE --Sources @-1 --Center @-2',
            async () => ''
        );

        expect(createTransformedCopies).toHaveBeenCalledWith('TROTATE', [newer], {}, [older]);
    });

    it('resolves relative references when targeting an element and reports out-of-range offsets', async () => {
        const first = new DrawnDesignElement({ id: 'A-1', name: 'First' });
        const latest = new DrawnDesignElement({ id: 'A-2', name: 'Latest' });
        const engine = {
            currentDesignFile: {
                designElements: [first, latest],
                getDesignParameters: () => []
            }
        } as unknown as PatternEngine;
        const service = new CommandService(engine);

        const [result] = await service.execute('elements show @-1', async () => '');
        expect(JSON.parse(result)).toMatchObject({ id: 'A-2', name: 'Latest' });
        await expect(service.execute('elements show @-3', async () => ''))
            .rejects.toThrow('Relative element reference "@-3" is out of range');
    });

    it.each([
        ['inline', 'elements add TPAAD --From @-1', undefined],
        ['interactive prompt', 'elements add TPAAD', '@-1']
    ])('resolves @-1 for reference-point inputs via %s', async (_mode, command, promptedValue) => {
        const tool = new ToolPointAtAngleAndDistance('TPAAD');
        const source = new DrawnDesignElement({
            id: 'A-1',
            outputShape: new ReferencePoint2D(new Point2D(0, 0), 'A-1')
        });
        source.setReferencePoint(new Point2D(0, 0));
        const target = new DrawnDesignElement({
            id: 'A-2',
            drawingTool: tool,
            drawingToolId: tool.id,
            inputParameters: tool.initializeInputParameters()
        });
        const designElements = [source];
        const engine = {
            getToolLibrary: () => [tool],
            currentDesignBoard: {} as DesignBoard,
            currentDesignFile: {
                designName: 'Draft',
                designBoards: [],
                styles: [],
                designElements,
                getDesignParameters: () => []
            },
            designServices: {
                getElementsInScopeForElementId: () => [source, target]
            },
            startNewDesignElement: vi.fn(() => {
                designElements.push(target);
                return target;
            }),
            applyDataChange: vi.fn(),
            deleteDesignElement: vi.fn()
        } as unknown as PatternEngine;
        const prompt = vi.fn(async () => promptedValue ?? '');
        const service = new CommandService(engine);

        await expect(service.execute(command, prompt)).resolves.toEqual(['Created A-2 using TPAAD.']);

        expect(target.inputParameters.find(input => input.id === 'From')?.value).toBe(source);
        expect(prompt).toHaveBeenCalledTimes(promptedValue ? 1 : 0);
        if (promptedValue) {
            expect(prompt).toHaveBeenCalledWith(expect.objectContaining({
                choices: ['A-1']
            }));
        }
    });

    it('prompts for required tool inputs and applies the active style and layer', async () => {
        const tool = new ToolPointAbsolute('TPA');
        for (const parameter of tool.getToolParameters()) parameter.defaultValue = undefined;
        const board = new DesignBoard({ boardName: 'Main', idPrefix: 'A' });
        const style = { styleName: 'Construction' } as DesignStyle;
        const layer = { layerName: 'Construction' } as DesignLayer;
        const element = new DrawnDesignElement({
            id: 'A-1',
            drawingTool: tool,
            drawingToolId: tool.id,
            inputParameters: tool.initializeInputParameters()
        });
        const engine = {
            getToolLibrary: () => [tool],
            currentDesignBoard: board,
            currentDesignFile: {
                designName: 'Draft',
                designBoards: [board],
                styles: [style],
                designElements: [element],
                getDesignParameters: () => []
            },
            startNewDesignElement: () => element,
            assignDesignLayer: vi.fn((target: DrawnDesignElement) => { target.designLayers = [layer]; }),
            applyDataChange: vi.fn(),
            deleteDesignElement: vi.fn()
        } as unknown as PatternEngine;
        const answers = ['10', '20'];
        const prompt = vi.fn(async () => answers.shift() ?? '');
        const service = new CommandService(engine, style.styleName, layer.layerName);

        const output = await service.execute('elements add TPA', prompt);

        expect(prompt).toHaveBeenCalledTimes(2);
        expect(element.inputParameters).toMatchObject([{ id: 'X', value: 10 }, { id: 'Y', value: 20 }]);
        expect(element.designStyle).toBe(style);
        expect(element.designLayers).toEqual([layer]);
        expect(output).toEqual(['Created A-1 using TPA.']);
    });

    it('creates transform copies from selected source IDs and defaulted values', async () => {
        const tool = new ToolTranslateCopy('TTRANSLATE');
        const source = new DrawnDesignElement({
            id: 'A-1',
            outputShape: new ReferencePoint2D(new Point2D(0, 0), 'A-1')
        });
        source.setReferencePoint(new Point2D(0, 0));
        const copy = new DrawnDesignElement({ id: 'A-2' });
        const createTransformedCopies = vi.fn(() => [copy]);
        const engine = {
            getToolLibrary: () => [tool],
            currentDesignFile: {
                designName: 'Draft',
                designBoards: [],
                styles: [],
                designElements: [source],
                getDesignParameters: () => []
            },
            createTransformedCopies
        } as unknown as PatternEngine;
        const prompt = vi.fn(async () => 'A-1');
        const service = new CommandService(engine);

        const output = await service.execute('transforms create TTRANSLATE', prompt);

        expect(prompt).toHaveBeenCalledOnce();
        expect(createTransformedCopies).toHaveBeenCalledWith('TTRANSLATE', [source], {}, []);
        expect(output).toEqual(['Created A-2.']);
    });
});
