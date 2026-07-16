# 第 4 章：工程设置、分享与生成

[上一章：使用工作流编辑器](03-workflow-editor.md) | [返回目录](README.md) | [下一章：工具链、外观与软件更新](05-toolchain-and-preferences.md)

## 4.1 Project 页签

右侧 `Project` 页签用于配置整个工程：

![Project 工程设置页签](images/04-project-settings.png)

- Project Name
- Execution Mode
- Project File
- Output Folder
- Share Copy
- Generate

## 4.2 工程名称

Project Name 会用于生成目录、CMake 目标名称和输出文件命名。

建议：

- 使用英文、数字、连字符或下划线。
- 避免 Windows 路径非法字符。
- 名称应反映实际用途，例如 `boot_app_package`。

## 4.3 输出目录

点击 `Browse` 选择生成目录。

最终工程通常生成在：

```text
<Output Folder>/<Project Name>/
```

如果目录已存在，软件会提示是否覆盖。覆盖前建议确认目录内没有手工维护的文件。

## 4.4 分享副本

`Share Copy` 用于生成适合发送给其他人的 `.ffc` 副本。

分享副本会自动：

- 删除工程输出目录。
- 清除 Windows、UNC、POSIX 和 `file://` 绝对路径。
- 清除直接填写在 Key 字段中的明文密钥。
- 保留由节点连接引用的变量名。
- 保留节点、参数结构、连线和画布位置。

默认文件名形如：

```text
workflow.shared.ffc
```

分享前仍建议用文本编辑器检查文件，确认其中没有项目代号、客户路径或其他敏感参数。

## 4.5 Source Project

点击 `Generate` 后选择 `Source Project`。

![Source Project 和 Executable 生成方式](images/05-generate-options.png)

该模式会生成可手动编译的独立 CMake 工程，通常包括：

```text
project/
├─ CMakeLists.txt
├─ README.md
├─ workflow.ffc
├─ core/
├─ src/
├─ examples/
└─ build/run 辅助脚本
```

适用场景：

- 需要审查生成的 C 代码。
- 需要集成到现有构建系统。
- 需要在其他机器或 CI 中编译。
- 本机尚未配置完整工具链。

## 4.6 Executable

选择 `Executable` 后，FirmwareFlow 会使用当前 Toolchain 配置执行 CMake 和 Ninja 构建。

适用场景：

- 直接获得可运行的 Windows 命令行工具。
- 在本机快速验证模板。
- 将生成程序接入 IDE Post-build 命令。

构建前确认 Toolchain 页面显示 `environment ready`。

## 4.7 生成日志与文件

生成过程中可以查看：

- 顶部状态栏：当前阶段和成功/失败状态。
- `Generate Log`：CMake、Ninja 和文件生成日志。
- `Output Files`：本次生成的文件。

生成失败时优先检查：

1. `Issues` 是否仍有工作流错误。
2. Output Folder 是否可写。
3. Project Name 是否有效。
4. Toolchain 是否 Ready。
5. 输入、密钥和输出参数是否符合步骤要求。

## 4.8 生成后的命令行参数

Input 节点按 CLI Order 排列，Output 节点的 CLI 输出参数跟在所有输入之后。

Boot + App 模板示例：

```powershell
.\boot_app_pack.exe boot.bin app.bin package.bin
```

参数顺序：

```text
Input order 0 → boot.bin
Input order 1 → app.bin
Output order 0 → package.bin
```
