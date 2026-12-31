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
                <span>Arkenlyne</span>
                <span class="splash-brand-divider" aria-hidden="true" />
                <span class="splash-brand-note">PATTERN WORKSPACE</span>
            </header>
            <div class="splash-layout">
                <section class="splash-intro">
                    <p class="splash-eyebrow">MEASURED DESIGN, MADE FLEXIBLE</p>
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
                    <div class="splash-specimen-meta"><span>PATTERN WORKFLOW</span><span>DRAFT → PIECES → PRINT</span></div>
                    <svg class="splash-workflow" viewBox="0 0 520 300">
                        <defs>
                            <pattern id="splash-workflow-grid" width="12" height="12" patternUnits="userSpaceOnUse">
                                <path d="M 12 0 L 0 0 0 12" class="splash-workflow-grid-line" />
                            </pattern>
                        </defs>
                        <rect width="520" height="300" class="splash-workflow-background" />
                        <rect width="520" height="300" fill="url(#splash-workflow-grid)" />

                        <text x="18" y="26" class="splash-workflow-label">01  DRAFT</text>
                        <text x="176" y="26" class="splash-workflow-label">02  PIECES</text>
                        <text x="356" y="26" class="splash-workflow-label">03  PRINT</text>

                        <path d="M 148 138 H 164 M 159 133 L 164 138 159 143" class="splash-workflow-arrow" />
                        <path d="M 326 138 H 342 M 337 133 L 342 138 337 143" class="splash-workflow-arrow" />

                        <g>
                            <path d="M 39 79 C 39 66 52 59 77 59 C 102 59 115 66 115 79 L 115 157 C 115 178 100 193 77 193 C 54 193 39 178 39 157 Z"
                                class="splash-workflow-outline" />
                            <path d="M 49 69 L 30 53 M 105 69 L 124 53" class="splash-workflow-handle" />
                            <circle cx="49" cy="69" r="3.5" class="splash-workflow-node" />
                            <circle cx="105" cy="69" r="3.5" class="splash-workflow-node" />
                            <circle cx="30" cy="53" r="2.5" class="splash-workflow-control" />
                            <circle cx="124" cy="53" r="2.5" class="splash-workflow-control" />
                            <path d="M 24 78 V 192 M 20 78 H 28 M 20 192 H 28" class="splash-workflow-dimension" />
                            <text x="18" y="212" class="splash-workflow-note">EDITABLE CURVE</text>
                        </g>

                        <g>
                            <path d="M 192 79 C 192 66 205 59 230 59 C 255 59 268 66 268 79 L 268 157 C 268 178 253 193 230 193 C 207 193 192 178 192 157 Z"
                                class="splash-workflow-outline" />
                            <path d="M 199 84 C 199 74 210 68 230 68 C 250 68 261 74 261 84 L 261 155 C 261 172 249 184 230 184 C 211 184 199 172 199 155 Z"
                                class="splash-workflow-seam" />
                            <g class="splash-workflow-stitches">
                                <circle cx="201" cy="94" r="2" /><circle cx="201" cy="112" r="2" />
                                <circle cx="201" cy="130" r="2" /><circle cx="201" cy="148" r="2" />
                                <circle cx="208" cy="169" r="2" /><circle cx="224" cy="177" r="2" />
                                <circle cx="240" cy="177" r="2" /><circle cx="254" cy="168" r="2" />
                                <circle cx="259" cy="148" r="2" /><circle cx="259" cy="130" r="2" />
                                <circle cx="259" cy="112" r="2" /><circle cx="259" cy="94" r="2" />
                            </g>
                            <text x="190" y="212" class="splash-workflow-note">PIECE + SEAMLINE</text>
                        </g>

                        <g>
                            <rect x="357" y="48" width="137" height="184" class="splash-workflow-paper" />
                            <path d="M 366 59 H 376 M 371 54 V 64 M 475 59 H 485 M 480 54 V 64 M 366 219 H 376 M 371 214 V 224 M 475 219 H 485 M 480 214 V 224 M 420 140 H 430 M 425 135 V 145"
                                class="splash-workflow-registration" />
                            <path d="M 425 66 V 214 M 366 140 H 485" class="splash-workflow-centerline" />
                            <path d="M 393 88 C 393 81 401 77 425 77 C 449 77 457 81 457 88 L 457 159 C 457 177 444 190 425 190 C 406 190 393 177 393 159 Z"
                                class="splash-workflow-print-outline" />
                            <path d="M 401 96 C 401 91 408 87 425 87 C 442 87 449 91 449 96 L 449 158 C 449 171 440 181 425 181 C 410 181 401 171 401 158 Z"
                                class="splash-workflow-print-seam" />
                            <text x="402" y="207" class="splash-workflow-scale">1:1  ·  MM</text>
                            <text x="363" y="250" class="splash-workflow-note">TILED PRINT SHEET</text>
                        </g>
                    </svg>
                    <div class="splash-specimen-caption"><span>01–03</span><span>Draft geometry → pattern pieces → print.</span></div>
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