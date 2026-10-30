import { Component, h, type ComponentChildren } from 'preact';

export class SidebarSection extends Component<{
    title: string;
    initiallyOpen?: boolean;
    children: ComponentChildren;
}> {
    render() {
        const { title, initiallyOpen = true, children } = this.props;
        return (
            <details class="sidebar-section panel" open={initiallyOpen}>
                <summary>{title}</summary>
                <div class="sidebar-section-content">{children}</div>
            </details>
        );
    }
}
