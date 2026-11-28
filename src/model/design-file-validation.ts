export const CURRENT_DESIGN_FILE_FORMAT_VERSION = 2;

const MAX_REPORTED_ISSUES = 5;
const ELEMENT_TYPES = new Set([
    'drawn-design-element',
    'transform-operation-element',
    'design-parameter-element',
    'pattern-piece-element'
]);

export interface DesignFileValidationIssue {
    path: string;
    message: string;
}

type IssueSink = (path: string, message: string) => void;

const isRecord = (value: unknown): value is Record<string, any> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string =>
    typeof value === 'string' && value.trim().length > 0;

const isOptionalRecord = (value: unknown): boolean => value === undefined || value === null || isRecord(value);

function checkArray(value: unknown, path: string, required: boolean, add: IssueSink): value is any[] {
    if (value === undefined) {
        if (required) add(path, 'Is required and must be a list.');
        return false;
    }
    if (!Array.isArray(value)) {
        add(path, 'Must be a list.');
        return false;
    }
    return true;
}

function checkUniqueIds(ids: unknown[], path: string, add: IssueSink): void {
    const seen = new Set<unknown>();
    ids.forEach((id, index) => {
        if (seen.has(id)) add(`${path}[${index}]`, `Duplicate id "${String(id)}".`);
        seen.add(id);
    });
}

function checkBoards(data: Record<string, any>, add: IssueSink): Set<string> | undefined {
    if (!checkArray(data.designBoards, 'designBoards', true, add)) return undefined;
    const requiresBoardIds = data.formatVersion === CURRENT_DESIGN_FILE_FORMAT_VERSION;
    const boardIds = new Set<string>();
    const boardPrefixes: unknown[] = [];
    const persistentBoardIds: unknown[] = [];
    data.designBoards.forEach((board, index) => {
        const path = `designBoards[${index}]`;
        if (!isRecord(board)) return add(path, 'Must be an object.');
        if (!isNonEmptyString(board.idPrefix)) return add(`${path}.idPrefix`, 'Must be a non-empty string.');
        boardPrefixes.push(board.idPrefix);
        if (board.id !== undefined) {
            if (!isNonEmptyString(board.id)) add(`${path}.id`, 'Must be a non-empty string.');
            else persistentBoardIds.push(board.id);
        } else if (requiresBoardIds) {
            add(`${path}.id`, 'Must be a non-empty string.');
        }
        const referenceId = requiresBoardIds ? board.id : board.idPrefix;
        if (isNonEmptyString(referenceId)) boardIds.add(referenceId);
    });
    checkUniqueIds(boardPrefixes, 'designBoards', add);
    checkUniqueIds(persistentBoardIds, 'designBoards.id', add);
    return boardIds;
}

function checkLayersAndStyles(data: Record<string, any>, add: IssueSink): void {
    if (checkArray(data.layers, 'layers', false, add)) {
        data.layers.forEach((layer, index) => {
            if (!isRecord(layer) || !isNonEmptyString(layer.layerName)) {
                add(`layers[${index}].layerName`, 'Must be a non-empty string.');
            }
        });
    }
    if (checkArray(data.styles, 'styles', false, add)) {
        data.styles.forEach((style, index) => {
            const path = `styles[${index}]`;
            if (!isRecord(style) || !isNonEmptyString(style.styleName)) {
                return add(`${path}.styleName`, 'Must be a non-empty string.');
            }
            if (!isRecord(style.styleDescriptor)) add(`${path}.styleDescriptor`, 'Must be an object.');
        });
    }
}

function checkPathItems(items: unknown, path: string, add: IssueSink, references: { path: string; id: string }[]): void {
    if (!checkArray(items, path, false, add)) return;
    items.forEach((item, index) => {
        const itemPath = `${path}[${index}]`;
        if (!isRecord(item) || !isNonEmptyString(item.elementId)) {
            return add(`${itemPath}.elementId`, 'Must be a non-empty string.');
        }
        if (!isNonEmptyString(item.kind)) add(`${itemPath}.kind`, 'Must be a non-empty string.');
        references.push({ path: `${itemPath}.elementId`, id: item.elementId });
    });
}

function checkElement(
    element: Record<string, any>,
    path: string,
    boardIds: Set<string> | undefined,
    add: IssueSink,
    references: { path: string; id: string }[]
): void {
    if (element.orderInDesign !== undefined && !Number.isFinite(element.orderInDesign)) {
        add(`${path}.orderInDesign`, 'Must be a number.');
    }
    if (boardIds && element.boardId !== undefined && element.boardId !== null && !boardIds.has(element.boardId)) {
        add(`${path}.boardId`, `Refers to design board "${String(element.boardId)}", which is not in the file.`);
    }

    if (element.type === 'drawn-design-element') {
        if (!isNonEmptyString(element.drawingToolId)) add(`${path}.drawingToolId`, 'Must be a non-empty string.');
        if (!isOptionalRecord(element.outputShape)) add(`${path}.outputShape`, 'Must be an object.');
        if (element.inputParameters !== undefined) checkArray(element.inputParameters, `${path}.inputParameters`, false, add);
    } else if (element.type === 'transform-operation-element') {
        if (!isNonEmptyString(element.operationToolId)) add(`${path}.operationToolId`, 'Must be a non-empty string.');
        for (const key of ['sourceElementIds', 'referenceElementIds'] as const) {
            if (!checkArray(element[key], `${path}.${key}`, false, add)) continue;
            element[key].forEach((id: unknown, index: number) => {
                if (!isNonEmptyString(id)) return add(`${path}.${key}[${index}]`, 'Must be a non-empty string.');
                references.push({ path: `${path}.${key}[${index}]`, id });
            });
        }
    } else if (element.type === 'design-parameter-element') {
        if (element.valueExpression === undefined || element.valueExpression === null) {
            add(`${path}.valueExpression`, 'Is required.');
        }
    } else if (element.type === 'pattern-piece-element') {
        if (checkArray(element.boundarySegments, `${path}.boundarySegments`, false, add)) {
            checkPathItems(element.boundarySegments, `${path}.boundarySegments`, add, references);
        }
        if (element.boundaryStyleName !== undefined && typeof element.boundaryStyleName !== 'string') {
            add(`${path}.boundaryStyleName`, 'Must be a string.');
        }
        if (element.seamAllowanceEnabled !== undefined && typeof element.seamAllowanceEnabled !== 'boolean') {
            add(`${path}.seamAllowanceEnabled`, 'Must be a boolean.');
        }
        if (element.mirrorCopy !== undefined && typeof element.mirrorCopy !== 'boolean') {
            add(`${path}.mirrorCopy`, 'Must be a boolean.');
        }
        if (element.allowCompactionSlicing !== undefined && typeof element.allowCompactionSlicing !== 'boolean') {
            add(`${path}.allowCompactionSlicing`, 'Must be a boolean.');
        }
        for (const field of ['seamAllowanceMm', 'seamAllowanceCornerRadiusMm'] as const) {
            if (element[field] !== undefined &&
                (typeof element[field] !== 'number' || !Number.isFinite(element[field]) || element[field] < 0)) {
                add(`${path}.${field}`, 'Must be a finite, nonnegative measurement.');
            }
        }
        if (element.seamAllowanceStyleName !== undefined && typeof element.seamAllowanceStyleName !== 'string') {
            add(`${path}.seamAllowanceStyleName`, 'Must be a string.');
        }
        if (checkArray(element.features, `${path}.features`, false, add)) {
            element.features.forEach((feature: unknown, index: number) => {
                const featurePath = `${path}.features[${index}]`;
                if (!isRecord(feature)) return add(featurePath, 'Must be an object.');
                checkPathItems(feature.pathItems, `${featurePath}.pathItems`, add, references);
            });
        }
    }
}

export function validateDesignFileData(data: unknown): DesignFileValidationIssue[] {
    const issues: DesignFileValidationIssue[] = [];
    const add: IssueSink = (path, message) => issues.push({ path, message });

    if (!isRecord(data)) {
        add('$', 'The file must contain a JSON object describing a design.');
        return issues;
    }

    const version = data.formatVersion;
    if (version !== undefined && (!Number.isInteger(version) || version < 1)) {
        add('formatVersion', 'Must be a positive whole number.');
    } else if (version > CURRENT_DESIGN_FILE_FORMAT_VERSION) {
        add('formatVersion', `Format version ${version} is newer than the supported version ${CURRENT_DESIGN_FILE_FORMAT_VERSION}.`);
    }

    const boardIds = checkBoards(data, add);
    checkLayersAndStyles(data, add);

    const references: { path: string; id: string }[] = [];
    if (!checkArray(data.designElements, 'designElements', true, add)) return issues;

    const elementIds: string[] = [];
    data.designElements.forEach((element, index) => {
        const path = `designElements[${index}]`;
        if (!isRecord(element)) return add(path, 'Must be an object.');
        if (!isNonEmptyString(element.id)) add(`${path}.id`, 'Must be a non-empty string.');
        else elementIds.push(element.id);
        if (!ELEMENT_TYPES.has(element.type)) {
            return add(`${path}.type`, `Unknown design element type "${String(element.type)}".`);
        }
        checkElement(element, path, boardIds, add, references);
    });
    checkUniqueIds(elementIds, 'designElements', add);

    const existingIds = new Set(elementIds);
    for (const reference of references) {
        if (!existingIds.has(reference.id)) {
            add(reference.path, `Refers to design element "${reference.id}", which is not in the file.`);
        }
    }

    return issues;
}

export function assertValidDesignFileData(data: unknown): void {
    const issues = validateDesignFileData(data);
    if (!issues.length) return;
    const reported = issues.slice(0, MAX_REPORTED_ISSUES).map(issue => `${issue.path}: ${issue.message}`);
    const remaining = issues.length - reported.length;
    const suffix = remaining > 0 ? ` (and ${remaining} more)` : '';
    throw new Error(`Invalid design file. ${reported.join(' ')}${suffix}`);
}
