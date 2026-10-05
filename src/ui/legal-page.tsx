import { h } from 'preact';

export type LegalPageProps = {
    licenseText: string;
    privacyPolicyText: string;
    termsOfUseText: string;
};

export function LegalPage(props: LegalPageProps) {
    return (
        <main class="legal-page">
            <header class="legal-page-header">
                <p class="legal-page-eyebrow">PATTERN CAD</p>
                <h1>License, privacy &amp; terms</h1>
            </header>
            <section class="legal-document-section" aria-labelledby="legal-license-title">
                <h2 id="legal-license-title">License</h2>
                <pre>{props.licenseText}</pre>
            </section>
            <section class="legal-document-section" aria-labelledby="legal-privacy-title">
                <h2 id="legal-privacy-title">Privacy policy</h2>
                <pre>{props.privacyPolicyText}</pre>
            </section>
            <section class="legal-document-section" aria-labelledby="legal-terms-title">
                <h2 id="legal-terms-title">Terms of use</h2>
                <pre>{props.termsOfUseText}</pre>
            </section>
        </main>
    );
}