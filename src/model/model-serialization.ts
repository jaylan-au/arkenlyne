import { DesignElement } from "./design-element";
import type { DesignServicesContainer } from "./design-services";
import { Point2D, Transform2D } from "./geometry";
import { Arc2D, CatmullRomSpline2D, Circle2D, CubicBezier2D, DesignNote2D, getArcEndpoints, ImageReference2D, Line2D, Polyline2D, ReferencePoint2D, Shape2D, StitchingMarksPath2D, Text2D } from "./shapes";
import { ValueExpression } from "./value-expression";

export function serializeDesignValue(value: any, orderInDesign: number, seen = new WeakSet<object>()): any {
    if (value === null || value === undefined || typeof value !== 'object') return value;
    if (value instanceof ValueExpression) return value.toJSONForSave(orderInDesign);
    if (value instanceof DesignElement) return { type: 'design-element-reference', id: value.id };
    if (value instanceof ReferencePoint2D) {
        return value.label
            ? { type: 'design-element-reference', id: value.label }
            : { type: 'reference-point', x: value.point.x, y: value.point.y };
    }
    if (typeof value.id === 'string') return { type: 'design-element-reference', id: value.id };
    if (seen.has(value)) throw new Error('Cannot serialize a cyclic object without an ID.');
    seen.add(value);
    if (Array.isArray(value)) {
        const result = value.map(item => serializeDesignValue(item, orderInDesign, seen));
        seen.delete(value);
        return result;
    }
    const result: Record<string, any> = {};
    for (const [key, item] of Object.entries(value)) {
        if (key === 'designServices' || key === 'drawingTool' || key === 'designBoard') continue;
        result[key] = serializeDesignValue(item, orderInDesign, seen);
    }
    seen.delete(value);
    return result;
}

export function restoreDesignValue(value: any, elementsById: Map<string, DesignElement>, designServices: DesignServicesContainer): any {
    if (value === null || value === undefined || typeof value !== 'object') return value;
    if (value.type === 'value-expression') {
        return ValueExpression.fromJSONForLoad(value, { designServices });
    }
    if (value.type === 'design-element-reference') {
        const reference = elementsById.get(value.id);
        if (!reference) throw new Error(`Missing referenced design element "${value.id}".`);
        return reference;
    }
    if (value.type === 'reference-point') {
        return new ReferencePoint2D(new Point2D(value.x, value.y));
    }
    if (Array.isArray(value)) return value.map(item => restoreDesignValue(item, elementsById, designServices));
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [
        key,
        restoreDesignValue(item, elementsById, designServices)
    ]));
}

export function serializeOutputShape(shape: Shape2D | undefined): Record<string, any> | undefined {
    if (shape instanceof DesignNote2D) {
        return {
            type: 'DesignNote',
            shapes: Object.fromEntries(Array.from(shape.shapes, ([key, child]) => [
                key,
                serializeOutputShape(child)
            ]))
        };
    }
    if (shape instanceof ImageReference2D) {
        return {
            type: 'ImageReference',
            intrinsicWidth: shape.intrinsicWidth,
            intrinsicHeight: shape.intrinsicHeight,
            x: shape.x,
            y: shape.y,
            scale: shape.scale,
            fade: shape.fade,
            transform: {
                a: shape.transform.a,
                b: shape.transform.b,
                c: shape.transform.c,
                d: shape.transform.d,
                e: shape.transform.e,
                f: shape.transform.f
            }
        };
    }
    if (shape instanceof StitchingMarksPath2D) {
        return {
            type: 'StitchingMarksPath',
            markCenters: shape.markCenters.map(center => ({ x: center.x, y: center.y })),
            radius: shape.radius
        };
    }
    if (shape instanceof Polyline2D) {
        return {
            type: 'Polyline',
            start: { x: shape.start.x, y: shape.start.y },
            end: { x: shape.end.x, y: shape.end.y },
            segments: shape.segments.map(segment => serializeOutputShape(segment))
        };
    }
    if (shape instanceof Arc2D) {
        return {
            type: 'Arc',
            center: { x: shape.center.x, y: shape.center.y },
            radius: shape.radius,
            startAngleD: shape.startAngleD,
            endAngleD: shape.endAngleD,
            sweepDirection: shape.sweepDirection,
            isFullCircle: shape.isFullCircle
        };
    }
    if (shape instanceof CubicBezier2D) {
        return {
            type: 'Bezier',
            start: { x: shape.start.x, y: shape.start.y },
            control1: { x: shape.control1.x, y: shape.control1.y },
            control2: { x: shape.control2.x, y: shape.control2.y },
            end: { x: shape.end.x, y: shape.end.y }
        };
    }
    if (shape instanceof CatmullRomSpline2D) {
        return {
            type: 'CatmullRomSpline',
            points: shape.points.map(point => ({ x: point.x, y: point.y })),
            tension: shape.tension
        };
    }
    if (shape instanceof Circle2D) {
        return { type: 'Circle', center: { x: shape.center.x, y: shape.center.y }, radius: shape.radius };
    }
    if (shape instanceof Line2D) {
        return {
            type: 'Line',
            start: { x: shape.start.x, y: shape.start.y },
            end: { x: shape.end.x, y: shape.end.y }
        };
    }
    if (shape instanceof ReferencePoint2D) {
        return { type: 'Point', point: { x: shape.point.x, y: shape.point.y }, pointRadius: shape.pointRadius };
    }
    if (shape instanceof Text2D) {
        return {
            type: 'Text',
            position: { x: shape.position.x, y: shape.position.y },
            text: shape.text,
            rotationD: shape.rotationD,
            mirrored: shape.mirrored,
            rotationPivot: shape.rotationPivot && { x: shape.rotationPivot.x, y: shape.rotationPivot.y }
        };
    }
    return undefined;
}

export function restoreOutputShape(data: any): Shape2D | undefined {
    const point = (value: any) => Number.isFinite(value?.x) && Number.isFinite(value?.y)
        ? new Point2D(value.x, value.y)
        : undefined;
    const center = point(data?.center);
    if (data?.type === 'DesignNote' && data.shapes && typeof data.shapes === 'object' && !Array.isArray(data.shapes)) {
        const shapes: Array<[string, Shape2D]> = [];
        for (const [key, child] of Object.entries(data.shapes)) {
            const restored = restoreOutputShape(child);
            if (!(restored instanceof Shape2D)) return undefined;
            shapes.push([key, restored]);
        }
        return new DesignNote2D(new Map(shapes));
    }
    if (data?.type === 'ImageReference' &&
        [data.intrinsicWidth, data.intrinsicHeight, data.x, data.y, data.scale].every(Number.isFinite) &&
        data.intrinsicWidth > 0 && data.intrinsicHeight > 0 && data.scale > 0) {
        const transformData = data.transform;
        const transform = transformData &&
            ['a', 'b', 'c', 'd', 'e', 'f'].every(key => Number.isFinite(transformData[key]))
            ? new Transform2D(
                transformData.a, transformData.b, transformData.c,
                transformData.d, transformData.e, transformData.f
            )
            : new Transform2D(1, 0, 0, 1, 0, 0);
        return new ImageReference2D(
            '',
            data.intrinsicWidth,
            data.intrinsicHeight,
            data.x,
            data.y,
            data.scale,
            Number.isFinite(data.fade) && data.fade >= 0 && data.fade <= 100 ? data.fade : 50,
            transform
        );
    }
    if (data?.type === 'StitchingMarksPath' && Array.isArray(data.markCenters) &&
        Number.isFinite(data.radius) && data.radius > 0) {
        const markCenters = data.markCenters.map(point);
        if (markCenters.every(Boolean)) {
            return new StitchingMarksPath2D(markCenters, data.radius);
        }
    }
    if (data?.type === 'Bezier') {
        const start = point(data.start);
        const control1 = point(data.control1);
        const control2 = point(data.control2);
        const end = point(data.end);
        if (start && control1 && control2 && end) return new CubicBezier2D(start, control1, control2, end);
    }
    if (data?.type === 'CatmullRomSpline' && Array.isArray(data.points) && Number.isFinite(data.tension) && data.tension >= 0) {
        const points = data.points.map(point);
        if (points.length >= 2 && points.every(Boolean)) return new CatmullRomSpline2D(points, data.tension);
    }
    if (data?.type === 'Arc' && center && Number.isFinite(data.radius) &&
        Number.isFinite(data.startAngleD) && Number.isFinite(data.endAngleD)) {
        return new Arc2D(center, data.radius, data.startAngleD, data.endAngleD,
            data.sweepDirection === -1 ? -1 : 1, data.isFullCircle === true);
    }
    if (data?.type === 'Circle' && center && Number.isFinite(data.radius)) {
        return new Circle2D(center, data.radius);
    }
    if (data?.type === 'Line') {
        const start = point(data.start);
        const end = point(data.end);
        if (start && end) return new Line2D(start, end);
    }
    if (data?.type === 'Polyline' && Array.isArray(data.segments)) {
        const start = point(data.start);
        const end = point(data.end);
        const segments = data.segments.map((segment: any) => restoreOutputShape(segment));
        if (start && end && segments.length > 0 && segments.every(
            (segment: Shape2D | undefined): segment is Line2D | Arc2D => segment instanceof Line2D || segment instanceof Arc2D
        )) {
            return new Polyline2D(start, end, segments);
        }
    }
    if (data?.type === 'Point') {
        const position = point(data.point);
        if (position) {
            const output = new ReferencePoint2D(position);
            if (Number.isFinite(data.pointRadius)) output.pointRadius = data.pointRadius;
            return output;
        }
    }
    if (data?.type === 'Text') {
        const position = point(data.position);
        if (position && typeof data.text === 'string') {
            return new Text2D(position, data.text, Number.isFinite(data.rotationD) ? data.rotationD : 0,
                data.mirrored === true, point(data.rotationPivot));
        }
    }
    if (data?.type === 'Group' && data.shapes && typeof data.shapes === 'object') {
        // Legacy arc-wave output stored as two named arcs; it is now a single polyline path.
        const startArc = restoreOutputShape(data.shapes.StartArc);
        const endArc = restoreOutputShape(data.shapes.EndArc);
        if (startArc instanceof Arc2D && endArc instanceof Arc2D) {
            return new Polyline2D(getArcEndpoints(startArc).start, getArcEndpoints(endArc).end, [startArc, endArc]);
        }
    }
    return undefined;
}
