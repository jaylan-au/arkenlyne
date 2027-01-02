import { h } from 'preact';
import { useState } from 'preact/hooks';
import { PatternEngine } from '../model/engine';
import { DesignLayer, DesignStyle, DrawnDesignElement, DrawingTool, LineStyleDescriptor, ToolInputParameterType, TransformOperationElement } from '../model/model';
import { ToolPalette, PropertyInspector, SidebarSection, ElementSearch, LayersPanel, ZoomToFitButton } from './ui-components';
import { DesignControlToolbar } from './design-control-toolbar';
import type { ToolCreationSession } from './tool-creation';

export type DesignWorkspaceProps = {
    path?: string;
    patternEngine: PatternEngine;
    selectedElement?: DrawnDesignElement;
    focusExpressionParameterRequest: number;
    designStyles: DesignStyle[];
    designLayers: DesignLayer[];
    toolPalettePosition: { x: number; y: number };
    isToolPaletteDragging: boolean;
    defaultDesignStyleName: string;
    defaultDesignLayerName: string;
    creationSession?: ToolCreationSession;
    toolPaletteRef: (element: HTMLDivElement | null) => void;
    onToolSelect: (tool: DrawingTool) => void;
    onDefaultDesignStyleChange: (styleName: string) => void;
    onDefaultDesignLayerChange: (layerName: string) => void;
    onCurrentBoardIdPrefixChange: (idPrefix: string) => void;
    undoRedoEnabled: boolean;
    undoAvailable: boolean;
    redoAvailable: boolean;
    undoRedoDisabledReason?: string;
    onUndo: () => void;
    onRedo: () => void;
    onParameterChange: (paramId: string, value: any) => void;
    onParameterCommit: () => void;
    onElementNameChange: (name: string) => string | undefined;
    onDesignElementsSelect: (paramId: string, value: any, append?: boolean) => void;
    onCreationParameterChange: (paramId: string, value: any) => void;
    onSkipOptionalReference: () => void;
    onStyleChange: (designStyle: DesignStyle | undefined, localStyle: LineStyleDescriptor) => void;
    onLayerChange: (layer: DesignLayer | undefined) => void;
    onDesignFileSettingsChange: () => void;
    onElementDelete: (element: DrawnDesignElement) => void;
    onOpenElementInInspector: (element: DrawnDesignElement) => void;
    canDeleteTransformOperation: (operation: TransformOperationElement) => boolean;
    onTransformOperationDelete: (operation: TransformOperationElement) => void;
    onZoomToFit: () => void;
    onToolPalettePointerDown: (event: PointerEvent) => void;
    onToolPalettePointerMove: (event: PointerEvent) => void;
    onToolPalettePointerUp: (event: PointerEvent) => void;
    onToolPaletteKeyDown: (event: KeyboardEvent) => void;
};

export function DesignWorkspace(props: DesignWorkspaceProps) {
    const [isToolPaletteCollapsed, setIsToolPaletteCollapsed] = useState(false);
    const {
        patternEngine,
        selectedElement,
        toolPalettePosition,
        isToolPaletteDragging,
        creationSession
    } = props;
    const nextReferenceParameter = creationSession?.referenceParameters[creationSession.referenceSelections.length];
    const nextSingleElementParameter = creationSession && !nextReferenceParameter
        ? creationSession.singleElementParameters[creationSession.singleElementSelectionIndex]
        : undefined;
    const nextDesignElementsParameter = creationSession && !nextReferenceParameter && !nextSingleElementParameter
        ? creationSession.elementParameters[creationSession.elementSelectionIndex]
        : undefined;

    return (
        <>
            <div class="sidebar-right">
                <SidebarSection title="Property Inspector">
                    <PropertyInspector
                        selectedElement={selectedElement}
                        focusExpressionParameterRequest={props.focusExpressionParameterRequest}
                        designStyles={props.designStyles}
                        designLayers={props.designLayers}
                        onParameterChange={props.onParameterChange}
                        onParameterCommit={props.onParameterCommit}
                        onElementNameChange={props.onElementNameChange}
                        onDesignElementsSelect={props.onDesignElementsSelect}
                        onStyleChange={props.onStyleChange}
                        onLayerChange={props.onLayerChange}
                        onElementDelete={props.onElementDelete}
                        canDeleteTransformOperation={props.canDeleteTransformOperation}
                        onTransformOperationDelete={props.onTransformOperationDelete}
                        getExpressionBuilderContext={elementId => patternEngine.getExpressionBuilderContextForElementId(elementId)}
                        onSaveAsParameter={(name, expression) => {
                            const parameter = patternEngine.saveDesignParameterElement(
                                patternEngine.getNextDesignParameterId(),
                                name,
                                '',
                                expression
                            );
                            return parameter.name;
                        }}
                    />
                </SidebarSection>
                <SidebarSection title="Layers" initiallyOpen={false}>
                    <LayersPanel
                        patternEngine={patternEngine}
                        onDesignFileSettingsChange={props.onDesignFileSettingsChange}
                    />
                </SidebarSection>
                <SidebarSection title="Find Element" initiallyOpen={false}>
                    <div class="element-search-controls">
                        <ElementSearch
                            elements={patternEngine.designServices.designElements.filter(
                                (element): element is DrawnDesignElement =>
                                    element instanceof DrawnDesignElement
                            )}
                            onZoomToElement={elementId => patternEngine.zoomToDesignElements([elementId])}
                            onOpenInInspector={props.onOpenElementInInspector}
                        />
                        <ZoomToFitButton onZoomToFit={props.onZoomToFit} />
                    </div>
                </SidebarSection>
            </div>
            <DesignControlToolbar
                designElement={patternEngine.displayElement}
                designStyles={props.designStyles}
                designLayers={props.designLayers}
                defaultDesignStyleName={props.defaultDesignStyleName}
                defaultDesignLayerName={props.defaultDesignLayerName}
                currentBoardIdPrefix={patternEngine.currentDesignBoard?.idPrefix ?? ''}
                occupiedBoardIdPrefixes={patternEngine.currentDesignFile?.designBoards
                    .filter(board => board !== patternEngine.currentDesignBoard)
                    .map(board => board.idPrefix) ?? []}
                onDefaultDesignStyleChange={props.onDefaultDesignStyleChange}
                onDefaultDesignLayerChange={props.onDefaultDesignLayerChange}
                onCurrentBoardIdPrefixChange={props.onCurrentBoardIdPrefixChange}
                undoRedoEnabled={props.undoRedoEnabled}
                undoAvailable={props.undoAvailable}
                redoAvailable={props.redoAvailable}
                pointLabelsVisible={patternEngine.referencePointLabelsVisible}
                undoRedoDisabledReason={props.undoRedoDisabledReason}
                onUndo={props.onUndo}
                onRedo={props.onRedo}
                onPointLabelsVisibilityChange={visible => patternEngine.setReferencePointLabelsVisible(visible)}
            />
            <div
                ref={props.toolPaletteRef}
                class={`floating-tool-palette${isToolPaletteDragging ? ' is-dragging' : ''}${isToolPaletteCollapsed ? ' is-collapsed' : ''}`}
                style={{ left: `${toolPalettePosition.x}px`, top: `${toolPalettePosition.y}px` }}
            >
                <div class="floating-tool-palette-header">
                    <button
                        type="button"
                        class="floating-tool-palette-handle"
                        aria-label="Move tool palette"
                        onPointerDown={props.onToolPalettePointerDown}
                        onPointerMove={props.onToolPalettePointerMove}
                        onPointerUp={props.onToolPalettePointerUp}
                        onPointerCancel={props.onToolPalettePointerUp}
                        onKeyDown={props.onToolPaletteKeyDown}
                    >
                        Tool Palette
                    </button>
                    <button
                        type="button"
                        class="floating-tool-palette-toggle"
                        aria-label={isToolPaletteCollapsed ? 'Expand tool palette' : 'Collapse tool palette'}
                        aria-expanded={!isToolPaletteCollapsed}
                        aria-controls="floating-tool-palette-content"
                        title={isToolPaletteCollapsed ? 'Expand tool palette' : 'Collapse tool palette'}
                        onClick={() => setIsToolPaletteCollapsed(collapsed => !collapsed)}
                    >
                        <svg viewBox="0 0 20 20" aria-hidden="true">
                            <path d={isToolPaletteCollapsed ? 'm5 8 5 5 5-5' : 'm5 12 5-5 5 5'} />
                        </svg>
                    </button>
                </div>
                <div id="floating-tool-palette-content" class="floating-tool-palette-content">
                    {nextReferenceParameter && (
                        <div class="tool-creation-prompt" role="status">
                            Select {nextReferenceParameter.name} from a reference point.
                            {!nextReferenceParameter.required && (
                                <button type="button" onClick={props.onSkipOptionalReference}>
                                    Use source centroid
                                </button>
                            )}
                            Press Esc to cancel.
                        </div>
                    )}
                    {nextDesignElementsParameter && (
                        <div class="tool-creation-prompt" role="status">
                            {creationSession?.creationValueParameters?.map(parameter => (
                                <label class="tool-creation-value" key={parameter.id}>
                                    <span>{parameter.name}</span>
                                    {parameter.inputType === ToolInputParameterType.BOOLEAN ? (
                                        <input
                                            type="checkbox"
                                            checked={creationSession.creationValues?.[parameter.id] === true}
                                            onChange={event => props.onCreationParameterChange(
                                                parameter.id,
                                                (event.currentTarget as HTMLInputElement).checked
                                            )}
                                        />
                                    ) : (
                                        <input
                                            type="text"
                                            inputMode="decimal"
                                            value={creationSession.creationValues?.[parameter.id] ?? ''}
                                            onInput={event => props.onCreationParameterChange(
                                                parameter.id,
                                                (event.currentTarget as HTMLInputElement).value
                                            )}
                                        />
                                    )}
                                </label>
                            ))}
                            Select {nextDesignElementsParameter.name} by clicking or dragging over design elements. Press Enter to finish, or Esc to cancel.
                        </div>
                    )}
                    {nextSingleElementParameter && (
                        <div class="tool-creation-prompt" role="status">
                            Select {nextSingleElementParameter.name} by clicking a design element. Press Esc to cancel.
                        </div>
                    )}
                    <ToolPalette
                        tools={patternEngine.getToolLibrary()}
                        onToolSelect={props.onToolSelect}
                        buttonSize={32}
                    />
                </div>
            </div>
        </>
    );
}