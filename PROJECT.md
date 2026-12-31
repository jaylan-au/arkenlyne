# Arkenlyne

Arkenlyne is a browser-based 2D CAD application for drafting parametric craft patterns and
preparing them for print. Designs are built from geometry on a canvas; values and references can
connect elements so that edits flow through dependent geometry. Pattern pieces can be assembled
from design geometry, arranged for output, and exported as tiled pages or vector files.

The application is built with Preact, TypeScript, and Vite. SVG is used for interactive drawing
and vector output, while `mathjs` evaluates expression-driven values.

## AI Advice 

This project heavily uses AI generated code.

## Product Areas

- **Design** — construct and inspect geometry on the canvas, select elements, and edit their
  properties.
- **Parameters** — define named design values and expressions for reuse across a design.
- **Setup** — configure shared visual styles, typography, and printed-output settings.
- **Pieces** — define printable parts from design geometry, including cut boundaries and internal
  features.
- **Print** — compare layouts, preview tiled output, and download print-ready files.

For task-oriented usage instructions, see the [User Guide](docs/user-guide.md).

## Key Concepts

- A design file stores geometry, named values, styles, pattern pieces, and output settings.
- Elements can refer to other elements or named values. These relationships form dependencies,
  allowing downstream geometry to update when an input changes.
- Pattern pieces describe how existing design geometry becomes cuttable parts and printed
  features; the canvas remains the source for that geometry.
- Measurements are expressed in millimeters. Exported print files should be printed at their
  intended scale.

## Code Layout

- `src/index.tsx` — initializes the design engine and mounts the app
- `src/ui/app.tsx` — application shell, routing, global UI state, and file actions
- `src/ui/design-workspace.tsx` — design workspace, inspector, and tool palette
- `src/ui/design-control-toolbar.tsx` — movable, corner-snapping toolbar and default style selector
- `src/ui/tool-creation.ts` — multi-step tool selection and design-element creation
- `src/ui/splash-screen.tsx` — new/load/template entry screen
- `src/model/engine.ts` — application-facing design engine and canvas coordination
- `src/model/model.ts` — design-file, element, style, and dependency model
- `src/model/shapes.ts` and `src/model/geometry.ts` — shape and geometric primitives
- `src/model/tools.ts` — interactive construction and transformation operations
- `src/model/value-expression.ts` and `src/model/standard-expression-functions.ts` — expression
  evaluation and shared expression behavior
- `src/model/pattern-piece-*` — pattern-piece validation, layout, and export
- `src/ui/` — workspace and supporting design, setup, piece, and print views
- `src/style.scss` — application styling

## Local Development

```bash
npm install
npm run dev
npm test
npm run build
```

## Build-time Configuration

The splash screen is shown by default and can be bypassed with `?nosplash=1`. Application build
settings come from `config/app-config.json`; copy `config/app-config.example.json` to that
git-ignored path to customize them. If the local file is absent, the example file supplies defaults:

- `splashTemplateFile` — filename of a design JSON placed directly in `src/assets/`;
  setting it adds a template-start option.
- `splashGuideUrl` — URL for the online guide link.
- `legalPageEnabled` — set to `true` to add a link to the standalone `legal.html` page to the
  File menu and splash screen. The page displays one legal document at a time and links to the
  Apache 2.0 license, privacy policy, and terms bundled from `src/legal/license.txt`,
  `src/legal/privacy-policy.txt`, and `src/legal/terms-of-use.txt`.
- `commandLineEnabled` — defaults to enabled; set to `false` to disable the command-line interface.
- `undoRedoEnabled` — defaults to enabled; set to `false` to hide undo/redo controls and disable their
  shortcuts.
- `undoRedoHistoryLimit` — positive maximum number of undo/redo actions to retain; defaults to `10`.
- `appHostingUrl` — absolute URL where the app is hosted. The app exposes this in
  `appConfig.appHostingUrl`, and VitePress uses it for the home-page and navigation links back to
  Arkenlyne.
- `selectionHitStrokeWidth` — positive width in design units for the invisible
  selection hit area around arcs, polylines, and Bézier paths; defaults to `6`.

See `AGENTS.md` for repository conventions. The application is actively evolving; treat the UI
and the user guide as the source of truth for currently available workflows.
