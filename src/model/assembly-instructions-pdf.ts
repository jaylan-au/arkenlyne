import { jsPDF } from 'jspdf';
import { PatternPieceElement, PrintedOutputOptions, PRINTED_PAGE_SIZES } from './model';

type AssemblyInstructionParameter = {
    name: string;
    formula: string;
    value: number | undefined;
};

type AssemblyInstructionsPdfContent = {
    designName: string;
    designDescription?: string;
    instructions: string[];
    notes: string;
    pieces: PatternPieceElement[];
    parameters?: AssemblyInstructionParameter[];
    options: PrintedOutputOptions;
};

export function createAssemblyInstructionsPdf({
    designName,
    designDescription = '',
    instructions,
    notes,
    pieces,
    parameters,
    options
}: AssemblyInstructionsPdfContent): Blob {
    const pageSize = options.pageSize === 'custom'
        ? { widthMm: options.customPageWidthMm, heightMm: options.customPageHeightMm }
        : PRINTED_PAGE_SIZES[options.pageSize];
    const { widthMm, heightMm } = pageSize;
    const margins = options.margins;
    if (![widthMm, heightMm, margins.top, margins.bottom, margins.left, margins.right].every(Number.isFinite) ||
        widthMm <= 0 || heightMm <= 0 ||
        margins.top < 0 || margins.bottom < 0 || margins.left < 0 || margins.right < 0 ||
        widthMm - margins.left - margins.right < 30 ||
        heightMm - margins.top - margins.bottom < 35) {
        throw new Error('Print page size or margins leave too little room for assembly instructions.');
    }

    const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: [widthMm, heightMm],
        compress: false
    });
    const contentLeft = margins.left;
    const contentRight = widthMm - margins.right;
    const contentBottom = heightMm - margins.bottom - 8;
    const lineHeight = 5;
    let cursorY = margins.top;

    const addPage = () => {
        pdf.addPage([widthMm, heightMm], 'portrait');
        cursorY = margins.top;
    };
    const ensureSpace = (height: number) => {
        if (cursorY + height > contentBottom) addPage();
    };
    const addSectionHeading = (heading: string) => {
        ensureSpace(12);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(12);
        pdf.text(heading, contentLeft, cursorY);
        cursorY += 8;
    };
    const addWrappedText = (text: string, indent = 0) => {
        const lines = pdf.splitTextToSize(text, contentRight - contentLeft - indent) as string[];
        for (const line of lines) {
            ensureSpace(lineHeight);
            pdf.setFont('helvetica', 'normal');
            pdf.setFontSize(10);
            pdf.text(line, contentLeft + indent, cursorY);
            cursorY += lineHeight;
        }
    };
    const addParameterField = (label: string, value: string) => {
        const labelX = contentLeft + 2;
        const valueX = contentLeft + 24;
        const valueLines = pdf.splitTextToSize(value, contentRight - valueX) as string[];
        valueLines.forEach((line, index) => {
            ensureSpace(lineHeight);
            if (index === 0) {
                pdf.setFont('helvetica', 'bold');
                pdf.setFontSize(10);
                pdf.text(`${label}:`, labelX, cursorY);
            }
            pdf.setFont('helvetica', 'normal');
            pdf.setFontSize(10);
            pdf.text(line, valueX, cursorY);
            cursorY += lineHeight;
        });
    };

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(18);
    const titleLines = pdf.splitTextToSize('Assembly Instructions', contentRight - contentLeft) as string[];
    for (const line of titleLines) {
        ensureSpace(8);
        pdf.text(line, contentLeft, cursorY);
        cursorY += 8;
    }
    if (designName.trim()) {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(11);
        addWrappedText(designName);
        cursorY += 3;
    }

    if (designDescription.trim()) {
        addSectionHeading('Design description');
        addWrappedText(designDescription.trim());
        cursorY += 3;
    }

    addSectionHeading('Bill of pieces to cut');
    if (!pieces.length) {
        addWrappedText('No pattern pieces in this design.');
    } else {
        const quantityColumnWidth = 28;
        const nameColumnX = contentLeft + quantityColumnWidth + 4;
        const nameColumnWidth = contentRight - nameColumnX;
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(10);
        pdf.text('Quantity', contentLeft + quantityColumnWidth, cursorY, { align: 'right' });
        pdf.text('Piece', nameColumnX, cursorY);
        cursorY += lineHeight;
        for (const piece of pieces) {
            const nameLines = pdf.splitTextToSize(piece.name?.trim() || 'Untitled piece', nameColumnWidth) as string[];
            for (let index = 0; index < nameLines.length; index++) {
                ensureSpace(lineHeight);
                pdf.setFont('helvetica', 'normal');
                pdf.setFontSize(10);
                if (index === 0) {
                    pdf.text(String(piece.quantity), contentLeft + quantityColumnWidth, cursorY, { align: 'right' });
                }
                pdf.text(nameLines[index], nameColumnX, cursorY);
                cursorY += lineHeight;
            }
        }
    }
    cursorY += 3;

    addSectionHeading('Assembly steps');
    const populatedInstructions = instructions.map(instruction => instruction.trim()).filter(Boolean);
    if (!populatedInstructions.length) {
        addWrappedText('No assembly instructions provided.');
    } else {
        populatedInstructions.forEach((instruction, index) => {
            const indent = 8;
            const lines = pdf.splitTextToSize(instruction, contentRight - contentLeft - indent) as string[];
            lines.forEach((line, lineIndex) => {
                ensureSpace(lineHeight);
                pdf.setFont('helvetica', 'normal');
                pdf.setFontSize(10);
                if (lineIndex === 0) pdf.text(`${index + 1}.`, contentLeft, cursorY);
                pdf.text(line, contentLeft + indent, cursorY);
                cursorY += lineHeight;
            });
        });
    }
    cursorY += 3;

    addSectionHeading('Design notes');
    addWrappedText(notes.trim() || 'No design notes provided.');

    if (parameters) {
        cursorY += 3;
        addSectionHeading('Design parameters');
        if (!parameters.length) {
            addWrappedText('No design parameters defined.');
        } else {
            for (const parameter of parameters) {
                cursorY += 2;
                ensureSpace(lineHeight * 3);
                pdf.setFont('helvetica', 'bold');
                pdf.setFontSize(11);
                const nameLines = pdf.splitTextToSize(
                    parameter.name || 'Unnamed parameter',
                    contentRight - contentLeft
                ) as string[];
                for (const line of nameLines) {
                    ensureSpace(lineHeight);
                    pdf.text(line, contentLeft, cursorY);
                    cursorY += lineHeight;
                }
                addParameterField('Formula', parameter.formula);
                addParameterField('Value', String(parameter.value ?? 'Not evaluated'));
                pdf.setDrawColor(190);
                pdf.setLineWidth(0.2);
                pdf.line(contentLeft, cursorY, contentRight, cursorY);
                cursorY += 3;
            }
        }
    }

    const pageCount = pdf.getNumberOfPages();
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
        pdf.setPage(pageNumber);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8);
        pdf.text(designName.trim() || 'Arkenlyne', contentLeft, heightMm - margins.bottom - 2);
        pdf.text(`Page ${pageNumber} of ${pageCount}`, contentRight, heightMm - margins.bottom - 2, { align: 'right' });
    }

    return pdf.output('blob');
}
