import { describe, expect, it, vi } from 'vitest';
import { ExpressionBuilderModal } from './expression-builder-modal';
import { ModalDialog } from './modal-dialog';

function findNodes(node: any, predicate: (node: any) => boolean): any[] {
    if (Array.isArray(node)) return node.flatMap(child => findNodes(child, predicate));
    if (!node || typeof node !== 'object') return [];
    return [
        ...(predicate(node) ? [node] : []),
        ...findNodes(node.props?.children, predicate)
    ];
}

function setStateImmediately(modal: ExpressionBuilderModal) {
    modal.setState = ((update: any) => {
        modal.state = {
            ...modal.state,
            ...(typeof update === 'function' ? update(modal.state, modal.props) : update)
        };
    }) as typeof modal.setState;
}

describe('ExpressionBuilderModal', () => {
    it('saves the expression as a parameter and returns its reference', () => {
        const onSave = vi.fn();
        const onSaveAsParameter = vi.fn(() => 'derived');
        const modal = new ExpressionBuilderModal({
            context: { scope: [], items: [] },
            initialExpression: 'params.width * 2',
            onSave,
            onSaveAsParameter,
            onClose: vi.fn()
        });
        setStateImmediately(modal);

        findNodes(modal.render(), node => node.type === 'button' &&
            node.props.class === 'expression-builder-save-as-parameter')[0].props.onClick();
        findNodes(modal.render(), node => node.type === 'input' &&
            node.props.type === 'text')[0].props.onInput({ currentTarget: { value: 'derived' } });
        findNodes(modal.render(), node => node.type === 'button' &&
            node.props.class === 'expression-builder-save-parameter')[0].props.onClick();

        expect(onSaveAsParameter).toHaveBeenCalledWith('derived', 'params.width * 2');
        expect(onSave).toHaveBeenCalledWith('params.derived');
    });

    it('keeps the builder open and shows parameter validation errors', () => {
        const onSave = vi.fn();
        const modal = new ExpressionBuilderModal({
            context: { scope: [], items: [] },
            initialExpression: '1 + 2',
            onSave,
            onSaveAsParameter: () => {
                throw new Error('A design parameter named "existing" already exists.');
            },
            onClose: vi.fn()
        });
        setStateImmediately(modal);
        modal.state = { ...modal.state, isSavingAsParameter: true, parameterName: 'existing' };

        findNodes(modal.render(), node => node.type === 'button' &&
            node.props.class === 'expression-builder-save-parameter')[0].props.onClick();

        expect(onSave).not.toHaveBeenCalled();
        expect(findNodes(modal.render(), node => node.type === 'p' &&
            node.props.class === 'expression-builder-parameter-error')[0].props.children)
            .toBe('A design parameter named "existing" already exists.');
    });

    it('cancels parameter creation without closing the builder', () => {
        const onClose = vi.fn();
        const modal = new ExpressionBuilderModal({
            context: { scope: [], items: [] },
            initialExpression: '1 + 2',
            onSave: vi.fn(),
            onSaveAsParameter: vi.fn(),
            onClose
        });
        setStateImmediately(modal);
        modal.state = { ...modal.state, isSavingAsParameter: true, parameterName: 'draft' };

        findNodes(modal.render(), node => node.type === 'button' &&
            node.props.class === 'expression-builder-cancel-parameter')[0].props.onClick();

        expect(modal.state.isSavingAsParameter).toBe(false);
        expect(modal.state.parameterName).toBe('');
        expect(onClose).not.toHaveBeenCalled();
    });

    it('uses the shared Close button to dismiss the builder overlay', () => {
        const onClose = vi.fn();
        const modal = new ExpressionBuilderModal({
            context: { scope: [], items: [] },
            initialExpression: '1 + 2',
            onSave: vi.fn(),
            onClose
        });
        const dialogProps = (modal.render() as any).props;
        const dialog = new ModalDialog(dialogProps);
        const closeButton = findNodes(dialog.render(), node =>
            node.type === 'button' && node.props.class === 'modal-dialog-close'
        )[0];

        expect(closeButton.props.children).toBe('Close');
        expect(closeButton.props['aria-label']).toBe('Close');
        closeButton.props.onClick();
        expect(onClose).toHaveBeenCalledOnce();
    });

    it('does not offer parameter creation outside the inspector', () => {
        const modal = new ExpressionBuilderModal({
            context: { scope: [], items: [] },
            initialExpression: '1 + 2',
            onSave: vi.fn(),
            onClose: vi.fn()
        });

        expect(findNodes(modal.render(), node => node.type === 'button' &&
            node.props.class === 'expression-builder-save-as-parameter')).toHaveLength(0);
    });
});
