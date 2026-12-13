# Design Styles and Setup

**Setup** (titled **Design Setup** in the page) stores shared appearance and print defaults in the
design file. Configure it early if you want consistent labels, line styles, or output across the
design.

The interface defaults to Modern light. Choose another theme under **Interface theme**; the
selection is saved in this browser.

## Importing and Exporting Settings

Use **Export settings** on Setup to save the setup values as a JSON file, then **Import settings** on
another design to reuse them. The file includes Setup values other than the design name, including
browser preferences such as the interface theme and auto-save permission. Importing applies the
other setup values, adds styles and layers that are not already present, and updates matching
styles. Existing styles and layers absent from the file are retained, and element style and layer
assignments are not changed.

## Design Styles

The **Design styles** table defines reusable line appearance. Choose **Add design style**, then set:

- **Style name**: a descriptive name used by selectors elsewhere in the app.
- **Line color**: the stroke color. Choose a swatch from the palette, or use the custom colour
  control to pick any other color.
- **Line width**: the stroke width.
- **Dash pattern**: a dash sequence, or leave it blank for a solid line.

Choose **Save** to apply a new or edited style. Use the style selector in the **Property Inspector**
to apply it to a design element, or select it in the **Internal lines** section of a pattern piece
before creating a feature. Existing internal lines can be assigned another style in their editor.

## Layers

The **Layers** table groups design elements for visibility control without changing their order or
appearance. Choose **Add layer**, name it, and select **Save**. Assign an existing element with the
**Layer** selector in the Property Inspector, or choose a default layer in the design toolbar for
new elements. Elements may remain unassigned.

The **Layers** section in the right sidebar is available on **Design** and **Pieces**. Expand a
layer to see its elements, and use the eye icon to show or hide all elements in that layer. Hidden
elements cannot be selected by clicking them on the canvas, but remain available to other selection
methods. Deleting a layer preserves its elements and clears their layer assignment. Layer visibility
does not affect the rendering or printing of pattern pieces.

## Typography

**Typography** contains separate settings for **Element labels** and **Text elements**. Each has a
typeface, text size in millimeters, and text color. Element-label settings affect labels shown with
the design geometry. Text-element settings affect text created by a drawing tool and used in piece
details or output. The **Reference-point markers** settings control marker diameter, outline width,
and the width of the leader line between a moved point label and its point.

## Printed Output

These settings control page layout and export rather than source geometry:

- **Page size**: A4, A3, or **Custom**. For a custom sheet, enter its width and height in
  millimeters. These dimensions determine the printable area used for packing and tiling, and are
  carried through to each exported PDF and tiled SVG sheet.
- **Margins**: non-printing top, bottom, left, and right margins in millimeters.
- **Sheet overlap**: the overlap between adjacent tiles, in millimeters.
- **Tile expansion order**: expand the layout width-first or height-first.
- **Layout algorithm**: choose MaxRects, Multi-start MaxRects, or Skyline for packing pieces.
- **Space between shapes**: the packing gap in millimeters.
- **Print requested piece copies**: when enabled, uses each piece's quantity; when disabled, prints
  each included piece once.
- **Allow large gaps between piece elements**: controls validation for widely separated elements
  within a pattern piece. When allowed, gaps at arc junctions are joined with straight cut lines.

After changing these settings, return to **Print** and generate layouts again to review the result.
The tiled PDF should be printed at actual size or 100%, not scaled to fit. See [Pattern Pieces](/pattern-pieces)
and the [user guide](/user-guide) for the full output workflow.

## Performance

**Enable path and arc length values in expressions** is on by default. Turn it off if length
calculations slow down a large design; expressions using length values will be invalid when next
evaluated.

Related: [Pattern Pieces](/pattern-pieces) · [Design Parameters](/design-parameters)