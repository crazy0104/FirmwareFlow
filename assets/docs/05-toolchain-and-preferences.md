# 第 5 章：工具链、外观与软件更新

[上一章：工程设置、分享与生成](04-project-settings-and-generation.md) | [返回目录](README.md) | [下一章：步骤类型速查](06-step-reference.md)

## 5.1 Toolchain 页面

Toolchain 只影响 `Executable` 生成模式。`Source Project` 可以在没有 Ready 工具链的情况下导出。

![FirmwareFlow Toolchain 页面](images/06-toolchain.png)

### System environment

使用系统 PATH 中已经可用的：

- CMake
- Ninja
- GCC

OpenSSL 由 FirmwareFlow 应用资源提供。

适合已经配置好开发环境的用户。

### Bundled subset

使用安装包附带的精简离线工具链。

- 第一次选择时会解压到应用数据目录。
- 后续会复用已准备的目录。
- 这不是完整 MSYS2，仅包含生成工程所需的组件。

适合希望开箱即用、不想单独安装编译器的用户。

### Custom paths

分别选择：

- `cmake.exe`
- `ninja.exe`
- `gcc.exe`

适合机器上存在多个版本，或公司环境要求使用固定工具版本的情况。

## 5.2 判断环境是否可用

页面状态区域会显示：

- `environment ready`：可以生成 Executable。
- `Environment not ready`：缺少工具或路径无效。

点击 `Refresh status` 可以重新检测。

## 5.3 语言

打开 `More → Language`：

- English
- 中文

选择会保存在本机，下次启动自动恢复。

## 5.4 主题

打开 `More → Theme`：

- System：跟随系统。
- Light：浅色。
- Dark：深色。

## 5.5 检查更新

打开 `More → Updates` 并点击 `Check for updates`。

检测到新版本后：

1. 软件显示新版本号。
2. 用户确认是否下载和安装。
3. FirmwareFlow 下载签名更新包。
4. 签名验证通过后安装更新。

如果检查失败，确认：

- 当前网络可以访问 GitHub Releases。
- `latest.json` 已随最新 Release 发布。
- 更新包和 `.sig` 使用与应用内公钥对应的私钥生成。
