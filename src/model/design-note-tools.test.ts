import { describe, expect, it } from "vitest";
import { DesignBoard, DesignFile, DrawnDesignElement, DesignServicesContainer } from "./model";
import { Point2D } from "./geometry";
import { DesignNote2D, Circle2D, ReferencePoint2D, Text2D } from "./shapes";
import { restoreOutputShape, serializeOutputShape } from "./model-serialization";
import { ToolAngularDimension, ToolLinearDimension, ToolPointNote, ToolRadialDimension } from "./design-note-tools";

function createElement(toolId: string): DrawnDesignElement {
    return new DrawnDesignElement({ id: "note", drawingToolId: toolId });
}

function getLabel(note: DesignNote2D): string {
    return (note.shapes.get("Label") as Text2D).text;
}

describe("design note tools", () => {
    it("creates editable linear and angular dimensions with measured defaults", () => {
        const start = new ReferencePoint2D(new Point2D(0, 0), "start");
        const end = new ReferencePoint2D(new Point2D(30, 40), "end");
        const linear = new ToolLinearDimension("TLDIM").execute(createElement("TLDIM"), {
            Start: start,
            End: end,
            Text: ""
        }) as DesignNote2D;
        expect(linear).toBeInstanceOf(DesignNote2D);
        expect(getLabel(linear)).toBe("50.0 mm");
        expect(linear.shapes.has("DimensionLineStartArrowA")).toBe(true);

        const angular = new ToolAngularDimension("TADIM").execute(createElement("TADIM"), {
            Start: new ReferencePoint2D(new Point2D(10, 0)),
            Vertex: new ReferencePoint2D(new Point2D(0, 0)),
            End: new ReferencePoint2D(new Point2D(0, 10)),
            Text: "Right angle"
        }) as DesignNote2D;
        expect(getLabel(angular)).toBe("Right angle");
        const defaultAngle = new ToolAngularDimension("TADIM").execute(createElement("TADIM"), {
            Start: new ReferencePoint2D(new Point2D(10, 0)),
            Vertex: new ReferencePoint2D(new Point2D(0, 0)),
            End: new ReferencePoint2D(new Point2D(0, 10)),
            Text: ""
        }) as DesignNote2D;
        expect(getLabel(defaultAngle)).toBe("90.0°");
    });

    it("creates radial dimensions for circles and point notes with editable text", () => {
        const circle = new DrawnDesignElement({
            id: "circle",
            outputShape: new Circle2D(new Point2D(0, 0), 12.5)
        });
        const radial = new ToolRadialDimension("TRDIM").execute(createElement("TRDIM"), {
            Shape: circle,
            Text: ""
        }) as DesignNote2D;
        expect(getLabel(radial)).toBe("R 12.5 mm");

        const note = new ToolPointNote("TPNOTE").execute(createElement("TPNOTE"), {
            At: new ReferencePoint2D(new Point2D(5, 6)),
            Text: "Cut here"
        }) as DesignNote2D;
        expect(getLabel(note)).toBe("Cut here");
        expect(note.shapes.has("Leader")).toBe(true);
    });

    it("saves and restores design-note outputs and draggable label offsets", () => {
        const services = new DesignServicesContainer();
        const tool = new ToolLinearDimension("TLDIM");
        services.toolLibrary.push(tool);
        tool.designServices = services;
        const board = new DesignBoard({ id: "board-1", boardName: "Main", idPrefix: "A" });
        const start = new DrawnDesignElement({
            id: "A-1",
            drawingToolId: "missing-start",
            outputShape: new ReferencePoint2D(new Point2D(0, 0), "A-1"),
            referencePoint: new Point2D(0, 0)
        });
        const end = new DrawnDesignElement({
            id: "A-2",
            drawingToolId: "missing-end",
            outputShape: new ReferencePoint2D(new Point2D(30, 40), "A-2"),
            referencePoint: new Point2D(30, 40)
        });
        const note = new DrawnDesignElement({
            id: "A-3",
            drawingToolId: tool.id,
            drawingTool: tool,
            designBoard: board,
            designServices: services,
            designNoteLabelOffset: new Point2D(7, -4),
            inputParameters: [
                { id: "Start", inputType: "REFERENCEPOINT", value: start },
                { id: "End", inputType: "REFERENCEPOINT", value: end },
                { id: "Text", inputType: "STRING", value: "" }
            ]
        });
        start.designBoard = board;
        end.designBoard = board;
        services.designElements = [start, end, note];
        note.executeOrderedUpdate(false);
        const file = new DesignFile({
            designName: "Design note persistence",
            designBoards: [board],
            designElements: [start, end, note],
            designServices: services
        });

        const restored = DesignFile.fromJSONForLoad(
            file.toJSONForSave(),
            new DesignServicesContainer({ toolLibrary: [new ToolLinearDimension("TLDIM")] })
        );
        const restoredNote = restored.designElements.find(element => element.id === "A-3") as DrawnDesignElement;
        expect(restoredNote.outputShapeType).toBe("DesignNote");
        expect(restoredNote.outputShape).toBeInstanceOf(DesignNote2D);
        expect(restoredNote.designNoteLabelOffset).toEqual(new Point2D(7, -4));
        expect(getLabel(restoredNote.outputShape as DesignNote2D)).toBe("50.0 mm");

        const outputShape = restoreOutputShape(serializeOutputShape(note.outputShape));
        expect(outputShape).toBeInstanceOf(DesignNote2D);
    });
});
