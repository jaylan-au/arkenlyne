import { Component, render } from 'preact';

import './style.scss';
import { PatternEngine } from './model/engine';
import { App } from './ui/app';

declare global {
    var patternEngine: PatternEngine;
}

type AppRootState = {
    patternEngine?: PatternEngine;
    hasError: boolean;
};

class AppRoot extends Component<{}, AppRootState> {
    state: AppRootState = { hasError: false };

    private handleWindowError = (event: ErrorEvent) => {
        this.showFatalError(event.error ?? new Error(event.message || 'An unexpected application error occurred.'));
    };

    private handleUnhandledRejection = (event: PromiseRejectionEvent) => {
        this.showFatalError(event.reason ?? new Error('An unhandled asynchronous error occurred.'));
    };

    componentDidMount() {
        window.addEventListener('error', this.handleWindowError);
        window.addEventListener('unhandledrejection', this.handleUnhandledRejection);

        try {
            const patternEngine = new PatternEngine('render-view');
            patternEngine.loadTools();
            patternEngine.newDesignFile();
            globalThis.patternEngine = patternEngine;
            this.setState({ patternEngine });
        } catch (error) {
            this.showFatalError(error);
        }
    }

    componentWillUnmount() {
        window.removeEventListener('error', this.handleWindowError);
        window.removeEventListener('unhandledrejection', this.handleUnhandledRejection);
    }

    componentDidCatch(error: Error, errorInfo: { componentStack?: string }) {
        console.error('Pattern CAD failed while rendering.', error, errorInfo.componentStack);
        this.setState({ hasError: true });
    }

    private showFatalError(error: unknown) {
        console.error('Pattern CAD encountered an unexpected error.', error);
        this.setState({ hasError: true });
    }

    render() {
        if (this.state.hasError) {
            return (
                <main
                    role="alert"
                    style={{ maxWidth: '40rem', margin: '10vh auto', padding: '2rem', fontFamily: 'sans-serif' }}
                >
                    <h1>Pattern CAD encountered an error</h1>
                    <p>An unexpected problem stopped the application. Reload Pattern CAD to continue.</p>
                    <p>
                        If local autosaves exist, they remain in this browser. After reloading, open File
                        &gt; Autosaves to restore the most recent saved design.
                    </p>
                    <button type="button" onClick={() => window.location.reload()}>Reload Pattern CAD</button>
                </main>
            );
        }

        return this.state.patternEngine
            ? <App patternEngine={this.state.patternEngine} />
            : <main aria-live="polite">Starting Pattern CAD…</main>;
    }
}

const appContainer = document.getElementById('app');
if (!appContainer) {
    document.body.textContent = 'Pattern CAD could not start because its application container is missing.';
} else {
    render(<AppRoot />, appContainer);
}