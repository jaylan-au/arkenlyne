# Pattern CAD User Guide

Pattern CAD is a browser-based workspace for drafting measured designs and preparing their parts
for printing. This guide covers the general workflow; available construction operations and
expression capabilities are described in the application as you work and may grow over time.

## A Typical Workflow

1. Build and refine design geometry on the **Design** canvas.
2. Add named values on **Parameters** when measurements should be shared or easy to adjust.
3. Configure shared appearance and print defaults on **Setup**.
4. Create printable parts on **Pieces** from geometry on the canvas.
5. Review the assembled output on **Print**, then export the files you need.
6. Download a JSON copy of the design to keep your work and load it again later.

You can move between these areas using the navigation at the top of the workspace. The available
operations in the canvas palette depend on the current application build; select one and follow
the prompt shown in the workspace.

## Drafting on the Canvas

Choose an operation from the canvas palette. Some operations are ready to use immediately; others
ask you to select a point, an existing element, or a group of elements. Follow the prompt, then
provide any requested values. Press **Esc** to cancel an in-progress operation. When selecting a
group of elements, press **Enter** when you are done if the prompt asks you to finish the selection.

Select an element on the canvas to inspect its inputs and appearance in the property panel. Editing
an input recalculates geometry that depends on it. If the value is invalid or dependent geometry
cannot be updated, the workspace reports the problem. Elements that are used by other elements
cannot be deleted until those dependencies are removed.

Use the element search when you need to find an item in a larger design. Zoom-to-fit returns the
canvas view to the full design.

## Reusable Values

Use **Parameters** for named measurements or other values that are reused in a design. Give each
parameter a meaningful name and, when helpful, a short description. A parameter can hold a direct
value or an expression based on other values. Element inputs can refer to these names, so one
change can update all geometry that depends on the value.

Save each parameter after editing it. The dependency view shows what it relies on and what relies
on it. Keep referenced parameters available to their dependants; deleting or reordering a value
that would break a dependency is prevented by the application.

## Appearance and Output Defaults

Use **Setup** to manage shared line styles and text appearance, and to set defaults for printed
output. Print settings include page size, margins, sheet overlap, spacing, and how requested piece
copies are handled. These settings affect output rather than the underlying design geometry.

## Building Pattern Pieces

On **Pieces**, create a piece and give it a useful name. A piece uses geometry already present on
the canvas; it does not replace or duplicate the source design. Define its cut boundary by picking
canvas geometry in boundary order or by adding a canvas selection. The boundary needs to form a
valid closed outline before the piece can be exported.

You can reorder boundary items, adjust arc direction, and remove items while refining the outline.
Add internal features when the printed piece needs details in addition to its cut edge. Set the
piece's quantity and whether it should be visible on the canvas or included in print output. A
valid piece can be downloaded as a full-size SVG from its editor.

## Previewing and Printing

Open **Print** and generate layouts to see how included pieces fit on pages. Review the layout
comparison and choose the result that best suits your needs. If the application reports a piece
that needs attention, return to **Pieces** and correct its boundary or print inclusion before
generating the layout again.

The preview shows the tiled sheets. Download the tiled PDF for printing across multiple pages, or
the packed SVG for a single vector layout. Check the page size and margins in **Setup** first. When
printing a PDF, use the printer's actual-size or 100% scale setting; automatic fit-to-page scaling
can change pattern dimensions. Confirm dimensions with a ruler before cutting material.

## Saving and Loading

Use the file menu to download the current design as a JSON file. This is the editable design file;
PDF and SVG exports are for output, not a substitute for saving the design. Use **Load JSON file**
to reopen a saved design. Keep a copy of the JSON file somewhere you can find it; changes in the
workspace are not a replacement for a downloaded backup.

The save shortcut is **Cmd+S** on macOS and **Ctrl+S** on other platforms.

## Units and Validation

Design and print measurements use millimeters. Treat validation messages as guidance about what
needs correction before continuing, particularly when defining a closed piece boundary or
preparing a print layout. For physical work, verify the scale of printed output before relying on
it for cutting.