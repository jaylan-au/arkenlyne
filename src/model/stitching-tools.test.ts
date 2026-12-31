import { describe, expect, it } from "vitest";
import { Point2D } from "./geometry";
import { DesignBoard, DesignFile, DesignServicesContainer, DrawnDesignElement } from "./model";
import { restoreOutputShape, serializeOutputShape } from "./model-serialization";
import { ToolCubicBezier } from "./bezier-tools";
import { ToolOffsetPolyLine } from "./offset-tools";
import { ToolPointAbsolute } from "./point-tools";
import { ToolCatmullRomSpline } from "./spline-tools";
import { ToolStitchingMarkPolyline } from "./stitching-tools";
import { CatmullRomSpline2D, ReferencePoint2D, StitchingMarksPath2D } from "./shapes";
import { ValueExpression } from "./value-expression";

function createSources(length: number): ReferencePoint2D[] {
    return [
        new ReferencePoint2D(new Point2D(0, 0)),
        new ReferencePoint2D(new Point2D(length, 0))
    ];
}

function executeTool(parameters: Record<string, any>) {
    const tool = new ToolStitchingMarkPolyline("TSMP");
    const element = new DrawnDesignElement({ id: "stitching" });
    const shape = tool.execute(element, {
        Sources: createSources(20),
        Centroid: new ReferencePoint2D(new Point2D(10, 10)),
        Offset: 0,
        ...parameters
    });
    return { element, shape };
}

describe("ToolStitchingMarkPolyline", () => {
    it("creates stitching marks along an approximated spline source", () => {
        const source = new DrawnDesignElement({ id: "spline-source" });
        source.outputShape = new CatmullRomSpline2D([
            new Point2D(0, 0),
            new Point2D(5, 8),
            new Point2D(10, 0)
        ], 0.5);
        const shape = new ToolStitchingMarkPolyline("TSMP").execute(
            new DrawnDesignElement({ id: "stitching" }),
            {
                Sources: [source],
                Centroid: new ReferencePoint2D(new Point2D(0, 10)),
                Offset: 0,
                Closed: false,
                StitchMarkPitch: 2
            }
        ) as StitchingMarksPath2D;

        expect(shape.pathLength).toBeGreaterThan(10);
        expect(shape.markCenters.length).toBeGreaterThan(1);
    });

    it("places round mark subpaths at the requested pitch and defaults", () => {
        const tool = new ToolStitchingMarkPolyline("TSMP");
        const { element, shape } = executeTool({});

        expect(tool.category).toBe("Markers");
        expect(tool.getToolParameters().find(parameter => parameter.id === "Offset")?.defaultValue).toBe(0);
        expect(tool.getToolParameters().find(parameter => parameter.id === "StitchMarkSize")?.defaultValue).toBe(1);
        expect(tool.getToolParameters().find(parameter => parameter.id === "StitchMarkPitch")?.defaultValue).toBe(3);
        expect(tool.getToolParameters().find(parameter => parameter.id === "StitchPitchAsCount")?.defaultValue).toBe(false);
        expect(tool.getToolParameters().find(parameter => parameter.id === "Closed")?.defaultValue).toBe(false);
        expect(shape).toBeInstanceOf(StitchingMarksPath2D);
        expect((shape as StitchingMarksPath2D).markCenters.map(center => center.x)).toEqual([3, 6, 9, 12, 15, 18]);
        expect((shape as StitchingMarksPath2D).pathString.match(/M /g)).toHaveLength(6);
        expect((shape as StitchingMarksPath2D).pathString).not.toContain(" L ");
        expect(tool.getNumericExpressionOutputs(shape)).toEqual([
            { name: "length", displayName: "Length", description: "Length of the offset stitch path", value: 20 },
            { name: "count", displayName: "Count", description: "Number of stitch marks in the path", value: 6 }
        ]);
        element.setOutputShape(shape);
        expect(element.outputShapeType).toBe("Polyline");
    });

    it("distributes the truncated pitch count evenly along an open path", () => {
        const { shape } = executeTool({
            StitchPitchAsCount: true,
            StitchMarkPitch: 4.9
        });
        const output = shape as StitchingMarksPath2D;

        expect(output.markCenters.map(center => center.x)).toEqual([4, 8, 12, 16]);
        expect(output.pathLength).toBe(20);
    });

    it("exposes count as an expression output that another stitch line can reuse", () => {
        const tool = new ToolStitchingMarkPolyline("TSMP");
        const services = new DesignServicesContainer({ toolLibrary: [tool] });
        const first = new DrawnDesignElement({
            id: "first",
            designServices: services,
            drawingTool: tool,
            inputParameters: [
                { id: "Sources", value: [
                    new ReferencePoint2D(new Point2D(0, 0)),
                    new ReferencePoint2D(new Point2D(20, 0))
                ] },
                { id: "Centroid", value: new ReferencePoint2D(new Point2D(10, 10)) },
                { id: "StitchPitchAsCount", value: true },
                { id: "StitchMarkPitch", value: 3 }
            ]
        });
        services.designElements.push(first);
        first.executeOrderedUpdate();

        const second = new DrawnDesignElement({
            id: "second",
            designServices: services,
            drawingTool: tool,
            inputParameters: [
                { id: "Sources", value: [
                    new ReferencePoint2D(new Point2D(0, 0)),
                    new ReferencePoint2D(new Point2D(30, 0))
                ] },
                { id: "Centroid", value: new ReferencePoint2D(new Point2D(10, 10)) },
                { id: "StitchPitchAsCount", value: true },
                { id: "StitchMarkPitch", value: new ValueExpression('elements["first"].count', { designServices: services }) }
            ]
        });
        services.designElements.push(second);
        second.executeOrderedUpdate();

        expect(first.getNumericExpressionOutputs().find(output => output.name === "count")?.value).toBe(3);
        expect(second.getNumericExpressionOutputs().find(output => output.name === "count")?.value).toBe(3);
        expect(services.designElementGraph.getDependencies("second")).toEqual([first]);
    });

    it("truncates counts below one to zero marks and still reports the path length", () => {
        const tool = new ToolStitchingMarkPolyline("TSMP");
        const { shape } = executeTool({ StitchPitchAsCount: true, StitchMarkPitch: 0.9 });
        const marks = shape as StitchingMarksPath2D;

        expect(marks.markCenters).toEqual([]);
        expect(tool.getNumericExpressionOutputs(marks)).toMatchObject([
            { name: "length", value: 20 },
            { name: "count", value: 0 }
        ]);
    });

    it("places marks along the closing segment when Closed is enabled", () => {
        const tool = new ToolStitchingMarkPolyline("TSMP");
        const shape = tool.execute(new DrawnDesignElement({ id: "stitching" }), {
            Sources: [
                new ReferencePoint2D(new Point2D(0, 0)),
                new ReferencePoint2D(new Point2D(10, 0)),
                new ReferencePoint2D(new Point2D(10, 10))
            ],
            Centroid: new ReferencePoint2D(new Point2D(20, 20)),
            Offset: 0,
            Closed: true,
            GapFirst: false,
            StitchMarkPitch: 5
        }) as StitchingMarksPath2D;

        expect(shape.markCenters.some(center => center.x < 10 && center.y > 0)).toBe(true);
    });

    it("adjusts only the final marks to leave a full terminal gap", () => {
        const { shape } = executeTool({
            ForceGapLast: true,
            ForceWholeStitches: true,
            ForceStitchAdjustmentCount: 3
        });
        const output = shape as StitchingMarksPath2D;

        expect(output.markCenters).toHaveLength(6);
        expect(output.markCenters.slice(0, 3).map(center => center.x)).toEqual([3, 6, 9]);
        expect(output.markCenters[5].x).toBeCloseTo(17.25);
        expect(20 - output.markCenters[5].x).toBeCloseTo(2.75);
    });

    it("fits a whole number of pitches when adjusting the entire path", () => {
        const { shape } = executeTool({
            GapFirst: false,
            ForceWholeStitches: true,
            ForceStitchAdjustmentCount: -1
        });
        const output = shape as StitchingMarksPath2D;
        const intervals = output.markCenters.slice(1).map((center, index) => center.x - output.markCenters[index].x);

        expect(output.markCenters[0].x).toBe(0);
        expect(output.markCenters[output.markCenters.length - 1].x).toBeCloseTo(20);
        expect(intervals.every(interval => Math.abs(interval - intervals[0]) < 1e-10)).toBe(true);
    });

    it("serializes and restores the compound path as one polyline output", () => {
        const { shape } = executeTool({});
        const restored = restoreOutputShape(serializeOutputShape(shape));

        expect(restored).toBeInstanceOf(StitchingMarksPath2D);
        expect(restored).toMatchObject({
            markCenters: (shape as StitchingMarksPath2D).markCenters,
            radius: 0.5,
            pathLength: 20
        });
    });

    it("preserves an empty mark set when the pitch exceeds the path length", () => {
        const { shape } = executeTool({ StitchMarkPitch: 30 });
        const marks = shape as StitchingMarksPath2D;
        expect(marks.markCenters).toEqual([]);
        const restored = restoreOutputShape(serializeOutputShape(marks));
        expect(restored).toBeInstanceOf(StitchingMarksPath2D);
        expect((restored as StitchingMarksPath2D).markCenters).toEqual([]);
    });

    it("does not duplicate the first mark at the end of a closed path", () => {
        const { shape } = executeTool({
            Sources: [
                new ReferencePoint2D(new Point2D(0, 0)),
                new ReferencePoint2D(new Point2D(10, 0)),
                new ReferencePoint2D(new Point2D(10, 10)),
                new ReferencePoint2D(new Point2D(0, 10))
            ],
            Closed: true,
            GapFirst: false,
            StitchMarkPitch: 5
        });
        const centers = (shape as StitchingMarksPath2D).markCenters;
        expect(centers).toHaveLength(8);
        expect(centers.filter(point => Math.hypot(point.x, point.y) < 1e-8)).toHaveLength(1);
    });

    it("keeps force-adjustment errors local to the design element", () => {
        const tool = new ToolStitchingMarkPolyline("TSMP");
        const element = new DrawnDesignElement({
            id: "stitching",
            drawingTool: tool,
            inputParameters: [
                { id: "Sources", value: createSources(20) },
                { id: "Centroid", value: new ReferencePoint2D(new Point2D(10, 10)) },
                { id: "Offset", value: 0 },
                { id: "ForceWholeStitches", value: true },
                { id: "ForceStitchAdjustmentCount", value: -2 }
            ]
        });

        expect(() => element.executeOrderedUpdate()).not.toThrow();
        expect(element.outputShape).toBeUndefined();
        expect(element.localError).toContain("adjustment count");
    });

    it("loads path tools with incomplete point inputs as element-local errors", () => {
        const pointTool = new ToolPointAbsolute("TPA");
        const offsetTool = new ToolOffsetPolyLine("TOPL");
        const stitchingTool = new ToolStitchingMarkPolyline("TSMP");
        const splineTool = new ToolCatmullRomSpline("TCR");
        const bezierTool = new ToolCubicBezier("TCB");
        const services = new DesignServicesContainer({
            toolLibrary: [pointTool, offsetTool, stitchingTool, splineTool, bezierTool]
        });
        const board = new DesignBoard({ boardName: "Main", idPrefix: "A" });
        const file = new DesignFile({ designName: "Single-point stitching path", designServices: services, designBoards: [board] });
        const point = new DrawnDesignElement({
            id: "A-1",
            designBoard: board,
            designServices: services,
            drawingTool: services.toolLibrary.find(tool => tool.id === "TPA"),
            inputParameters: [{ id: "X", value: 0 }, { id: "Y", value: 0 }]
        });
        point.executeOrderedUpdate(false);
        file.addDesignElement(point);
        const addInvalidElement = (
            id: string,
            drawingTool: ToolOffsetPolyLine | ToolStitchingMarkPolyline | ToolCatmullRomSpline | ToolCubicBezier,
            inputParameters: { id: string; value: any }[]
        ) => file.addDesignElement(new DrawnDesignElement({
            id,
            designBoard: board,
            designServices: services,
            drawingTool,
            inputParameters
        }));
        addInvalidElement("A-2", offsetTool, [
            { id: "Sources", value: [point] },
            { id: "Centroid", value: new ReferencePoint2D(new Point2D(1, 1)) }
        ]);
        addInvalidElement("A-3", stitchingTool, [
            { id: "Sources", value: [point] },
            { id: "Centroid", value: new ReferencePoint2D(new Point2D(1, 1)) }
        ]);
        addInvalidElement("A-4", splineTool, [
            { id: "Points", value: [point] },
            { id: "Tension", value: 0.5 }
        ]);
        addInvalidElement("A-5", bezierTool, []);

        const restored = DesignFile.fromJSONForLoad(file.toJSONForSave(), new DesignServicesContainer({
            toolLibrary: [
                new ToolPointAbsolute("TPA"),
                new ToolOffsetPolyLine("TOPL"),
                new ToolStitchingMarkPolyline("TSMP"),
                new ToolCatmullRomSpline("TCR"),
                new ToolCubicBezier("TCB")
            ]
        }));
        const invalidElements = restored.designElements.filter(
            (element): element is DrawnDesignElement =>
                element instanceof DrawnDesignElement && element.id !== "A-1"
        );

        expect(invalidElements).toHaveLength(4);
        expect(invalidElements.every(element => element.outputShape === undefined)).toBe(true);
        expect(invalidElements.every(element => !!element.localError)).toBe(true);
        expect(invalidElements.map(element => element.localError)).toEqual([
            "At least two distinct base points or one arc are required.",
            "At least two distinct base points or one arc are required.",
            "At least two design elements with reference points are required to create a Catmull-Rom spline.",
            "Four reference points are required to create a cubic Bézier curve."
        ]);
    });
});
