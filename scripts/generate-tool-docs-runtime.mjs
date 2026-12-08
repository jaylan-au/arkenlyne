import { copyFile, mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fragmentsPath = path.join(root, 'docs/tools/fragments');
const referencePath = path.join(root, 'docs/tools/reference');
const publicIconPath = path.join(root, 'docs/public/tool-icons');

function getIconDirectory() {
    const optionIndex = process.argv.findIndex(argument => argument === '--icon-dir' || argument.startsWith('--icon-dir='));
    const optionValue = optionIndex < 0
        ? undefined
        : process.argv[optionIndex].startsWith('--icon-dir=')
            ? process.argv[optionIndex].slice('--icon-dir='.length)
            : process.argv[optionIndex + 1];
    return path.resolve(root, optionValue || process.env.PATTERN_CAD_TOOL_ICON_DIR || 'src/assets');
}

const iconDirectory = getIconDirectory();

function createRuntimeFixtures(model, shapes, geometry) {
    const pointAt = (id, x, y) => {
        const point = new geometry.Point2D(x, y);
        const element = new model.DrawnDesignElement({ id });
        element.setReferencePoint(point);
        element.setOutputShape(new shapes.ReferencePoint2D(point, id));
        return element;
    };
    const arcAt = (id, x, y, radius) => {
        const center = new geometry.Point2D(x, y);
        const element = new model.DrawnDesignElement({ id });
        element.setReferencePoint(center);
        element.setOutputShape(new shapes.Arc2D(center, radius, 0, 360, 1, true));
        return element;
    };
    const lineBetween = (id, start, end) => {
        const element = new model.DrawnDesignElement({ id });
        element.setReferencePoint(start);
        element.setOutputShape(new shapes.Line2D(start, end));
        return element;
    };

    return {
        points: [
            pointAt('sample-point-1', -20, 0),
            pointAt('sample-point-2', 20, 0),
            pointAt('sample-point-3', 0, -20),
            pointAt('sample-point-4', 0, 20),
            pointAt('sample-point-5', 10, 10),
            pointAt('sample-point-6', 30, 10),
            pointAt('sample-point-corner', 0, 0)
        ],
        arcs: [arcAt('sample-arc-1', 0, 0, 20), arcAt('sample-arc-2', 10, 0, 20)],
        lines: [
            lineBetween('sample-line-1', new geometry.Point2D(-20, 0), new geometry.Point2D(20, 0)),
            lineBetween('sample-line-2', new geometry.Point2D(0, -20), new geometry.Point2D(0, 20))
        ]
    };
}

function sampleReference(tool, parameter, index, fixtures) {
    if (tool.id === 'TFBL') {
        if (parameter.id === 'Corner') return fixtures.points[6];
        if (parameter.id === 'PointA') return fixtures.points[0];
        if (parameter.id === 'PointC') return fixtures.points[3];
    }
    if (tool.id === 'TPLAI') {
        if (parameter.id === 'LinePointA') return fixtures.points[0];
        if (parameter.id === 'LinePointB') return fixtures.points[1];
    }
    return fixtures.points[index % fixtures.points.length];
}

function createExampleInputs(tool, fixtures) {
    const values = {};
    let referenceIndex = 0;

    for (const parameter of tool.getToolParameters()) {
        switch (parameter.inputType) {
            case 'NUMBER':
                values[parameter.id] = parameter.defaultValue ?? 10;
                break;
            case 'STRING':
                values[parameter.id] = parameter.defaultValue ?? 'Example';
                break;
            case 'BOOLEAN':
                values[parameter.id] = parameter.defaultValue ?? false;
                break;
            case 'SELECT': {
                const firstOption = parameter.options?.[0];
                values[parameter.id] = firstOption && typeof firstOption === 'object'
                    ? firstOption.value
                    : firstOption ?? parameter.defaultValue;
                break;
            }
            case 'REFERENCEPOINT':
                values[parameter.id] = sampleReference(tool, parameter, referenceIndex++, fixtures);
                break;
            case 'DESIGN_ELEMENT':
                values[parameter.id] = parameter.acceptedOutputShapeType === 'Arc' ||
                    parameter.acceptedOutputShapeTypes?.includes('Arc')
                    ? fixtures.arcs[parameter.id === 'ArcB' ? 1 : 0]
                    : parameter.acceptedOutputShapeType === 'Line'
                        ? fixtures.lines[0]
                        : fixtures.points[0];
                break;
            case 'DESIGN_ELEMENTS':
                values[parameter.id] = ['TOPL', 'TCR', 'TSMP'].includes(tool.id)
                    ? [fixtures.points[0], fixtures.points[1], fixtures.points[5]]
                    : parameter.acceptedOutputShapeType === 'Arc'
                    ? [fixtures.arcs[0]]
                    : parameter.acceptedOutputShapeType === 'Line'
                        ? [fixtures.lines[0]]
                        : [fixtures.points[0]];
                break;
            default:
                throw new Error(`Unsupported input type ${parameter.inputType} in ${tool.constructor.name}.${parameter.id}.`);
        }
    }

    return values;
}

async function loadToolsFromRuntime() {
    const vite = await createServer({
        server: { middlewareMode: true },
        appType: 'custom'
    });

    try {
        const [engineModule, model, shapes, geometry] = await Promise.all([
            vite.ssrLoadModule('/src/model/engine.ts'),
            vite.ssrLoadModule('/src/model/model.ts'),
            vite.ssrLoadModule('/src/model/shapes.ts'),
            vite.ssrLoadModule('/src/model/geometry.ts')
        ]);
        const engine = Object.create(engineModule.PatternEngine.prototype);
        engine.designServices = { toolLibrary: [] };
        engine.loadTools();
        const fixtures = createRuntimeFixtures(model, shapes, geometry);

        return engine.getToolLibrary().map(tool => {
            const parameters = tool.getToolParameters().map(parameter => ({
                id: parameter.id,
                name: parameter.name,
                inputType: parameter.inputType,
                required: parameter.required,
                defaultValue: parameter.defaultValue,
                description: parameter.description,
                acceptsExpression: parameter.acceptsExpression,
                acceptsParameterTemplates: parameter.acceptsParameterTemplates,
                options: parameter.options,
                acceptedOutputShapeType: parameter.acceptedOutputShapeType,
                acceptedOutputShapeTypes: parameter.acceptedOutputShapeTypes
            }));
            let outputs;

            if (['TTRANSLATE', 'TROTATE', 'TTRANSLATEANDROTATE', 'TREFLECT'].includes(tool.id)) {
                outputs = ['Associative copies with the source shape type'];
            } else if (tool.id === 'TTRANSLATED') {
                outputs = ['Same shape type as the source shape'];
            } else {
                tool.designServices = { getExpressionScopeForElementId: () => [] };
                const target = new model.DrawnDesignElement({ id: 'sample-output' });
                const result = tool.execute(target, createExampleInputs(tool, fixtures));
                const outputShape = result ?? target.outputShape;
                const outputType = model.getDrawnDesignElementOutputShapeType(outputShape);
                if (!outputType) throw new Error(`Could not determine output shape type for ${tool.constructor.name}.`);
                outputs = [outputType];
            }

            return {
                className: tool.constructor.name,
                id: tool.id,
                name: tool.name,
                description: tool.description,
                category: tool.category,
                icon: tool.icon,
                isPaletteVisible: tool.isPaletteVisible,
                parameters,
                outputs
            };
        });
    } finally {
        await vite.close();
    }
}

async function copyToolIcons(tools) {
    const sourceFiles = new Set(await readdir(iconDirectory));
    await mkdir(publicIconPath, { recursive: true });
    for (const file of await readdir(publicIconPath)) {
        if (file.endsWith('.svg')) await unlink(path.join(publicIconPath, file));
    }

    for (const tool of tools) {
        if (!tool.icon) throw new Error(`${tool.className} does not declare an icon.`);
        const sourceName = `${tool.icon}.svg`;
        if (!sourceFiles.has(sourceName)) {
            throw new Error(`No SVG found for ${tool.className} (${tool.icon}) in ${path.relative(root, iconDirectory)}.`);
        }

        const sourcePath = path.join(iconDirectory, sourceName);
        await copyFile(sourcePath, path.join(publicIconPath, sourceName));
    tool.iconAsset = sourceName;
    }
}

function escapeHtml(value) {
    return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function formatValue(value) {
    return value === undefined || value === null ? 'Not set' : `\`${JSON.stringify(value)}\``;
}

function formatParameterNotes(parameter) {
    const notes = [parameter.description];
    if (parameter.inputType === 'NUMBER' && parameter.acceptsExpression) notes.push('Accepts expressions');
    const acceptedOutputShapeTypes = parameter.acceptedOutputShapeTypes ??
        (parameter.acceptedOutputShapeType ? [parameter.acceptedOutputShapeType] : []);
    if (acceptedOutputShapeTypes.length) notes.push(`Requires ${acceptedOutputShapeTypes.join(' or ')} output`);
    if (parameter.options?.length) {
        const options = parameter.options.map(option =>
            typeof option === 'object' && option !== null ? option.label ?? option.value : option
        );
        notes.push(`Options: ${options.join(', ')}`);
    }
    return escapeHtml(notes.filter(Boolean).join('; '));
}

function exampleValue(parameter, index) {
    if (parameter.inputType === 'REFERENCEPOINT' || parameter.inputType === 'DESIGN_ELEMENT') return `"A-${index + 1}"`;
    if (parameter.inputType === 'DESIGN_ELEMENTS') return '["A-1"]';
    if (parameter.inputType === 'STRING') return JSON.stringify(parameter.defaultValue || 'Example');
    if (parameter.inputType === 'SELECT' && parameter.options?.length) {
        const first = parameter.options[0];
        return JSON.stringify(typeof first === 'object' && first !== null ? first.value : first);
    }
    if (parameter.inputType === 'BOOLEAN') return JSON.stringify(parameter.defaultValue ?? false);
    return JSON.stringify(parameter.defaultValue ?? 10);
}

function getExample(tool) {
    if (tool.id === 'TTRANSLATED') return 'This is an internal tool. Use `window.patternCad.transforms.create(...)` with one of the visible transform tools instead.';
    if (['TTRANSLATE', 'TROTATE', 'TTRANSLATEANDROTATE', 'TREFLECT'].includes(tool.id)) {
        const sources = tool.parameters.find(parameter => parameter.inputType === 'DESIGN_ELEMENTS');
        const references = tool.parameters.filter(parameter => parameter.inputType === 'REFERENCEPOINT');
        const parameters = tool.parameters.filter(parameter =>
            parameter.inputType === 'NUMBER' || parameter.inputType === 'BOOLEAN'
        ).map(parameter => `    ${JSON.stringify(parameter.id)}: ${JSON.stringify(parameter.defaultValue ?? (parameter.inputType === 'BOOLEAN' ? false : 10))}`).join(',\n');
        return `window.patternCad.transforms.create(\n  ${JSON.stringify(tool.id)},\n  ${sources ? '["A-1"]' : '[]'},\n  {\n${parameters}\n  },\n  [${references.map((_, index) => JSON.stringify(`A-${index + 2}`)).join(', ')}]\n);`;
    }
    const inputs = tool.parameters.map((parameter, index) => `    ${JSON.stringify(parameter.id)}: ${exampleValue(parameter, index)}`).join(',\n');
    return `window.patternCad.tools.create(\n  ${JSON.stringify(tool.id)},\n  {\n${inputs}\n  }\n);`;
}

function renderToolPage(tool) {
    const parameterTable = tool.parameters.length
        ? `| Parameter | Input type | Required | Default | Notes |\n| --- | --- | --- | --- | --- |\n${tool.parameters.map(parameter => `| \`${parameter.id}\` · ${escapeHtml(parameter.name)} | ${escapeHtml(parameter.inputType)} | ${parameter.required ? 'Yes' : 'No'} | ${formatValue(parameter.defaultValue)} | ${formatParameterNotes(parameter)} |`).join('\n')}`
        : 'This tool has no input parameters.';
    return [
        `# ${escapeHtml(tool.name)}`,
        '',
        `**Tool class:** \`${tool.className}\`  `,
        `**Tool ID:** \`${tool.id}\`  `,
        `**Category:** ${escapeHtml(tool.category)}  `,
        `**Palette:** ${tool.isPaletteVisible ? 'Visible' : 'Hidden (internal)'}`,
        '',
        `<img src="/tool-icons/${tool.iconAsset}" alt="${escapeHtml(tool.name)} tool icon" width="96" height="96">`,
        '',
        escapeHtml(tool.description),
        '',
        '## Inputs',
        '',
        parameterTable,
        '',
        '## Result',
        '',
        `Output shape: **${tool.outputs.map(escapeHtml).join(', ')}**.`,
        '',
        '## Browser API example',
        '',
        'Defaults are the values declared by the tool. The example uses illustrative element IDs; replace them with compatible elements in the current design.',
        '',
        '```js',
        getExample(tool),
        '```',
        '',
        '## Additional notes',
        '',
        `<!-- Content from docs/tools/fragments/${tool.className}.md is merged below. -->`,
        ''
    ].join('\n');
}

const tools = await loadToolsFromRuntime();
if (!tools.length) throw new Error('PatternEngine.loadTools() did not register any tools.');
await copyToolIcons(tools);

await mkdir(fragmentsPath, { recursive: true });
await mkdir(referencePath, { recursive: true });
for (const file of await readdir(referencePath)) {
    if (file.endsWith('.md')) await unlink(path.join(referencePath, file));
}

const navigationByCategory = new Map();
for (const tool of tools) {
    const fragmentFile = path.join(fragmentsPath, `${tool.className}.md`);
    try {
        await readFile(fragmentFile, 'utf8');
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        await writeFile(fragmentFile, `<!-- Add human-authored usage notes for ${tool.name}; this file is merged into the generated reference. -->\n`);
    }
    const fragment = (await readFile(fragmentFile, 'utf8')).trim();
    const page = renderToolPage(tool).replace(
        `<!-- Content from docs/tools/fragments/${tool.className}.md is merged below. -->`,
        fragment
    );
    await writeFile(path.join(referencePath, `${tool.className}.md`), page);
    const categoryTools = navigationByCategory.get(tool.category) ?? [];
    categoryTools.push(`- <img src="/tool-icons/${tool.iconAsset}" alt="" width="32" height="32" style="vertical-align: middle"> [${escapeHtml(tool.name)}](/tools/reference/${tool.className}) · \`${tool.className}\` · \`${tool.id}\``);
    navigationByCategory.set(tool.category, categoryTools);
}

const navigation = [...navigationByCategory]
    .sort(([left], [right]) => left.localeCompare(right))
    .flatMap(([category, categoryTools]) => [`## ${escapeHtml(category)}`, '', ...categoryTools, '']);

const index = [
    '# Drawing Tools',
    '',
    'This reference is generated by loading the registered drawing-tool classes through Vite SSR. Input metadata and defaults come from instantiated model objects; output shapes come from executing each tool with valid sample model geometry. Add longer explanations to the matching class-named fragment in `docs/tools/fragments/`.',
    '',
    ...navigation,
    ''
].join('\n');
await writeFile(path.join(root, 'docs/tools/index.md'), index);
console.log(`Generated ${tools.length} tool references and preserved ${tools.length} class-named fragments.`);