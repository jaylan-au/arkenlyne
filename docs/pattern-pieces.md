# Pattern Pieces

Pattern pieces define printable cut outlines and piece-specific details using design geometry that
already exists on the canvas. The piece is a separate printable object; its source points, arcs,
text, and markers remain part of the design.

## Start a Piece

1. Create the source geometry on **Design** first. A cut boundary can use point, arc, Bézier,
   polyline, and arc-wave elements; internal details can also use text labels and printed markers.
2. Open **Pieces** and choose **New piece**. The new piece appears in the piece list and is selected
   for editing.
3. Set its name and print quantity. Quantity must be a positive whole number.
4. Use **Show piece on canvas** to control its canvas preview and **Include in print layout** to
   control whether it appears in generated print layouts. These options are independent.

## Create the Cut Boundary

The boundary is an ordered path. Normally it must connect into a valid closed outline before the
piece can be exported or printed.

1. Choose **Pick points / arcs**.
2. Click point vertices and paths on the canvas in the order they should form the outline. An
   arc-wave is picked as a single path. The ordered items appear in the
   **Cut boundary** list as they are picked.
3. Choose **Done** when the path is assembled. **Stop picking** or **Esc** ends canvas picking; it
   does not remove items already in the boundary.
4. Read the boundary status below the list. Correct reported gaps, invalid connections, or ordering
   issues before exporting.

You can also select geometry on the canvas first and choose **Add canvas selection**. Only eligible
point and path elements are added. Check their order in the boundary list and adjust it if necessary.

### Mirror a Half-Outline

Enable **Mirror copy across Start/End points** to turn a half-outline into one symmetric piece. The
ordered boundary must run from one end of the mirror line to the other; its first and last endpoints
define that line. The reflected boundary is joined back to the original to form one cut outline,
and internal lines, text labels, and printed markers are mirrored as part of the same piece. With
the option off, the existing closed-boundary behavior is unchanged.

### Change or Remove Boundary Items

Use **Up** and **Down** on an item to change the path order. For an arc or path, **Reverse** changes
its direction. This is useful when
the path endpoints do not meet the preceding or following segment in the expected direction. The
status indicator updates as you edit.

Choose **Remove** to remove an item from this piece's boundary. This does not delete its source
element from the design. To delete a source element, return to **Design**; elements used by other
elements may not be deletable until those dependencies are removed.

## Add a Seam Allowance

Seam allowance is optional and is off by default, including for pieces loaded from older design
files. Enable it in the piece editor to create an outward cutting outline around the existing
boundary; the original boundary remains visible and prints as the seamline. An allowance of `0 mm`
also skips offset generation.

Enter the allowance distance and an optional corner radius. A zero corner radius keeps sharp
corners; a positive radius rounds offset corners, limited by the adjacent edge lengths. Choose a
line style from the shared design styles to apply to the offset cutting outline. Self-intersections
created by the offset are resolved before the outline is previewed, exported, or packed for print.

## Add Internal Lines and Details

Internal lines are paths printed inside the cut outline. They can reuse existing geometry, so create
the points and paths on **Design** first.

1. In the piece editor's **Internal lines** section, choose a line style from the selector.
2. Choose **Pick feature elements**, then click points and paths in path order.
3. Choose **Done** to validate and add the path, or **Stop picking** / **Esc** to stop.
4. Select an existing internal line to edit it. You can change its style, reorder its items, reverse
   a path, or remove an item. Choose
   **Remove** beside the line to remove the whole feature.

You can select the same point more than once in an internal line, including returning to the first
point to close a loop. A point-only line still needs at least two distinct points.

Text labels and printed markers from the design can also be included as internal details. Add each
as a standalone feature: a text label or marker cannot be combined with point or path items in the
same feature path.

### Apply Design Styles

Internal lines use the shared **Design styles** from [Design Setup](/design-setup). Create or edit a
style there, then select it before picking a new internal line. To change an existing line, open it
in the piece editor and choose another **Line style**. A style defines line color, width, and dash
pattern.

## Adjust the Canvas View and Position

The **Design opacity** slider dims or restores the underlying design while you trace and inspect a
piece. It is a viewing aid; it does not change the source geometry.

To reposition a piece in the workspace, drag its visible preview on the canvas or edit **Workspace
X (mm)** and **Workspace Y (mm)**. Repositioning the piece does not move its source design elements.

## Export and Print

**Download full-size SVG** becomes available when the boundary is valid. For tiled print output,
enable **Include in print layout**, then open **Print** and generate layouts. See [Design Setup](/design-setup)
for page and tiling options and [the user guide](/user-guide) for printing guidance.

Related: [Design Boards and Dependencies](/design-boards) · [Design Styles and Setup](/design-setup)