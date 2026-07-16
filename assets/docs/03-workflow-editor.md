# 第 3 章：使用工作流编辑器

[上一章：创建、打开与管理工程](02-projects-and-templates.md) | [返回目录](README.md) | [下一章：工程设置、分享与生成](04-project-settings-and-generation.md)

![Boot + App 示例工作流](images/03-workflow-editor.png)

## 3.1 添加步骤

1. 在左侧步骤库中找到需要的步骤。
2. 按住步骤卡片并拖到画布。
3. 在目标位置释放鼠标。
4. 点击新节点，在右侧设置名称和参数。

画布锁定后不能添加、移动、删除或重新连接节点。需要编辑时先解除锁定。

## 3.2 连接节点

从上游节点的输出连接点拖向下游节点的输入连接点。

连接后的字段会显示 `From connection`，其值由连接自动管理，不需要重复填写。

基本规则：

- Input 节点只能作为数据源。
- Output 节点只能作为数据终点。
- 普通处理步骤通常接受一个输入。
- Insert 接受 Base 和 Insert 两个输入。
- Merge 接受 File 1 和 File 2 两个输入。
- 不允许形成循环依赖。

## 3.3 编辑步骤

选择节点后，右侧 `Step` 页签显示：

- `Name`：画布上显示的步骤名称。
- `Type`：步骤类型。
- `Parameters`：该步骤的参数。
- 复制按钮：复制当前步骤。
- 删除按钮：删除当前步骤。

当某个输入由连线提供时，输入框会锁定。要改为手动填写，先删除对应连线。

## 3.4 地址范围

镜像操作使用包含结束地址的范围：

```text
0x00000000:0x0000FFFF
```

例如只处理 `0x3E0C` 一个字节：

```text
0x00003E0C:0x00003E0C
```

设置范围前需要确认输入文件的地址模型。原始 BIN 通常从地址 0 开始，而 HEX/SREC 可以携带实际地址。

## 3.5 Input 节点

Input 声明生成程序的命令行输入。

主要参数：

| 参数 | 说明 |
|---|---|
| CLI Order | 命令行参数顺序，从 0 开始 |
| File Name | 下游步骤引用的内部变量名 |
| CLI Loader | `image`、`binary` 或 `variable` |
| Example Path | 生成示例脚本时使用的相对路径 |

Loader 的选择：

- `image`：HEX、SREC 或需要地址信息的固件镜像。
- `binary`：原始二进制数据，例如 AES 输入。
- `variable`：只传递路径或文本变量，例如 RSA 私钥路径。

## 3.6 Output 节点

Output 将处理结果导出。

`Target` 可以选择：

- `CLI output argument`：输出路径由运行程序时的命令行参数提供。
- `Fixed file path`：输出到步骤中填写的固定路径。

CLI Output 的 Order 也从 0 开始，但它表示所有输入参数之后的输出参数顺序。

## 3.7 Merge 和 Insert

### Merge

Merge 用于组合两个镜像范围。两条输入连线分别对应 File 1 和 File 2。

点击进入 Merge 的连线后，可以在右侧设置：

- First merge input
- Second merge input

顺序影响地址重叠时的覆盖关系，应根据实际打包规则确认。

### Insert

Insert 将另一个文件插入 Base 镜像的指定地址。

```text
Base ───┐
        ├─ Insert(address) → Output
File ───┘
```

## 3.8 Single-step 与 One-shot

执行模式在右侧 `Project` 页签中选择。

### Single-step

- 每个步骤按文件操作执行。
- 中间产物可以落盘。
- 便于调试和观察每一步结果。
- 适合传统 post-build 流程。

### One-shot

- 输入只加载一次。
- 中间产物主要保存在内存。
- 只有 Output 步骤负责导出文件。
- 适合摘要、签名和加密工作流。

## 3.9 校验问题

FirmwareFlow 会检查：

- 必填参数是否为空。
- CLI Order 是否冲突。
- 节点输入是否完整。
- 连线方向是否合法。
- Merge 输入顺序是否有效。

存在问题时：

1. 打开底部 `Issues`。
2. 找到对应节点和字段。
3. 选择节点并修正参数或连接。
4. 确认节点状态变为 `VALID`。
