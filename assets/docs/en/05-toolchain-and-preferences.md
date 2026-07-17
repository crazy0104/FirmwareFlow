# Chapter 5: Toolchain, Appearance, and Software Updates

[Previous: Project Settings, Sharing, and Generation](04-project-settings-and-generation.md) | [Back to Index](README.md) | [Next: Step Type Reference](06-step-reference.md)

## 5.1 Toolchain Page

The Toolchain only affects the `Executable` generation mode. `Source Project` can be exported without a ready toolchain.

![FirmwareFlow Toolchain Page](../images/06-toolchain.png)

### System environment

Uses the following tools already available in the system PATH:

- CMake
- Ninja
- GCC

OpenSSL is provided by FirmwareFlow's application resources.

Suitable for users who already have a development environment configured.

### Bundled subset

Uses a minimal offline toolchain bundled with the installer.

- On first selection, it is extracted to the application data directory.
- Subsequent uses reuse the prepared directory.
- This is not a full MSYS2 — it only includes the components needed for project generation.

Suitable for users who want a ready-to-use experience without installing a separate compiler.

### Custom paths

Select each tool individually:

- `cmake.exe`
- `ninja.exe`
- `gcc.exe`

Suitable for machines with multiple versions installed, or for corporate environments that require fixed tool versions.

## 5.2 Checking Environment Readiness

The page status area displays:

- `environment ready`: Can generate Executable.
- `Environment not ready`: Missing tools or invalid paths.

Click `Refresh status` to re-detect.

## 5.3 Language

Open `More → Language`:

- English
- 中文

The selection is saved locally and restored automatically on next startup.

## 5.4 Theme

Open `More → Theme`:

- System: Follows the system setting.
- Light: Light mode.
- Dark: Dark mode.

## 5.5 Checking for Updates

Open `More → Updates` and click `Check for updates`.

When a new version is detected:

1. The software displays the new version number.
2. The user confirms whether to download and install.
3. FirmwareFlow downloads the signed update package.
4. After signature verification passes, the update is installed.

If the check fails, confirm:

- The current network can access GitHub Releases.
- `latest.json` has been published with the latest Release.
- The update package and `.sig` are generated with the private key corresponding to the public key embedded in the application.
