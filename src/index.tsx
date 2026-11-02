import { Component, render } from 'preact';

import './style.scss';
import { PatternEngine } from './model/engine';
import { App, RECOVERABLE_ERROR_EVENT } from './ui/app';

declare global {
    var patternEngine: PatternEngine;
}

type AppRootState = {
    patternEngine?: PatternEngine;
    hasError: boolean;
    fatalErrorDetails?: string;
};

class AppRoot extends Component<{}, AppRootState> {
    state: AppRootState = { hasError: false };

    private handleWindowError = (event: ErrorEvent) => {
        const message = this.getErrorMessage(event.error ?? event.message);
        window.dispatchEvent(new CustomEvent(RECOVERABLE_ERROR_EVENT, { detail: { message } }));
    };

    private handleUnhandledRejection = (event: PromiseRejectionEvent) => {
        const message = this.getErrorMessage(event.reason);
        window.dispatchEvent(new CustomEvent(RECOVERABLE_ERROR_EVENT, { detail: { message } }));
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
        this.showFatalError(error, errorInfo.componentStack);
    }

    private getErrorMessage(error: unknown): string {
        if (error instanceof Error) return error.message || error.name;
        if (typeof error === 'string') return error;
        if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
            return error.message;
        }
        return 'An unexpected application error occurred.';
    }

    private showFatalError(error: unknown, componentStack?: string) {
        console.error('Pattern CAD encountered an unexpected error.', error);
        const errorDetails = error instanceof Error
            ? error.stack || `${error.name}: ${error.message}`
            : String(error);
        this.setState({
            hasError: true,
            fatalErrorDetails: [
                errorDetails,
                componentStack ? `Component stack:\n${componentStack}` : undefined
            ].filter(Boolean).join('\n\n')
        });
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
                    {this.state.fatalErrorDetails && (
                        <details>
                            <summary>View error details</summary>
                            <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                                {this.state.fatalErrorDetails}
                            </pre>
                        </details>
                    )}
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