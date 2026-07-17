# Chapter 1: Interface Overview

[Back to Index](README.md) | [Next: Creating, Opening, and Managing Projects](02-projects-and-templates.md)

FirmwareFlow has two main workspaces:

- **Launch Page**: Create, open, and manage projects; configure toolchain and software options.
- **Workflow Editor**: Add steps, connect nodes, set parameters, and generate projects.

## 1.1 Launch Page

The left side of the launch page contains the global navigation, while the right side displays the current page content.

![FirmwareFlow Launch Page](../images/01-home.png)

```text
┌──────────┬─────────────────────────────────────────────┐
│ Home     │ Recent projects, create project, open project│
│ New      │ Template categories and descriptions         │
│ Open     │ Select and open a .ffc project               │
│ Toolchain│ Choose System, Bundled, or Custom build env  │
│ License  │ View software license                        │
│ More     │ Language, theme, version, and update check   │
└──────────┴─────────────────────────────────────────────┘
```

### Home

The Home page provides:

- `New Project`: Navigate to the template selection page.
- `Open Project`: Open an existing `.ffc` file.
- `Recent Projects`: Display recently opened projects.
- Search box: Filter recent projects by name or path.
- `Open`: Open the selected recent project.
- `Remove`: Remove an entry from the recent list only; does not delete the file from disk.

If a recent project's file has been moved or deleted, the list shows `Project file not found`.

### New

The New page shows a template tree on the left and the selected template's purpose, structure, and notes on the right.

Template groups include:

- `General`: Basic starter projects.
- `Firmware`: Boot/App merging and post-build processing.
- `CMake`: Static processing core CMake examples.
- `Security`: SHA256, HMAC, and RSA signing.
- `AES`: AES-CMAC, CTR, CBC, and ECB.

Click `Create Project` to enter the workflow editor.

### Toolchain

The Toolchain page is used to select CMake, Ninja, and GCC for generating executables. Generating a `Source Project` does not require a ready toolchain.

### More

The More menu includes:

- `Language`: English or 中文.
- `Theme`: System, Light, or Dark.
- `Updates`: Check for and install new versions.
- `Version`: View the current software version.

## 1.2 Workflow Editor

The workflow editor consists of five areas:

![Boot + App Workflow Editor](../images/03-workflow-editor.png)

```text
┌──────────────┬────────────────────────────┬───────────────┐
│ Step Library │ Status Bar & Toolbar       │ Step/Project  │
│              ├────────────────────────────┤ Settings      │
│ Search &     │                            │               │
│ Categories   │     Workflow Canvas        │ Step          │
│ Input/Output │                            │ Project       │
│ Image Ops    ├────────────────────────────┤               │
│ Hash/AES/RSA │ Issues / Log / Output Files│               │
└──────────────┴────────────────────────────┴───────────────┘
```

### Left Step Library

The left area is used to find and add steps:

- The search box can filter by name or pattern.
- Statistics tabs show the number of steps, connections, and generated files.
- Steps are categorized under Input / Output, Image Operations, Checksum / Hash, AES, and Security.
- Drag a step card onto the canvas to create a node.
- When hovering over a step card, its purpose is shown at the bottom.

### Central Canvas

The canvas is used to express the data flow:

- Nodes represent input, processing, or output steps.
- Connections indicate that upstream output is passed to downstream input.
- Click a node to edit its parameters on the right.
- Click a connection to view the relationship; for Merge input connections, the order can also be set.
- The bottom-left corner of the canvas provides zoom, fit-to-view, and lock controls.

A `VALID` label on a node indicates that all required parameters and connections for that step have passed validation. Issue details are shown in the `Issues` tab at the bottom.

### Top Status Bar & Toolbar

The status bar shows the result of the most recent operation and whether the project has unsaved changes.

The toolbar from left to right:

- Return to the home page while keeping the project open.
- Close the current project.
- Undo and redo.
- Auto-arrange nodes.
- Reset the workflow.
- Open, save, or close `.ffc` files.
- Open the More menu.

Common keyboard shortcuts:

| Action | Shortcut |
|---|---|
| Save | `Ctrl+S` |
| Undo | `Ctrl+Z` |
| Redo | `Ctrl+Y` or `Ctrl+Shift+Z` |
| Copy selected step | `Ctrl+C` |
| Paste step | `Ctrl+V` |
| Delete selected step or connection | `Delete` |

### Right Inspector

The right inspector has two tabs:

- `Step`: Edit the selected node or connection.
- `Project`: Set project name, execution mode, output directory, and generation method.

### Bottom Information Panel

The bottom panel includes:

- `Issues`: Workflow validation issues.
- `Generate Log`: Generation process and error messages.
- `Output Files`: List of generated files.
- `IDE Command`: Reserved area for IDE post-build commands.

The top edge of the panel can be dragged to adjust height, and the panel can also be collapsed.
