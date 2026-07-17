# Chapter 4: Project Settings, Sharing, and Generation

[Previous: Using the Workflow Editor](03-workflow-editor.md) | [Back to Index](README.md) | [Next: Toolchain, Appearance, and Software Updates](05-toolchain-and-preferences.md)

## 4.1 Project Tab

The `Project` tab on the right is used to configure the entire project:

![Project Settings Tab](../images/04-project-settings.png)

- Project Name
- Execution Mode
- Project File
- Output Folder
- Share Copy
- Generate

## 4.2 Project Name

The Project Name is used for generating the directory, CMake target name, and output file naming.

Suggestions:

- Use English letters, digits, hyphens, or underscores.
- Avoid characters that are illegal in Windows paths.
- The name should reflect the actual purpose, e.g., `boot_app_package`.

## 4.3 Output Directory

Click `Browse` to select the generation directory.

The final project is typically generated at:

```text
<Output Folder>/<Project Name>/
```

If the directory already exists, the software prompts you to confirm overwriting. It is recommended to verify that the directory contains no manually maintained files before overwriting.

## 4.4 Share Copy

`Share Copy` generates a `.ffc` copy suitable for sending to others.

A Share Copy automatically:

- Clears the project output directory.
- Strips Windows, UNC, POSIX, and `file://` absolute paths.
- Clears plain-text keys that were entered directly in Key fields.
- Retains variable names referenced by node connections.
- Retains nodes, parameter structure, connections, and canvas positions.

The default filename is:

```text
workflow.shared.ffc
```

It is still recommended to inspect the file with a text editor before sharing to ensure no project codenames, customer paths, or other sensitive parameters remain.

## 4.5 Source Project

Click `Generate` and then select `Source Project`.

![Source Project and Executable generation options](../images/05-generate-options.png)

This mode generates an independent CMake project that can be compiled manually. It typically includes:

```text
project/
├─ CMakeLists.txt
├─ README.md
├─ workflow.ffc
├─ core/
├─ src/
├─ examples/
└─ build/run helper scripts
```

Use cases:

- Need to review the generated C code.
- Need to integrate into an existing build system.
- Need to compile on another machine or in CI.
- The local machine does not have a complete toolchain set up yet.

## 4.6 Executable

Selecting `Executable` makes FirmwareFlow use the current Toolchain configuration to perform CMake and Ninja builds.

Use cases:

- Directly obtain a runnable Windows command-line tool.
- Quickly validate templates on the local machine.
- Integrate the generated program into IDE post-build commands.

Before building, confirm that the Toolchain page shows `environment ready`.

## 4.7 Generation Logs and Files

During generation, you can inspect:

- **Top status bar**: Current phase and success/failure status.
- `Generate Log`: CMake, Ninja, and file generation logs.
- `Output Files`: Files generated in this run.

When generation fails, check the following first:

1. Whether `Issues` still contains workflow errors.
2. Whether the Output Folder is writable.
3. Whether the Project Name is valid.
4. Whether the Toolchain is Ready.
5. Whether inputs, keys, and output parameters meet the step requirements.

## 4.8 Command-Line Arguments After Generation

Input nodes are ordered by CLI Order. Output node CLI output arguments follow all input arguments.

Boot + App template example:

```powershell
.\boot_app_pack.exe boot.bin app.bin package.bin
```

Argument order:

```text
Input order 0 → boot.bin
Input order 1 → app.bin
Output order 0 → package.bin
```
