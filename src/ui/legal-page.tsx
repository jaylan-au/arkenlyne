import { h } from 'preact';

export type LegalPageProps = {
    licenseText: string;
    privacyPolicyText: string;
    termsOfUseText: string;
    appHostingUrl: string;
};

function getDocumentBody(document: { id: string; text: string }): string {
    return document.text.split(/\r?\n/).slice(document.id === 'license' ? 3 : 2).join('\n').trim();
}

export function LegalPage(props: LegalPageProps) {
    const documents = [
        { id: 'license', title: 'License', text: props.licenseText },
        { id: 'privacy', title: 'Privacy policy', text: props.privacyPolicyText },
        { id: 'terms', title: 'Terms of use', text: props.termsOfUseText }
    ];
    const selectedDocument = documents.find(document =>
        document.id === new URLSearchParams(window.location.search).get('document')) ?? documents[0];
    const documentLines = selectedDocument.text.trimStart().split(/\r?\n/);
    const metadata = selectedDocument.id === 'license'
        ? 'Apache License, Version 2.0 | January 2004'
        : documentLines[1];
    const documentBody = getDocumentBody(selectedDocument);
    const content = selectedDocument.id === 'license'
        ? <pre class="legal-license-text">{documentBody}</pre>
        : documentBody.split(/\n\s*\n/).filter(Boolean).map((block, index) => {
            const text = block.trim();
            const isHeading = text.length < 80 && !/[.!?:]$/.test(text);
            return isHeading
                ? <h2 key={index}>{text}</h2>
                : <p key={index}>{text}</p>;
        });

    return (
        <main class="legal-page">
            <header class="legal-page-header">
                <div class="legal-page-topline">
                    <a class="legal-back-link" href={props.appHostingUrl}>
                        <span aria-hidden="true">&#8592;</span> Return to Pattern CAD
                    </a>
                    <p class="legal-page-eyebrow">PATTERN CAD / LEGAL</p>
                </div>
                <nav class="legal-document-links" aria-label="Legal documents">
                    {documents.map(document => (
                        <a
                            key={document.id}
                            href={`?document=${document.id}`}
                            target="_blank"
                            rel="noreferrer"
                            aria-current={selectedDocument.id === document.id ? 'page' : undefined}
                        >
                            {document.title}
                        </a>
                    ))}
                </nav>
                <div class="legal-page-title-block">
                    <h1>{selectedDocument.title}</h1>
                    <p>{metadata}</p>
                </div>
            </header>
            <section class={`legal-document-section${selectedDocument.id === 'license' ? ' is-license' : ''}`}>
                {content}
            </section>
        </main>
    );
}