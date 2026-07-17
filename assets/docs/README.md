# FirmwareFlow 用户指南

本指南面向第一次使用 FirmwareFlow 的固件开发人员，按照“认识界面 → 创建工程 → 编排工作流 → 生成产物”的顺序介绍软件。

![FirmwareFlow 1.0.2 首页](images/01-home.png)

## 阅读顺序

1. [界面总览](01-interface-overview.md)
2. [创建、打开与管理工程](02-projects-and-templates.md)
3. [使用工作流编辑器](03-workflow-editor.md)
4. [工程设置、分享与生成](04-project-settings-and-generation.md)
5. [工具链、外观与软件更新](05-toolchain-and-preferences.md)
6. [步骤类型速查](06-step-reference.md)
7. [在软件内运行工作流](07-running-workflows.md)

## 推荐的首次体验流程

如果只是想快速了解软件，可以按下面的路径操作：

1. 在首页选择 `New`。
2. 在 `Firmware` 分组中选择 `boot_app_pack`。
3. 点击 `Create Project`。
4. 查看画布上的两个 Input、Merge 和 Output 节点。
5. 打开右侧 `Project` 页签并填写工程名称。
6. 选择输出目录。
7. 点击 `Generate`，先选择 `Source Project`。

这套流程不要求本机已经配置编译工具链，适合第一次验证工作流和生成目录结构。

## 文档约定

- `.ffc` 是 FirmwareFlow 的工程文件，内容为 JSON。
- `Input` 和 `Output` 节点中的 CLI Order 从 `0` 开始。
- 地址范围使用 `起始地址:结束地址`，结束地址包含在范围内。
- 模板中的密钥和示例文件只用于演示，不应直接用于量产。
- 文档以 FirmwareFlow `1.0.2` 的界面和行为为基准。
