# Chapter 3: Using the Workflow Editor

[Previous: Creating, Opening, and Managing Projects](02-projects-and-templates.md) | [Back to Index](README.md) | [Next: Project Settings, Sharing, and Generation](04-project-settings-and-generation.md)

![Boot + App Example Workflow](../images/03-workflow-editor.png)

## 3.1 Adding Steps

1. Find the desired step in the left step library.
2. Hold the step card and drag it onto the canvas.
3. Release the mouse at the target position.
4. Click the new node and set its name and parameters on the right.

When the canvas is locked, you cannot add, move, delete, or reconnect nodes. Unlock it before editing.

## 3.2 Connecting Nodes

Drag from the output port of an upstream node to the input port of a downstream node.

After connecting, the field displays `From connection` and its value is automatically managed by the connection — no need to fill it in again.

Basic rules:

- Input nodes can only serve as data sources.
- Output nodes can only serve as data sinks.
- Regular processing steps typically accept one input.
- Insert accepts both a Base and an Insert input.
- Merge accepts both File 1 and File 2 inputs.
- Circular dependencies are not allowed.

## 3.3 Editing Steps

When a node is selected, the `Step` tab on the right shows:

- `Name`: The step name displayed on the canvas.
- `Type`: The step type.
- `Parameters`: The parameters of this step.
- Copy button: Duplicate the current step.
- Delete button: Delete the current step.

When an input is provided by a connection, the input field is locked. To switch to manual entry, delete the corresponding connection first.

## 3.4 Address Ranges

Image operations use ranges with inclusive end addresses:

```text
0x00000000:0x0000FFFF
```

For example, to process only one byte at `0x3E0C`:

```text
0x00003E0C:0x00003E0C
```

Before setting a range, confirm the address model of the input file. Raw BIN files typically start at address 0, while HEX/SREC files may carry actual addresses.

## 3.5 Input Node

The Input node declares command-line inputs for the generated program.

Key parameters:

| Parameter | Description |
|---|---|
| CLI Order | Command-line argument order, starting from 0 |
| File Name | Internal variable name referenced by downstream steps |
| CLI Loader | `image`, `binary`, or `variable` |
| Example Path | Relative path used when generating example scripts |

Loader selection:

- `image`: HEX, SREC, or firmware images that require address information.
- `binary`: Raw binary data, e.g., AES input.
- `variable`: Passes only a path or text variable, e.g., an RSA private key path.

## 3.6 Output Node

The Output node exports the processing result.

`Target` options:

- `CLI output argument`: Output path is provided as a command-line argument at runtime.
- `Fixed file path`: Output to a fixed path specified in the step.

CLI Output order also starts from 0, but it represents the order of output arguments after all input arguments.

## 3.7 Merge and Insert

### Merge

Merge combines two image ranges. The two input connections correspond to File 1 and File 2.

After clicking a connection to Merge, you can set the following on the right:

- First merge input
- Second merge input

The order affects the overwrite behavior when addresses overlap — confirm it according to the actual packaging rules.

### Insert

Insert places another file into a Base image at a specified address.

```text
Base ───┐
        ├─ Insert(address) → Output
File ───┘
```

## 3.8 Single-step vs. One-shot

The execution mode is selected in the `Project` tab on the right.

### Single-step

- Each step operates on files individually.
- Intermediate artifacts can be written to disk.
- Convenient for debugging and inspecting the result of each step.
- Suitable for traditional post-build workflows.

### One-shot

- Inputs are loaded only once.
- Intermediate artifacts are kept primarily in memory.
- Only the Output step is responsible for exporting files.
- Suitable for digest, signing, and encryption workflows.

## 3.9 Validation Issues

FirmwareFlow checks:

- Whether required parameters are empty.
- Whether CLI Orders conflict.
- Whether node inputs are complete.
- Whether connection directions are valid.
- Whether Merge input order is valid.

When issues exist:

1. Open the `Issues` tab at the bottom.
2. Locate the corresponding node and field.
3. Select the node and correct the parameter or connection.
4. Confirm the node status changes to `VALID`.
