# Arkenlyne

Arkenlyne is a browser-based 2D CAD application for drafting parametric craft patterns and
preparing them for print. Build designs from geometry on a canvas, connect values and references so
changes flow through dependent geometry, define printable pattern pieces, and export tiled pages or
vector files.

The application is built with Preact, TypeScript, and Vite. SVG powers interactive drawing and
vector output, and `mathjs` evaluates expression-driven values. Measurements are expressed in
millimeters.

## Getting started

### Requirements

- Node.js and npm versions supported by the installed Vite toolchain
- A modern desktop browser with SVG, ES modules, IndexedDB, and file download support

Arkenlyne is intended for current desktop browsers. A formal browser/version support matrix is
not currently maintained; browser storage and file export behavior can vary.

### Install and run locally

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. The splash screen is shown by default; add `?nosplash=1` to the
URL to bypass it.

### Project commands

```sh
npm test          # Run the Vitest suite
npm run build     # Build the application and documentation site
npm run preview   # Preview the production application build
npm run docs:dev  # Run the documentation site locally on port 5174
npm run docs:build
npm run secrets:scan # Scan working tree and Git history with Gitleaks
```

The secrets scan requires [Gitleaks](https://github.com/gitleaks/gitleaks) to be installed and
available on `PATH`. On macOS, install it with `brew install gitleaks`. The scan redacts detected
secret values in its output.

## Using Arkenlyne

The main areas of the application are:

- **Design** — construct and inspect geometry on the canvas, select elements, and edit their
  properties.
- **Parameters** — define named design values and expressions for reuse across a design.
- **Setup** — configure shared visual styles, typography, and printed-output settings.
- **Pieces** — define printable parts from design geometry, including cut boundaries and internal
  features.
- **Print** — compare layouts, preview tiled output, and download print-ready files.

For detailed workflows, see the [User Guide](docs/user-guide.md). The documentation site is under
[`docs/`](docs/). Design files are JSON and can be downloaded from the application; PDF and SVG
downloads are exports for printing or sharing, not editable design files.

Browser autosaves are stored locally in IndexedDB. They remain in the browser unless cleared from
the application or browser storage. They are not a substitute for downloading and keeping copies of
important design files.

## Configuration

Application build configuration is read from `config/app-config.json`. Copy
`config/app-config.example.json` to that path and edit the values; the local config file is ignored
by Git. If it is absent, the example file supplies the defaults.

| Option | Purpose |
| --- | --- |
| `splashTemplateFile` | Filename of a design JSON placed directly in `src/assets/`; enables a template-start option. |
| `splashGuideUrl` | URL used for the online guide link. |
| `legalPageEnabled` | Set to `true` to link the standalone legal page from the File menu and splash screen. |
| `commandLineEnabled` | Set to `false` to disable the command line. |
| `undoRedoEnabled` | Defaults to `true`; set to `false` to hide undo/redo controls and disable their shortcuts. |
| `undoRedoHistoryLimit` | Positive maximum number of undo/redo actions to retain; defaults to `10`. |
| `appHostingUrl` | Hosted-app URL exposed to the application and documentation links. |
| `selectionHitStrokeWidth` | Positive width in design units for the invisible selection hit area around arcs, polylines, and Bézier paths. |

The legal page uses the documents in `src/legal/`. These values are bundled into the client
application, so do not put credentials or secrets in this file.

## Project layout

- `src/index.tsx` — initializes the design engine and mounts the application
- `src/ui/app.tsx` — application shell, routing, global UI state, and file actions
- `src/ui/design-workspace.tsx` — design workspace, inspector, and tool palette
- `src/ui/tool-creation.ts` — multi-step tool selection and design-element creation
- `src/ui/splash-screen.tsx` — new/load/template entry screen
- `src/model/engine.ts` — application-facing design engine and canvas coordination
- `src/model/model.ts` — design-file, element, style, and dependency model
- `src/model/shapes.ts` and `src/model/geometry.ts` — shape and geometric primitives
- `src/model/tools.ts` — interactive construction and transformation operations
- `src/model/value-expression.ts` and `src/model/standard-expression-functions.ts` — expression
  evaluation and shared expression behavior
- `src/model/pattern-piece-*` — pattern-piece validation, layout, and export
- `src/services/` — persistence and supporting services
- `src/style.scss` — application styles

## License

Arkenlyne is distributed under the Apache License, Version 2.0. See [LICENSE](LICENSE).

## Security

Please do not commit credentials, API keys, or other secrets. Run `npm run secrets:scan` before
publishing changes; the Gitleaks configuration is in [`.gitleaks.toml`](.gitleaks.toml).

## Project status

This application is actively evolving. The UI and user guide describe the current workflows. See
[RELEASE_NOTES.md](RELEASE_NOTES.md) for notable changes.
