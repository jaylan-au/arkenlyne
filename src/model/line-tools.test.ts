import { describe, expect, it } from "vitest";
import { Point2D } from "./geometry";
import { DrawnDesignElement } from "./model";
import { Line2D, Polyline2D, ReferencePoint2D } from "./shapes";
import { ToolLineSegment } from "./line-tools";

describe("ToolLineSegment", () => {
    it("creates a line between two reference points and uses its midpoint as the reference point", () => {
        const start = new DrawnDesignElement({ id: "start" });
        start.setReferencePoint(new Point2D(2, 4));
        const end = new DrawnDesignElement({ id: "end" });
        end.setReferencePoint(new Point2D(12, 14));
        const designElement = new DrawnDesignElement({ id: "line" });
        const tool = new ToolLineSegment("TLSEG");

        const output = tool.execute(designElement, { Start: start, End: end });

        expect(output).toBeInstanceOf(Polyline2D);
        if (!(output instanceof Polyline2D)) return;
        expect(output.start).toEqual(new Point2D(2, 4));
        expect(output.end).toEqual(new Point2D(12, 14));
        expect(output.segments).toHaveLength(1);
        expect(output.segments[0]).toBeInstanceOf(Line2D);
        expect(designElement.getReferencePoint()).toEqual(new Point2D(7, 9));
        expect(designElement.outputShapeType).toBe("Polyline");
    });

    it("rejects missing and coincident reference points", () => {
        const designElement = new DrawnDesignElement({ id: "line" });
        const tool = new ToolLineSegment("TLSEG");
        const point = new ReferencePoint2D(new Point2D(3, 5), "point");

        expect(() => tool.execute(designElement, { Start: point }))
            .toThrow("Start and end reference points are required");
        expect(() => tool.execute(designElement, { Start: point, End: point }))
            .toThrow("The start and end points must be distinct");
    });
});
