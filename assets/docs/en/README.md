# FirmwareFlow User Guide

This guide is intended for firmware developers using FirmwareFlow for the first time. It introduces the software in the order of "Getting to know the interface → Creating a project → Editing a workflow → Generating artifacts".

![FirmwareFlow 1.0.2 Home Page](../images/01-home.png)

## Reading Order

1. [Interface Overview](01-interface-overview.md)
2. [Creating, Opening, and Managing Projects](02-projects-and-templates.md)
3. [Using the Workflow Editor](03-workflow-editor.md)
4. [Project Settings, Sharing, and Generation](04-project-settings-and-generation.md)
5. [Toolchain, Appearance, and Software Updates](05-toolchain-and-preferences.md)
6. [Step Type Reference](06-step-reference.md)
7. [Running Workflows Within the Software](07-running-workflows.md)

## Recommended First-Time Walkthrough

If you just want a quick overview of the software, follow these steps:

1. Select `New` on the home page.
2. Choose `boot_app_pack` from the `Firmware` group.
3. Click `Create Project`.
4. Examine the two Input, Merge, and Output nodes on the canvas.
5. Open the `Project` tab on the right and fill in the project name.
6. Select the output directory.
7. Click `Generate`, then select `Source Project`.

This flow does not require a locally configured build toolchain, making it suitable for verifying the workflow and generated directory structure on the first try.

## Document Conventions

- `.ffc` is the FirmwareFlow project file, stored in JSON format.
- The CLI Order in `Input` and `Output` nodes starts from `0`.
- Address ranges use `start_address:end_address`; the end address is inclusive.
- Keys and sample files in the templates are for demonstration only and must not be used in production.
- This document is based on FirmwareFlow `1.0.2` screens and behavior.
