The source elements are ordered reference points and/or arcs. Positive and negative offsets follow the same direction-point convention as Offset Polyline.

With **Stitch Pitch as Count** off, `StitchMarkPitch` is the center-to-center spacing in millimeters. `GapFirst` places the first mark one pitch from the path start.

With **Stitch Pitch as Count** on, the tool truncates `StitchMarkPitch` to an integer and distributes that many marks along the offset path. Decimal values remain valid and are not rounded (`4.9` creates 4 marks); a positive value below 1 creates no marks. For an open path, **Gap First** on spaces the marks evenly with equal end gaps; off includes both endpoints. A single mark is placed at the midpoint. Closed paths receive the requested number of evenly spaced marks without duplicating the closing point. In count mode, **Force Gap Last** and **Force Whole Stitches** do not affect placement.

`Closed` connects the final source point back to the first source point before offsetting and placing marks. It is false by default. A mark at the closing point is not duplicated.

`ForceGapLast` adjusts the final mark spacing to leave one adjusted pitch at the end. `ForceWholeStitches` adjusts the final spacing so the path length fits a whole number of pitches. When either option is active, `ForceStitchAdjustmentCount` controls how many final marks can be repositioned; `-1` adjusts the whole path, and a count larger than the mark count also adjusts the whole path. An impossible adjustment produces a local error on the design element and clears its output until the parameters are corrected.

The marks are circles combined into one compound path, so the path uses the design element's line style and can be added as a path feature in the piece workflow. Expressions can use `elements["ID"].length` for the offset path length and `elements["ID"].count` for the number of generated marks. For matching two stitch lines, set the second line's pitch to the first line's count and enable **Stitch Pitch as Count** on both.
