import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputPath = path.join(root, 'docs/expression-functions.md');
const vite = await createServer({
    server: { middlewareMode: true },
    appType: 'custom'
});

function escapeMarkdown(value) {
    return String(value).replaceAll('|', '\\|').replaceAll('\n', ' ');
}

try {
    const { STANDARD_EXPRESSION_FUNCTIONS } = await vite.ssrLoadModule('/src/model/standard-expression-functions.ts');
    if (!STANDARD_EXPRESSION_FUNCTIONS.length) throw new Error('No standard expression functions were exported.');

    const sections = STANDARD_EXPRESSION_FUNCTIONS.map(definition => {
        const parameterRows = definition.parameters?.length
            ? [
                '| Parameter | Type | Optional | Default | Description |',
                '| --- | --- | --- | --- | --- |',
                ...definition.parameters.map(parameter =>
                    `| \`${escapeMarkdown(parameter.name)}\` | ${escapeMarkdown(parameter.type ?? 'number')} | ${parameter.optional ? 'Yes' : 'No'} | ${parameter.defaultValue === undefined ? 'None' : `\`${escapeMarkdown(parameter.defaultValue)}\``} | ${escapeMarkdown(parameter.description)} |`
                )
            ].join('\n')
            : 'Parameter descriptions have not been added for this function yet.';
        const examples = definition.examples?.length
            ? definition.examples.flatMap(example => [
                `- \`${escapeMarkdown(example.expression)}\`${example.description ? `: ${escapeMarkdown(example.description)}` : ''}`
            ])
            : ['No examples have been added for this function yet.'];

        return [
            `## ${escapeMarkdown(definition.displayName)}`,
            '',
            `**Expression name:** \`cad.${escapeMarkdown(definition.path)}\`<br>`,
            `**Signature:** \`cad.${escapeMarkdown(definition.signature)}\``,
            '',
            escapeMarkdown(definition.description ?? ''),
            '',
            '### Parameters',
            '',
            parameterRows,
            '',
            '### Examples',
            '',
            ...examples,
            ''
        ].join('\n');
    });

    const page = [
        '# Custom Expression Functions',
        '',
        'These functions are registered by Pattern CAD and are called through the `cad` namespace. The reference is generated from the function definitions in `src/model/standard-expression-functions.ts`.',
        '',
        'Use an expression prefix when entering one in a regular numeric field, for example `=cad.bendAllowance(90, 3, 2)`. In the Expression Builder, enter the expression without the leading `=`; saving adds the prefix.',
        '',
        '[Expressions guide](/expressions) · [Expression Builder guide](/expression-builder)',
        '',
        ...sections,
        '## Related references',
        '',
        '- [Expressions guide](/expressions)',
        '- [Expression Builder guide](/expression-builder)',
        '- [Math.js function reference](https://mathjs.org/docs/reference/functions.html) lists built-in functions evaluated by the app. These are not included in this custom-function list or the builder suggestions.'
    ].join('\n');

    await mkdir(path.dirname(outputPath), { recursive: true });
    await writeFile(outputPath, `${page}\n`);
    console.log(`Generated documentation for ${STANDARD_EXPRESSION_FUNCTIONS.length} custom expression functions.`);
} finally {
    await vite.close();
}