import { Component, render } from 'preact';

import './style.scss';
import { PatternEngine } from './model/engine';
import { ToolPalette, PropertyInspector } from './ui/ui-components';
import { DrawnDesignElement } from './model/model';

class App extends Component<{ patternEngine: PatternEngine }, { selectedElement?: DrawnDesignElement }> {
    private hasPendingParameterChanges = false;

    constructor(props: { patternEngine: PatternEngine }) {
        super(props);
        this.state = { selectedElement: undefined };
        this.setupEventListeners();
    }

    setupEventListeners() {
        const { designServices } = this.props.patternEngine;
        if (designServices?.emitter) {
            designServices.emitter.on('User:ElementClicked', ({ designElement }) => {
                this.handleParameterCommit();
                this.setState({ selectedElement: designElement });
            });
        }
    }

    handleToolSelect = (tool: any) => {
        console.log('Tool selected:', tool.name);
        // TODO: Implement tool activation logic
    };

    handleParameterChange = (paramId: string, value: any) => {
        const { selectedElement } = this.state;
        if (selectedElement) {
            selectedElement.setInputParameterValue(paramId, value, false);
            this.hasPendingParameterChanges = true;
            this.setState({ selectedElement });
        }
    };

    handleParameterCommit = () => {
        const { selectedElement } = this.state;
        if (!selectedElement || !this.hasPendingParameterChanges) return;

        this.hasPendingParameterChanges = false;
        this.props.patternEngine.applyDataChange(selectedElement);
        this.setState({ selectedElement });
    };

    selectElement = (element: DrawnDesignElement) => {
        this.setState({ selectedElement: element });
    };

    render() {
        const { patternEngine } = this.props;
        const { selectedElement } = this.state;

        return (
            <div class="sidebar-right">
                <div id="tool-palette-container" class="panel">
                    <h2>Tool Palette</h2>
                    <ToolPalette
                        tools={patternEngine.getToolLibrary()}
                        onToolSelect={this.handleToolSelect}
                    />
                </div>
                <div id="property-inspector" class="panel">
                    <h2>Property Inspector</h2>
                    <PropertyInspector
                        selectedElement={selectedElement}
                        onParameterChange={this.handleParameterChange}
                        onParameterCommit={this.handleParameterCommit}
                    />
                </div>
            </div>
        );
    }
}



let patternEngine = new PatternEngine('render-view');
patternEngine.loadTools();
console.log(patternEngine);
patternEngine.newDesignFile();
console.log('Pattern engine initialized');
globalThis.patternEngine = patternEngine;
render(<App patternEngine={patternEngine} />, document.getElementById('app'));