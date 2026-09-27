import { SVG, type G, type Svg } from "@svgdotjs/svg.js";
import { DesignBoard, DesignElement, DesignFile, DesignParameterElement, DesignServicesContainer, DrawnDesignElement } from "./model";
import { DrawingTool } from "./model";
import {
    ToolArcFromCenterRadiusAngles,
    ToolPointAbsolute,
    ToolPointAtAngleAndDistance,
    ToolPointAtAngleAndDistanceFromLine,
    ToolPointBisector,
    ToolPointDistanceAlongLine,
    ToolPointFractionOfLine,
    ToolPointIntersectionOfLines,
    ToolPointIntersectionXY
} from "./tools";
import { ReferencePoint2D } from "./shapes";
import { Point2D } from "./geometry";
import { ValueExpression } from "./value-expression";

export interface PatternEngineOptions {
    defaultViewBox?: { x: number; y: number; width: number; height: number };
    zoomFactor?: number;
    minZoom?: number;
    maxZoom?: number;
}

export interface ValueExpressionContext {
    valueExpression: ValueExpression;
    scope: Record<string, any>[];
}

export const A4_VIEW_BOX = { x: 0, y: 0, width: 210, height: 297 };

export const DesignAreaSelectMode = {
    REFERENCE_POINT: "reference-point",
    REFERENCE_POINT_OR_LOCATION: "reference-point-or-location"
} as const;

export type DesignAreaSelectMode = typeof DesignAreaSelectMode[keyof typeof DesignAreaSelectMode];
export type DesignAreaSelection = Point2D | ReferencePoint2D;



/**
 * There pattern engine handles the core logic and operations related to pattern design within the application.
 * It is also the main interface from the rest of the application to interact with the pattern design logic.
 */
export class PatternEngine {
    designServices!: DesignServicesContainer
    displayElementId: string;
    displayElement: HTMLElement; 
    canvas!: Svg;
    primaryGroup!: G;
    currentDesignFile: DesignFile | undefined;
    currentDesignBoard: DesignBoard | undefined;
    selectedDesignElement: DrawnDesignElement | undefined;
    private renderedElementGroups = new Map<string, G>();
    private hoveredDesignElementId: string | undefined;
    defaultViewBox: { x: number; y: number; width: number; height: number };
    zoomFactor: number;
    minZoom: number;
    maxZoom: number;
    private activeDesignAreaSelection?: {
        mode: DesignAreaSelectMode;
        onSelect: (selection: DesignAreaSelection) => void;
        scope?: DesignElement[];
    };

    //TODO Add some default layers and styles for new design files

    constructor(displayElementId: string, options: PatternEngineOptions = {}) {
        // Decide if i need this here as the designfile current creates its own...
        this.resetDesignServices();
        this.displayElementId = displayElementId;
        this.displayElement = document.getElementById(displayElementId) as HTMLElement;
        this.defaultViewBox = { ...A4_VIEW_BOX, ...options.defaultViewBox };
        if (this.defaultViewBox.width <= 0 || this.defaultViewBox.height <= 0) {
            throw new Error("The default SVG viewBox width and height must be positive.");
        }
        this.zoomFactor = Math.max(1.01, options.zoomFactor ?? 1.15);
        this.minZoom = Math.max(0.01, options.minZoom ?? 0.1);
        this.maxZoom = Math.max(this.minZoom, options.maxZoom ?? 20);

        this.initalizeDisplayElement();
    }   

    public initalizeDisplayElement(): void {
        this.displayElement = document.getElementById(this.displayElementId) as HTMLElement;
        this.displayElement.replaceChildren();

        this.canvas = SVG()
            .addTo(this.displayElement)
            .size("100%", "100%")
            .viewbox(this.defaultViewBox);
        this.primaryGroup = this.canvas.group().id("primaryGroup");

        this.enableCanvasNavigation();
    }

    private enableCanvasNavigation(): void {
        const svgElement = this.canvas.node;
        let lastPointer: { x: number; y: number } | undefined;

        svgElement.addEventListener("pointerdown", (event: PointerEvent) => {
            if (event.button !== 0) return;
            if (this.activeDesignAreaSelection) return;
            const target = event.target as Element | null;
            if (target?.closest?.("[data-design-element-id]")) return;
            lastPointer = { x: event.clientX, y: event.clientY };
            svgElement.setPointerCapture(event.pointerId);
            svgElement.style.cursor = "grabbing";
        });

        svgElement.addEventListener("pointermove", (event: PointerEvent) => {
            if (!lastPointer) return;

            const bounds = svgElement.getBoundingClientRect();
            const viewBox = this.canvas.viewbox();
            const deltaX = (event.clientX - lastPointer.x) * viewBox.width / bounds.width;
            const deltaY = (event.clientY - lastPointer.y) * viewBox.height / bounds.height;
            this.canvas.viewbox(viewBox.x - deltaX, viewBox.y - deltaY, viewBox.width, viewBox.height);
            lastPointer = { x: event.clientX, y: event.clientY };
        });

        const stopPanning = (event: PointerEvent) => {
            if (!lastPointer) return;
            lastPointer = undefined;
            if (svgElement.hasPointerCapture(event.pointerId)) {
                svgElement.releasePointerCapture(event.pointerId);
            }
            svgElement.style.cursor = "grab";
        };
        svgElement.addEventListener("pointerup", stopPanning);
        svgElement.addEventListener("pointercancel", stopPanning);
        svgElement.addEventListener("lostpointercapture", () => {
            lastPointer = undefined;
            svgElement.style.cursor = "grab";
        });

        svgElement.addEventListener("wheel", (event: WheelEvent) => {
            event.preventDefault();

            const bounds = svgElement.getBoundingClientRect();
            const fractionX = (event.clientX - bounds.left) / bounds.width;
            const fractionY = (event.clientY - bounds.top) / bounds.height;
            const viewBox = this.canvas.viewbox();
            const zoom = this.defaultViewBox.width / viewBox.width;
            const nextZoom = Math.min(
                this.maxZoom,
                Math.max(this.minZoom, zoom * (event.deltaY < 0 ? this.zoomFactor : 1 / this.zoomFactor))
            );
            const nextWidth = this.defaultViewBox.width / nextZoom;
            const nextHeight = viewBox.height * nextWidth / viewBox.width;
            const anchorX = viewBox.x + fractionX * viewBox.width;
            const anchorY = viewBox.y + fractionY * viewBox.height;

            this.canvas.viewbox(
                anchorX - fractionX * nextWidth,
                anchorY - fractionY * nextHeight,
                nextWidth,
                nextHeight
            );
        }, { passive: false });

        svgElement.addEventListener("click", (event: MouseEvent) => this.designElementClick(event));
        svgElement.addEventListener("pointerover", (event: PointerEvent) => this.designElementHover(event, true));
        svgElement.addEventListener("pointerout", (event: PointerEvent) => this.designElementHover(event, false));
        svgElement.style.cursor = "grab";
    }

    public applyDataChange(updatedDesignElement: DesignElement): void {
        const orderedUpdateList = this.designServices.getOrderedUpdateListForElement(updatedDesignElement);

        for (const element of orderedUpdateList) {
            element.executeOrderedUpdate(false);
            this.renderDesignElement(element);
        }
    }   

    public getNextDesignParameterId(): string {
        if (!this.currentDesignFile) throw new Error("No current design file set.");
        return this.currentDesignFile.getNextDesignParameterId();
    }

    public saveDesignParameterElement(
        id: string,
        name: string,
        description: string,
        expression: string
    ): DesignParameterElement {
        if (!this.currentDesignFile) throw new Error("No current design file set.");
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
            throw new Error("Use a name beginning with a letter or underscore, followed by letters, numbers, or underscores.");
        }
        const existingElement = this.designServices.designElements.find(element => element.id === id);
        if (existingElement && !(existingElement instanceof DesignParameterElement)) {
            throw new Error(`The ID "${id}" belongs to another design element.`);
        }

        const parameter = existingElement instanceof DesignParameterElement ? existingElement : undefined;
        const duplicateName = this.currentDesignFile.getDesignParameters().find(
            item => item.id !== id && item.name === name
        );
        if (duplicateName) throw new Error(`A design parameter named "${name}" already exists.`);

        const scopeElements = parameter
            ? this.designServices.getElementsInScopeForElementId(parameter.id)
            : this.designServices.designElements;
        const scope = scopeElements
            .filter((element): element is DesignParameterElement => element instanceof DesignParameterElement)
            .map(element => {
                const values: Record<string, number | undefined> = {};
                if (element.name) values[ValueExpression.getParameterVariableName(element.name)] = element.getValue();
                return values;
            });
        const candidateExpression = new ValueExpression(expression, { designServices: this.designServices });
        if (candidateExpression.evaluate(scope) === undefined) {
            throw new Error(candidateExpression.errorMessage || "Enter a valid value expression.");
        }

        const graph = this.designServices.designElementGraph;
        const renamedDependants = parameter && parameter.name !== name
            ? graph.getDependants(parameter.id)
                .map(dependant => this.designServices.designElements.find(element => element.id === dependant.id))
                .filter((element): element is DesignElement => element !== undefined)
            : [];
        for (const dependant of renamedDependants) {
            if (dependant instanceof DesignParameterElement) {
                dependant.valueExpression.renameParameterReference(parameter!.name, name);
            } else if (dependant instanceof DrawnDesignElement) {
                for (const input of dependant.inputParameters) {
                    const toolParameter = dependant.drawingTool?.getToolParameters().find(item => item.id === input.id);
                    if (toolParameter?.inputType !== "NUMBER" || !toolParameter.acceptsExpression) continue;
                    if (input.value instanceof ValueExpression) {
                        input.value.renameParameterReference(parameter!.name, name);
                    } else if (typeof input.value === "string" && ValueExpression.isExpressionString(input.value)) {
                        const valueExpression = ValueExpression.fromInputString(input.value, { designServices: this.designServices });
                        if (valueExpression.renameParameterReference(parameter!.name, name)) input.value = valueExpression;
                    }
                }
            }
        }

        const savedParameter = parameter ?? this.currentDesignFile.addDesignParameterElement(id, name, description, expression);
        savedParameter.name = name;
        savedParameter.description = description;
        savedParameter.valueExpression.designServices = this.designServices;
        savedParameter.setExpressionString(expression);
        savedParameter.executeOrderedUpdate();

        for (const dependant of renamedDependants) {
            if (dependant instanceof DesignParameterElement) {
                dependant.executeOrderedUpdate();
                graph.clearDependencies(dependant.id);
                const dependantScope = this.designServices.getElementsInScopeForElementId(dependant.id)
                    .filter((element): element is DesignParameterElement => element instanceof DesignParameterElement);
                for (const variable of dependant.valueExpression.dependsOnElements()) {
                    const parameterName = ValueExpression.getParameterName(variable);
                    const dependency = parameterName
                        ? dependantScope.find(element => element.name === parameterName)
                        : undefined;
                    if (dependency) graph.addDependency(dependant.id, dependency);
                }
            } else if (dependant instanceof DrawnDesignElement) {
                dependant.updateInputParameters();
            }
        }

        this.applyDataChange(savedParameter);
        return savedParameter;
    }

    public deleteDesignParameterElement(parameter: DesignParameterElement): boolean {
        return this.deleteDesignElement(parameter);
    }

    public deleteDesignElement(designElement: DesignElement): boolean {
        const registeredElement = this.designServices.designElements.find(element => element.id === designElement.id);
        if (!registeredElement || !this.designServices.designElementGraph.removeElement(designElement.id)) {
            return false;
        }

        const removeFromCollection = (elements: DesignElement[] | undefined) => {
            if (!elements) return;
            for (let index = elements.length - 1; index >= 0; index--) {
                if (elements[index].id === designElement.id) elements.splice(index, 1);
            }
        };
        removeFromCollection(this.designServices.designElements);
        if (this.currentDesignFile?.designElements !== this.designServices.designElements) {
            removeFromCollection(this.currentDesignFile?.designElements);
        }

        this.renderedElementGroups.get(designElement.id)?.remove();
        this.renderedElementGroups.delete(designElement.id);
        if (this.selectedDesignElement?.id === designElement.id) this.selectedDesignElement = undefined;
        if (this.hoveredDesignElementId === designElement.id) this.hoveredDesignElementId = undefined;
        if (this.activeDesignAreaSelection?.scope) {
            this.activeDesignAreaSelection.scope = this.activeDesignAreaSelection.scope.filter(
                element => element.id !== designElement.id
            );
        }

        this.designServices.emitter.emit('DesignElement:Deleted', registeredElement);
        return true;
    }

    public beginDesignAreaSelection(
        mode: DesignAreaSelectMode,
        onSelect: (selection: DesignAreaSelection) => void,
        scope?: DesignElement[]
    ): void {
        this.cancelDesignAreaSelection();
        this.activeDesignAreaSelection = { mode, onSelect, scope };
        for (const [elementId, elementGroup] of this.renderedElementGroups?.entries() ?? []) {
            this.updateDesignElementSelectableClass(elementId, elementGroup);
        }
        this.canvas.node.style.cursor = mode === DesignAreaSelectMode.REFERENCE_POINT ? "pointer" : "crosshair";
    }

    public cancelDesignAreaSelection(): void {
        this.activeDesignAreaSelection = undefined;
        for (const elementGroup of this.renderedElementGroups?.values() ?? []) {
            elementGroup.removeClass("design-element-selectable");
        }
        if (this.canvas?.node) this.canvas.node.style.cursor = "grab";
    }

    private isDesignElementSelectable(element: DesignElement): boolean {
        const selection = this.activeDesignAreaSelection;
        return !!selection &&
            element instanceof DrawnDesignElement &&
            element.outputShape instanceof ReferencePoint2D &&
            (!selection.scope || selection.scope.includes(element));
    }

    private updateDesignElementSelectableClass(elementId: string, elementGroup: G): void {
        const designElement = this.designServices.designElements.find(element => element.id === elementId);
        if (designElement && this.isDesignElementSelectable(designElement)) {
            elementGroup.addClass("design-element-selectable");
        } else {
            elementGroup.removeClass("design-element-selectable");
        }
    }

    private handleDesignAreaSelection(event: MouseEvent): boolean {
        const activeSelection = this.activeDesignAreaSelection;
        if (!activeSelection) return false;

        const target = event.target as Element | null;
        const elementGroup = target?.closest?.("[data-design-element-id]");
        const elementId = elementGroup?.getAttribute("data-design-element-id");
        const designElement = this.designServices.designElements.find(element => element.id === elementId);
        const referencePoint = designElement && this.isDesignElementSelectable(designElement)
            ? (designElement as DrawnDesignElement).outputShape as ReferencePoint2D
            : undefined;

        if (referencePoint) {
            this.cancelDesignAreaSelection();
            activeSelection.onSelect(referencePoint);
        } else if (
            !elementGroup &&
            activeSelection.mode === DesignAreaSelectMode.REFERENCE_POINT_OR_LOCATION
        ) {
            const point = this.canvas.point(event.clientX, event.clientY);
            this.cancelDesignAreaSelection();
            activeSelection.onSelect(new Point2D(point.x, point.y));
        }

        return true;
    }

    public designElementClick(e : MouseEvent): void {
        if (this.handleDesignAreaSelection(e)) return;

        const target = e.target as Element | null;
        const elementGroup = target?.closest?.("[data-design-element-id]");
        const elementId = elementGroup?.getAttribute("data-design-element-id");
        if (!elementId) return;

        const designElement = this.designServices.designElements.find(
            element => element.id === elementId
        );
        if (!(designElement instanceof DrawnDesignElement) || !designElement.outputShape) return;

        if (this.selectedDesignElement) {
            this.renderedElementGroups.get(this.selectedDesignElement.id)?.removeClass("design-element-selected");
        }
        this.selectedDesignElement = designElement;
        this.renderedElementGroups.get(designElement.id)?.addClass("design-element-selected");
        this.designServices.emitter.emit("User:ElementClicked", { e, designElement });
    }

    public designElementHover(e: PointerEvent, entering: boolean): void {
        const target = e.target as Element | null;
        const relatedTarget = e.relatedTarget as Element | null;
        const elementGroup = target?.closest?.("[data-design-element-id]");
        const relatedGroup = relatedTarget?.closest?.("[data-design-element-id]");
        const elementId = elementGroup?.getAttribute("data-design-element-id");
        const relatedElementId = relatedGroup?.getAttribute("data-design-element-id");
        if (!elementId || elementId === relatedElementId) return;

        if (entering) {
            if (this.hoveredDesignElementId) {
                this.renderedElementGroups.get(this.hoveredDesignElementId)?.removeClass("design-element-hovered");
            }
            this.hoveredDesignElementId = elementId;
            this.renderedElementGroups.get(elementId)?.addClass("design-element-hovered");
        } else if (this.hoveredDesignElementId === elementId) {
            this.renderedElementGroups.get(elementId)?.removeClass("design-element-hovered");
            this.hoveredDesignElementId = undefined;
        }
    }

    public setCurrentDesignFile(designFile: DesignFile): void {
        this.currentDesignFile = designFile; 
    }

    public getCurrentDesignFile(): DesignFile | undefined {
        return this.currentDesignFile;
    }   

    public getValueExpressionContextForElementId(elementId: string): ValueExpressionContext | undefined {
        const designElement = this.designServices.designElements.find(element => element.id === elementId);
        if (!(designElement instanceof DesignParameterElement)) return undefined;

        return {
            valueExpression: designElement.valueExpression,
            scope: this.designServices.getValuesInScopeForElementId(elementId)
        };
    }

    private resetDesignServices(): void {
        //snapshot the tool library before resetting the design services
        const toolLibrarySnapshot = this.designServices ? [...this.designServices.toolLibrary] : undefined;
        const emitter = this.designServices?.emitter;
        this.designServices = new DesignServicesContainer();
        if (toolLibrarySnapshot) {
            this.designServices.toolLibrary = toolLibrarySnapshot;
        }
        for (const tool of this.designServices.toolLibrary) {
            tool.designServices = this.designServices;
        }
        if (emitter) {
            this.designServices.emitter = emitter;
        }
    }

    public newDesignFile(): DesignFile {
        this.resetDesignServices();
        const designFile = new DesignFile({
            designServices: this.designServices
        });
        this.currentDesignFile = designFile;
        this.selectedDesignElement = undefined;
        this.hoveredDesignElementId = undefined;
        //Default to the first design board in the new design file (which by default is created)
        this.currentDesignBoard = designFile.designBoards[0];

        this.primaryGroup.clear();
        this.renderedElementGroups.clear();
        for (const element of designFile.designElements) {
            element.executeOrderedUpdate(false);
            this.renderDesignElement(element);
        }

        return designFile;
    }

    public saveDesignFileToJSON(): string {
        if (!this.currentDesignFile) throw new Error("No current design file set.");
        return this.currentDesignFile.toJSONForSave();
    }

    public loadDesignFileFromJSON(json: string): DesignFile {
        const previousServices = this.designServices;
        const previousDesignFile = this.currentDesignFile;
        const toolLibrary = [...previousServices.toolLibrary];
        const nextServices = new DesignServicesContainer({ toolLibrary });
        nextServices.emitter = previousServices.emitter;

        try {
            const designFile = DesignFile.fromJSONForLoad(json, nextServices);
            for (const tool of toolLibrary) tool.designServices = nextServices;
            this.designServices = nextServices;
            this.currentDesignFile = designFile;
            this.currentDesignBoard = designFile.designBoards[0];
            this.selectedDesignElement = undefined;
            this.hoveredDesignElementId = undefined;
            this.primaryGroup.clear();
            this.renderedElementGroups.clear();
            for (const element of designFile.designElements) this.renderDesignElement(element);
            return designFile;
        } catch (error) {
            for (const tool of toolLibrary) tool.designServices = previousServices;
            this.designServices = previousServices;
            this.currentDesignFile = previousDesignFile;
            throw error;
        }
    }

    private renderDesignElement(element: DesignElement): void {
        if (!(element instanceof DrawnDesignElement)) return;

        this.renderedElementGroups.get(element.id)?.remove();
        const elementGroup = this.primaryGroup.group()
            .attr("data-design-element-id", element.id);
        elementGroup.addClass("design-element");
        if (this.selectedDesignElement?.id === element.id) {
            elementGroup.addClass("design-element-selected");
        }
        if (this.hoveredDesignElementId === element.id) {
            elementGroup.addClass("design-element-hovered");
        }
        this.updateDesignElementSelectableClass(element.id, elementGroup);
        this.renderedElementGroups.set(element.id, elementGroup);
        if (element.drawingTool instanceof ToolPointAbsolute) {
            elementGroup.add(element.drawingTool.createSvgOutput(element));
        } else if (element.outputShape) {
            elementGroup.add(element.outputShape.createSvgOutput(element.localStyle));
        }
    }

    public addToolToLibrary(tool: DrawingTool): void {
        tool.designServices = this.designServices;
        this.designServices.toolLibrary.push(tool);
    }

    public getToolLibrary(): DrawingTool[] {
        return this.designServices.toolLibrary;
    }

    public startNewDesignElement(withDrawingTool: DrawingTool, onBoard: DesignBoard | undefined): DesignElement { 
        if (!this.currentDesignFile) {
            throw new Error("No current design file set.");
        }
        if (!onBoard) {
            onBoard = this.currentDesignBoard;
        }
        return this.currentDesignFile.addNewDrawnDesignElement(withDrawingTool, onBoard!);
    }

    // TODO Re=write this properly to load tools from the default module or configuration file plugin style
    public loadTools(): void {
        this.addToolToLibrary(new ToolPointAbsolute('TPA'));
        this.addToolToLibrary(new ToolPointAtAngleAndDistance('TPAAD'));
        this.addToolToLibrary(new ToolPointDistanceAlongLine('TPDAL'));
        this.addToolToLibrary(new ToolPointFractionOfLine('TPFOL'));
        this.addToolToLibrary(new ToolPointBisector('TPB'));
        this.addToolToLibrary(new ToolPointAtAngleAndDistanceFromLine('TPAADFL'));
        this.addToolToLibrary(new ToolPointIntersectionXY('TPIXY'));
        this.addToolToLibrary(new ToolPointIntersectionOfLines('TPIOL'));
        this.addToolToLibrary(new ToolArcFromCenterRadiusAngles('TACRA'));
    }
}