# Design Parameters

Design parameters are named numeric values stored with the design file. Use them for measurements
that are reused in several places or that you want to adjust without editing every dependent tool
input.

## Add a Parameter

1. Open **Parameters** and choose **Add parameter**.
2. Enter a unique **Parameter name**. Names must start with a letter or underscore and may then use
   letters, numbers, and underscores; spaces are not allowed. For example: `waist`, `ease`, or
   `body_length`.
3. Add an optional description, then enter a literal number or a value expression. Add hashtags
   such as `#input` to the description to create quick-filter buttons beside the search field after
   saving the parameter. Tags are case-insensitive; letters, numbers, underscores, and hyphens are
   supported.
4. Choose **Save**. The **Current value** column shows the evaluated number; errors appear in the
   row if the expression is invalid or unresolved.

Use `params.` before the name to reference a parameter in another expression. For example, if the
parameter `waist` has value `96`, `=params.waist / 4` evaluates to `24`. In a regular value field,
expressions start with `=`. The [Expression Builder](/expression-builder) adds that prefix when you
save from the modal.

See [Expressions](/expressions) for scope, point-output references, and additional examples.

## Order and Dependencies

Parameters are evaluated in their listed order. A parameter can use earlier parameters, not later
ones or itself. Use the up/down controls in **Order** to move an item; a move that would break a
dependency is refused with an error.

Choose **Dependencies** on a saved row to see what that parameter depends on and which elements
depend on it. When a parameter changes, its dependants recalculate. If you rename a parameter,
Pattern CAD updates references in dependent expressions where possible.

You cannot delete a parameter while other parameters or design elements depend on it. Remove or
change those references first. Parameters used by geometry may also be edited safely: dependent
geometry updates from the new value.

## Import and Export

Use **Export parameters** to download the parameter definitions as a JSON file. **Import parameters**
merges the file into the editable rows: matching names are overwritten, new names are added, and
other rows are retained. Save each changed row to apply it to the design. Existing parameter order
is preserved, and new parameters are appended in file order.

## Practical Pattern

Create a small set of source measurements first, then derive named values from them. For example:

| Parameter name | Expression | Meaning |
| --- | --- | --- |
| `waist` | `96` | Source measurement in mm |
| `quarterWaist` | `=params.waist / 4` | One quarter of the source measurement |
| `frontWidth` | `=params.quarterWaist + 2` | Derived value with 2 mm added |

Save rows in dependency order, from source values to derived values. Use these names in numeric
inputs throughout the design so one edit can update the whole construction.

Related: [Design Boards and Dependencies](/design-boards) · [Design Setup](/design-setup)