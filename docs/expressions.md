# Expressions

Expressions let a numeric value depend on design parameters, point coordinates, arithmetic, and
functions. Use them in numeric inputs that support expressions, including design-parameter values
and eligible drawing-tool inputs. An expression must evaluate to one finite number.

## Entering an Expression

In a regular numeric field, begin the expression with `=`. For example:

```text
=params.waist / 4
```

A plain number such as `24` is a literal value. The leading `=` tells Pattern CAD to evaluate the
rest as an expression. In the Expression Builder, enter only the expression body; saving adds the
leading `=` to the field.

Use standard arithmetic and parentheses to control order. Enter
`=(params.waist - 2 * params.ease) / 4` in a regular field, or `(params.waist - 2 * params.ease) / 4` in the builder.

## Referencing Values

### Design Parameters

Refer to a saved design parameter by its name in the `params` namespace:

```text
=params.waist / 4
```

Parameter names should be valid expression identifiers, such as `waist`, `seamAllowance`, or
`body_length`; do not include spaces. The names `cad`, `math`, and `elements` are reserved
case-insensitively and cannot be used for parameters or drawn design elements. The parameter’s
**name**, not its internal ID, follows `params.`.

### Element Coordinates

Reference the X or Y coordinate of an earlier design element with its quoted ID:

```text
=elements["A-4"].x + 12
```

As with the other examples, the leading `=` belongs only in a regular field, not in the Expression
Builder. The `.x` and `.y` outputs are available for design elements that expose a reference point.
Path, polyline, and arc elements also expose `.length` in millimeters, for example
`=elements["A-5"].length`. Bézier path lengths use a bounded numerical approximation with an
adjustable internal tolerance. Length outputs can be disabled per design in Setup; while disabled,
expressions using `.length` are invalid on evaluation. Use the exact element ID inside the quotes.
The Expression Builder can insert these references for you.

### Functions

Custom Pattern CAD functions use the `cad.` namespace, for example:

```text
=cad.bendAllowance(90, 3, 2)
```

This example uses the default K-factor. See the [custom expression function reference](/expression-functions)
for app-specific functions and their parameters. Math.js built-in functions are available through
the `math.` namespace, for example `math.sqrt(81)` and `math.sin(pi / 2)`. The lowercase constant
`pi` is also available without a namespace; Math.js constants are available under `math.`, such as
`math.e` or `math.pi`. Browse the
[Math.js function reference](https://mathjs.org/docs/reference/functions.html) for available
functions.

## Scope and Dependencies

Scope is the set of values available to a particular expression. For a design element, Pattern CAD
exposes earlier elements in the design order that are on the same board or have no board assigned.
Later elements are not available to earlier ones; this ordering keeps the dependency graph
acyclic. A design parameter can use parameters and point outputs already in its scope. The builder
shows the values available at the location where it was opened.

Whenever an expression refers to a parameter or point output, Pattern CAD records that dependency.
If the referenced value changes, dependent expressions and geometry are recalculated. The
**Dependencies** view on the Parameters page shows what a parameter relies on and which elements
rely on it. Dependencies also prevent deleting or reordering values in ways that would break the
design.

App-registered functions are available under `cad` in every expression scope. Arc, chord, and
radius functions use `cad.arc`; triangle and bend-allowance functions remain directly under `cad`.
These functions are not design dependencies. Math.js functions and constants are available through
the `math` namespace and do not appear in the builder’s scope list.

## Build an Expression

Choose **Build expression** next to a supported numeric input or parameter value to open the
[Expression Builder](/expression-builder). It inserts scoped values and functions, previews the
result, and helps find available app-specific functions. The builder does not enumerate Math.js
built-ins; those remain available through the `math` namespace in the expression itself. The
lowercase `pi` constant is also available without a namespace.