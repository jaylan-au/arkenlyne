import { h } from 'preact';

export type SplashScreenProps = {
    templateAvailable: boolean;
    guideUrl?: string;
    legalPageEnabled: boolean;
    deviceAutosaveEnabled: boolean;
    error?: string;
    onStartNew: () => void;
    onLoadDesign: () => void;
    onStartTemplate: () => void;
    onDeviceAutosaveEnabledChange: (enabled: boolean) => void;
};

export function SplashScreen(props: SplashScreenProps) {
    return (
        <main class="splash-screen" aria-labelledby="splash-title">
            <svg class="splash-routes" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
                <path class="splash-route splash-route-teal" d="M-100 600 H620 Q690 600 690 530 V260 Q690 230 712 208 L1020 -100" />
                <path class="splash-route splash-route-green" d="M-100 616 H740 Q810 616 810 546 V270 Q810 200 880 200 H1540" />
                <path class="splash-route splash-route-yellow" d="M-100 632 H850 Q890 632 918 604 L1132 390 Q1160 362 1200 362 H1540" />
                <path class="splash-route splash-route-orange" d="M-100 648 H760 Q800 648 828 676 L1152 1000" />
                <path class="splash-route splash-route-brown" d="M-100 664 H620 Q690 664 690 734 V1000" />
            </svg>
            <header class="splash-brand">
                <span class="splash-logomark" aria-hidden="true"><i /><i /></span>
                <span>Pattern CAD</span>
                <span class="splash-brand-divider" aria-hidden="true" />
                <span class="splash-brand-note">PATTERN WORKSPACE</span>
            </header>
            <div class="splash-layout">
                <section class="splash-intro">
                    <p class="splash-eyebrow"><span /> MEASURED DESIGN, MADE FLEXIBLE</p>
                    <h1 id="splash-title">Make it fit.<br /><em>Make it yours.</em></h1>
                    <p class="splash-description">
                        A 2D Fully Parametric Pattern and CAD Workspace
                    </p>
                    <p class="splash-description">
                        Draft connected geometry, shape it into pattern pieces, and prepare accurate output.
                    </p>
                    <div class="splash-actions" aria-label="Start a design">
                        <button type="button" class="splash-action splash-action-primary" onClick={props.onStartNew}>
                            <span class="splash-action-index">01</span>
                            <span class="splash-action-label">Start a new design</span>
                            <span class="splash-action-arrow" aria-hidden="true">&#8599;</span>
                        </button>
                        <button type="button" class="splash-action" onClick={props.onLoadDesign}>
                            <span class="splash-action-index">02</span>
                            <span class="splash-action-label">Load a design</span>
                            <span class="splash-action-arrow" aria-hidden="true">&#8599;</span>
                        </button>
                        {props.templateAvailable && (
                            <button type="button" class="splash-action" onClick={props.onStartTemplate}>
                                <span class="splash-action-index">03</span>
                                <span class="splash-action-label">Start with a template</span>
                                <span class="splash-action-arrow" aria-hidden="true">&#8599;</span>
                            </button>
                        )}
                    </div>
                    {props.error && <p class="splash-error" role="alert">{props.error}</p>}
                    {props.guideUrl && (
                        <a class="splash-guide-link" href={props.guideUrl} target="_blank" rel="noreferrer">
                            Open the online guide <span aria-hidden="true">&#8594;</span>
                        </a>
                    )}
                    {props.legalPageEnabled && (
                        <a class="splash-legal-link" href="./legal.html" target="_blank" rel="noreferrer">
                            License, privacy &amp; terms
                        </a>
                    )}
                    <label class="splash-autosave-setting">
                        <input
                            type="checkbox"
                            checked={props.deviceAutosaveEnabled}
                            onChange={event => props.onDeviceAutosaveEnabledChange((event.currentTarget as HTMLInputElement).checked)}
                        />
                        <span>Allow auto-save in this browser</span>
                    </label>
                    <p class="splash-footnote">Design files stay in your hands. Download a JSON copy to save your work.</p>
                </section>
                <aside class="splash-specimen" aria-hidden="true">
                    <div class="splash-specimen-meta"><span>FORM STUDY</span><span>01 / 01</span></div>
                    <svg viewBox="0 0 520 560" role="presentation">
                        <defs>
                            <pattern id="splash-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                                <path d="M 24 0 L 0 0 0 24" fill="none" stroke="currentColor" stroke-opacity=".1" stroke-width=".7" />
                            </pattern>
                        </defs>
                        <rect width="520" height="560" fill="url(#splash-grid)" />
                        <path class="splash-drawing-shadow" d="M155 92 Q260 35 365 92 L409 164 L382 438 Q260 493 138 438 L111 164 Z" />
                        <path class="splash-drawing-outline" d="M155 92 Q260 35 365 92 L409 164 L382 438 Q260 493 138 438 L111 164 Z" />
                        <path class="splash-drawing-detail" d="M170 111 Q260 66 350 111 L386 170 L361 418 Q260 456 159 418 L134 170 Z" />
                        <path class="splash-drawing-detail" d="M111 164 Q260 205 409 164 M138 438 Q260 394 382 438" />
                        <path class="splash-drawing-mark" d="M226 100 Q260 119 294 100 M260 119 L260 165" />
                        <circle class="splash-drawing-node" cx="260" cy="165" r="5" />
                        <circle class="splash-drawing-node" cx="111" cy="164" r="4" />
                        <circle class="splash-drawing-node" cx="409" cy="164" r="4" />
                        <path class="splash-dimension" d="M91 164 V438 M84 164 H101 M84 438 H101 M111 468 H409 M111 461 V475 M409 461 V475" />
                        <text x="66" y="304" transform="rotate(-90 66 304)">H · PARAMETRIC</text>
                        <text x="230" y="495">W · ADJUSTABLE</text>
                    </svg>
                    <div class="splash-specimen-caption"><span>01</span><span>One source. Many possibilities.</span></div>
                </aside>
            </div>
            <footer class="splash-footer"><span>2D PATTERN DESIGN</span><span>MM · VECTOR · PRINT</span></footer>
        </main>
    );
}