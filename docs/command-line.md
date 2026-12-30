# Command Line

Arkenlyne's command line is an in-app interface for inspecting and editing the open design. It is
not a system shell: commands operate on the current design and do not access files or run programs.

Open the floating panel with **Ctrl+Backslash** on Windows/Linux or **Cmd+Backslash** on macOS
(press `\` without Shift). Press **Esc** or the shortcut again to close it. Closing ends the
current terminal session, including its command history and output.

Type `help` in the panel for the built-in command list. This page explains the commands and their
inputs in more detail.

## Input conventions

- Separate command words and options with spaces. Enclose values containing spaces in single or
  double quotes, for example `--name "Waist point"`. Quotes are removed before the value is used;
  a quote inside a quoted value can be escaped with a backslash.
- Options use `--<input-id> <value>` or `--<input-id>=<value>`. Use the input IDs shown by
  `tools show`; for example, `--X 25`.
- `elements add` and `elements update` match tool input IDs without regard to case. For transforms,
  use the exact input IDs shown by `tools show`. Tool IDs and tool names are matched without regard
  to case.
- Numeric inputs accept finite numbers. Inputs that allow expressions can also receive an
  expression. Boolean inputs accept `true` or `false`. Select inputs must match one of the available
  choices.
- Element references can be an element ID or an unambiguous element name. References are resolved
  only among elements eligible for that input, such as elements with a compatible output shape.
- `Tab` completes commands and arguments. When suggestions are displayed, the **Up** and **Down**
  arrow keys move through them. With no suggestions, those keys browse command history.

## Discover tools and commands

| Command | What it does |
| --- | --- |
| `help` | List all supported commands and their short descriptions. |
| `tools list` | List visible tools, IDs, names, and descriptions. |
| `tools show <tool-id-or-name>` | Show a tool's details and input IDs, types, defaults, and choices. |

For example, first find a tool and inspect its inputs before creating an element:

```text
tools list
tools show TPA
```

Tool IDs vary by the available tool library. Use the ID shown in `tools list` or the tool's name.
Transform tools are included in the tool listing, but must be run with `transforms create`.

## Inspect design elements

| Command | What it does |
| --- | --- |
| `elements list` | List elements in design order with IDs, types, and names. |
| `elements show <id>` | Show the element's data as formatted JSON. |
| `elements dependencies <id>` | List the elements this element depends on. |
| `elements dependants <id>` | List the elements that depend on this element. |

Dependencies and dependants are listed by ID and, when available, display name. If there are none,
the command reports that explicitly.

```text
elements list
elements show A-4
elements dependencies A-4
elements dependants A-4
```

### Relative element references

Some element-target commands and tool inputs accept relative references:

- `@-1` means the most recent eligible element.
- `@-2` means the second most recent eligible element, and so on.

The order is the design order shown by `elements list`. For a tool input, only elements eligible for
that input count toward the offset. For example, if the latest element is a line without a reference
point, it will not count when `@-1` is entered for a reference-point input. The command reports an
error if the offset is out of range.

## Create and update elements

```text
elements add <tool-id> [--name <name>] [--<input-id> <value>]
elements update <id> [--name <name>] [--<input-id> <value>]
elements delete <id>
```

`elements add` creates a drawn element with a visible, non-transform tool. Supply any required
inputs as options; if a required input is missing, the panel prompts for it. Prompts may display
eligible element IDs or select choices that can be clicked or typed. Press **Enter** to submit a
prompt. Leaving a required prompt blank cancels the operation. Tool defaults are used where
available, and new elements inherit the current default style and layer.

`elements update` changes only the supplied name or inputs; omitted values are left as they are.
Only drawn elements can be updated.

```text
elements add TPA --X 25 --Y 40 --name "Waist point"
elements update A-1 --X 30
elements update A-1 --name "Side seam start"
```

Tool input IDs and required values differ by tool. Use `tools show <tool-id>` to check them. For
element-list inputs, use comma-separated IDs (or names), such as `--Sources A-1,A-2`; a JSON array
of strings is also accepted. Reference inputs can use IDs, names, or relative references.

`elements delete` is refused when other elements depend on the target. Inspect its dependants and
remove those dependencies first. Element commands that accept a target also accept relative
references such as `elements show @-1` and `elements delete @-1`.

## Create transforms

```text
transforms create <tool-id> --Sources <id,id> [--<input-id> <value>]
```

Use a transform tool to create associative copies from source elements. `--Sources` is the
transform's source-element input (use the exact input ID shown by `tools show`). Provide one or more
eligible source IDs separated by commas, or omit the option to choose sources in a prompt.
Required reference-point and numeric inputs can also be provided as options or entered when
prompted. Tool inputs with defaults use those defaults when omitted.

```text
transforms create TTRANSLATE --Sources A-1,A-2 --DeltaX 10 --DeltaY 0
```

Source elements must have a reference point and output shape and must be on the current design
board. Reference-point inputs must also be eligible and on the current board. Use
`tools show <tool-id>` to confirm the source option and other input IDs for a particular transform.

## Manage design parameters

```text
parameters list
parameters add <name> <expression> [--description <text>]
parameters update <id> <name> <expression> [--description <text>]
parameters delete <id>
```

`parameters list` shows each parameter's ID, name, expression, and evaluated value. Quote an
expression containing spaces for clarity. Parameter expressions use the same syntax and functions
as the [Expressions guide](/expressions).

```text
parameters add waist "96"
parameters add ease "params.waist + 2" --description "Body ease"
parameters update P-1 waist "params.hip + 2"
```

When updating, omitting `--description` retains the existing description. Deleting a parameter is
refused if other parameters or design elements depend on it.

## Filter command output

Append one `grep` filter to any command:

```text
elements list | grep "Point"
tools list | grep -i "translate"
```

The phrase is matched literally against each output line. Matching is case-sensitive by default;
`-i` makes it case-insensitive. Quote phrases containing spaces or a pipe character. Only one
output filter is supported. The command runs even if no lines match, in which case the output is
empty; errors from the command itself are still shown.

## Availability

The command line is enabled by default. To disable it, set `commandLineEnabled` to `false` in
`config/app-config.json`.
