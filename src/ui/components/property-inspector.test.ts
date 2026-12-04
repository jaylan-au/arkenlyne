import { describe, expect, it } from 'vitest';
import { DrawnDesignElement, TransformOperationElement } from '../../model/model';
import { ToolTranslateCopy } from '../../model/transform-tools';
import { formatDependencyElementName } from './property-inspector';

describe('dependency element labels', () => {
    it('shows a named element before its ID and uses only the ID when unnamed', () => {
        expect(formatDependencyElementName(new DrawnDesignElement({ id: 'point-1', name: 'Waist point' })))
            .toBe('Waist point (point-1)');
        expect(formatDependencyElementName(new DrawnDesignElement({ id: 'point-2' })))
            .toBe('point-2');
    });

    it('shows a transform operation ID and its transformation type', () => {
        const transform = new TransformOperationElement({
            id: 'operation-1',
            name: 'TTRANSLATE',
            operationToolId: 'TTRANSLATE'
        });
        transform.designServices = {
            toolLibrary: [new ToolTranslateCopy('TTRANSLATE')]
        } as never;

        expect(formatDependencyElementName(transform)).toBe('operation-1 — Translate Copy');

        transform.name = 'Move pattern';
        expect(formatDependencyElementName(transform)).toBe('Move pattern (operation-1) — Translate Copy');
    });
});
