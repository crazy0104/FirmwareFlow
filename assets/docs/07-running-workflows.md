# 第 7 章：在软件内运行工作流

[上一章：步骤类型速查](06-step-reference.md) | [返回目录](README.md)

FirmwareFlow 可以直接运行当前 `.ffc` 工作流生成的可执行程序。运行时选择的输入文件和输出保存路径只用于本次软件会话，不会写入或修改 `.ffc`。

## 7.1 打开运行面板

在工作流编辑器底部展开诊断面板，选择 `Run Workflow`。

![Run Workflow 输入与输出选择面板](images/07-run-workflow-inputs.png)

截图中需要关注三个区域：

1. 面板页签：确认当前选中的是 `Run Workflow`。
2. 文件绑定区：按照工作流定义列出 Input 和 CLI Output。
3. 操作区：提供 `Build & Run` 和 `Run`。

面板会读取当前工作流并自动列出：

- 所有 `Input` 步骤，按照 `CLI Order` 从小到大排列。
- 所有目标为 `CLI output argument` 的 `Output` 步骤，按照 `CLI Order` 从小到大排列。

固定文件路径类型的 Output 不需要在运行面板中再次选择。

## 7.2 选择输入和输出

每个 Input 点击 `Browse` 选择实际固件文件。

每个 CLI Output 点击 `Save As` 指定输出文件的完整路径，例如：

```text
C:\Firmware\Input\boot.hex
C:\Firmware\Input\app.hex
C:\Firmware\Output\boot_app.hex
```

文档截图使用 `C:\FirmwareFlow-Demo` 作为演示目录。实际使用时请选择自己的工程目录，不要直接复制截图中的路径。

软件传给生成程序的参数顺序为：

```text
<全部 Input，按 CLI Order> <全部 CLI Output，按 CLI Order>
```

## 7.3 Build & Run

第一次运行或工作流发生修改后，使用 `Build & Run`：

1. 保存尚未保存的工作流更改。
2. 使用当前工具链生成新的 EXE。
3. 直接运行生成的 EXE。
4. 检查退出码以及预期输出文件是否创建。

![Build & Run 的实际构建阶段](images/08-build-progress.png)

构建窗口会显示后端上报的真实阶段。常见阶段包括：

- `Preparing toolchain`：检查或准备 CMake、Ninja、GCC 和 OpenSSL。
- `Generating workflow sources`：生成 C、CMake 和工作流辅助文件。
- `Configuring CMake`：配置构建目录并检测编译器。
- `Compiling with Ninja`：编译并链接生成的 EXE。
- `Finalizing output files`：验证并复制最终产物。

某个阶段耗时较长时，阶段名称和下方说明可以帮助判断当前是在准备工具链、配置工程还是实际编译，而不是仅根据百分比判断。

如果目标生成目录已经存在，软件仍会要求确认是否覆盖。

## 7.4 Run

`Run` 会复用当前工作流最近一次成功构建的 EXE，适合只更换输入文件或输出路径后重复处理。

以下情况需要重新使用 `Build & Run`：

- 增加、删除或重新连接步骤。
- 修改步骤参数。
- 调整 Input 或 Output 的 CLI Order。
- 最近构建的 EXE 已被移动或删除。

## 7.5 查看结果

运行完成后，面板会显示：

- 实际执行命令和参数。
- 程序退出码。
- 标准输出和错误输出。
- 每个预期输出文件是否存在及其文件大小。

![工作流执行命令、退出码和输出文件结果](images/09-run-workflow-result.png)

查看截图时建议按以下顺序确认：

1. 命令行中的输入和输出顺序是否符合 CLI Order。
2. `Exit code` 是否为 `0`，状态是否为 `completed`。
3. 每个 Output 是否显示为绿色，并列出正确的保存路径和文件大小。

只有程序正常退出并且所有 CLI Output 文件都已生成时，运行结果才会标记为成功。

## 7.6 Boot 与 App 打包示例

以 `boot_app_pack` 模板为例：

1. Input 0 选择 Boot 固件。
2. Input 1 选择 App 固件。
3. Output 0 选择合并固件的保存路径。
4. 点击 `Build & Run`。
5. 在结果区确认退出码为 `0`，并确认合并文件已经创建。

实际效果等价于执行：

```text
boot_app_pack.exe <boot 文件> <app 文件> <合并输出文件>
```

FirmwareFlow 使用进程参数直接调用 EXE，不通过 `cmd.exe` 拼接或执行 BAT 命令。
