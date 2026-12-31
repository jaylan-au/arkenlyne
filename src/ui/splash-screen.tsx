import { h } from 'preact';
import leathercraftPatternHero from '../assets/leathercraft-pattern-hero.jpg';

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
                <span>Arkenlyne</span>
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
                    <div class="splash-specimen-meta"><span>LEATHERCRAFT PATTERN</span><span>DESIGN → PRINT</span></div>
                    <img class="splash-specimen-image" src={leathercraftPatternHero} alt="" />
                    <div class="splash-specimen-caption"><span>01</span><span>Editable geometry. Print-ready patterns.</span></div>
                </aside>
            </div>
            <footer class="splash-footer">
                <span>2D PATTERN DESIGN</span>
                <span>MM · VECTOR · PRINT</span>
                <a class="splash-github-link" href="https://github.com/jaylan-au/arkenlyne" target="_blank" rel="noreferrer">
                    View on GitHub <span aria-hidden="true">&#8599;</span>
                </a>
            </footer>
        </main>
    );
}