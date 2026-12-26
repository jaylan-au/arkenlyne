import { createBrowserAgentApi } from '../../model/browser-agent-api';
import type { PatternEngine } from '../../model/engine';
import { DrawnDesignElement, ToolInputParameterType } from '../../model/model';

export type CommandPrompt = {
    message: string;
    choices?: string[];
};

export type PromptForCommandInput = (prompt: CommandPrompt) => Promise<string>;

const commandHelp = [
    ['help', 'Show available commands'],
    ['tools list', 'List available drawing tools'],
    ['tools show <tool-id-or-name>', 'Show a tool and its input parameters'],
    ['elements list', 'List design elements'],
    ['elements show <id>', 'Show an element'],
    ['elements dependencies <id>', 'List an element’s dependencies'],
    ['elements dependants <id>', 'List elements that depend on an element'],
    ['elements add <tool-id> [--name <name>] [--<input-id> <value>]', 'Create an element; prompts for missing required inputs'],
    ['elements update <id> [--name <name>] [--<input-id> <value>]', 'Update a drawn element'],
    ['elements delete <id>', 'Delete an element if it has no dependants'],
    ['transforms create <tool-id> --Sources <id,id> [--<input-id> <value>]', 'Create transformed copies from selected source IDs'],
    ['parameters list', 'List design parameters'],
    ['parameters add <name> <expression>', 'Add a design parameter'],
    ['parameters update <id> <name> <expression>', 'Update a design parameter'],
    ['parameters delete <id>', 'Delete a parameter if it has no dependants']
] as const;

const commandPaths = commandHelp.map(([command]) => command);

export function tokenizeCommand(input: string): string[] {
    const tokens: string[] = [];
    let token = '';
    let quote: '"' | "'" | undefined;
    let escaped = false;
    let tokenStarted = false;

    for (const character of input) {
        if (escaped) {
            token += character;
            escaped = false;
            tokenStarted = true;
        } else if (character === '\\' && quote) {
            escaped = true;
        } else if (quote) {
            if (character === quote) quote = undefined;
            else token += character;
            tokenStarted = true;
        } else if (character === '"' || character === "'") {
            quote = character;
            tokenStarted = true;
        } else if (/\s/.test(character)) {
            if (tokenStarted) tokens.push(token);
            token = '';
            tokenStarted = false;
        } else {
            token += character;
            tokenStarted = true;
        }
    }

    if (escaped) token += '\\';
    if (quote) throw new Error('Unclosed quote in command.');
    if (tokenStarted) tokens.push(token);
    return tokens;
}

type OutputFilter = {
    phrase: string;
    ignoreCase: boolean;
};

function findUnquotedPipes(input: string): number[] {
    const pipes: number[] = [];
    let quote: '"' | "'" | undefined;
    let escaped = false;

    for (let index = 0; index < input.length; index++) {
        const character = input[index];
        if (escaped) {
            escaped = false;
        } else if (quote && character === '\\') {
            escaped = true;
        } else if (quote) {
            if (character === quote) quote = undefined;
        } else if (character === '"' || character === "'") {
            quote = character;
        } else if (character === '|') {
            pipes.push(index);
        }
    }
    return pipes;
}

function parseOutputFilter(input: string): { command: string; filter?: OutputFilter } {
    const pipes = findUnquotedPipes(input);
    if (pipes.length > 1) throw new Error('Only one output filter is supported.');
    if (!pipes.length) return { command: input };

    const pipeIndex = pipes[0];
    const command = input.slice(0, pipeIndex).trim();
    if (!command) throw new Error('A command is required before "| grep".');
    const filterTokens = tokenizeCommand(input.slice(pipeIndex + 1).trim());
    if (filterTokens[0] !== 'grep') {
        throw new Error('Only grep is supported after a pipe. Usage: <command> | grep [-i] <phrase>.');
    }

    let index = 1;
    let ignoreCase = false;
    if (filterTokens[index] === '-i') {
        ignoreCase = true;
        index++;
    }
    if (filterTokens.length !== index + 1 || filterTokens[index] === undefined) {
        throw new Error('Usage: <command> | grep [-i] <phrase>.');
    }
    if (filterTokens[index].startsWith('-')) {
        throw new Error(`Unsupported grep option "${filterTokens[index]}"; only -i is supported.`);
    }
    return { command, filter: { phrase: filterTokens[index], ignoreCase } };
}

function filterOutputLines(output: string[], filter: OutputFilter): string[] {
    const phrase = filter.ignoreCase ? filter.phrase.toLowerCase() : filter.phrase;
    return output
        .flatMap(entry => entry.split(/\r\n|\n|\r/))
        .filter(line => (filter.ignoreCase ? line.toLowerCase() : line).includes(phrase));
}

function getNextCandidates(completed: string[], engine: PatternEngine): string[] {
    const allElements = engine.currentDesignFile?.designElements ?? [];
    const drawnElements = allElements
        .filter((element): element is DrawnDesignElement => element instanceof DrawnDesignElement);
    const tools = engine.getToolLibrary().filter(tool => tool.isPaletteVisible);

    if (!completed.length) return ['help', 'tools', 'elements', 'parameters'];
    if (completed.length === 1) {
        if (completed[0] === 'tools') return ['list', 'show'];
        if (completed[0] === 'elements') return ['list', 'show', 'dependencies', 'dependants', 'add', 'update', 'delete'];
        if (completed[0] === 'parameters') return ['list', 'add', 'update', 'delete'];
        if (completed[0] === 'transforms') return ['create'];
    }

    if (completed[0] === 'tools') {
        if (completed.length === 2 && completed[1] === 'show') {
            return tools.map(tool => tool.id);
        }
        return [];
    }

    if (completed[0] === 'elements') {
        if (completed.length === 2 && completed[1] === 'add') return tools.map(tool => tool.id);
        if (completed.length === 2 && ['show', 'dependencies', 'dependants', 'delete'].includes(completed[1])) {
            return allElements.map(element => element.id);
        }
        if (completed.length === 2 && completed[1] === 'update') {
            return drawnElements.map(element => element.id);
        }
        if (completed.length === 3 && completed[1] === 'add') {
            const tool = tools.find(item => item.id.toLowerCase() === completed[2].toLowerCase());
            return tool ? ['--name', ...tool.getToolParameters().map(parameter => `--${parameter.id}`)] : [];
        }
        if (completed.length === 3 && completed[1] === 'update') {
            const element = drawnElements.find(item => item.id.toLowerCase() === completed[2].toLowerCase());
            const tool = element?.drawingTool;
            return tool ? ['--name', ...tool.getToolParameters().map(parameter => `--${parameter.id}`)] : [];
        }
    }

    if (completed[0] === 'transforms') {
        if (completed.length === 2 && completed[1] === 'create') {
            return tools.filter(tool => tool.category === 'Transform' && tool.isPaletteVisible).map(tool => tool.id);
        }
        if (completed.length === 3 && completed[1] === 'create') {
            const tool = tools.find(item => item.id.toLowerCase() === completed[2].toLowerCase());
            return tool ? tool.getToolParameters().map(parameter => `--${parameter.id}`) : [];
        }
    }

    if (completed[0] === 'parameters' && completed.length === 2 &&
        (completed[1] === 'update' || completed[1] === 'delete')) {
        return engine.currentDesignFile?.getDesignParameters().map(parameter => parameter.id) ?? [];
    }
    return [];
}

export function getCommandCompletions(input: string, engine: PatternEngine): string[] {
    const pipes = findUnquotedPipes(input);
    if (pipes.length) {
        if (pipes.length > 1) return [];
        const filterInput = input.slice(pipes[0] + 1);
        let filterTokens: string[];
        try {
            filterTokens = tokenizeCommand(filterInput.trimEnd());
        } catch {
            return [];
        }
        const hasTrailingSpace = /\s$/.test(filterInput);
        const partial = hasTrailingSpace ? '' : filterTokens.pop() ?? '';
        if (filterTokens.length) return [];
        return ['grep']
            .filter(candidate => candidate.startsWith(partial.toLowerCase()))
            .map(candidate => `${input.slice(0, pipes[0] + 1)} ${candidate}`);
    }

    const beforeCursor = input;
    const hasTrailingSpace = /\s$/.test(beforeCursor);
    let completed: string[];
    let partial: string;
    try {
        completed = tokenizeCommand(beforeCursor.trimEnd());
    } catch {
        return [];
    }
    partial = hasTrailingSpace ? '' : completed.pop() ?? '';
    const base = completed.join(' ');
    const candidates = base
        ? getNextCandidates(completed, engine)
        : commandPaths.map(command => command.split(' ')[0]).filter((value, index, all) => all.indexOf(value) === index);

    return candidates
        .filter(candidate => candidate.toLowerCase().startsWith(partial.toLowerCase()))
        .map(candidate => `${base ? `${base} ` : ''}${candidate}`);
}

export function completeCommandInput(
    input: string,
    suggestions: string[],
    selectedSuggestion = -1
): string | undefined {
    if (!suggestions.length) return undefined;
    if (selectedSuggestion >= 0) return `${suggestions[selectedSuggestion]} `;
    if (suggestions.length === 1) return `${suggestions[0]} `;

    const commonPrefix = suggestions.reduce((prefix, item) => {
        let index = 0;
        while (index < prefix.length && index < item.length &&
            prefix[index].toLowerCase() === item[index].toLowerCase()) index++;
        return prefix.slice(0, index);
    });
    return commonPrefix.length > input.length ? commonPrefix : undefined;
}

function unwrap<T>(result: { ok: true; value: T } | { ok: false; error: { message: string } }): T {
    if (!result.ok) throw new Error(result.error.message);
    return result.value;
}

function parseOptions(tokens: string[]): { positional: string[]; options: Map<string, string> } {
    const positional: string[] = [];
    const options = new Map<string, string>();
    for (let index = 0; index < tokens.length; index++) {
        const token = tokens[index];
        if (!token.startsWith('--')) {
            positional.push(token);
            continue;
        }
        const separator = token.indexOf('=');
        const key = token.slice(2, separator < 0 ? undefined : separator);
        if (!key) throw new Error('Option names cannot be empty.');
        const value = separator < 0 ? tokens[++index] : token.slice(separator + 1);
        if (value === undefined || value.startsWith('--')) throw new Error(`Option "--${key}" requires a value.`);
        options.set(key, value);
    }
    return { positional, options };
}

function assertAllowedOptions(options: Map<string, string>, allowed: string[], command: string): void {
    const allowedKeys = new Set(allowed.map(key => key.toLowerCase()));
    for (const key of options.keys()) {
        if (!allowedKeys.has(key.toLowerCase())) throw new Error(`Unknown option "--${key}" for ${command}.`);
    }
}

function parseInputValue(value: string, inputType: string, acceptsExpression: boolean, options?: unknown[]): unknown {
    if (inputType === ToolInputParameterType.BOOLEAN) {
        if (value === 'true') return true;
        if (value === 'false') return false;
        throw new Error(`Expected "true" or "false", received "${value}".`);
    }
    if (inputType === ToolInputParameterType.NUMBER) {
        const number = Number(value);
        if (value.trim() && Number.isFinite(number)) return number;
        if (acceptsExpression) return value;
        throw new Error(`Expected a finite number, received "${value}".`);
    }
    if (inputType === ToolInputParameterType.DESIGN_ELEMENTS) {
        if (value.startsWith('[')) {
            const parsed: unknown = JSON.parse(value);
            if (!Array.isArray(parsed) || parsed.some(item => typeof item !== 'string')) {
                throw new Error('Expected a JSON array of element IDs.');
            }
            return parsed;
        }
        return value.split(',').map(item => item.trim()).filter(Boolean);
    }
    if (inputType === ToolInputParameterType.SELECT) {
        const option = options?.find(item => {
            const optionValue = item && typeof item === 'object' && 'value' in item
                ? (item as { value: unknown }).value
                : item;
            return String(optionValue) === value;
        });
        if (options?.length && option === undefined) throw new Error(`"${value}" is not an available option.`);
        return option && typeof option === 'object' && 'value' in option
            ? (option as { value: unknown }).value
            : option ?? value;
    }
    return value;
}

function resolveElementReference(value: unknown, choices: { id: string; name?: string }[]): string {
    if (typeof value !== 'string') throw new Error('Element references must be IDs or names.');
    const relativeReference = resolveRelativeElementReference(value, choices);
    if (relativeReference !== undefined) return relativeReference;
    const normalized = value.trim().toLowerCase();
    const matches = choices.filter(choice =>
        choice.id.toLowerCase() === normalized || choice.name?.trim().toLowerCase() === normalized
    );
    if (!matches.length) throw new Error(`No design element matches "${value}".`);
    if (matches.length > 1) throw new Error(`"${value}" matches multiple elements; use an element ID.`);
    return matches[0].id;
}

function resolveRelativeElementReference(
    value: string,
    choices: { id: string; name?: string }[]
): string | undefined {
    const match = /^@-(\d+)$/.exec(value.trim());
    if (!match) return undefined;
    const offset = Number(match[1]);
    if (!Number.isSafeInteger(offset) || offset < 1) {
        throw new Error(`Relative element reference "${value}" must use @-1 or a larger offset.`);
    }
    const choice = choices[choices.length - offset];
    if (!choice) {
        throw new Error(`Relative element reference "${value}" is out of range; ${choices.length} eligible element(s) available.`);
    }
    return choice.id;
}

type ElementChoice = {
    id: string;
    name?: string;
    outputShapeType?: string;
    hasReferencePoint: boolean;
    hasOutputShape: boolean;
    boardId?: string;
};

function getDrawnElementChoices(engine: PatternEngine): ElementChoice[] {
    return (engine.currentDesignFile?.designElements ?? [])
        .filter((element): element is DrawnDesignElement => element instanceof DrawnDesignElement)
        .map(element => ({
            id: element.id,
            name: element.name,
            outputShapeType: element.outputShapeType,
            hasReferencePoint: element.hasReferencePoint(),
            hasOutputShape: !!element.outputShape,
            boardId: element.designBoard?.id
        }));
}

function getCompatibleElementChoices(parameter: {
    inputType: string;
    acceptedOutputShapeType?: unknown;
}, choices: ElementChoice[]): ElementChoice[] {
    return choices.filter(choice =>
        (!parameter.acceptedOutputShapeType || choice.outputShapeType === parameter.acceptedOutputShapeType) &&
        (parameter.inputType !== ToolInputParameterType.REFERENCEPOINT || choice.hasReferencePoint)
    );
}

function stringify(value: unknown): string {
    return JSON.stringify(value, null, 2);
}

export class CommandService {
    private api;

    constructor(
        private engine: PatternEngine,
        private defaultStyleName = '',
        private defaultLayerName = ''
    ) {
        this.api = createBrowserAgentApi(engine);
    }

    async execute(input: string, prompt: PromptForCommandInput): Promise<string[]> {
        const { command, filter } = parseOutputFilter(input);
        const output = await this.executeCommand(command, prompt);
        return filter ? filterOutputLines(output, filter) : output;
    }

    private async executeCommand(input: string, prompt: PromptForCommandInput): Promise<string[]> {
        const tokens = tokenizeCommand(input.trim());
        if (!tokens.length) return [];
        const [group, action, ...args] = tokens;

        if (tokens.length === 1 && group === 'help') {
            return [
                ...commandHelp.map(([command, description]) => `${command.padEnd(76)} ${description}`),
                `${'<command> | grep [-i] <phrase>'.padEnd(76)} Filter output lines by literal text`
            ];
        }

        if (group === 'tools' && action === 'list' && args.length === 0) {
            return unwrap(this.api.tools.list())
                .filter(tool => tool.visible)
                .map(tool => `${tool.id.padEnd(20)} ${tool.name} — ${tool.description}`);
        }
        if (group === 'tools' && action === 'show' && args.length === 1) {
            const tools = unwrap(this.api.tools.list()).filter(tool => tool.visible);
            const tool = tools.find(item => item.id.toLowerCase() === args[0].toLowerCase() ||
                item.name.toLowerCase() === args[0].toLowerCase());
            if (!tool) throw new Error(`Tool "${args[0]}" was not found.`);
            return [stringify(tool)];
        }

        if (group === 'elements' && action === 'list' && args.length === 0) {
            const file = this.engine.currentDesignFile;
            if (!file) throw new Error('No current design file is set.');
            return file.designElements.map(element => {
                const type = element instanceof DrawnDesignElement ? 'drawn' : element.constructor.name;
                return `${element.id.padEnd(12)} ${type.padEnd(20)} ${element.name ?? ''}`.trimEnd();
            });
        }
        if (group === 'elements' && action === 'show' && args.length === 1) {
            const id = resolveRelativeElementReference(args[0], getDrawnElementChoices(this.engine)) ?? args[0];
            return [stringify(unwrap(this.api.elements.get(id)))];
        }
        if (group === 'elements' && (action === 'dependencies' || action === 'dependants') && args.length === 1) {
            const id = resolveRelativeElementReference(args[0], getDrawnElementChoices(this.engine)) ?? args[0];
            unwrap(this.api.elements.get(id));
            const graph = this.engine.designServices.designElementGraph;
            const linked = action === 'dependencies'
                ? graph.getDependencies(id)
                : graph.getDependants(id);
            const elements = this.engine.currentDesignFile?.designElements ?? [];
            if (!linked.length) return [`No ${action} for ${id}.`];
            return linked.map(item => {
                const current = elements.find(element => element.id === item.id);
                return `${item.id}${current?.name ? `  ${current.name}` : ''}`;
            });
        }
        if (group === 'elements' && action === 'add' && args.length >= 1) {
            return this.addElement(args, prompt);
        }
        if (group === 'elements' && action === 'update' && args.length >= 1) {
            return this.updateElement(args);
        }
        if (group === 'elements' && action === 'delete' && args.length === 1) {
            const id = resolveRelativeElementReference(args[0], getDrawnElementChoices(this.engine)) ?? args[0];
            return [stringify(unwrap(this.api.elements.delete(id)))];
        }
        if (group === 'transforms' && action === 'create' && args.length >= 1) {
            return this.createTransform(args, prompt);
        }

        if (group === 'parameters' && action === 'list' && args.length === 0) {
            return unwrap(this.api.parameters.list()).map(parameter =>
                `${String(parameter.id).padEnd(12)} ${parameter.name} = ${parameter.expression}  (${parameter.value ?? '—'})`
            );
        }
        if (group === 'parameters' && action === 'add' && args.length >= 2) {
            const { positional, options } = parseOptions(args);
            assertAllowedOptions(options, ['description'], 'parameters add');
            if (positional.length < 2) throw new Error('Usage: parameters add <name> <expression> [--description <text>].');
            const name = positional[0];
            const expression = positional.slice(1).join(' ');
            const parameter = unwrap(this.api.parameters.save({
                name,
                expression,
                description: options.get('description')
            }));
            return [`Saved parameter ${parameter.name} (${parameter.id}).`];
        }
        if (group === 'parameters' && action === 'update' && args.length >= 3) {
            const { positional, options } = parseOptions(args);
            assertAllowedOptions(options, ['description'], 'parameters update');
            if (positional.length < 3) throw new Error('Usage: parameters update <id> <name> <expression> [--description <text>].');
            const [id, name, ...expressionParts] = positional;
            const existingDescription = this.engine.currentDesignFile?.getDesignParameters()
                .find(parameter => parameter.id === id)?.description ?? '';
            const parameter = unwrap(this.api.parameters.save({
                id,
                name,
                expression: expressionParts.join(' '),
                description: options.get('description') ?? existingDescription
            }));
            return [`Updated parameter ${parameter.name} (${parameter.id}).`];
        }
        if (group === 'parameters' && action === 'delete' && args.length === 1) {
            return [stringify(unwrap(this.api.parameters.delete(args[0])))];
        }

        throw new Error(`Unknown command or invalid arguments: ${input}\nType "help" to see available commands.`);
    }

    private async addElement(args: string[], prompt: PromptForCommandInput): Promise<string[]> {
        const { positional, options } = parseOptions(args);
        if (positional.length !== 1) throw new Error('Usage: elements add <tool-id> [--name <name>] [--<input-id> <value>].');
        const toolId = positional[0];
        const tools = unwrap(this.api.tools.list());
        const selectedTool = tools.find(item => item.id.toLowerCase() === toolId.toLowerCase() ||
            item.name.toLowerCase() === toolId.toLowerCase());
        if (selectedTool?.category === 'Transform') {
            throw new Error(`Use "transforms create ${selectedTool.id}" for transform tools.`);
        }
        const tool = selectedTool?.visible ? selectedTool : undefined;
        if (!tool) throw new Error(`Visible drawing tool "${toolId}" was not found.`);

        const inputs: Record<string, unknown> = {};
        for (const [key, value] of options) {
            if (key === 'name') continue;
            const parameter = tool.parameters.find(item => item.id.toLowerCase() === key.toLowerCase());
            if (!parameter) throw new Error(`Tool "${tool.id}" has no input named "${key}".`);
            const options = Array.isArray(parameter.options) ? parameter.options : undefined;
            inputs[parameter.id] = parseInputValue(value, parameter.inputType, parameter.acceptsExpression, options);
        }

        const availableElements = getDrawnElementChoices(this.engine);
        for (const parameter of tool.parameters) {
            if (inputs[parameter.id] !== undefined || !parameter.required) continue;
            const hasDefault = parameter.defaultValue !== undefined && parameter.defaultValue !== null;
            let raw = hasDefault ? String(parameter.defaultValue) : '';
            if (!hasDefault) {
                const compatibleElements = getCompatibleElementChoices(parameter, availableElements);
                if ((parameter.inputType === ToolInputParameterType.DESIGN_ELEMENT ||
                    parameter.inputType === ToolInputParameterType.REFERENCEPOINT ||
                    parameter.inputType === ToolInputParameterType.DESIGN_ELEMENTS) && !compatibleElements.length) {
                    throw new Error(`No eligible design elements are available for input "${parameter.name}".`);
                }
                const choices = parameter.inputType === ToolInputParameterType.DESIGN_ELEMENT ||
                    parameter.inputType === ToolInputParameterType.REFERENCEPOINT
                    ? compatibleElements.map(element => element.id)
                    : parameter.inputType === ToolInputParameterType.DESIGN_ELEMENTS
                    ? compatibleElements.map(element => element.id)
                        : parameter.inputType === ToolInputParameterType.SELECT
                            ? (Array.isArray(parameter.options) ? parameter.options : []).map(option => String(option && typeof option === 'object' && 'value' in option
                                ? (option as { value: unknown }).value
                                : option))
                            : undefined;
                raw = await prompt({
                    message: `${parameter.name}${parameter.description ? ` (${parameter.description})` : ''}${parameter.inputType === ToolInputParameterType.DESIGN_ELEMENTS ? ' (comma-separated element IDs)' : ''}:`,
                    choices
                });
                if (!raw.trim()) throw new Error(`Creation cancelled: "${parameter.name}" is required.`);
            }
            const parameterOptions = Array.isArray(parameter.options) ? parameter.options : undefined;
            inputs[parameter.id] = parseInputValue(raw, parameter.inputType, parameter.acceptsExpression, parameterOptions);
        }

        for (const parameter of tool.parameters) {
            const value = inputs[parameter.id];
            const compatibleElements = getCompatibleElementChoices(parameter, availableElements);
            if (parameter.inputType === ToolInputParameterType.DESIGN_ELEMENT ||
                parameter.inputType === ToolInputParameterType.REFERENCEPOINT) {
                if (value !== undefined) inputs[parameter.id] = resolveElementReference(value, compatibleElements);
            } else if (parameter.inputType === ToolInputParameterType.DESIGN_ELEMENTS && Array.isArray(value)) {
                inputs[parameter.id] = value.map(item => resolveElementReference(item, compatibleElements));
            }
        }

        const created = unwrap(this.api.tools.create(tool.id, inputs, {
            name: options.get('name'),
            styleName: this.defaultStyleName || undefined,
            layerName: this.defaultLayerName || undefined
        }));
        return [`Created ${created.id}${created.name ? ` — ${created.name}` : ''} using ${tool.id}.`];
    }

    private updateElement(args: string[]): string[] {
        const { positional, options } = parseOptions(args);
        if (positional.length !== 1) throw new Error('Usage: elements update <id> [--name <name>] [--<input-id> <value>].');
        const id = resolveRelativeElementReference(positional[0], getDrawnElementChoices(this.engine)) ?? positional[0];
        const current = unwrap(this.api.elements.get(id));
        if (current.type !== 'drawn') throw new Error(`Element "${id}" is not a drawn design element.`);
        const tool = unwrap(this.api.tools.list()).find(item => item.id === current.toolId);
        if (!tool) throw new Error(`The drawing tool for "${id}" is unavailable.`);
        const inputs: Record<string, unknown> = {};
        for (const [key, value] of options) {
            if (key === 'name') continue;
            const parameter = tool.parameters.find(item => item.id.toLowerCase() === key.toLowerCase());
            if (!parameter) throw new Error(`Tool "${tool.id}" has no input named "${key}".`);
            const options = Array.isArray(parameter.options) ? parameter.options : undefined;
            inputs[parameter.id] = parseInputValue(value, parameter.inputType, parameter.acceptsExpression, options);
        }
        const availableElements = getDrawnElementChoices(this.engine);
        for (const parameter of tool.parameters) {
            const value = inputs[parameter.id];
            if (parameter.inputType === ToolInputParameterType.DESIGN_ELEMENT ||
                parameter.inputType === ToolInputParameterType.REFERENCEPOINT) {
                if (value !== undefined) {
                    inputs[parameter.id] = resolveElementReference(
                        value,
                        getCompatibleElementChoices(parameter, availableElements)
                    );
                }
            } else if (parameter.inputType === ToolInputParameterType.DESIGN_ELEMENTS && Array.isArray(value)) {
                const compatibleElements = getCompatibleElementChoices(parameter, availableElements);
                inputs[parameter.id] = value.map(item => resolveElementReference(item, compatibleElements));
            }
        }
        const updated = unwrap(this.api.elements.update(id, inputs, { name: options.get('name') }));
        return [`Updated ${updated.id}${updated.name ? ` — ${updated.name}` : ''}.`];
    }

    private async createTransform(args: string[], prompt: PromptForCommandInput): Promise<string[]> {
        const { positional, options } = parseOptions(args);
        if (positional.length !== 1) throw new Error('Usage: transforms create <tool-id> --Sources <id,id> [--<input-id> <value>].');
        const toolId = positional[0];
        const tool = unwrap(this.api.tools.list()).find(item =>
            item.id.toLowerCase() === toolId.toLowerCase() ||
            item.name.toLowerCase() === toolId.toLowerCase()
        );
        if (!tool || !tool.visible) throw new Error(`Visible transform tool "${toolId}" was not found.`);
        if (tool.category !== 'Transform') throw new Error(`"${toolId}" is not a transform tool.`);
        const parameterIds = new Set(tool.parameters.map(parameter => parameter.id.toLowerCase()));
        for (const key of options.keys()) {
            if (!parameterIds.has(key.toLowerCase())) throw new Error(`Transform "${tool.id}" has no input named "${key}".`);
        }

        const availableElements = getDrawnElementChoices(this.engine);
        const sourceParameter = tool.parameters.find(parameter => parameter.inputType === ToolInputParameterType.DESIGN_ELEMENTS);
        if (!sourceParameter) throw new Error(`Transform "${tool.id}" does not define source elements.`);
        const sourceChoices = availableElements.filter(element =>
            element.hasOutputShape && element.hasReferencePoint &&
            (!element.boardId || element.boardId === this.engine.currentDesignBoard?.id)
        );
        if (!sourceChoices.length) throw new Error('No eligible source elements are available for a transform.');
        let sourceValue = options.get(sourceParameter.id);
        if (sourceValue === undefined) {
            sourceValue = await prompt({
                message: 'Source element IDs (comma-separated):',
                choices: sourceChoices.map(element => element.id)
            });
        }
        const parsedSources = parseInputValue(sourceValue, sourceParameter.inputType, sourceParameter.acceptsExpression);
        if (!Array.isArray(parsedSources) || parsedSources.some(id => typeof id !== 'string')) {
            throw new Error(`Transform input "${sourceParameter.name}" must be a list of element IDs.`);
        }
        const sourceIds = parsedSources;
        if (!sourceIds.length) throw new Error('At least one source element ID is required.');
        const resolvedSourceIds = sourceIds.map(id => resolveElementReference(id, sourceChoices));

        const referenceParameters = tool.parameters.filter(parameter =>
            parameter.inputType === ToolInputParameterType.REFERENCEPOINT
        );
        const referenceIds: string[] = [];
        for (const parameter of referenceParameters) {
            let value = options.get(parameter.id);
            const compatibleElements = getCompatibleElementChoices(parameter, availableElements).filter(element =>
                !element.boardId || element.boardId === this.engine.currentDesignBoard?.id
            );
            if (value === undefined && parameter.required) {
                if (!compatibleElements.length) {
                    throw new Error(`No eligible reference points are available for "${parameter.name}".`);
                }
                value = await prompt({
                    message: `${parameter.name}:`,
                    choices: compatibleElements.map(element => element.id)
                });
            }
            if (value !== undefined && value.trim()) {
                referenceIds.push(resolveElementReference(value, compatibleElements));
            } else if (parameter.required) {
                throw new Error(`Creation cancelled: "${parameter.name}" is required.`);
            }
        }

        const transformParameters: Record<string, number | boolean | string> = {};
        for (const parameter of tool.parameters) {
            if (parameter.inputType !== ToolInputParameterType.NUMBER &&
                parameter.inputType !== ToolInputParameterType.BOOLEAN) continue;
            let raw = options.get(parameter.id);
            if (raw === undefined) {
                if (parameter.defaultValue !== null && parameter.defaultValue !== undefined) continue;
                if (!parameter.required) continue;
                raw = await prompt({ message: `${parameter.name}:` });
                if (!raw.trim()) throw new Error(`Creation cancelled: "${parameter.name}" is required.`);
            }
            const parsed = parseInputValue(
                raw,
                parameter.inputType,
                parameter.acceptsExpression,
                Array.isArray(parameter.options) ? parameter.options : undefined
            );
            if (typeof parsed !== 'number' && typeof parsed !== 'boolean' && typeof parsed !== 'string') {
                throw new Error(`Transform input "${parameter.name}" must be a number, boolean, or expression.`);
            }
            transformParameters[parameter.id] = parsed;
        }

        const copies = unwrap(this.api.transforms.create(tool.id, resolvedSourceIds, transformParameters, referenceIds));
        if (!copies.length) return ['No transformed copies were created.'];
        return copies.map(copy => `Created ${copy.id}${copy.name ? ` — ${copy.name}` : ''}.`);
    }
}
