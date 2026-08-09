# FirmwareFlow

[English](README.md)

FirmwareFlow 是一款基于 Tauri 的桌面应用，用于可视化设计固件打包流程，并导出独立的 CMake 工程或可执行程序。

[用户指南](assets/docs/README.md)

![FirmwareFlow 首页](assets/imgs/01-home.png)

## 可视化工作流

### 1. 从模板开始

可以创建空工程，也可以选择内置的固件、安全、AES 或 DLL 工作流模板。模板提供了可实际使用的示例二进制文件和测试密钥，生成工程后即可直接运行验证。

![选择 RSA-PSS 签名模板](assets/imgs/02-rsa-template.png)

### 2. 配置工作流

在画布上连接处理步骤，并通过右侧检查器编辑选中步骤。编辑过程中，FirmwareFlow 会检查输入、输出、连接关系和必填参数。

![配置 RSA-PSS 固件工作流](assets/imgs/03-rsa-workflow.png)

### 3. 生成输出

可以导出用于手动编译的独立 CMake 源码工程，也可以使用选定的工具链直接构建可执行程序。

![选择生成源码工程或可执行程序](assets/imgs/04-generate-options.png)

## 开发

```powershell
npm install
npm run tauri:dev
```

仓库在 `template/` 下提供了通用 C 工程骨架。生成的工程会从该模板中静态编译所需的固件编辑实现。

## 构建环境

执行 `Generate` 时，应用会先询问导出源码工程还是构建可执行程序。源码工程会导出 `src/`、`core/`、CMake 文件、辅助批处理文件以及用于手动编译的 `workflow.ffc`。构建可执行程序时会使用 CMake 和 Ninja，最终仅保留工作流可执行程序、辅助批处理文件和 `workflow.ffc`。

启动页中的 `Toolchain` 页面允许用户选择以下构建环境。OpenSSL 始终由应用资源提供，无需单独选择路径：

- `System`：使用系统中已经安装并可用的 CMake、Ninja 和 GCC。
- `Bundled`：首次使用时准备应用附带的离线工具链子集。
- `Custom`：分别选择 `cmake.exe`、`ninja.exe` 和 `gcc.exe` 的路径。

新安装默认使用 Bundled 工具链。该工具链是经过筛选的构建子集，并非完整的 MSYS2 环境，目前包含 CMake 3.26.4、Ninja 1.11.1、MSYS2 MinGW64 GCC 15.2.0 和 OpenSSL 3.6.0。Toolchain 页面同时提供 CMake、Ninja、MSYS2 和 OpenSSL 官方网站的链接。

离线工具链位于 `src-tauri/toolchain/`。打包资源包含一个 `toolchain.zip` 压缩包以及对应的清单和 README，避免安装程序创建数千个编译器文件。首次选择 `Bundled` 时，压缩包会解压到应用数据目录，后续直接复用已经准备好的目录。OpenSSL 子集也会作为独立资源打包，供 System 和 Custom 模式使用。

二进制工具链压缩包不会作为普通源码保存到 Git。日常开发和 `npm run tauri:build` 不依赖该压缩包。创建安装包前，可以从本机已经安装的上游工具准备离线工具链；`tauri:bundle` 会启用额外的发布资源配置：

```powershell
.\scripts\stage-offline-toolchain.ps1
npm run tauri:bundle
```

构建桌面可执行程序：

```powershell
npm run tauri:build
```

本地安装程序工具链准备完成后，可以通过 `npm run tauri:bundle` 生成安装包。

## 工作流

- 将步骤从左侧栏拖入画布。
- 连接步骤以定义执行顺序。
- 选中步骤后，在右侧检查器中编辑参数。
- 使用 `Generate` 导出 CMake 源码工程，或直接构建可执行程序。
- 使用“分享副本”导出不含本机绝对路径和明文密钥的 `.ffc` 文件。
- 通过工具栏保存或加载 `.ffc` 工程文件，文件内容仍为 JSON。

当前步骤库包括 fill、crc、delete、sha256、sha256-bin、ECC256 签名、RSA PKCS#1 v1.5 签名、RSA-PSS 签名、RSA PKCS#1 v1.5 验证、RSA-PSS 验证、签名写回、AES-CMAC、HMAC-SHA256、AES-CTR、AES-CBC、AES-ECB、insert 和 merge。

加密步骤说明：

- AES-CMAC 和 HMAC-SHA256 对镜像指定范围进行计算，并生成二进制产物。
- AES-CTR 输入和输出均为原始二进制数据。
- AES-CBC 和 AES-ECB 使用块对齐的二进制数据，不进行填充。
- AES 密钥和 AES-CTR IV 使用十六进制文本。AES 密钥必须为 16、24 或 32 字节，AES-CTR IV 必须为 16 字节。
- ECC256 Sign 使用 prime256v1 和 SHA-256，输出固定 64 字节的大端 Raw `r || s` 签名。
- Embed Signature 将签名写入固件保留区起始位置，并使用配置的填充值补齐剩余空间；该步骤不会自动验签。
