import { Point2D } from "./geometry";
import {
    DrawingTool,
    DrawingToolLocalError,
    DrawingToolParameter,
    DrawnDesignElement,
    ToolInputParameterType
} from "./model";
import { Arc2D, Line2D, Polyline2D, ReferencePoint2D, Shape2D, StitchingMarksPath2D } from "./shapes";
import { ToolOffsetPolyLine, validatePolylineSources } from "./offset-tools";

type PathSegment = Line2D | Arc2D;

function getSegmentLength(segment: PathSegment): number {
    if (segment instanceof Line2D) {
        return Math.hypot(segment.end.x - segment.start.x, segment.end.y - segment.start.y);
    }
    const rawSweep = (segment.endAngleD - segment.startAngleD) * segment.sweepDirection;
    const sweep = ((rawSweep % 360) + 360) % 360;
    return segment.radius * sweep * Math.PI / 180;
}

function getPointAlongPath(segments: PathSegment[], lengths: number[], distance: number): Point2D {
    let remaining = distance;
    for (let index = 0; index < segments.length; index++) {
        const segment = segments[index];
        const length = lengths[index];
        if (remaining <= length || index === segments.length - 1) {
            if (segment instanceof Line2D) {
                const fraction = length === 0 ? 0 : Math.min(1, remaining / length);
                return new Point2D(
                    segment.start.x + (segment.end.x - segment.start.x) * fraction,
                    segment.start.y + (segment.end.y - segment.start.y) * fraction
                );
            }
            const angle = (segment.startAngleD +
                segment.sweepDirection * remaining / segment.radius * 180 / Math.PI) * Math.PI / 180;
            return new Point2D(
                segment.center.x + segment.radius * Math.cos(angle),
                segment.center.y + segment.radius * Math.sin(angle)
            );
        }
        remaining -= length;
    }
    const lastSegment = segments[segments.length - 1];
    if (lastSegment instanceof Line2D) return Point2D.fromPoint2D(lastSegment.end);
    const endAngle = lastSegment.endAngleD * Math.PI / 180;
    return new Point2D(
        lastSegment.center.x + lastSegment.radius * Math.cos(endAngle),
        lastSegment.center.y + lastSegment.radius * Math.sin(endAngle)
    );
}

export class ToolStitchingMarkPolyline extends DrawingTool {
    constructor(id: string, init?: Partial<DrawingTool>) {
        super(id, init);
        this.name = "Stitching Mark Polyline";
        this.description = "Creates a styled path of leather stitching holes along an offset polyline.";
        this.icon = "icon-stitching-mark-polyline";
        this.category = "Markers";
        this.addDesignElementsParameter("Sources", "Base Points, Arcs, and Paths");
        this.addReferencePointParameter("Centroid", "Offset Direction Point");
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Offset",
            name: "Offset",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Signed distance; positive offsets toward the direction point"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "CornerRadius",
            name: "Corner Radius",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 0,
            description: "Radius for corners; zero creates sharp intersections"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "Closed",
            name: "Closed Polygon",
            inputType: ToolInputParameterType.BOOLEAN,
            required: true,
            defaultValue: false,
            description: "Connect the final point back to the first point"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "StitchMarkSize",
            name: "Stitch Mark Size",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 1,
            description: "Diameter of each stitching mark in millimeters"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "StitchMarkPitch",
            name: "Stitch Mark Pitch",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 3,
            description: "Center-to-center spacing in millimeters, or mark count when Stitch Pitch as Count is enabled"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "StitchPitchAsCount",
            name: "Stitch Pitch as Count",
            inputType: ToolInputParameterType.BOOLEAN,
            required: true,
            defaultValue: false,
            description: "Interpret the truncated Stitch Mark Pitch as the number of marks to distribute along the path"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "GapFirst",
            name: "Gap First",
            inputType: ToolInputParameterType.BOOLEAN,
            required: true,
            defaultValue: true,
            description: "Leave one stitch pitch between the path start and the first mark"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "ForceGapLast",
            name: "Force Gap Last",
            inputType: ToolInputParameterType.BOOLEAN,
            required: true,
            defaultValue: false,
            description: "Adjust the final spacing so the path ends one pitch after the last mark"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "ForceWholeStitches",
            name: "Force Whole Stitches",
            inputType: ToolInputParameterType.BOOLEAN,
            required: true,
            defaultValue: false,
            description: "Adjust the final spacing so a whole number of pitches reaches the path end"
        }));
        this.addDrawingToolParameter(new DrawingToolParameter({
            id: "ForceStitchAdjustmentCount",
            name: "Force Stitch Adjustment Count",
            inputType: ToolInputParameterType.NUMBER,
            required: true,
            defaultValue: 3,
            description: "Number of marks at the end to adjust; use -1 to adjust the whole path"
        }));
    }

    public getNumericExpressionOutputs(outputShape: Shape2D) {
        const outputs = super.getNumericExpressionOutputs(outputShape);
        if (!(outputShape instanceof StitchingMarksPath2D)) return outputs;

        const pathLength = outputShape.pathLength;
        if (this.designServices?.lengthExpressionOutputsEnabled !== false &&
            typeof pathLength === "number" && Number.isFinite(pathLength)) {
            outputs.push({
                name: "length",
                displayName: "Length",
                description: "Length of the offset stitch path",
                value: pathLength
            });
        }
        outputs.push({
            name: "count",
            displayName: "Count",
            description: "Number of stitch marks in the path",
            value: outputShape.markCenters.length
        });
        return outputs;
    }

    public validateCreationInputParameters(inputParameters: Record<string, any>): string | undefined {
        return validatePolylineSources(inputParameters.Sources);
    }

    public execute(designElement: DrawnDesignElement, inputParameters: Record<string, any>): Shape2D {
        const sources = this.resolveInputParameterValue(inputParameters.Sources, "Sources", designElement.id);
        const centroid = this.resolveInputParameterValue(inputParameters.Centroid, "Centroid", designElement.id);
        const offset = this.resolveInputParameterValue(inputParameters.Offset ?? 0, "Offset", designElement.id);
        const cornerRadius = this.resolveInputParameterValue(inputParameters.CornerRadius ?? 0, "CornerRadius", designElement.id);
        const closed = inputParameters.Closed ?? false;
        const markSize = this.resolveInputParameterValue(inputParameters.StitchMarkSize ?? 1, "StitchMarkSize", designElement.id);
        const pitch = this.resolveInputParameterValue(inputParameters.StitchMarkPitch ?? 3, "StitchMarkPitch", designElement.id);
        const pitchAsCount = inputParameters.StitchPitchAsCount ?? false;
        const gapFirst = inputParameters.GapFirst ?? true;
        const forceGapLast = inputParameters.ForceGapLast ?? false;
        const forceWholeStitches = inputParameters.ForceWholeStitches ?? false;
        const adjustmentCount = this.resolveInputParameterValue(
            inputParameters.ForceStitchAdjustmentCount ?? 3,
            "ForceStitchAdjustmentCount",
            designElement.id
        );

        if (!Array.isArray(sources) || !(centroid instanceof ReferencePoint2D) ||
            !Number.isFinite(offset) || !Number.isFinite(cornerRadius) || cornerRadius < 0 ||
            typeof closed !== "boolean" ||
            !Number.isFinite(markSize) || markSize <= 0 ||
            !Number.isFinite(pitch) || pitch <= 0 ||
            typeof pitchAsCount !== "boolean" ||
            typeof gapFirst !== "boolean" || typeof forceGapLast !== "boolean" ||
            typeof forceWholeStitches !== "boolean") {
            throw new DrawingToolLocalError("Ordered base points or arcs, an offset direction point, and valid stitch measurements are required.");
        }

        const pathBuilder = new ToolOffsetPolyLine("TOPL", { designServices: this.designServices });
        const path = pathBuilder.execute(new DrawnDesignElement({ id: designElement.id }), {
            Sources: sources,
            Centroid: centroid,
            Offset: offset,
            StartOffset: 0,
            EndOffset: 0,
            CornerRadius: cornerRadius,
            Closed: closed
        });
        if (!(path instanceof Polyline2D) || !path.segments.length) {
            throw new Error("The offset path must contain at least one segment.");
        }

        const segments = path.segments;
        const lengths = segments.map(getSegmentLength);
        const totalLength = lengths.reduce((sum, length) => sum + length, 0);
        if (!Number.isFinite(totalLength) || totalLength <= 1e-10) {
            throw new Error("The offset path must have positive length.");
        }

        const forced = !pitchAsCount && (forceGapLast || forceWholeStitches);
        if (forced && (!Number.isInteger(adjustmentCount) || (adjustmentCount !== -1 && adjustmentCount < 1))) {
            throw new DrawingToolLocalError("Stitch spacing cannot be forced: adjustment count must be -1 or a positive whole number.");
        }

        const initialGap = gapFirst ? pitch : 0;
        let markCount: number;
        if (pitchAsCount) {
            markCount = Math.trunc(pitch);
        } else if (forceGapLast) {
            markCount = Math.max(1, Math.round((totalLength - initialGap - pitch) / pitch) + 1);
        } else if (forceWholeStitches) {
            markCount = Math.max(gapFirst ? 1 : 2, Math.round((totalLength - initialGap) / pitch) + 1);
        } else {
            markCount = Math.max(0, Math.floor((totalLength - initialGap) / pitch + 1e-10) + 1);
        }

        const distances: number[] = [];
        if (pitchAsCount) {
            if (markCount > 0) {
                if (closed) {
                    const interval = totalLength / markCount;
                    const startIndex = gapFirst ? 1 : 0;
                    for (let index = 0; index < markCount; index++) {
                        distances.push((index + startIndex) * interval);
                    }
                } else if (markCount === 1) {
                    distances.push(totalLength / 2);
                } else if (gapFirst) {
                    const interval = totalLength / (markCount + 1);
                    for (let index = 1; index <= markCount; index++) distances.push(index * interval);
                } else {
                    const interval = totalLength / (markCount - 1);
                    for (let index = 0; index < markCount; index++) distances.push(index * interval);
                }
            }
        } else if (!forced) {
            for (let index = 0; index < markCount; index++) distances.push(initialGap + index * pitch);
        } else {
            const adjustedMarkCount = adjustmentCount === -1
                ? markCount
                : Math.min(markCount, adjustmentCount);
            const firstAdjustedIndex = markCount - adjustedMarkCount;
            const hasFixedPrefix = firstAdjustedIndex > 0;
            const anchor = hasFixedPrefix
                ? initialGap + (firstAdjustedIndex - 1) * pitch
                : 0;
            const adjustedIntervals = hasFixedPrefix
                ? adjustedMarkCount
                : gapFirst
                    ? markCount
                    : markCount - 1;
            const intervalCount = adjustedIntervals + (forceGapLast ? 1 : 0);
            const adjustedPitch = (totalLength - anchor) / intervalCount;
            if (!Number.isFinite(adjustedPitch) || adjustedPitch <= 1e-10) {
                throw new DrawingToolLocalError("Stitch spacing cannot be forced for this path and adjustment count.");
            }

            for (let index = 0; index < markCount; index++) {
                if (index < firstAdjustedIndex) {
                    distances.push(initialGap + index * pitch);
                } else if (hasFixedPrefix) {
                    distances.push(anchor + (index - firstAdjustedIndex + 1) * adjustedPitch);
                } else if (gapFirst) {
                    distances.push((index + 1) * adjustedPitch);
                } else {
                    distances.push(index * adjustedPitch);
                }
            }
        }

        const markDistances = distances.filter(distance => distance >= -1e-10 && distance <= totalLength + 1e-10);
        const markCenters = markDistances.map(distance =>
            getPointAlongPath(segments, lengths, Math.min(totalLength, Math.max(0, distance)))
        );
        if (closed && markCenters.length > 1 && Math.abs(markDistances[0]) <= 1e-8 &&
            Math.abs(markDistances[markDistances.length - 1] - totalLength) <= 1e-8) {
            markCenters.pop();
        }
        const output = new StitchingMarksPath2D(markCenters, markSize / 2, totalLength);
        designElement.setReferencePoint(Point2D.fromPoint2D(path.start));
        return output;
    }
}
