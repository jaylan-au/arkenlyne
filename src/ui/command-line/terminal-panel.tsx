import { Component, h } from 'preact';
import type { PatternEngine } from '../../model/engine';
import './command-line.scss';
import {
    CommandService,
    completeCommandInput,
    getCommandCompletions,
    type CommandPrompt
} from './command-service';

type TerminalOutput = { id: number; kind: 'command' | 'result' | 'error'; text: string };

type Props = {
    patternEngine: PatternEngine;
    defaultStyleName: string;
    defaultLayerName: string;
    onClose: () => void;
};

type State = {
    input: string;
    output: TerminalOutput[];
    suggestions: string[];
    selectedSuggestion: number;
    prompt?: CommandPrompt;
    isRunning: boolean;
};

const MAX_OUTPUT_ENTRIES = 300;

export class CommandLinePanel extends Component<Props, State> {
    private service: CommandService;
    private inputElement?: HTMLInputElement;
    private outputElement?: HTMLDivElement;
    private nextOutputId = 0;
    private commandHistory: string[] = [];
    private historyIndex = 0;
    private mounted = false;
    private promptResolver?: { resolve: (value: string) => void; reject: (error: Error) => void };

    constructor(props: Props) {
        super(props);
        this.service = new CommandService(props.patternEngine, props.defaultStyleName, props.defaultLayerName);
        this.state = {
            input: '',
            output: [{ id: 0, kind: 'result', text: 'Arkenlyne command interface. Type "help" for commands.' }],
            suggestions: [],
            selectedSuggestion: -1,
            isRunning: false
        };
        this.nextOutputId = 1;
    }

    componentDidMount() {
        this.mounted = true;
        this.inputElement?.focus();
    }

    componentDidUpdate(previousProps: Props) {
        if (this.outputElement) this.outputElement.scrollTop = this.outputElement.scrollHeight;
        if (previousProps.defaultStyleName !== this.props.defaultStyleName ||
            previousProps.defaultLayerName !== this.props.defaultLayerName) {
            this.service = new CommandService(
                this.props.patternEngine,
                this.props.defaultStyleName,
                this.props.defaultLayerName
            );
        }
    }

    componentWillUnmount() {
        this.mounted = false;
        this.promptResolver?.reject(new Error('Terminal session ended.'));
        this.promptResolver = undefined;
    }

    private appendOutput = (kind: TerminalOutput['kind'], text: string) => {
        if (!this.mounted) return;
        const entry = { id: this.nextOutputId++, kind, text };
        this.setState(state => ({
            output: [...state.output, entry].slice(-MAX_OUTPUT_ENTRIES)
        }));
    };

    private updateInput = (input: string) => {
        const suggestions = this.state.prompt
            ? []
            : input.trim()
                ? getCommandCompletions(input, this.props.patternEngine)
                : [];
        this.setState({ input, suggestions, selectedSuggestion: -1 });
    };

    private requestPrompt = (prompt: CommandPrompt): Promise<string> => new Promise((resolve, reject) => {
        this.promptResolver = { resolve, reject };
        this.setState({ prompt, input: '', suggestions: [], selectedSuggestion: -1 }, () => this.inputElement?.focus());
    });

    private submit = async () => {
        if (this.promptResolver) {
            const resolver = this.promptResolver;
            this.promptResolver = undefined;
            const answer = this.state.input.trim();
            this.setState({ prompt: undefined, input: '', suggestions: [] });
            resolver.resolve(answer);
            return;
        }
        if (this.state.isRunning) return;
        const command = this.state.input.trim();
        if (!command) return;

        this.commandHistory = [...this.commandHistory, command].slice(-100);
        this.historyIndex = this.commandHistory.length;
        this.appendOutput('command', `> ${command}`);
        this.setState({ input: '', suggestions: [], selectedSuggestion: -1, isRunning: true });
        try {
            const output = await this.service.execute(command, this.requestPrompt);
            for (const text of output) this.appendOutput('result', text);
        } catch (error) {
            if (this.mounted && error instanceof Error && error.message !== 'Terminal session ended.') {
                this.appendOutput('error', error.message);
            }
        } finally {
            if (this.mounted) this.setState({ isRunning: false });
        }
    };

    private chooseSuggestion = (suggestion: string) => {
        this.updateInput(`${suggestion} `);
        this.inputElement?.focus();
    };

    private completeInput = () => {
        const { suggestions, selectedSuggestion, input } = this.state;
        const completion = completeCommandInput(input, suggestions, selectedSuggestion);
        if (completion !== undefined) this.updateInput(completion);
    };

    private handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Enter') {
            event.preventDefault();
            void this.submit();
        } else if (event.key === 'Tab' && !this.state.prompt) {
            event.preventDefault();
            this.completeInput();
        } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && this.state.suggestions.length) {
            event.preventDefault();
            const offset = event.key === 'ArrowDown' ? 1 : -1;
            const count = this.state.suggestions.length;
            this.setState(state => ({
                selectedSuggestion: state.selectedSuggestion < 0
                    ? (offset > 0 ? 0 : count - 1)
                    : (state.selectedSuggestion + offset + count) % count
            }));
        } else if (event.key === 'ArrowUp' && !this.state.prompt && !this.state.suggestions.length) {
            event.preventDefault();
            if (!this.commandHistory.length) return;
            this.historyIndex = Math.max(0, this.historyIndex - 1);
            this.updateInput(this.commandHistory[this.historyIndex]);
        } else if (event.key === 'ArrowDown' && !this.state.prompt && !this.state.suggestions.length) {
            event.preventDefault();
            this.historyIndex = Math.min(this.commandHistory.length, this.historyIndex + 1);
            this.updateInput(this.commandHistory[this.historyIndex] ?? '');
        }
    };

    render() {
        const { input, output, suggestions, selectedSuggestion, prompt, isRunning } = this.state;
        return (
            <section class="command-line-panel" aria-label="Arkenlyne command line">
                <header class="command-line-header">
                    <strong>Command line</strong>
                    {prompt && <span class="command-line-prompt-message">{prompt.message}</span>}
                    <button type="button" class="command-line-close" aria-label="Close command line" onClick={this.props.onClose}>
                        ×
                    </button>
                </header>
                <div
                    class="command-line-output"
                    role="log"
                    aria-live="polite"
                    ref={element => { this.outputElement = element ?? undefined; }}
                >
                    {output.map(entry => (
                        <pre key={entry.id} class={`command-line-entry is-${entry.kind}`}>{entry.text}</pre>
                    ))}
                    {isRunning && !prompt && <div class="command-line-status">Working…</div>}
                </div>
                <div class="command-line-option-row">
                    {suggestions.length > 0 ? (
                        <div class="command-line-suggestions" role="listbox" aria-label="Command completions">
                            {suggestions.slice(0, 12).map((suggestion, index) => (
                                <button
                                    type="button"
                                    role="option"
                                    aria-selected={index === selectedSuggestion}
                                    class={index === selectedSuggestion ? 'is-selected' : ''}
                                    onMouseDown={event => event.preventDefault()}
                                    onClick={() => this.chooseSuggestion(suggestion)}
                                >
                                    {suggestion}
                                </button>
                            ))}
                        </div>
                    ) : prompt?.choices?.length ? (
                        <div class="command-line-choices" aria-label="Available values">
                            {prompt.choices.map(choice => (
                                <button
                                    type="button"
                                    onMouseDown={event => event.preventDefault()}
                                    onClick={() => {
                                        this.updateInput(choice);
                                        this.inputElement?.focus();
                                    }}
                                >
                                    {choice}
                                </button>
                            ))}
                        </div>
                    ) : null}
                </div>
                <form
                    class="command-line-input-row"
                    onSubmit={event => {
                        event.preventDefault();
                        void this.submit();
                    }}
                >
                    <label class="command-line-input-label" for="command-line-input">
                        {prompt ? '>' : '$'}
                    </label>
                    <input
                        id="command-line-input"
                        ref={element => { this.inputElement = element ?? undefined; }}
                        type="text"
                        autoComplete="off"
                        spellcheck={false}
                        aria-label={prompt ? prompt.message : 'Enter a command'}
                        placeholder={prompt ? 'Enter a value…' : 'Type a command…'}
                        value={input}
                        onInput={event => this.updateInput((event.currentTarget as HTMLInputElement).value)}
                        onKeyDown={this.handleKeyDown}
                        disabled={isRunning && !prompt}
                    />
                </form>
                <div class="command-line-help">Tab completes · ↑/↓ navigates · Esc closes</div>
            </section>
        );
    }
}
