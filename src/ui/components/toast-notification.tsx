import { Component, h } from 'preact';

export type ToastType = 'info' | 'success' | 'error';

export class ToastNotification extends Component<{ message?: string; type?: ToastType }> {
    render() {
        if (!this.props.message) return null;
        const type = this.props.type ?? 'info';

        return (
            <div class={`toast-notification toast-${type}`} role={type === 'error' ? 'alert' : 'status'}>
                {this.props.message}
            </div>
        );
    }
}
