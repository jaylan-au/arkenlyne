import { PatternEngine } from './engine';
import {
    DesignElement,
    DesignParameterElement,
    DesignStyle,
    DrawingTool,
    DrawnDesignElement,
    FontFaceProperties,
    LineStyleDescriptor,
    PatternPieceElement,
    PatternPieceFeature,
    PatternPiecePathItem,
    ToolInputParameterType,
    TransformOperationElement
} from './model';
import { validatePatternPieceBoundary, validatePatternPieceFeaturePath } from './pattern-piece-geometry';
import { normalizePatternPieceItemKind } from './pattern-piece-model';
import { Arc2D, isBezierPathShape, isPrintedMarkerPointShape, Polyline2D, ReferencePoint2D, Text2D } from './shapes';
import { ValueExpression } from './value-expression';

export const BROWSER_AGENT_API_VERSION = '2.0.0';
export const BROWSER_AGENT_API_CHANGE_EVENT = 'arkenlyne:design-changed';

export function shouldEnableBrowserAgentApi(search: string): boolean {
    return new URLSearchParams(search).get('agentapi') === '1';
}

export type BrowserAgentResult<T> =
    | { ok: true; value: T }
    | { ok: false; error: { name: string; message: string } };

type PathItemInput = {
    elementId: string;
    kind: PatternPiecePathItem['kind'] | 'arc-wave';
    direction?: PatternPiecePathItem['direction'];
};

function respond<T>(action: () => T): BrowserAgentResult<T> {
    try {
        return { ok: true, value: action() };
    } catch (error) {
        return {
            ok: false,
            error: {
                name: error instanceof Error ? error.name : 'Error',
                message: error instanceof Error ? error.message : String(error)
            }
        };
    }
}

function toJsonValue(value: unknown, seen = new WeakSet<object>(), depth = 0): unknown {
    if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value;
    if (value === undefined) return null;
    if (value instanceof ValueExpression) return value.getExpressionString();
    if (value instanceof DesignElement) return { id: value.id, name: value.name };
    if (Array.isArray(value)) return value.map(item => toJsonValue(item, seen, depth + 1));
    if (typeof value !== 'object' || depth > 6) return null;
    if (seen.has(value)) return '[Circular]';
    seen.add(value);
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
        if (key === 'designServices' || key === 'designBoard' || key === 'drawingTool') continue;
        if (typeof item !== 'function') result[key] = toJsonValue(item, seen, depth + 1);
    }
    seen.delete(value);
    return result;
}

function describeElement(element: DesignElement): Record<string, unknown> {
    if (element instanceof DrawnDesignElement) {
        return {
            id: element.id,
            name: element.name,
            type: 'drawn',
            toolId: element.drawingTool?.id ?? element.drawingToolId,
            boardId: element.designBoard?.id ?? null,
            outputShapeType: element.outputShapeType ?? null,
            outputShape: toJsonValue(element.outputShape),
            inputs: element.inputParameters.map(input => ({ id: input.id, value: toJsonValue(input.value) }))
        };
    }
    if (element instanceof PatternPieceElement) {
        return {
            id: element.id,
            name: element.name,
            type: 'pattern-piece',
            boardId: element.designBoard?.id ?? null,
            quantity: element.quantity,
            visible: element.visible,
            includeInPrint: element.includeInPrint,
            allowCompactionSlicing: element.allowCompactionSlicing,
            boundaryStyleName: element.boundaryStyleName,
            translationX: element.translationX,
            translationY: element.translationY,
            seamAllowanceEnabled: element.seamAllowanceEnabled,
            seamAllowanceMm: element.seamAllowanceMm,
            seamAllowanceCornerRadiusMm: element.seamAllowanceCornerRadiusMm,
            seamAllowanceStyleName: element.seamAllowanceStyleName,
            mirrorCopy: element.mirrorCopy,
            boundarySegments: toJsonValue(element.boundarySegments),
            features: toJsonValue(element.features)
        };
    }
    if (element instanceof DesignParameterElement) {
        return {
            id: element.id,
            name: element.name,
            description: element.description,
            type: 'design-parameter',
            expression: element.valueExpression.getExpressionString(),
            value: element.valueExpression.lastEvaluatedValue ?? null
        };
    }
    if (element instanceof TransformOperationElement) {
        return {
            id: element.id,
            name: element.name,
            type: 'transform-operation',
            operationToolId: element.operationToolId,
            sourceElementIds: element.sourceElements.map(item => item.id),
            referenceElementIds: element.referenceElements.map(item => item.id),
            parameters: toJsonValue(element.parameters)
        };
    }
    return { id: element.id, name: element.name, type: element.constructor.name };
}

function getElement(engine: PatternEngine, id: string): DesignElement {
    const element = engine.currentDesignFile?.designElements.find(item => item.id === id);
    if (!element) throw new Error(`Design element "${id}" was not found.`);
    return element;
}

function getDrawnElement(engine: PatternEngine, id: string): DrawnDesignElement {
    const element = getElement(engine, id);
    if (!(element instanceof DrawnDesignElement)) throw new Error(`Design element "${id}" is not a drawable element.`);
    return element;
}

function resolveInputValue(
    engine: PatternEngine,
    tool: DrawingTool,
    parameterId: string,
    input: unknown,
    scopeElementId: string
): unknown {
    const parameter = tool.getToolParameters().find(item => item.id === parameterId);
    if (!parameter) throw new Error(`Tool "${tool.id}" has no input named "${parameterId}".`);
    const resolveOne = (value: unknown): DrawnDesignElement => {
        if (value && typeof value === 'object' && 'anchorId' in value) {
            throw new Error('Named reference-point anchors are not available yet; pass the owning element ID only.');
        }
        const id = typeof value === 'string'
            ? value
            : value && typeof value === 'object' && 'elementId' in value
                ? String((value as { elementId: unknown }).elementId)
                : '';
        const element = getDrawnElement(engine, id);
        const scope = engine.designServices.getElementsInScopeForElementId(scopeElementId);
        if (!scope.some(item => item.id === element.id)) {
            throw new Error(`Element "${id}" is outside the scope of "${scopeElementId}".`);
        }
        if (parameter.acceptedOutputShapeType && element.outputShapeType !== parameter.acceptedOutputShapeType) {
            throw new Error(`Input "${parameter.name}" requires ${parameter.acceptedOutputShapeType} output.`);
        }
        return element;
    };

    switch (parameter.inputType) {
        case ToolInputParameterType.REFERENCEPOINT: {
            const element = resolveOne(input);
            if (!element.hasReferencePoint()) throw new Error(`Element "${element.id}" has no reference point.`);
            return element;
        }
        case ToolInputParameterType.DESIGN_ELEMENT:
            return resolveOne(input);
        case ToolInputParameterType.DESIGN_ELEMENTS:
            if (!Array.isArray(input)) throw new Error(`Input "${parameter.name}" must be an array of element IDs.`);
            return input.map(resolveOne);
        case ToolInputParameterType.NUMBER:
            if (typeof input === 'number' && Number.isFinite(input)) return input;
            if (typeof input === 'string' && parameter.acceptsExpression) return input;
            throw new Error(`Input "${parameter.name}" must be a finite number${parameter.acceptsExpression ? ' or expression string' : ''}.`);
        case ToolInputParameterType.STRING:
            if (typeof input !== 'string') throw new Error(`Input "${parameter.name}" must be a string.`);
            return input;
        case ToolInputParameterType.BOOLEAN:
            if (typeof input !== 'boolean') throw new Error(`Input "${parameter.name}" must be a boolean.`);
            return input;
        case ToolInputParameterType.SELECT:
            if (parameter.options?.length && !parameter.options.some(option =>
                (typeof option === 'object' && option !== null ? (option as { value?: unknown }).value : option) === input
            )) throw new Error(`Input "${parameter.name}" is not one of its available choices.`);
            return input;
        default:
            throw new Error(`Input "${parameter.name}" uses an unsupported input type.`);
    }
}

function normalizePathItems(engine: PatternEngine, items: PathItemInput[]): PatternPiecePathItem[] {
    if (!Array.isArray(items)) throw new Error('Path items must be an array.');
    return items.map((item, index) => {
        if (!item || typeof item.elementId !== 'string') throw new Error(`Path item ${index + 1} requires an elementId.`);
        const kind = normalizePatternPieceItemKind(item.kind);
        if (item.direction !== undefined && kind !== 'arc' && kind !== 'polyline' && kind !== 'bezier') throw new Error(`Path item ${index + 1} can only set a direction for paths.`);
        if (item.direction !== undefined && item.direction !== 'forward' && item.direction !== 'reverse') {
            throw new Error(`Path item ${index + 1} has an invalid direction.`);
        }
        const element = getDrawnElement(engine, item.elementId);
        const shape = element.outputShape;
        const validKind = kind === 'point'
            ? shape instanceof ReferencePoint2D
            : kind === 'arc'
                ? shape instanceof Arc2D
                : kind === 'polyline'
                    ? shape instanceof Polyline2D
                    : kind === 'bezier'
                        ? isBezierPathShape(shape)
                        : kind === 'text'
                            ? shape instanceof Text2D
                            : kind === 'marker' && isPrintedMarkerPointShape(shape);
        if (!validKind) throw new Error(`Path item ${index + 1} kind does not match element "${item.elementId}".`);
        return {
            elementId: element.id,
            kind,
            direction: kind === 'arc' || kind === 'polyline' || kind === 'bezier' ? item.direction ?? 'forward' : undefined,
            element
        } as PatternPiecePathItem;
    });
}


function notifyChanged(): void {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(BROWSER_AGENT_API_CHANGE_EVENT));
}

function withChange<T>(action: () => T): BrowserAgentResult<T> {
    return respond(() => {
        const result = action();
        notifyChanged();
        return result;
    });
}

export function createBrowserAgentApi(engine: PatternEngine) {
    const api = {
        version: BROWSER_AGENT_API_VERSION,
        capabilities: () => respond(() => [
            'design.inspect', 'tools.discover', 'elements.create', 'elements.update', 'elements.delete',
            'parameters.manage', 'transforms.create', 'pieces.manage', 'settings.manage', 'files.save', 'files.load'
        ]),
        design: {
            get: () => respond(() => {
                const file = engine.currentDesignFile;
                if (!file) throw new Error('No current design file is set.');
                return {
                    designName: file.designName,
                    boards: file.designBoards.map(board => ({ id: board.id, name: board.boardName })),
                    styles: file.styles.map(style => ({ name: style.styleName, descriptor: toJsonValue(style.styleDescriptor) })),
                    elements: file.designElements.map(describeElement)
                };
            })
        },
        tools: {
            list: () => respond(() => engine.getToolLibrary().map(tool => ({
                id: tool.id,
                name: tool.name,
                description: tool.description,
                category: tool.category,
                visible: tool.isPaletteVisible,
                parameters: tool.getToolParameters().map(parameter => ({
                    id: parameter.id,
                    name: parameter.name,
                    inputType: parameter.inputType,
                    required: parameter.required,
                    defaultValue: toJsonValue(parameter.defaultValue),
                    description: parameter.description,
                    acceptsExpression: parameter.acceptsExpression,
                    acceptsParameterTemplates: parameter.acceptsParameterTemplates,
                    options: toJsonValue(parameter.options),
                    acceptedOutputShapeType: parameter.acceptedOutputShapeType ?? null
                }))
            }))),
            create: (toolId: string, inputs: Record<string, unknown>, options: {
                name?: string;
                boardId?: string;
                styleName?: string;
                layerName?: string;
            } = {}) => withChange(() => {
                const tool = engine.getToolLibrary().find(item => item.id === toolId);
                if (!tool) throw new Error(`Tool "${toolId}" was not found.`);
                if (['TTRANSLATE', 'TROTATE', 'TTRANSLATEANDROTATE', 'TREFLECT', 'TTRANSLATED'].includes(toolId)) {
                    throw new Error('Use transforms.create for translate, rotate, and reflect operations.');
                }
                const file = engine.currentDesignFile;
                if (!file) throw new Error('No current design file is set.');
                const board = options.boardId
                    ? file.designBoards.find(item => item.id === options.boardId)
                    : engine.currentDesignBoard;
                if (!board) throw new Error(options.boardId ? `Board "${options.boardId}" was not found.` : 'No current design board is set.');
                const element = engine.startNewDesignElement(tool, board);
                if (!(element instanceof DrawnDesignElement)) throw new Error(`Tool "${toolId}" did not create a drawable element.`);
                try {
                    const resolvedInputs = Object.entries(inputs ?? {}).map(([id, value]) =>
                        [id, resolveInputValue(engine, tool, id, value, element.id)] as const
                    );
                    const missing = tool.getToolParameters().filter(parameter => parameter.required &&
                        !resolvedInputs.some(([id]) => id === parameter.id) &&
                        !element.inputParameters.some(input => input.id === parameter.id && input.value !== undefined));
                    if (missing.length) throw new Error(`Missing required inputs: ${missing.map(item => item.name).join(', ')}.`);
                    if (options.name !== undefined) engine.setDrawnDesignElementName(element.id, options.name);
                    if (options.styleName) {
                        const style = file.styles.find(item => item.styleName === options.styleName);
                        if (!style) throw new Error(`Style "${options.styleName}" was not found.`);
                        element.designStyle = style;
                    }
                    if (options.layerName) engine.assignDesignLayer(element, options.layerName);
                    for (const [id, value] of resolvedInputs) element.setInputParameterValue(id, value, false);
                    engine.applyDataChange(element);
                    return describeElement(element);
                } catch (error) {
                    engine.deleteDesignElement(element);
                    throw error;
                }
            })
        },
        elements: {
            get: (id: string) => respond(() => describeElement(getElement(engine, id))),
            update: (id: string, inputs: Record<string, unknown>, options: { name?: string } = {}) => withChange(() => {
                const element = getDrawnElement(engine, id);
                const tool = element.drawingTool;
                if (!tool) throw new Error(`Element "${id}" has no registered drawing tool.`);
                const resolvedInputs = Object.entries(inputs ?? {}).map(([parameterId, value]) =>
                    [parameterId, resolveInputValue(engine, tool, parameterId, value, element.id)] as const
                );
                if (options.name !== undefined) engine.setDrawnDesignElementName(element.id, options.name);
                for (const [parameterId, value] of resolvedInputs) element.setInputParameterValue(parameterId, value, false);
                engine.applyDataChange(element);
                return describeElement(element);
            }),
            delete: (id: string) => withChange(() => {
                const element = getElement(engine, id);
                if (!engine.deleteDesignElement(element)) throw new Error(`Element "${id}" cannot be deleted while dependants remain.`);
                return { id, deleted: true };
            })
        },
        parameters: {
            list: () => respond(() => (engine.currentDesignFile?.getDesignParameters() ?? []).map(parameter => describeElement(parameter))),
            save: (input: { id?: string; name: string; description?: string; expression: string }) => withChange(() => {
                const id = input.id ?? engine.getNextDesignParameterId();
                return describeElement(engine.saveDesignParameterElement(id, input.name, input.description ?? '', input.expression));
            }),
            delete: (id: string) => withChange(() => {
                const parameter = getElement(engine, id);
                if (!(parameter instanceof DesignParameterElement)) throw new Error(`Element "${id}" is not a design parameter.`);
                if (!engine.deleteDesignParameterElement(parameter)) throw new Error(`Parameter "${id}" cannot be deleted while dependants remain.`);
                return { id, deleted: true };
            })
        },
        transforms: {
            create: (operationToolId: string, sourceElementIds: string[], parameters: Record<string, number | boolean | string>, referenceElementIds: string[] = []) => withChange(() => {
                const sources = sourceElementIds.map(id => getDrawnElement(engine, id));
                const references = referenceElementIds.map(id => getDrawnElement(engine, id));
                return engine.createTransformedCopies(operationToolId, sources, parameters, references).map(describeElement);
            })
        },
        pieces: {
            list: () => respond(() => (engine.currentDesignFile?.designElements ?? [])
                .filter((element): element is PatternPieceElement => element instanceof PatternPieceElement)
                .map(describeElement)),
            create: (name: string, boardId?: string) => withChange(() => {
                const file = engine.currentDesignFile;
                if (!file) throw new Error('No current design file is set.');
                const board = boardId
                    ? file.designBoards.find(item => item.id === boardId)
                    : engine.currentDesignBoard;
                if (!board) throw new Error(boardId ? `Board "${boardId}" was not found.` : 'No current design board is set.');
                return describeElement(file.addPatternPieceElement(name, board));
            }),
            update: (id: string, changes: Record<string, unknown>) => withChange(() => {
                const element = getElement(engine, id);
                if (!(element instanceof PatternPieceElement)) throw new Error(`Element "${id}" is not a pattern piece.`);
                const allowed = new Set([
                    'name', 'quantity', 'visible', 'includeInPrint', 'allowCompactionSlicing', 'translationX', 'translationY',
                    'seamAllowanceEnabled', 'seamAllowanceMm', 'seamAllowanceCornerRadiusMm',
                    'seamAllowanceStyleName', 'mirrorCopy', 'boundaryStyleName', 'boundarySegments', 'features'
                ]);
                for (const key of Object.keys(changes)) if (!allowed.has(key)) throw new Error(`Pattern piece field "${key}" cannot be updated through this API.`);
                const updates: Partial<PatternPieceElement> = {};
                if (changes.name !== undefined) {
                    if (typeof changes.name !== 'string') throw new Error('Piece name must be a string.');
                    updates.name = changes.name;
                }
                if (changes.quantity !== undefined) {
                    if (!Number.isInteger(changes.quantity) || Number(changes.quantity) < 1) throw new Error('Piece quantity must be a positive integer.');
                    updates.quantity = Number(changes.quantity);
                }
                if (changes.visible !== undefined) {
                    if (typeof changes.visible !== 'boolean') throw new Error('Piece visible must be a boolean.');
                    updates.visible = changes.visible;
                }
                if (changes.includeInPrint !== undefined) {
                    if (typeof changes.includeInPrint !== 'boolean') throw new Error('Piece includeInPrint must be a boolean.');
                    updates.includeInPrint = changes.includeInPrint;
                }
                if (changes.allowCompactionSlicing !== undefined) {
                    if (typeof changes.allowCompactionSlicing !== 'boolean') throw new Error('Piece allowCompactionSlicing must be a boolean.');
                    updates.allowCompactionSlicing = changes.allowCompactionSlicing;
                }
                if (changes.boundaryStyleName !== undefined) {
                    if (typeof changes.boundaryStyleName !== 'string') throw new Error('Piece boundary style name must be a string.');
                    updates.boundaryStyleName = changes.boundaryStyleName;
                }
                const mirrorCopy = changes.mirrorCopy === undefined
                    ? element.mirrorCopy
                    : changes.mirrorCopy;
                if (typeof mirrorCopy !== 'boolean') throw new Error('Piece mirror copy must be a boolean.');
                if (changes.mirrorCopy !== undefined) updates.mirrorCopy = mirrorCopy;
                for (const key of ['translationX', 'translationY'] as const) {
                    if (changes[key] !== undefined) {
                        if (typeof changes[key] !== 'number' || !Number.isFinite(changes[key])) throw new Error(`Piece ${key} must be a finite number.`);
                        updates[key] = changes[key] as number;
                    }
                    if (changes.seamAllowanceEnabled !== undefined) {
                        if (typeof changes.seamAllowanceEnabled !== 'boolean') throw new Error('Piece seam allowance enabled must be a boolean.');
                        updates.seamAllowanceEnabled = changes.seamAllowanceEnabled;
                    }
                    for (const key of ['seamAllowanceMm', 'seamAllowanceCornerRadiusMm'] as const) {
                        if (changes[key] !== undefined) {
                            if (typeof changes[key] !== 'number' || !Number.isFinite(changes[key]) || changes[key] < 0) {
                                throw new Error(`Piece ${key} must be a finite, nonnegative measurement.`);
                            }
                            updates[key] = changes[key] as number;
                        }
                    }
                    if (changes.seamAllowanceStyleName !== undefined) {
                        if (typeof changes.seamAllowanceStyleName !== 'string') {
                            throw new Error('Piece seam allowance style name must be a string.');
                        }
                        updates.seamAllowanceStyleName = changes.seamAllowanceStyleName;
                    }
                }
                const allowGaps = engine.currentDesignFile?.printedOutputOptions.allowLargePatternPieceGaps ?? true;
                if (changes.boundarySegments !== undefined) {
                    const items = normalizePathItems(engine, changes.boundarySegments as PathItemInput[]);
                    const validation = validatePatternPieceBoundary(items, 1, allowGaps, !mirrorCopy);
                    if (!validation.valid) throw new Error(validation.errors.join(' '));
                    updates.boundarySegments = items;
                } else if (changes.mirrorCopy !== undefined) {
                    const validation = validatePatternPieceBoundary(element.boundarySegments, 1, allowGaps, !mirrorCopy);
                    if (!validation.valid) throw new Error(validation.errors.join(' '));
                }
                if (changes.features !== undefined) {
                    if (!Array.isArray(changes.features)) throw new Error('Piece features must be an array.');
                    const features: PatternPieceFeature[] = (changes.features as Array<Record<string, unknown>>).map((feature, index) => {
                        if (!feature || typeof feature !== 'object') throw new Error(`Feature ${index + 1} must be an object.`);
                        if (typeof feature.id !== 'string' || !feature.id) throw new Error(`Feature ${index + 1} requires an id.`);
                        if (typeof feature.styleName !== 'string' || !feature.styleName) throw new Error(`Feature ${index + 1} requires a styleName.`);
                        const pathItems = normalizePathItems(engine, feature.pathItems as PathItemInput[]);
                        const validation = validatePatternPieceFeaturePath(pathItems, 1, allowGaps);
                        if (!validation.valid) throw new Error(validation.errors.join(' '));
                        if (feature.role !== undefined && feature.role !== 'fold' && feature.role !== 'stitch') {
                            throw new Error(`Feature ${index + 1} has an invalid role.`);
                        }
                        return { id: feature.id, styleName: feature.styleName, role: feature.role as PatternPieceFeature['role'], pathItems };
                    });
                    if (new Set(features.map(feature => feature.id)).size !== features.length) throw new Error('Feature IDs must be unique within a piece.');
                    updates.features = features;
                }
                Object.assign(element, updates);
                element.executeOrderedUpdate(false);
                return describeElement(element);
            }),
            delete: (id: string) => withChange(() => {
                const piece = getElement(engine, id);
                if (!(piece instanceof PatternPieceElement)) throw new Error(`Element "${id}" is not a pattern piece.`);
                if (!engine.deleteDesignElement(piece)) throw new Error(`Pattern piece "${id}" cannot be deleted while dependants remain.`);
                return { id, deleted: true };
            })
        },
        settings: {
            saveStyle: (name: string, descriptor: LineStyleDescriptor, existingName?: string) => withChange(() => {
                const style = engine.saveDesignStyle(name, descriptor, existingName);
                return { name: style.styleName, descriptor: toJsonValue(style.styleDescriptor) };
            }),
            deleteStyle: (name: string) => withChange(() => {
                if (!engine.deleteDesignStyle(name)) throw new Error(`Style "${name}" was not found.`);
                return { name, deleted: true };
            }),
            updateFontFormat: (kind: 'elementLabel' | 'textElement', format: Partial<FontFaceProperties>) => withChange(() => {
                const file = engine.currentDesignFile;
                if (!file) throw new Error('No current design file is set.');
                const key = kind === 'elementLabel' ? 'elementLabelFontFormat' : 'textElementFontFormat';
                const next = new FontFaceProperties({ ...file[key], ...format });
                if (!Number.isFinite(next.sizeMm) || next.sizeMm <= 0) throw new Error('Font size must be a positive finite number.');
                file[key] = next;
                if (kind === 'elementLabel') {
                    engine.displayElement.style.setProperty('--element-label-font-family', next.type);
                    engine.displayElement.style.setProperty('--element-label-font-size', `${next.sizeMm}mm`);
                    engine.displayElement.style.setProperty('--element-label-color', next.color);
                }
                engine.refreshDesignElementRendering();
                return toJsonValue(next);
            })
        },
        files: {
            save: () => respond(() => engine.saveDesignFileToJSON()),
            load: (json: string) => withChange(() => {
                const file = engine.loadDesignFileFromJSON(json);
                engine.refreshDesignElementRendering();
                return { designName: file.designName, elementCount: file.designElements.length };
            }),
            newDesign: () => withChange(() => {
                const file = engine.newDesignFile();
                return { designName: file.designName, elementCount: file.designElements.length };
            })
        },
        raw: {} as {
            engine: PatternEngine;
            get design(): PatternEngine['currentDesignFile'];
            get services(): PatternEngine['designServices'];
            get tools(): DrawingTool[];
        }
    };

    Object.defineProperties(api.raw, {
        engine: { enumerable: true, get: () => engine },
        design: { enumerable: true, get: () => engine.currentDesignFile },
        services: { enumerable: true, get: () => engine.designServices },
        tools: { enumerable: true, get: () => engine.getToolLibrary() }
    });

    return api;
}