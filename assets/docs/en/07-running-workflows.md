# Chapter 7: Running Workflows Within the Software

[Previous: Step Type Reference](06-step-reference.md) | [Back to Index](README.md)

FirmwareFlow can directly run the executable generated from the current `.ffc` workflow. The input files and output paths selected at runtime apply only to the current software session and will not be written to or modify the `.ffc` file.

## 7.1 Opening the Run Panel

Expand the diagnostics panel at the bottom of the workflow editor and select `Run Workflow`.

![Run Workflow input and output selection panel](../images/07-run-workflow-inputs.png)

Three areas to note in the screenshot:

1. **Panel tab**: Confirm that `Run Workflow` is selected.
2. **File binding area**: Lists Inputs and CLI Outputs as defined by the workflow.
3. **Action area**: Provides `Build & Run` and `Run`.

The panel reads the current workflow and automatically lists:

- All `Input` steps, sorted by `CLI Order` in ascending order.
- All `Output` steps whose target is `CLI output argument`, sorted by `CLI Order` in ascending order.

Outputs with a fixed file path type do not need to be re-selected in the run panel.

## 7.2 Selecting Inputs and Outputs

For each Input, click `Browse` to select the actual firmware file.

For each CLI Output, click `Save As` to specify the full output path, for example:

```text
C:\Firmware\Input\boot.hex
C:\Firmware\Input\app.hex
C:\Firmware\Output\boot_app.hex
```

The screenshots in this document use `C:\FirmwareFlow-Demo` as the demonstration directory. In practice, choose your own project directory; do not copy the paths from the screenshots directly.

The argument order passed by the software to the generated program is:

```text
<All Inputs, by CLI Order> <All CLI Outputs, by CLI Order>
```

## 7.3 Build & Run

For the first run, or after the workflow has been modified, use `Build & Run`:

1. Save any unsaved workflow changes.
2. Generate a new EXE using the current toolchain.
3. Run the generated EXE directly.
4. Check the exit code and whether the expected output files were created.

![Build & Run actual build phase](../images/08-build-progress.png)

The build window shows the real phases reported by the backend. Common phases include:

- `Preparing toolchain`: Checking or preparing CMake, Ninja, GCC, and OpenSSL.
- `Generating workflow sources`: Generating C, CMake, and workflow auxiliary files.
- `Configuring CMake`: Configuring the build directory and detecting the compiler.
- `Compiling with Ninja`: Compiling and linking the generated EXE.
- `Finalizing output files`: Verifying and copying the final artifacts.

When a phase takes a long time, the phase name and its description help determine whether the software is preparing the toolchain, configuring the project, or actually compiling — rather than guessing from a percentage alone.

If the target build directory already exists, the software still asks for confirmation before overwriting.

## 7.4 Run

`Run` reuses the EXE from the most recent successful build of the current workflow. It is suitable for re-processing when only the input files or output paths have changed.

The following situations require using `Build & Run` again:

- Adding, deleting, or reconnecting steps.
- Modifying step parameters.
- Adjusting the CLI Order of Input or Output steps.
- The most recently built EXE has been moved or deleted.

## 7.5 Viewing Results

After execution completes, the panel shows:

- The actual command and arguments that were executed.
- The program exit code.
- Standard output and error output.
- Whether each expected output file exists and its file size.

![Workflow execution command, exit code, and output file results](../images/09-run-workflow-result.png)

When reviewing the screenshot, check the following in order:

1. Whether the input and output order in the command line matches the CLI Order.
2. Whether the `Exit code` is `0` and the status is `completed`.
3. Whether each Output is shown in green, with the correct save path and file size.

The run result is marked as successful only when the program exits normally and all CLI Output files have been generated.

## 7.6 Boot + App Packaging Example

Using the `boot_app_pack` template as an example:

1. Select the Boot firmware for Input 0.
2. Select the App firmware for Input 1.
3. Select the save path for the merged firmware for Output 0.
4. Click `Build & Run`.
5. In the results area, confirm the exit code is `0` and verify that the merged file has been created.

The effect is equivalent to running:

```text
boot_app_pack.exe <boot file> <app file> <merged output file>
```

FirmwareFlow invokes the EXE directly using process arguments, without going through `cmd.exe` or executing BAT commands.
