# 第 2 章：创建、打开与管理工程

[上一章：界面总览](01-interface-overview.md) | [返回目录](README.md) | [下一章：使用工作流编辑器](03-workflow-editor.md)

## 2.1 从模板创建工程

1. 在启动页点击 `New` 或 `New Project`。
2. 在左侧展开模板分组。
3. 选择一个模板并阅读右侧说明。
4. 点击 `Create Project`。

![FirmwareFlow 模板选择页面](images/02-templates.png)

模板只负责创建初始节点、连线和参数。创建后仍可自由增加、删除或修改步骤。

### 推荐模板

| 使用场景 | 推荐模板 |
|---|---|
| 从最小结构开始 | `empty_project` |
| 将 Boot 和 App 合并成一个包 | `boot_app_pack` |
| 填充镜像并写入 CRC32 | `post_build_crc_fill` |
| 生成静态核心 CMake 示例 | `cmake_static_core` |
| 导出 SHA256 摘要 | `sha256_digest_export` |
| 生成 RSA 签名 | `rsa_pkcs1_v15_sign` 或 `rsa_pss_sign` |
| 生成 AES-CMAC/HMAC | `aes_cmac_export` 或 `hmac_sha256_export` |

## 2.2 Starter Project

`empty_project` 实际会创建两个节点：

```text
Input → 添加处理步骤 → Output
```

Input 和 Output 不会自动连接，用户可以在两者之间增加 Fill、CRC32、Merge、签名或加密步骤。

## 2.3 打开已有工程

可以通过以下入口打开 `.ffc`：

- 启动页 `Open`。
- 启动页最近工程列表。
- 编辑器顶部的打开按钮。

打开工程后，FirmwareFlow 会恢复：

- 节点及其位置。
- 节点参数。
- 连线和 Merge 顺序。
- Single-step 或 One-shot 执行模式。
- 工程名称和输出目录。

## 2.4 保存工程

在编辑器顶部点击保存按钮，或按 `Ctrl+S`。

首次保存时需要选择 `.ffc` 文件位置。后续保存会直接覆盖当前工程文件。

建议目录结构：

```text
MyFirmwarePackage/
├─ workflow.ffc
├─ inputs/
│  ├─ boot.bin
│  └─ app.bin
└─ generated/
```

不要把真实私钥直接保存在准备公开分享的 `.ffc` 文件中。需要分享时使用 Project 页签中的 `Share Copy`。

## 2.5 最近工程

保存或打开 `.ffc` 后，工程会出现在 Home 页的最近工程列表。

- 双击卡片可以快速打开。
- `Open` 按钮打开工程。
- `Remove` 只删除最近记录。
- 文件不存在时，可以移除失效记录后重新打开新位置。

## 2.6 导入工作流布局

工作区顶部的 `Import Workflow Layout` 用于把已有 `.ffc` 的工作流内容迁移到当前工程。

导入会覆盖当前工程的：

- 步骤和参数。
- 节点布局与连线。
- 执行模式。

当前工程名称、输出目录和 `.ffc` 工程文件路径会保留。选择文件后，软件会在覆盖前要求确认。导入完成后需要保存当前工程。

## 2.7 关闭与返回首页

- 返回首页：工作流保持在内存中，可以通过 `Back to workspace` 继续。
- 关闭工程：结束当前工作区。如果存在未保存更改，软件会要求确认。
