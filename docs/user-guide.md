# Arkenlyne User Guide

Arkenlyne is a browser-based workspace for drafting measured designs, turning canvas geometry
into pattern pieces, and preparing those pieces for printing. This guide walks through the main
areas of the app and a typical design-to-print workflow. Tool descriptions and on-screen prompts
provide details for individual construction operations.

## Get Oriented

The top navigation switches between five work areas. The menu button at the far right contains the
design-file actions.

| Area | Use it to |
| --- | --- |
| **Design** | Create and edit geometry on the canvas. |
| **Parameters** | Define named values and expressions shared by design elements. |
| **Setup** | Adjust typography, reusable line styles, and print defaults. |
| **Pieces** | Define cut boundaries and internal details for printable parts. |
| **Print** | Compare layouts, preview tiled pages, and export output. |

![The light-theme Design workspace, numbered to identify its main controls.](/guide-images/design-workspace.png)

The numbered markers identify:

1. **Main navigation** — switch between Setup, Parameters, Design, Pieces, and Print; open file actions from the menu.
2. **Drawing canvas** — view and edit the design geometry.
3. **Tool Palette** — choose categorized construction tools.
4. **Property Inspector** — edit the selected element; it shows a prompt when nothing is selected.
5. **Design toolbar** — set the ID prefix, default style, and default layer for new elements.
6. **Layers** — show or hide groups of design elements.
7. **Find Element** — search by element ID or name.

On **Design**, the canvas occupies the main workspace. The floating **Tool Palette** groups
construction operations by category; hover a tool to read its name and description. Drag the palette
header to move it. On the right, **Property Inspector** shows editable inputs and appearance options
for the selected element. **Find Element** searches by element ID or name and can zoom the canvas to
that element; **Zoom to fit all** shows all design geometry again. These inspector and search
sections can be collapsed.

## Create Design Geometry

1. Open **Design** and choose a tool from the palette. For a first point, choose **Point Absolute**;
	other point and arc tools build from existing reference points or elements.
2. Read the prompt displayed with the palette. Depending on the tool, enter requested values,
	choose one or more existing elements, or click a location on the canvas. When a tool asks for a
	reference point, hold **Shift** while clicking the canvas to use a free canvas location.
3. For a group selection, press **Enter** when the prompt says the selection is complete. Press
	**Esc** to cancel an operation in progress.
4. Select a created element to edit its inputs in **Property Inspector**. Numeric inputs that
	support expressions can use expressions; invalid values and update errors are shown in the
	workspace. Changes recalculate dependent geometry. An element that other elements depend on
	cannot be deleted until those dependencies are removed.
5. To give an element a readable label, enter a unique name among drawn elements in **Property
	Inspector**. Names cannot match the element ID format (such as `A-1`). Leave the name blank to
	show the ID. Expressions continue to reference the element by its stable ID.

Keep the source geometry on the canvas: pattern pieces are defined from it later. If the drawing
gets difficult to navigate, use **Find Element** or **Zoom to fit all**.

Use **Image Reference** in the **Images** tool category to add an SVG or bitmap as a tracing guide.
The image is placed below the design on the **Reference Images** layer. Select it on the canvas to
edit its X/Y position and uniform scale in **Property Inspector**. Images are not included in
pattern-piece boundaries or internal features. The **Fade (%)** setting defaults to `50` to make
the image less distracting; increase it to fade the image further.

## Undo and Redo

In **Design**, use **Undo** and **Redo** in the design toolbar, or press **Ctrl+Z** /
**Cmd+Z** to undo and **Ctrl+Shift+Z** / **Cmd+Shift+Z** to redo. **Ctrl+Y** also redoes on
Windows and Linux. Editable fields keep their native undo and redo behavior.

History covers completed Design element creation and deletion, including generated reference
points and grouped transform operations. Property Inspector edits remain outside this history;
their current values are preserved when an element is removed and later restored. Edits on other
pages do not invalidate this history. Before replay, it checks whether current element dependencies
still allow the operation; unsafe actions are refused without changing the design. Browser API
mutations are not recorded, and raw mutations may bypass these checks.

History is in memory for the current design only. Loading or starting another design clears it.
The history holds at most 10 actions by default and discards the oldest action when full. Builds
can hide the controls and disable shortcuts with `"undoRedoEnabled": false` in
`config/app-config.json`; `"undoRedoHistoryLimit"` sets the positive action limit.

## Use the Command Line

Advanced users can open the floating command panel with **Ctrl+Backslash** on Windows/Linux or
**Cmd+Backslash** on macOS (the `\` key; Shift is not required). Press **Esc** or the shortcut
again to close it; closing clears the current command history and output.

The command line can inspect and edit the current design, create elements and transforms, and
manage design parameters. Type `help` in the panel to see its commands. For the command reference,
input formats, prompts, relative element references, and output filtering, see the
[Command Line guide](/command-line).

Canvas picking is not available in the command line. The interface is enabled by default; builds
can disable it by setting `commandLineEnabled` to `false` in `config/app-config.json`.

## Reuse Measurements

Use **Parameters** for measurements that should be named, reused, or easy to adjust in one place.

1. Choose **Add parameter**.
2. Enter a meaningful **Parameter name**, an optional description, and a direct value or value
	expression. For example, an expression can refer to a parameter named `waist` as `params.waist`.
	**Build expression** opens the expression builder.
3. Choose **Save** in that row. The current value column shows the evaluated result.
4. Use **Dependencies** to see what the parameter uses and which elements use it.

In **Text at Point** text and **Printed Marker Point** labels, insert a parameter with the
placeholder <code v-pre>{{params.waist}}</code>, replacing `waist` with the parameter's exact
name. These fields support parameter substitution only; they do not evaluate expressions or apply
formatting. If a referenced parameter is unavailable, the placeholder remains in the text and the
field reports an error.

Save edits before moving on. A parameter cannot be deleted or reordered when doing so would break
an existing dependency.

![The Parameters workspace for managing named design values.]( /guide-images/parameters.png )

For expression syntax, available variables, and dependency behavior, see the [Expressions guide](/expressions).
To build and preview an expression interactively, see [Expression Builder](/expression-builder).

For step-by-step workflows, see [Pattern Pieces](/pattern-pieces), [Design Boards and Dependencies](/design-boards),
[Design Parameters](/design-parameters), and [Design Styles and Setup](/design-setup).

## Set Up Appearance and Printing

**Setup** contains three groups of settings:

- **Typography** controls the typeface, text size, and color for element labels and text elements.
- **Printed Output** sets A4, A3, or a custom page size, non-printing margins, overlap between tiled sheets,
  tiling order, layout algorithm, and spacing between packed pieces. Choose whether to print each
  piece's requested quantity and whether large gaps between piece elements are allowed.
- **Design styles** defines reusable line colors, widths, and dash patterns. Choose **Add design
  style**, edit the row, then choose **Save**. Piece boundaries and internal lines can use these styles.
- **Layers** groups design elements for visibility. Add and save a layer, then assign it in the
  Property Inspector or select it as the default layer for new elements in the design toolbar.
  Toggle layer visibility in the **Layers** section of the right sidebar on **Design** or **Pieces**.
  Hiding a layer affects canvas visibility, not pattern-piece rendering or print output.

Print settings affect output layout, not the underlying design geometry. Check page size and
margins here before exporting.

The **Design file** section lets you change the design name and set its auto-save interval. New
designs receive an automatically generated name and a ten-minute interval; auto-save is off by
default until allowed in this browser. The minimum interval is five minutes; a value below five
disables auto-save for that design. The **Allow auto-save in this browser** setting on Setup and the
splash screen pauses auto-saving across all designs on this device without deleting existing
backups.

![The Setup workspace, including typography, printed-output settings, and design styles.]( /guide-images/setup.png )

## Create Pattern Pieces

Create the source points and paths on **Design** first. On **Pieces**, choose **New piece**. Select a
piece in the list to edit its name, print quantity, canvas visibility, print inclusion, and workspace
position. The design opacity slider changes how strongly the underlying design is shown while you
work on pieces.

### Define the Cut Boundary

1. With the piece selected, choose **Pick points / arcs**.
2. Click the boundary's point vertices and paths on the canvas in outline order. An arc-wave is
	picked as a single path. The picked items are listed in that same order.
	Choose **Done** when finished; choose **Stop picking** or press
	**Esc** to stop the selection.
3. Alternatively, select geometry on the canvas first, then choose **Add canvas selection**.
4. Read the boundary status and correct any reported gaps or ordering problems. Use **Up** and
	**Down** to reorder items, **Reverse** to change a path's direction, and **Remove** to take an
	item out of the boundary.

The boundary must form a valid closed outline to export. A valid piece can be downloaded as a
full-size SVG with **Download full-size SVG**. Choose **Boundary line style** to use a design style
instead of the default. When a seam allowance is enabled, this styles the original seamline; the
allowance's own line style controls the outer cut line.
Renaming a design style keeps it assigned to the boundary; deleting it restores the default boundary style.

### Add Internal Details

Use **Internal lines** for details that should print inside a piece. Choose a line style, then select
**Pick feature elements** and click points and paths in path order. A single text label or printed
marker can also be used as a feature by itself. Choose **Done** to finish or **Stop picking** to
cancel. Existing internal lines can be restyled, reordered, or removed.

![The Pieces workspace, where a piece boundary and internal lines are edited.]( /guide-images/pieces.png )

## Write Assembly Instructions

Open **Assembly instructions** from the File menu to add an ordered list of steps and design notes.
Add a design description, then use **Add step** to create an instruction and move or remove steps to
arrange the assembly sequence. The description, steps, and notes are saved with the design file and
included in its JSON export. A design description is printed above the bill of pieces.

On **Print**, choose **Download assembly instructions PDF** to create a separate document from the
pattern-piece print layout. It lists every pattern piece and its print quantity, followed by the
ordered instructions and design notes. The PDF uses the page size and margins configured in Setup
and continues onto additional pages as needed. Assembly steps can also use placeholders such as
<code v-pre>{{params.waist}}</code>; their values are substituted when the PDF is generated, not in
the editor. On **Assembly Instructions**, enable **Include design parameters, formulas, and values**
to append every design parameter, its formula, and its current value to the PDF. This option is off
by default.

![The Assembly Instructions editor, with the current pattern pieces listed beside the steps and design notes.](/guide-images/assembly-instructions.png)

## Preview and Export

Open **Print** and choose **Generate layouts**. Compare the available packing algorithms by their
sheet count and layout dimensions, then choose **Use this layout** for the result you want to
preview. The summary shows included pieces, placed copies, sheet count, page size, and selected
algorithm. If a piece needs attention, return to **Pieces** and fix its boundary or print inclusion,
then recalculate.

To reduce paper for long, narrow pieces, enable **Allow compaction slicing** on each piece that may be
split (it is off by default), then enable **Compact fragments to save sheets (experimental)** before
generating layouts. Compact sheets may contain several separate fragments. Their labels identify the
piece name, copy, fragment number, and matching joins (`J`). Cut out the fragments, then align matching
numbered dashed join lines and tape them together. The overlap and spacing use the settings in Setup;
with zero overlap, join the fragments edge to edge. If compaction cannot reduce the sheet count, the
standard tile grid is used, including when a piece that cannot be sliced is too large for a compact
sheet. Changing the option clears the preview until layouts are generated again.

Use the sheet controls to review the tiled preview. **Download tiled PDF** creates a multi-page
printout with the design name before the sheet number on the same line, including compact fragments when selected;
**Download full packed SVG** always exports the
original complete pieces in one full-size vector layout.

![The Print workspace for comparing layouts and exporting tiled output.]( /guide-images/print.png )

When printing the PDF, choose actual size or **100%** scale. Do not use fit-to-page scaling, which
can change pattern dimensions. Verify a printed measurement with a ruler before cutting material.

## Save and Load a Design

Open the menu button in the top navigation and choose **New File** to start a new design, replacing
the current one. Save any changes you want to keep first. Choose **Save File (JSON)** to save an
editable copy of the current design, or **Load File (JSON)** to open a saved design. Downloaded PDF and SVG files
are for output; they do not replace the JSON design file. Keep the JSON somewhere you can find it
and download another copy after important changes.

The save shortcut is **Cmd+S** on macOS and **Ctrl+S** on other platforms.
For the JSON file structure, loading behavior, and what happens when a drawing tool is unavailable,
see [Design Files](/design-files).

Choose **Restore saved design** in the menu to restore a browser auto-save, delete an individual
backup, or clear all backups. Restoring replaces the currently open design after confirmation.
Auto-saves are stored in this browser for this site only; they are not uploaded or shared. Designs
with the same name use the same backup, so each auto-save replaces the previous snapshot. Renaming a
design stores later snapshots under its new name and leaves the old-name backup available until you
delete it. Clearing this browser's site data also removes auto-saves. If browser storage is blocked
or unavailable, Arkenlyne reports the failed attempt and skips that interval.

## Units and Validation

Design and print measurements use millimeters. Follow validation messages before exporting,
especially when closing a piece boundary or generating a print layout. For physical work, verify the
scale of printed output before relying on it for cutting.

For reusable numeric expressions and the function reference, continue to [Expressions](/expressions),
[Expression Builder](/expression-builder), and [Custom Expression Functions](/expression-functions).