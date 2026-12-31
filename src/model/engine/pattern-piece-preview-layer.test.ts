import { type Svg } from '@svgdotjs/svg.js';
import { describe, expect, it, vi } from 'vitest';
import { BoundingBox2D, Point2D } from '../geometry';
import { PatternPieceElement } from '../model';
import { PatternPiecePreviewLayer } from './pattern-piece-preview-layer';

describe('PatternPiecePreviewLayer', () => {
    it('renders a fitted piece name at the center of its boundary', () => {
        const piece = new PatternPieceElement({
            id: 'sleeve',
            name: 'Sleeve'
        });
        piece.getBoundingBox = () => new BoundingBox2D(new Point2D(0, 0), new Point2D(20, 10));
        const label = {
            font: vi.fn().mockReturnThis(),
            fill: vi.fn().mockReturnThis(),
            attr: vi.fn().mockReturnThis()
        };
        const group = {
            attr: vi.fn().mockReturnThis(),
            text: vi.fn(() => label)
        };
        const previewGroup = {
            id: vi.fn().mockReturnThis(),
            clear: vi.fn(),
            group: vi.fn(() => group)
        };
        const canvas = { group: () => previewGroup } as unknown as Svg;
        const layer = new PatternPiecePreviewLayer();
        layer.attach(canvas);
        layer.setEnabled(true);

        layer.render([piece], undefined, undefined, undefined, undefined);

        expect(group.text).toHaveBeenCalledWith('Sleeve');
        expect(label.font).toHaveBeenCalledWith({ family: 'sans-serif', size: 2.5 });
        expect(label.attr).toHaveBeenCalledWith(expect.objectContaining({
            x: 10,
            y: 5.75,
            'text-anchor': 'middle',
            'data-role': 'piece-name-label'
        }));
    });
});
