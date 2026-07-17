# Chapter 2: Creating, Opening, and Managing Projects

[Previous: Interface Overview](01-interface-overview.md) | [Back to Index](README.md) | [Next: Using the Workflow Editor](03-workflow-editor.md)

## 2.1 Creating a Project from a Template

1. Click `New` or `New Project` on the launch page.
2. Expand a template group on the left.
3. Select a template and read the description on the right.
4. Click `Create Project`.

![FirmwareFlow Template Selection Page](../images/02-templates.png)

A template only sets up the initial nodes, connections, and parameters. After creation, you can freely add, delete, or modify steps.

### Recommended Templates

| Use Case | Recommended Template |
|---|---|
| Starting with a minimal structure | `empty_project` |
| Merging Boot and App into one package | `boot_app_pack` |
| Filling an image and writing CRC32 | `post_build_crc_fill` |
| Generating a static core CMake example | `cmake_static_core` |
| Exporting a SHA256 digest | `sha256_digest_export` |
| Generating an RSA signature | `rsa_pkcs1_v15_sign` or `rsa_pss_sign` |
| Generating AES-CMAC / HMAC | `aes_cmac_export` or `hmac_sha256_export` |

## 2.2 Starter Project

`empty_project` actually creates two nodes:

```text
Input → Add processing steps → Output
```

Input and Output are not automatically connected. You can add Fill, CRC32, Merge, signing, or encryption steps between them.

## 2.3 Opening an Existing Project

You can open a `.ffc` file through the following entry points:

- The `Open` option on the launch page.
- The recent projects list on the launch page.
- The open button at the top of the editor.

After opening a project, FirmwareFlow restores:

- Nodes and their positions.
- Node parameters.
- Connections and Merge order.
- Single-step or One-shot execution mode.
- Project name and output directory.

## 2.4 Saving a Project

Click the save button at the top of the editor, or press `Ctrl+S`.

The first save requires choosing a location for the `.ffc` file. Subsequent saves overwrite the current project file directly.

Recommended directory structure:

```text
MyFirmwarePackage/
├─ workflow.ffc
├─ inputs/
│  ├─ boot.bin
│  └─ app.bin
└─ generated/
```

Do not store real private keys directly in `.ffc` files that you plan to share publicly. Use the `Share Copy` option in the Project tab when sharing.

## 2.5 Recent Projects

After saving or opening a `.ffc`, the project appears in the recent projects list on the Home page.

- Double-click a card to open it quickly.
- The `Open` button opens the project.
- `Remove` only deletes the recent entry.
- When a file no longer exists, you can remove the stale entry and re-open from its new location.

## 2.6 Importing a Workflow Layout

Use `Import Workflow Layout` in the workspace toolbar to migrate the contents of an existing `.ffc` into the current project.

Import replaces the current project's:

- Steps and parameters.
- Node layout and connections.
- Execution mode.

The current project name, output folder, and `.ffc` project path are preserved. FirmwareFlow asks for confirmation before replacing the workflow. Save the current project after importing.

## 2.7 Closing and Returning to Home

- **Return to Home**: The workflow stays in memory and can be resumed via `Back to workspace`.
- **Close Project**: Ends the current workspace. If there are unsaved changes, the software asks for confirmation.
