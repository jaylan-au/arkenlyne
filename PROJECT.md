# Pattern CAD

A browser-based 2D CAD tool for drafting leather craft patterns, built with Preact, TypeScript,
and Vite. Rendering is done via SVG (`@svgdotjs/svg.js`), and geometric/parametric relationships
are computed with `mathjs`.

## Stack

- **UI**: Preact (`src/index.tsx`), styled with SCSS (`src/style.scss`)
- **Rendering**: SVG DOM, manipulated via `@svgdotjs/svg.js`
- **Build**: Vite
- **Events**: `mitt` (tiny event emitter) for internal pub/sub
- **Math**: `mathjs`, used by expression-driven values (see `value-expression.ts`)

## Structure

- `src/index.tsx` — app entry point, top-level Preact component (tool palette + property inspector)
- `src/model/engine.ts` — `PatternEngine`, the main interface between the UI and the design logic;
  owns the display element and dispatches data changes
- `src/model/model.ts` — core design data model: `DesignFile`, `DesignBoard`, `DesignLayer`,
  `DesignElement`, `DesignStyle`, `DesignServicesContainer`, `IdGenerator`
- `src/model/shapes.ts` — shape primitives (`Shape2D` and variants) drawn on the design board
- `src/model/geometry.ts` — geometric primitives (`Point2D`, `BoundingBox2D`) and math helpers
- `src/model/tools.ts` — `DrawingTool` implementations (e.g. placing points at an angle/distance,
  along a line) used to construct pattern geometry
- `src/model/value-expression.ts` — parametric/expression-driven values (backed by `mathjs`)
- `src/model/defaults.ts` — default styles/layers/config for new design files
- `src/ui/ui-components.ts` — reusable UI component helpers

## Key concepts

- A `DesignFile` contains one or more `DesignBoard`s, each holding `DesignElement`s organized
  into `DesignLayer`s with `DesignStyle`s applied.
- `DrawingTool`s are the mechanism for constructing geometry (points, lines) interactively.
- `PatternEngine` is the single entry point the UI layer talks to — it holds the tool library,
  the current design file/board, and pushes updates to the SVG display element.

## Running locally

```bash
npm install
npm run dev      # start Vite dev server
npm run build    # production build
npm run preview  # preview the production build
```

## Status

Early stage / actively evolving — many parts of the model (layers, styles, tool library,
undo/redo, persistence) are still stubs or TODOs. Check `AGENTS.md` for contribution
conventions before making changes.
