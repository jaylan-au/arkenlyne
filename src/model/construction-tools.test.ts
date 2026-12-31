import { describe, expect, it } from "vitest";
import { Point2D, Transform2D } from "./geometry";
import { DrawnDesignElement, ToolInputParameterType } from "./model";
import { Arc2D, Line2D, Polyline2D, ReferencePoint2D, getArcEndpoints } from "./shapes";
import { ToolStandardConstructionShape } from "./construction-tools";

function createToolElement(inputs: Record<string, unknown>) {
    const tool = new ToolStandardConstructionShape("TSCS");
    const element = new DrawnDesignElement({ id: "construction" });
    const output = tool.execute(element, {
        At: new ReferencePoint2D(new Point2D(30, 40), "anchor"),
        Width: 10,
        Height: 20,
        CornerRadius: 0,
        Rotation: 0,
        Type: "Slot",
        ...inputs
    });
    expect(output).toBeInstanceOf(Polyline2D);
    return { tool, element, output: output as Polyline2D };
}

describe("ToolStandardConstructionShape", () => {
    it("defines a dropdown and sensible common defaults", () => {
        const tool = new ToolStandardConstructionShape("TSCS");
        const parameters = tool.getToolParameters();
        expect(parameters.map(parameter => parameter.id)).toEqual([
            "At", "Width", "Height", "CornerRadius", "Rotation", "Type"
        ]);
        expect(parameters.find(parameter => parameter.id === "Type")).toMatchObject({
            inputType: ToolInputParameterType.SELECT,
            defaultValue: "Slot",
            options: ["Slot", "Tab", "English Point", "V Notch"],
            acceptsExpression: false
        });
        expect(parameters.map(parameter => parameter.defaultValue)).toEqual([
            undefined, 10, 20, 0, 0, "Slot"
        ]);
    });

    it("creates a centered closed slot and caps oversized corner radius", () => {
        const { element, output } = createToolElement({ CornerRadius: 99 });

        expect(output.start).toEqual(output.end);
        expect(output.segments).toHaveLength(6);
        expect(output.segments.filter(segment => segment instanceof Arc2D)).toHaveLength(4);
        expect(output.segments.filter(segment => segment instanceof Arc2D).map(segment => segment.radius))
            .toEqual([5, 5, 5, 5]);
        expect(output.getBoundingBox()).toMatchObject({
            min: new Point2D(25, 30),
            max: new Point2D(35, 50)
        });
        expect(element.getReferencePoint()).toEqual(new Point2D(30, 40));
    });

    it("creates an open tab with its bottom centered on the anchor", () => {
        const { output } = createToolElement({ Type: "Tab", CornerRadius: 2 });

        expect(output.start).toEqual(new Point2D(25, 40));
        expect(output.end).toEqual(new Point2D(35, 40));
        expect(output.getBoundingBox()).toMatchObject({
            min: new Point2D(25, 20),
            max: new Point2D(35, 40)
        });
        expect(output.segments).toHaveLength(5);
        expect(output.segments[0]).toBeInstanceOf(Line2D);
        expect(output.segments[1]).toBeInstanceOf(Arc2D);
        expect(output.segments[2]).toBeInstanceOf(Line2D);
        expect(output.segments[3]).toBeInstanceOf(Arc2D);
        expect(output.segments[4]).toBeInstanceOf(Line2D);
    });

    it("creates an English Point from intersecting width-radius arcs, independent of height and corner radius", () => {
        const { output } = createToolElement({
            Type: "English Point",
            Height: 1,
            CornerRadius: 4
        });

        expect(output.start).toEqual(new Point2D(25, 40));
        expect(output.end).toEqual(new Point2D(35, 40));
        expect(output.segments).toHaveLength(2);
        expect(output.segments.every(segment => segment instanceof Arc2D)).toBe(true);
        const [leftArc, rightArc] = output.segments as Arc2D[];
        expect(leftArc.center).toEqual(new Point2D(35, 40));
        expect(rightArc.center).toEqual(new Point2D(25, 40));
        expect(leftArc.radius).toBe(10);
        expect(rightArc.radius).toBe(10);
        const leftEndpoints = getArcEndpoints(leftArc);
        const rightEndpoints = getArcEndpoints(rightArc);
        expect(leftEndpoints.start).toEqual(output.start);
        expect(leftEndpoints.end.x).toBeCloseTo(30);
        expect(leftEndpoints.end.y).toBeCloseTo(40 - Math.sqrt(3) * 5);
        expect(rightEndpoints.start).toMatchObject(leftEndpoints.end);
        expect(rightEndpoints.end).toEqual(output.end);
    });

    it("creates a V Notch from the base midpoint to the height-defined apex", () => {
        const { element, output } = createToolElement({ Type: "V Notch" });

        expect(output.start).toEqual(new Point2D(25, 40));
        expect(output.end).toEqual(new Point2D(35, 40));
        expect(output.segments).toHaveLength(2);
        expect(output.segments.every(segment => segment instanceof Line2D)).toBe(true);
        expect(output.segments.map(segment => (segment as Line2D).end)).toEqual([
            new Point2D(30, 20),
            new Point2D(35, 40)
        ]);
        expect(output.getBoundingBox()).toMatchObject({
            min: new Point2D(25, 20),
            max: new Point2D(35, 40)
        });
        expect(element.getReferencePoint()).toEqual(new Point2D(30, 40));
    });

    it("rounds the V Notch apex when corner radius is positive", () => {
        const { output } = createToolElement({ Type: "V Notch", CornerRadius: 2 });

        expect(output.segments).toHaveLength(3);
        expect(output.segments[0]).toBeInstanceOf(Line2D);
        expect(output.segments[1]).toBeInstanceOf(Arc2D);
        expect(output.segments[2]).toBeInstanceOf(Line2D);
        expect((output.segments[1] as Arc2D).radius).toBe(2);
        const bounds = output.getBoundingBox();
        expect(bounds.min.x).toBe(25);
        expect(bounds.min.y).toBeGreaterThan(20);
        expect(bounds.max).toEqual(new Point2D(35, 40));
    });

    it("rotates clockwise around the supplied point using the app transform convention", () => {
        const { output } = createToolElement({ Type: "Tab", Rotation: 90 });
        const unrotatedStart = new Point2D(-5, 0);
        const expectedStart = Transform2D.rotationAround(new Point2D(0, 0), 90)
            .then(Transform2D.translation(30, 40))
            .applyToPoint(unrotatedStart);

        expect(output.start.x).toBeCloseTo(expectedStart.x);
        expect(output.start.y).toBeCloseTo(expectedStart.y);
    });

    it("rejects non-positive dimensions, negative radius, non-finite values, and unknown types", () => {
        const tool = new ToolStandardConstructionShape("TSCS");
        const element = new DrawnDesignElement({ id: "construction" });
        const anchor = new ReferencePoint2D(new Point2D(0, 0), "anchor");
        const base = { At: anchor, Width: 10, Height: 20, CornerRadius: 0, Rotation: 0, Type: "Slot" };

        expect(() => tool.execute(element, { ...base, Width: 0 })).toThrow("width must be positive");
        expect(() => tool.execute(element, { ...base, Height: -1 })).toThrow("width must be positive");
        expect(() => tool.execute(element, { ...base, CornerRadius: -1 })).toThrow("width must be positive");
        expect(() => tool.execute(element, { ...base, Rotation: Number.NaN })).toThrow("width must be positive");
        expect(() => tool.execute(element, { ...base, Type: "Circle" })).toThrow("Type must be one of");
    });
});
