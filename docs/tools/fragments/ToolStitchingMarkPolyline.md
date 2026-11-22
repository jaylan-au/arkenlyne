The source elements are ordered reference points and/or arcs. Positive and negative offsets follow the same direction-point convention as Offset Polyline. Mark pitch is center-to-center; `GapFirst` places the first mark one pitch from the path start.

`Closed` connects the final source point back to the first source point before offsetting and placing marks. It is false by default. A mark at the closing point is not duplicated.

`ForceGapLast` adjusts the final mark spacing to leave one adjusted pitch at the end. `ForceWholeStitches` adjusts the final spacing so the path length fits a whole number of pitches. When either option is active, `ForceStitchAdjustmentCount` controls how many final marks can be repositioned; `-1` adjusts the whole path, and a count larger than the mark count also adjusts the whole path. An impossible adjustment produces a local error on the design element and clears its output until the parameters are corrected.

The marks are circles combined into one compound path, so the path uses the design element's line style and can be added as a path feature in the piece workflow.
