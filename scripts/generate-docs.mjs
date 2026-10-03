import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptsDirectory = path.dirname(fileURLToPath(import.meta.url));
for (const script of ['generate-expression-function-docs.mjs', 'generate-tool-docs-runtime.mjs']) {
    execFileSync(process.execPath, [path.join(scriptsDirectory, script)], { stdio: 'inherit' });
}