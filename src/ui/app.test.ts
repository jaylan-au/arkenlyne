import { afterEach, describe, expect, it, vi } from 'vitest';
import { route } from 'preact-router';
import { App, loadAutosavePreference } from './app';
import { syncElementLabelCss } from './design-setup-page';
import { PatternEngine } from '../model/engine';
import { DesignFile, DesignServicesContainer, DrawnDesignElement } from '../model/model';
import { ToolPointAbsolute } from '../model/point-tools';

vi.mock('preact-router', async importOriginal => ({
    ...await importOriginal<typeof import('preact-router')>(),
    route: vi.fn()
}));

afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
});

describe('autosave preference', () => {
    it('defaults the browser-wide autosave preference to off', () => {
        vi.stubGlobal('localStorage', { getItem: () => null });

        expect(loadAutosavePreference()).toBe(false);
    });
});

describe('command line keyboard shortcut', () => {
    class EditableElement {
        isContentEditable = false;
        matches() { return true; }
    }

    const createApp = () => {
        const storage = { getItem: () => null, setItem: vi.fn() };
        vi.stubGlobal('window', { localStorage: storage, location: { pathname: '/design', search: '?nosplash=1' } });
        vi.stubGlobal('document', { documentElement: { dataset: {} } });
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer();
        return new App({ patternEngine: engine });
    };

    const shortcutEvent = (overrides: Partial<KeyboardEvent> = {}) => ({
        code: 'Backslash',
        key: '\\',
        ctrlKey: true,
        metaKey: false,
        altKey: false,
        shiftKey: false,
        target: null,
        preventDefault: vi.fn(),
        ...overrides
    } as unknown as KeyboardEvent);

    it('opens with Ctrl+Backslash but does not steal the shortcut from another input', () => {
        vi.stubGlobal('navigator', { platform: 'Linux' });
        vi.stubGlobal('HTMLElement', EditableElement);
        const app = createApp() as any;
        app.openCommandLine = vi.fn();
        app.closeCommandLine = vi.fn();

        const event = shortcutEvent();
        app.handleWindowKeyDown(event);
        expect(app.openCommandLine).toHaveBeenCalledOnce();
        expect(event.preventDefault).toHaveBeenCalledOnce();

        app.openCommandLine.mockClear();
        app.state.commandLineOpen = true;
        const closeEvent = shortcutEvent({ target: new EditableElement() as unknown as EventTarget });
        app.handleWindowKeyDown(closeEvent);
        expect(app.closeCommandLine).toHaveBeenCalledOnce();
        expect(closeEvent.preventDefault).toHaveBeenCalledOnce();

        app.state.commandLineOpen = false;
        app.handleWindowKeyDown(shortcutEvent({ repeat: true }));
        expect(app.openCommandLine).not.toHaveBeenCalled();
        app.handleWindowKeyDown(shortcutEvent({ target: new EditableElement() as unknown as EventTarget }));
        expect(app.openCommandLine).not.toHaveBeenCalled();
        app.handleWindowKeyDown(shortcutEvent({ shiftKey: true }));
        expect(app.openCommandLine).not.toHaveBeenCalled();
    });

    it('opens with Command+Backslash on macOS and rejects Control+Backslash', () => {
        vi.stubGlobal('navigator', { platform: 'MacIntel' });
        vi.stubGlobal('HTMLElement', EditableElement);
        const app = createApp() as any;
        app.openCommandLine = vi.fn();
        app.closeCommandLine = vi.fn();

        app.handleWindowKeyDown(shortcutEvent({ ctrlKey: false, metaKey: true }));

        expect(app.openCommandLine).toHaveBeenCalledOnce();

        app.openCommandLine.mockClear();
        app.handleWindowKeyDown(shortcutEvent());
        expect(app.openCommandLine).not.toHaveBeenCalled();
    });

    it('closes an open command line with Escape', () => {
        vi.stubGlobal('navigator', { platform: 'Linux' });
        const app = createApp() as any;
        app.state = { ...app.state, commandLineOpen: true, showSplash: false };
        app.openCommandLine = vi.fn();
        app.closeCommandLine = vi.fn();

        const event = shortcutEvent({ key: 'Escape', code: 'Escape' });
        app.handleWindowKeyDown(event);

        expect(app.closeCommandLine).toHaveBeenCalledOnce();
        expect(event.preventDefault).toHaveBeenCalledOnce();
    });

    it('deletes the selected design element with Delete outside editable controls', () => {
        vi.stubGlobal('navigator', { platform: 'Linux' });
        vi.stubGlobal('HTMLElement', EditableElement);
        const app = createApp() as any;
        const selectedElement = new DrawnDesignElement({ id: 'A-1' });
        app.state = { ...app.state, selectedElement, showSplash: false };
        app.handleElementDelete = vi.fn();

        const event = shortcutEvent({ key: 'Delete', code: 'Delete' });
        app.handleWindowKeyDown(event);

        expect(app.handleElementDelete).toHaveBeenCalledWith(selectedElement);
        expect(event.preventDefault).toHaveBeenCalledOnce();
    });

    it('does not delete the selected design element while editing or outside the design route', () => {
        vi.stubGlobal('navigator', { platform: 'Linux' });
        vi.stubGlobal('HTMLElement', EditableElement);
        const app = createApp() as any;
        app.state = { ...app.state, selectedElement: new DrawnDesignElement({ id: 'A-1' }), showSplash: false };
        app.handleElementDelete = vi.fn();

        app.handleWindowKeyDown(shortcutEvent({
            key: 'Delete',
            code: 'Delete',
            target: new EditableElement() as unknown as EventTarget
        }));
        app.state.currentPath = '/setup';
        app.handleWindowKeyDown(shortcutEvent({ key: 'Delete', code: 'Delete' }));

        expect(app.handleElementDelete).not.toHaveBeenCalled();
    });
});

describe('new file menu action', () => {
    it('replaces the design and clears an in-progress selection and design-specific UI state', () => {
        const storage = { getItem: vi.fn(() => null), setItem: vi.fn() };
        vi.stubGlobal('localStorage', storage);
        vi.stubGlobal('window', { localStorage: storage, location: { pathname: '/design', search: '?nosplash=1' } });
        vi.stubGlobal('document', { documentElement: { dataset: {} } });

        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer({ toolLibrary: [new ToolPointAbsolute('TPA')] });
        const oldElement = new DrawnDesignElement({ id: 'old' });
        const oldFile = new DesignFile({ designServices: engine.designServices }, false);
        oldFile.designElements.push(oldElement);
        engine.currentDesignFile = oldFile;
        engine.selectedDesignElement = oldElement;
        engine.defaultViewBox = { x: -105, y: -148.5, width: 210, height: 297 };
        engine.displayElement = { style: { setProperty: vi.fn() } } as never;
        Object.assign(engine, {
            primaryGroup: { clear: vi.fn() },
            selectionOverlayGroup: { clear: vi.fn() },
            renderedElementGroups: new Map(),
            canvas: { node: { style: {} }, viewbox: vi.fn() },
            activeDesignAreaSelection: { onSelect: vi.fn() },
            renderDesignElement: vi.fn()
        });

        const app = new App({ patternEngine: engine });
        app.state = {
            ...app.state,
            isFileMenuOpen: true,
            selectedElement: oldElement,
            defaultDesignStyleName: 'Old style',
            defaultDesignLayerName: 'Old layer'
        };
        app.setState = ((update: any, callback?: () => void) => {
            app.state = { ...app.state, ...(typeof update === 'function' ? update(app.state, app.props) : update) };
            callback?.();
        }) as typeof app.setState;
        const resetAutosave = vi.spyOn((app as any).autosaveScheduler, 'reset').mockImplementation(() => {});
        (app as any).pendingParameterIds.add('X');
        (app as any).pendingTransformOperation = {};

        const nodes = (node: any): any[] => {
            if (Array.isArray(node)) return node.flatMap(nodes);
            if (!node || typeof node !== 'object') return [];
            return [node, ...nodes(node.props?.children)];
        };
        const newFile = nodes(app.render()).find(node => node.props?.role === 'menuitem' && node.props.children === 'New File');
        expect(newFile).toBeDefined();
        newFile.props.onClick();

        expect(engine.currentDesignFile).not.toBe(oldFile);
        expect(engine.currentDesignFile?.designElements).toHaveLength(1);
        expect(engine.currentDesignFile?.designElements[0]).toMatchObject({ drawingToolId: 'TPA' });
        expect(engine.selectedDesignElement).toBeUndefined();
        expect((engine as any).activeDesignAreaSelection).toBeUndefined();
        expect(app.state).toMatchObject({
            selectedElement: undefined,
            creationSession: undefined,
            defaultDesignStyleName: '',
            defaultDesignLayerName: '',
            isFileMenuOpen: false
        });
        expect((app as any).pendingParameterIds.size).toBe(0);
        expect((app as any).pendingTransformOperation).toBeUndefined();
        expect(engine.canvas.viewbox).toHaveBeenCalledWith(engine.defaultViewBox);
        expect(engine.displayElement.style.setProperty).toHaveBeenCalledWith('--element-label-font-size', '1.5mm');
        expect(resetAutosave).toHaveBeenCalledOnce();
        expect(route).toHaveBeenCalledWith('/design', true);
    });
});

describe('design route rendering', () => {
    it('updates label styles without rendering the design view', () => {
        const refreshDesignElementRendering = vi.fn();
        const patternEngine = {
            currentDesignFile: {
                elementLabelFontFormat: { type: 'serif', sizeMm: 4, color: '#123456' }
            },
            displayElement: { style: { setProperty: vi.fn() } },
            refreshDesignElementRendering
        } as any;

        syncElementLabelCss(patternEngine);

        expect(patternEngine.displayElement.style.setProperty).toHaveBeenCalledTimes(3);
        expect(refreshDesignElementRendering).not.toHaveBeenCalled();
    });

    it('refreshes design labels after returning to the visible design route', () => {
        const refreshDesignElementRendering = vi.fn();
        const app = Object.create(App.prototype) as any;
        app.props = { patternEngine: { refreshDesignElementRendering } };
        vi.stubGlobal('document', { body: { classList: { toggle: vi.fn() } } });

        app.setRouteClass('/setup');
        app.setRouteClass('/design');

        expect(refreshDesignElementRendering).toHaveBeenCalledOnce();
    });
});

describe('created elements with local errors', () => {
    it('shows the error and selects an invalid created element in the inspector', () => {
        const element = new DrawnDesignElement({ id: 'A-2', localError: 'Fillet radius is too large.' });
        const app = Object.create(App.prototype) as any;
        app.props = { patternEngine: { selectDesignElement: vi.fn(() => false) } };
        app.state = { focusExpressionParameterRequest: 3, creationSession: {} };
        app.setState = ((update: any) => {
            app.state = { ...app.state, ...(typeof update === 'function' ? update(app.state, app.props) : update) };
        }) as typeof app.setState;
        app.showToast = vi.fn();

        app.selectCreatedElement(element);

        expect(app.props.patternEngine.selectDesignElement).toHaveBeenCalledWith(element);
        expect(app.state.selectedElement).toBe(element);
        expect(app.state.creationSession).toBeUndefined();
        expect(app.state.focusExpressionParameterRequest).toBe(4);
        expect(app.showToast).toHaveBeenCalledWith('Fillet radius is too large.', 'error');
    });
});

describe('recoverable design load errors', () => {
    it('logs invalid elements and exposes an error toast after loading the rest of the design', () => {
        const storage = { getItem: vi.fn(() => null), setItem: vi.fn() };
        vi.stubGlobal('localStorage', storage);
        vi.stubGlobal('window', { localStorage: storage, location: { pathname: '/design', search: '?nosplash=1' } });
        vi.stubGlobal('document', { documentElement: { dataset: {} } });

        const element = new DrawnDesignElement({ id: 'A-1', drawingToolId: 'TOPL' });
        element.localError = 'At least two distinct base points or one arc are required.';
        const designFile = {
            designName: 'Recoverable errors',
            designElements: [element],
            missingDrawingToolIds: []
        };
        const engine = Object.create(PatternEngine.prototype) as PatternEngine;
        engine.designServices = new DesignServicesContainer();
        engine.loadDesignFileFromJSON = vi.fn(() => {
            engine.currentDesignFile = designFile as unknown as DesignFile;
            return designFile as unknown as DesignFile;
        });
        const app = new App({ patternEngine: engine });
        app.setState = ((update: any, callback?: () => void) => {
            app.state = { ...app.state, ...(typeof update === 'function' ? update(app.state, app.props) : update) };
            callback?.();
        }) as typeof app.setState;
        vi.spyOn(app as any, 'resetAutosaveTimer').mockImplementation(() => {});
        app.showToast = vi.fn();
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

        try {
            const result = app.activateDesignFromJSON('{}');

            expect(result.elementErrors).toEqual([{
                id: 'A-1',
                name: undefined,
                drawingToolId: 'TOPL',
                message: element.localError
            }]);
            expect(consoleError).toHaveBeenCalledWith(
                'Design "Recoverable errors" loaded with element errors.',
                result.elementErrors
            );
            expect((app as any).showDesignLoadWarnings('Loaded broken.json', result)).toBe(true);
            expect(app.showToast).toHaveBeenCalledWith(
                'Loaded broken.json; 1 design element error(s); see console for details.',
                'error'
            );
        } finally {
            consoleError.mockRestore();
        }
    });
});