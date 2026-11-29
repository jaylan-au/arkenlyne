Choose **Image Reference** in the **Images** tool category, then select an image file. The image
is embedded in the design file so it remains available when the design is reopened. SVG dimensions
use their declared physical units; unitless SVG dimensions are treated as millimeters, and SVGs
without dimensions use their `viewBox`. Bitmap images are initially sized at 96 pixels per inch
and capped at 150 mm on their longest edge. Adjust **X Position**, **Y Position**, and **Scale**
in the Property Inspector. The reference point is the image's top-left corner. Image references
are excluded from pattern-piece boundaries and internal features. **Fade (%)** controls image transparency: `0` leaves the image unchanged,
`100` makes it fully transparent, and the default `50` displays it at half opacity.
