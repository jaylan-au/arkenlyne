import { describe, expect, it } from 'vitest';
import { PatternPieceElement, PrintedOutputOptions } from './model';
import { createAssemblyInstructionsPdf } from './assembly-instructions-pdf';
import { resolveParameterTextTemplate } from './text-templates';

describe('assembly instructions PDF', () => {
    it('includes all piece names and quantities with the ordered instructions and notes', async () => {
        const pdf = createAssemblyInstructionsPdf({
            designName: 'Sample Garment',
            instructions: ['Join the shoulder seams.', 'Attach the sleeves.'],
            notes: 'Press seams as you go.',
            pieces: [
                new PatternPieceElement({ id: 'sleeve-piece', name: 'Sleeve', quantity: 2, includeInPrint: false }),
                new PatternPieceElement({ id: 'body-piece', name: 'Body', quantity: 1 })
            ],
            options: new PrintedOutputOptions()
        });
        const output = await pdf.text();

        expect(output.startsWith('%PDF-')).toBe(true);
        expect(output).toContain('Sample Garment');
        expect(output).toContain('Sleeve');
        expect(output).toContain('Body');
        expect(output.indexOf('(2) Tj')).toBeLessThan(output.indexOf('(Sleeve) Tj'));
        expect(output).toContain('Join the shoulder seams.');
        expect(output).toContain('Attach the sleeves.');
        expect(output).toContain('Press seams as you go.');
        expect(output).toContain('Page 1 of 1');
    });

    it('continues long instruction lists onto additional pages', async () => {
        const pdf = createAssemblyInstructionsPdf({
            designName: 'Long instructions',
            instructions: Array.from({ length: 100 }, (_value, index) => `Step ${index + 1}: assemble the next section.`),
            notes: '',
            pieces: [],
            options: new PrintedOutputOptions()
        });
        const output = await pdf.text();
        const pageCount = output.match(/\/Type \/Page\b/g)?.length ?? 0;

        expect(pageCount).toBeGreaterThan(1);
        expect(output).toContain('Page 1 of');
    });

    it('resolves parameter templates for assembly instruction output and preserves unavailable tokens', () => {
        expect(resolveParameterTextTemplate(
            'Cut {{params.waist}} cm of fabric; check {{params.missing}}.',
            { waist: 96 }
        )).toEqual({
            value: 'Cut 96 cm of fabric; check {{params.missing}}.',
            errors: ['Parameter "missing" is unavailable.']
        });
    });

    it('rejects page dimensions that cannot fit printable content', () => {
        expect(() => createAssemblyInstructionsPdf({
            designName: 'Invalid page',
            instructions: [],
            notes: '',
            pieces: [],
            options: new PrintedOutputOptions({
                margins: { top: 150, bottom: 150, left: 10, right: 10 }
            })
        })).toThrow(/too little room/);
    });
});
