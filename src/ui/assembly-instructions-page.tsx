import { Component, h } from 'preact';
import { PatternEngine } from '../model/engine';
import { PatternPieceElement } from '../model/model';

type AssemblyInstructionsPageState = {
    revision: number;
};

export class AssemblyInstructionsPage extends Component<
    { patternEngine: PatternEngine },
    AssemblyInstructionsPageState
> {
    constructor(props: { patternEngine: PatternEngine }) {
        super(props);
        this.state = { revision: 0 };
    }

    private getDesignFile() {
        return this.props.patternEngine.currentDesignFile;
    }

    private updateInstructions = (instructions: string[]) => {
        const designFile = this.getDesignFile();
        if (!designFile) return;
        designFile.assemblyInstructions = instructions;
        this.setState(state => ({ revision: state.revision + 1 }));
    };

    private updateInstruction = (index: number, value: string) => {
        const instructions = [...(this.getDesignFile()?.assemblyInstructions ?? [])];
        instructions[index] = value;
        this.updateInstructions(instructions);
    };

    private moveInstruction = (index: number, offset: number) => {
        const instructions = [...(this.getDesignFile()?.assemblyInstructions ?? [])];
        const destination = index + offset;
        if (destination < 0 || destination >= instructions.length) return;
        [instructions[index], instructions[destination]] = [instructions[destination], instructions[index]];
        this.updateInstructions(instructions);
    };

    private removeInstruction = (index: number) => {
        const instructions = [...(this.getDesignFile()?.assemblyInstructions ?? [])];
        instructions.splice(index, 1);
        this.updateInstructions(instructions);
    };

    private addInstruction = () => {
        this.updateInstructions([...(this.getDesignFile()?.assemblyInstructions ?? []), '']);
    };

    private updateNotes = (notes: string) => {
        const designFile = this.getDesignFile();
        if (!designFile) return;
        designFile.assemblyNotes = notes;
        this.setState(state => ({ revision: state.revision + 1 }));
    };

    render() {
        const designFile = this.getDesignFile();
        const instructions = designFile?.assemblyInstructions ?? [];
        const pieces = (designFile?.designElements ?? [])
            .filter((element): element is PatternPieceElement => element instanceof PatternPieceElement);
        return (
            <main class="assembly-instructions-page">
                <header class="assembly-instructions-header">
                    <div>
                        <div class="parameters-eyebrow">PROJECT DOCUMENTATION</div>
                        <h1>Assembly Instructions</h1>
                        <p>Write the steps for assembling this design. They will be printed with a bill of pieces.</p>
                    </div>
                </header>
                {!designFile ? (
                    <p class="assembly-instructions-empty" role="alert">No design file is open.</p>
                ) : (
                    <div class="assembly-instructions-layout">
                        <div class="assembly-instructions-editor">
                            <section class="assembly-instructions-section" aria-labelledby="assembly-steps-title">
                                <div class="assembly-instructions-section-heading">
                                    <div>
                                        <h2 id="assembly-steps-title">Steps</h2>
                                        <p>Add one instruction per step. Reorder steps to set the assembly sequence.</p>
                                    </div>
                                    <button type="button" onClick={this.addInstruction}>Add step</button>
                                </div>
                                {instructions.length ? (
                                    <ol class="assembly-instruction-list">
                                        {instructions.map((instruction, index) => (
                                            <li key={index}>
                                                <span class="assembly-instruction-number">{index + 1}</span>
                                                <textarea
                                                    aria-label={`Assembly instruction ${index + 1}`}
                                                    rows={2}
                                                    value={instruction}
                                                    onInput={event => this.updateInstruction(index, (event.currentTarget as HTMLTextAreaElement).value)}
                                                />
                                                <div class="assembly-instruction-actions">
                                                    <button
                                                        type="button"
                                                        aria-label={`Move assembly instruction ${index + 1} up`}
                                                        disabled={index === 0}
                                                        onClick={() => this.moveInstruction(index, -1)}
                                                    >Up</button>
                                                    <button
                                                        type="button"
                                                        aria-label={`Move assembly instruction ${index + 1} down`}
                                                        disabled={index === instructions.length - 1}
                                                        onClick={() => this.moveInstruction(index, 1)}
                                                    >Down</button>
                                                    <button
                                                        type="button"
                                                        aria-label={`Remove assembly instruction ${index + 1}`}
                                                        onClick={() => this.removeInstruction(index)}
                                                    >Remove</button>
                                                </div>
                                            </li>
                                        ))}
                                    </ol>
                                ) : (
                                    <p class="assembly-instructions-empty">No steps yet. Add a step to begin.</p>
                                )}
                            </section>
                            <section class="assembly-instructions-section" aria-labelledby="assembly-notes-title">
                                <label class="assembly-notes-field">
                                    <span id="assembly-notes-title">Design notes</span>
                                    <textarea
                                        rows={6}
                                        value={designFile.assemblyNotes}
                                        onInput={event => this.updateNotes((event.currentTarget as HTMLTextAreaElement).value)}
                                        placeholder="Materials, fitting notes, or other details for the maker."
                                    />
                                </label>
                            </section>
                        </div>
                        <aside class="assembly-piece-reference" aria-labelledby="assembly-piece-reference-title">
                            <div class="assembly-piece-reference-heading">
                                <h2 id="assembly-piece-reference-title">Current pattern pieces</h2>
                                <span>{pieces.length}</span>
                            </div>
                            {pieces.length ? (
                                <ul>
                                    {pieces.map(piece => (
                                        <li key={piece.id}>
                                            <strong>{piece.name?.trim() || 'Untitled piece'}</strong>
                                            <span>{piece.quantity} {piece.quantity === 1 ? 'copy' : 'copies'}</span>
                                            {!piece.includeInPrint && <small>Not included in print layout</small>}
                                        </li>
                                    ))}
                                </ul>
                            ) : (
                                <p class="assembly-instructions-empty">No pattern pieces yet. Create pieces in the Pieces workspace.</p>
                            )}
                        </aside>
                    </div>
                )}
            </main>
        );
    }
}
