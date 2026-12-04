import { describe, expect, it, vi } from 'vitest';
import { DrawnDesignElement } from '../../model/model';
import { ElementSearch } from './element-search';

function findNodes(node: any, predicate: (node: any) => boolean): any[] {
    if (Array.isArray(node)) return node.flatMap(child => findNodes(child, predicate));
    if (!node || typeof node !== 'object') return [];
    return [
        ...(predicate(node) ? [node] : []),
        ...findNodes(node.props?.children, predicate)
    ];
}

describe('ElementSearch', () => {
    it('lists errored elements without a zoom action and opens them in the inspector', () => {
        const validElement = new DrawnDesignElement({ id: 'A-1', outputShape: {} as never });
        const erroredElement = new DrawnDesignElement({
            id: 'A-2',
            name: 'Small corner fillet',
            localError: 'Fillet radius is too large.'
        });
        const onZoomToElement = vi.fn();
        const onOpenInInspector = vi.fn();
        const search = new ElementSearch({
            elements: [validElement, erroredElement],
            onZoomToElement,
            onOpenInInspector
        });
        search.setState = ((update: any) => {
            search.state = { ...search.state, ...(typeof update === 'function' ? update(search.state, search.props) : update) };
        }) as typeof search.setState;

        const issueToggle = findNodes(search.render(), node =>
            node.type === 'input' && node.props.type === 'checkbox'
        )[0];
        expect(issueToggle).toBeDefined();
        issueToggle.props.onChange({ currentTarget: { checked: true } });

        const rendered = search.render();
        const zoomButtons = findNodes(rendered, node =>
            node.type === 'button' && node.props.class === 'element-search-result-zoom'
        );
        const openButton = findNodes(rendered, node =>
            node.type === 'button' && node.props.class === 'element-search-result-open'
        )[0];
        expect(zoomButtons).toHaveLength(0);
        expect(openButton.props.children).toBe('Open in inspector');
        expect(findNodes(rendered, node => node.type === 'p' && node.props.class === 'element-search-result-error')[0]
            .props.children).toBe('Fillet radius is too large.');

        openButton.props.onClick();
        expect(onOpenInInspector).toHaveBeenCalledWith(erroredElement);
        expect(onZoomToElement).not.toHaveBeenCalled();
    });
});
