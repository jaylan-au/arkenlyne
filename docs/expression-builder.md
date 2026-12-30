# Expression Builder

The Expression Builder helps assemble, find, and test expressions for a supported numeric input.
Open it with **Build expression** beside a design parameter’s value or an element input that
supports expressions.

## Use the Builder

1. Type the expression body in the **Expression** editor. Do not add the leading `=` here; saving
   adds it to the target field.
2. Browse **Design parameters**, **Element outputs**, and **Functions** in the scope list. Select an
   item to see its details below the editor. Double-click an item, or select it and choose **Add to
   expression**, to insert it at the current cursor or replace the selected text.
3. Use **Search scope** to filter by display name, expression path, description, or function
   signature. Function entries insert their `cad.` name and signature as a starting point; replace
   argument names with numbers, parameters, or other expressions as needed.
4. Check the **Preview** above the editor. A valid expression shows its evaluated numeric value. An
   incomplete or invalid expression shows an error to help you correct it.
5. Choose **Save** to put the expression in the target field, or **Cancel** to discard the edits.
   When opened for an element input, choose **Save as parameter** to create a design parameter from
   the expression and use its `params.name` reference in the input. The expression must be valid in
   design-parameter scope, so it cannot reference element outputs.

Resize the builder window using its lower-right corner to make more room for the item list or
expression.

## What Appears in the List

The entries are scoped to the design location where the builder was opened. Design parameters use
the `params.name` form. Reference-point outputs use paths such as `elements["A-4"].x` and
`elements["A-4"].y`. Registered Arkenlyne functions appear under `cad`, such as
`cad.bendAllowance(...)`.

The builder lists app-scoped items, not the Math.js library. Math.js built-in functions are
available under the `math.` namespace even though they do not appear in this list. The lowercase
constant `pi` is also available without a namespace. Search for an app-specific function here or
consult the [custom function reference](/expression-functions). For built-ins, use the
[Math.js function reference](https://mathjs.org/docs/reference/functions.html).

For prefixes, scope order, and dependency updates, see [Expressions](/expressions).