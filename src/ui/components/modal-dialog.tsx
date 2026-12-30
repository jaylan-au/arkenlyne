import { Component, h, type ComponentChildren } from 'preact';

export class ModalDialog extends Component<{
    isOpen: boolean;
    title: string;
    onClose: () => void;
    children: ComponentChildren;
    size?: 'small' | 'medium' | 'large';
    dialogClassName?: string;
}> {
    private dialogElement?: HTMLDivElement;
    private previouslyFocusedElement?: HTMLElement;

    componentDidMount() {
        if (this.props.isOpen) this.activate();
    }

    componentDidUpdate(previousProps: Readonly<typeof this.props>) {
        if (previousProps.isOpen === this.props.isOpen) return;
        if (this.props.isOpen) this.activate();
        else this.deactivate();
    }

    componentWillUnmount() {
        this.deactivate();
    }

    private activate = () => {
        this.previouslyFocusedElement = document.activeElement instanceof HTMLElement
            ? document.activeElement
            : undefined;
        document.addEventListener('keydown', this.handleKeyDown);
        this.dialogElement?.focus();
    };

    private deactivate = () => {
        document.removeEventListener('keydown', this.handleKeyDown);
        this.previouslyFocusedElement?.focus();
        this.previouslyFocusedElement = undefined;
    };

    private handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
            event.preventDefault();
            this.props.onClose();
            return;
        }
        if (event.key !== 'Tab' || !this.dialogElement) return;

        const focusableElements = Array.from(this.dialogElement.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        ));
        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];
        if (!firstElement || !lastElement) {
            event.preventDefault();
            this.dialogElement.focus();
        } else if (event.shiftKey && (document.activeElement === firstElement || document.activeElement === this.dialogElement)) {
            event.preventDefault();
            lastElement.focus();
        } else if (!event.shiftKey && document.activeElement === lastElement) {
            event.preventDefault();
            firstElement.focus();
        }
    };

    private handleBackdropClick = (event: MouseEvent) => {
        if (event.target === event.currentTarget) this.props.onClose();
    };

    render() {
        if (!this.props.isOpen) return null;
        const size = this.props.size ?? 'medium';

        return (
            <div class="modal-backdrop" onClick={this.handleBackdropClick}>
                <div
                    ref={element => { this.dialogElement = element ?? undefined; }}
                    class={`modal-dialog modal-${size}${this.props.dialogClassName ? ` ${this.props.dialogClassName}` : ''}`}
                    role="dialog"
                    aria-modal="true"
                    aria-label={this.props.title}
                    tabIndex={-1}
                >
                    <header class="modal-dialog-header">
                        <h2>{this.props.title}</h2>
                        <button
                            type="button"
                            class="modal-dialog-close"
                            aria-label="Close"
                            title="Close"
                            onClick={this.props.onClose}
                        >
                            Close
                        </button>
                    </header>
                    <div class="modal-dialog-body">{this.props.children}</div>
                </div>
            </div>
        );
    }
}
