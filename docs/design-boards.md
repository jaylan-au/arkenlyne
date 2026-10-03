# Design Boards and Dependencies

A design board is the canvas context for drawing geometry. Drawing tools usually consume points,
arcs, or other elements that already exist, so a design grows from earlier construction geometry to
later derived geometry.

## Board Basics

A new design file starts with a default board named **Board 1** and an initial absolute reference
point. New drawing elements are created on the current board and receive IDs using that board's
prefix, such as `A-2` or `A-3`. Design parameters are file-wide values rather than board geometry.

The current editor does not provide controls to add, rename, delete, or switch boards. It selects
the first board in the design file for the normal canvas workflow. If a file contains multiple
boards, the current UI still opens with its first board selected; most users should therefore work
in the default board.

## Build in Dependency Order

Create foundational elements before tools that use them. For example:

1. Create reference points with **Point Absolute** or another point tool.
2. Create derived points, arcs, text, or transformed copies from those earlier elements.
3. Create pattern pieces from the finished points and arcs.

Ordinary drawn elements are added in creation order. The current UI does not offer a reorder
control for canvas geometry, so plan a construction sequence that creates inputs before dependants.
When a tool asks for a reference point or source element, its picker lists eligible elements already
in scope. The tool's own description and the [Drawing Tools reference](/tools/) explain its required
inputs and output type.

## Inspect Dependencies

Select an element on the canvas to open it in **Property Inspector**. Choose **Dependencies** to
view two lists:

- **Depends on**: the earlier elements or values used by this element.
- **Depended on by**: later elements that use this element.

Use **Find Element** to locate an element by ID or name, then select it to inspect its relationships.
Changing an upstream input recalculates dependent elements in order. An element with dependants
cannot be deleted until those dependants are removed or changed.

Design parameters also have a **Dependencies** action on the **Parameters** page. Parameter order
can be changed with the up/down controls, but a move is blocked if it would put a parameter after a
value that depends on it. See [Design Parameters](/design-parameters) for the parameter workflow.

## Keep the Construction Sequence Understandable

Give important elements meaningful names where available, and build complex geometry from smaller
steps. The dependency view makes it easier to identify which inputs drive a result and what would be
affected by changing them. For reusable measurements and expressions, see [Expressions](/expressions).

Related: [Pattern Pieces](/pattern-pieces) · [Design Parameters](/design-parameters)