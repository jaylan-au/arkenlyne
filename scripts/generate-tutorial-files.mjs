// Generates the tutorial checkpoint files in docs/public/tutorial.
// Each lesson is built with the same model calls the app makes, in the same order as the written
// steps, and a checkpoint is saved at the end of each major stage. Run: npm run tutorial:generate
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputDirectory = path.join(root, 'docs/public/tutorial');

const server = await createServer({
    configFile: false,
    root,
    logLevel: 'error',
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true },
    appType: 'custom'
});

try {
    const model = await server.ssrLoadModule('/src/model/model.ts');
    const { createDefaultDrawingTools } = await server.ssrLoadModule('/src/model/tool-registry.ts');
    const { createStandardExpressionFunctionRegistry } = await server.ssrLoadModule('/src/model/standard-expression-functions.ts');
    const { exportPatternPieceSvg } = await server.ssrLoadModule('/src/model/pattern-piece-export.ts');
    const geometry = await server.ssrLoadModule('/src/model/pattern-piece-geometry.ts');
    const shapes = await server.ssrLoadModule('/src/model/shapes.ts');
    const { DesignFile, DesignServicesContainer, DesignStyle, DrawnDesignElement, LineStyleDescriptor } = model;
    const { ReferencePoint2D, Arc2D, Polyline2D } = shapes;

    const outputs = new Map();

    function startDesign(designName) {
        const toolLibrary = createDefaultDrawingTools();
        const designServices = new DesignServicesContainer({
            toolLibrary,
            expressionFunctionRegistry: createStandardExpressionFunctionRegistry()
        });
        for (const tool of toolLibrary) tool.designServices = designServices;
        const file = new DesignFile({ designName, designServices });
        const board = file.designBoards[0];
        board.id = 'board-tutorial';
        for (const element of file.designElements) element.executeOrderedUpdate(false);
        return createSession(file, board, toolLibrary);
    }

    function createSession(file, board, toolLibrary) {
        let defaultStyleName = '';
        let featureCounter = 1;
        const findTool = id => toolLibrary.find(tool => tool.id === id);
        const findParameter = name => file.getDesignParameters().find(parameter => parameter.name === name);

        const session = {
            file,
            board,

            recalculate() {
                for (const element of file.designElements) element.executeOrderedUpdate(false);
            },

            name(element, name) {
                element.name = name;
                return element;
            },

            addStyle(styleName, lineColor, lineWidth, dashStyle = '') {
                file.addStyle(new DesignStyle({
                    styleName,
                    styleDescriptor: new LineStyleDescriptor({ lineColor, lineWidth, dashStyle })
                }));
            },

            setDefaultStyle(styleName) {
                defaultStyleName = styleName;
            },

            addParameter(name, expression, description = '') {
                const parameter = file.addDesignParameterElement(file.getNextDesignParameterId(), name, description, expression);
                parameter.executeOrderedUpdate();
                return parameter;
            },

            setParameter(name, expression) {
                const parameter = findParameter(name);
                parameter.setExpressionString(expression);
                session.recalculate();
            },

            moveParameter(name, direction) {
                const parameters = file.getDesignParameters();
                const index = parameters.findIndex(parameter => parameter.name === name);
                const adjacent = parameters[index + (direction === 'up' ? -1 : 1)];
                const elements = file.designElements;
                const first = elements.indexOf(parameters[index]);
                const second = elements.indexOf(adjacent);
                [elements[first], elements[second]] = [elements[second], elements[first]];
                session.recalculate();
            },

            add(toolId, name, inputs = {}) {
                const element = file.addNewDrawnDesignElement(findTool(toolId), board);
                element.name = name;
                if (defaultStyleName) element.designStyle = file.styles.find(style => style.styleName === defaultStyleName);
                for (const [id, value] of Object.entries(inputs)) element.setInputParameterValue(id, value, false);
                element.executeOrderedUpdate(false);
                if (element.localError) throw new Error(`${name}: ${element.localError}`);
                return element;
            },

            setInputs(element, inputs) {
                for (const [id, value] of Object.entries(inputs)) element.setInputParameterValue(id, value, false);
                session.recalculate();
            },

            createPathItem(element, previousItems) {
                const shape = element.outputShape;
                const kind = shape instanceof ReferencePoint2D ? 'point'
                    : shape instanceof Arc2D ? 'arc'
                        : shape instanceof Polyline2D ? 'polyline'
                            : undefined;
                if (!kind) throw new Error(`${element.name} cannot be used in a piece.`);
                const previous = previousItems.length
                    ? geometry.getPatternPieceBoundaryEndpoints(previousItems[previousItems.length - 1])?.end
                    : undefined;
                const direction = kind !== 'point' && previous
                    ? geometry.inferPatternPieceBoundaryDirection(previous, element) ?? 'forward'
                    : 'forward';
                return { elementId: element.id, kind, direction, element };
            },

            addPiece(name, boundaryElements, boundaryStyleName) {
                const piece = file.addPatternPieceElement(name, board);
                const items = [];
                for (const element of boundaryElements) items.push(session.createPathItem(element, items));
                const validation = geometry.validatePatternPieceBoundary(items, 1, false);
                if (!validation.valid) throw new Error(`${name}: ${validation.errors.join(' ')}`);
                piece.setBoundarySegments(items);
                piece.boundaryStyleName = boundaryStyleName;
                piece.executeOrderedUpdate(false);
                return piece;
            },

            addFeature(piece, styleName, elements) {
                const items = [];
                for (const element of elements) items.push(session.createPathItem(element, items));
                const validation = geometry.validatePatternPieceFeaturePath(items, 1, false);
                if (!validation.valid) throw new Error(`${piece.name}: ${validation.errors.join(' ')}`);
                let id;
                do { id = `feature-${featureCounter++}`; } while (piece.features.some(feature => feature.id === id));
                piece.features = [...piece.features, { id, styleName, pathItems: items }];
                piece.executeOrderedUpdate(false);
            },

            removeFeature(piece, element) {
                piece.features = piece.features.filter(feature => !feature.pathItems.some(item => item.elementId === element.id));
                piece.executeOrderedUpdate(false);
            },

            save(relativePath) {
                outputs.set(`${relativePath}.json`, `${JSON.stringify(file.toJSONDataForSave(), null, 2)}\n`);
            },

            exportSvg(relativePath, piece) {
                const svg = exportPatternPieceSvg(
                    piece,
                    file.printedOutputOptions.allowLargePatternPieceGaps,
                    file.styles,
                    file.textElementFontFormat
                );
                outputs.set(`${relativePath}.svg`, `${svg}\n`);
            }
        };
        return session;
    }

    // Lesson 1: a rectangle driven by parameters.
    const rectangle = startDesign('Lesson 1 Rectangle');
    {
        const s = rectangle;
        const origin = s.file.designElements[0];
        s.name(origin, 'Origin');
        s.addStyle('Outline', '#000000', 0.5);
        s.addStyle('Guide', '#888888', 0.25, '3 2');
        s.addParameter('width', '80');
        s.addParameter('height', '50');
        s.addParameter('halfWidth', '=params.width / 2');
        s.save('lesson-1/1-1-setup');

        s.setDefaultStyle('Outline');
        const topRight = s.add('TPA', 'Top right', { X: '=params.width', Y: 0 });
        const bottomRight = s.add('TPA', 'Bottom right', { X: '=params.width', Y: '=params.height' });
        const bottomLeft = s.add('TPA', 'Bottom left', { X: 0, Y: '=params.height' });
        const topEdge = s.add('TLSEG', 'Top edge', { Start: origin, End: topRight });
        const rightEdge = s.add('TLSEG', 'Right edge', { Start: topRight, End: bottomRight });
        const bottomEdge = s.add('TLSEG', 'Bottom edge', { Start: bottomRight, End: bottomLeft });
        const leftEdge = s.add('TLSEG', 'Left edge', { Start: bottomLeft, End: origin });
        s.save('lesson-1/1-2-outline');

        s.setDefaultStyle('Guide');
        const guideTop = s.add('TPA', 'Guide top', { X: '=params.halfWidth', Y: 0 });
        const guideBottom = s.add('TPA', 'Guide bottom', { X: '=params.halfWidth', Y: '=params.height' });
        const centreLine = s.add('TLSEG', 'Centre line', { Start: guideTop, End: guideBottom });
        s.save('lesson-1/1-3-guide');

        const piece = s.addPiece('Rectangle', [topEdge, rightEdge, bottomEdge, leftEdge], 'Outline');
        s.addFeature(piece, 'Guide', [centreLine]);
        s.save('lesson-1/1-4-piece');
        s.exportSvg('lesson-1/rectangle', piece);
    }

    // Lesson 2: a capsule built from arcs and lines, then Lesson 3 turns it into an AirTag keychain.
    const keychain = startDesign('Lesson 2 Capsule');
    {
        const s = keychain;
        const origin = s.file.designElements[0];
        s.name(origin, 'Origin');
        s.addStyle('Outline', '#000000', 0.5);
        s.addStyle('Guide', '#888888', 0.25, '3 2');
        s.addParameter('radius', '20');
        s.addParameter('length', '40');
        s.save('lesson-2/2-1-setup');

        s.setDefaultStyle('Guide');
        const leftCentre = s.add('TPDXY', 'Left centre', { From: origin, DeltaX: '=params.radius', DeltaY: '=params.radius' });
        const rightCentre = s.add('TPDXY', 'Right centre', { From: leftCentre, DeltaX: '=params.length', DeltaY: 0 });
        const topLeft = s.add('TPDXY', 'Top left', { From: leftCentre, DeltaX: 0, DeltaY: '=-params.radius' });
        const topRight = s.add('TPDXY', 'Top right', { From: rightCentre, DeltaX: 0, DeltaY: '=-params.radius' });
        const bottomRight = s.add('TPDXY', 'Bottom right', { From: rightCentre, DeltaX: 0, DeltaY: '=params.radius' });
        const bottomLeft = s.add('TPDXY', 'Bottom left', { From: leftCentre, DeltaX: 0, DeltaY: '=params.radius' });
        s.save('lesson-2/2-2-points');

        s.setDefaultStyle('Outline');
        const leftCap = s.add('TACRA', 'Left cap', { Center: leftCentre, Radius: '=params.radius', StartAngle: 90, EndAngle: 270 });
        const rightCap = s.add('TACRA', 'Right cap', { Center: rightCentre, Radius: '=params.radius', StartAngle: 270, EndAngle: 90 });
        const topEdge = s.add('TLSEG', 'Top edge', { Start: topLeft, End: topRight });
        const bottomEdge = s.add('TLSEG', 'Bottom edge', { Start: bottomRight, End: bottomLeft });
        s.setDefaultStyle('Guide');
        const spine = s.add('TLSEG', 'Spine', { Start: leftCentre, End: rightCentre });
        s.save('lesson-2/2-3-curves');

        const front = s.addPiece('Capsule', [leftCap, topEdge, rightCap, bottomEdge], 'Outline');
        s.addFeature(front, 'Guide', [spine]);
        s.save('lesson-2/2-4-piece');
        s.exportSvg('lesson-2/capsule', front);

        // Lesson 3, part 1: derive the radius from the tag size.
        s.file.designName = 'Lesson 3 AirTag keychain';
        s.addParameter('tagDiameter', '32');
        s.addParameter('clearance', '1');
        s.addParameter('border', '8');
        for (let move = 0; move < 4; move++) s.moveParameter('radius', 'down');
        s.setParameter('radius', '=params.tagDiameter / 2 + params.clearance + params.border');
        s.setParameter('length', '20');
        s.save('lesson-3/3-1-parameters');

        // Part 2: tag window and keyring hole.
        s.addStyle('Cutout', '#d32f2f', 0.5);
        s.addParameter('holeDiameter', '6');
        s.addParameter('windowInset', '3');
        s.setDefaultStyle('Guide');
        const holeCentre = s.add('TPDXY', 'Hole centre', {
            From: rightCentre, DeltaX: '=params.radius - params.border - params.holeDiameter / 2', DeltaY: 0
        });
        s.setDefaultStyle('Cutout');
        const keyringHole = s.add('TACRA', 'Keyring hole', {
            Center: holeCentre, Radius: '=params.holeDiameter / 2', StartAngle: 0, EndAngle: 360
        });
        const tagWindow = s.add('TACRA', 'Tag window', {
            Center: leftCentre, Radius: '=params.tagDiameter / 2 - params.windowInset', StartAngle: 0, EndAngle: 360
        });
        s.save('lesson-3/3-2-cutouts');

        // Part 3: stitch marks inset from the outline.
        s.addStyle('Stitch', '#1976d2', 0.35);
        s.addParameter('stitchInset', '4');
        s.setDefaultStyle('Stitch');
        const stitchLine = s.add('TSMP', 'Stitch line', {
            Centroid: leftCentre,
            Sources: [leftCap, rightCap],
            Offset: '=params.stitchInset',
            Closed: true,
            ForceWholeStitches: true,
            ForceStitchAdjustmentCount: -1
        });
        s.save('lesson-3/3-3-stitching');

        // Part 4: the front and back pieces share the same source geometry.
        front.name = 'Front';
        s.removeFeature(front, spine);
        s.addFeature(front, 'Cutout', [tagWindow]);
        s.addFeature(front, 'Cutout', [keyringHole]);
        s.addFeature(front, 'Stitch', [stitchLine]);
        const back = s.addPiece('Back', [leftCap, topEdge, rightCap, bottomEdge], 'Outline');
        s.addFeature(back, 'Cutout', [keyringHole]);
        s.addFeature(back, 'Stitch', [stitchLine]);
        s.save('lesson-3/3-4-pieces');
        s.exportSvg('lesson-3/airtag-front', front);
        s.exportSvg('lesson-3/airtag-back', back);
    }

    await rm(outputDirectory, { recursive: true, force: true });
    for (const [relativePath, contents] of outputs) {
        const target = path.join(outputDirectory, relativePath);
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, contents);
    }
    console.log(`Wrote ${outputs.size} tutorial files to ${path.relative(root, outputDirectory)}.`);
} finally {
    await server.close();
}
