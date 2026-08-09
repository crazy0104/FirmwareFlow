# 第 6 章：步骤类型速查

[上一章：工具链、外观与软件更新](05-toolchain-and-preferences.md) | [返回目录](README.md) | [下一章：在软件内运行工作流](07-running-workflows.md)

## Input / Output

| 步骤 | 用途 |
|---|---|
| Input | 声明命令行输入文件或变量 |
| Output | 将处理结果导出到命令行路径或固定路径 |

## Image Operations

| 步骤 | 用途 | 关键参数 |
|---|---|---|
| Fill | 填充地址范围内的空洞 | Range、Value |
| Delete | 删除指定范围的数据但不移动地址 | Delete Range |
| Insert | 将另一个文件插入基础镜像 | Base、Insert File、Address |
| Merge | 合并两个镜像范围 | File 1、File 2、Range、Order |

## Checksum / Hash

| 步骤 | 用途 | 输出 |
|---|---|---|
| CRC32 | 计算 CRC32 并写入镜像 | 新镜像 |
| SHA256 | 计算 SHA256 并写入镜像 | 新镜像 |
| SHA256 Bin | 导出 SHA256 摘要 | 32 字节二进制 |
| AES-CMAC | 计算 AES-CMAC | 16 字节二进制 |
| HMAC SHA256 | 计算 HMAC-SHA256 | 32 字节二进制 |

## AES

| 步骤 | 用途 | 注意事项 |
|---|---|---|
| AES CTR | 对原始二进制执行 CTR 变换 | Key 为 16/24/32 字节，IV 为 16 字节 |
| AES CBC | 无 Padding 的 CBC 加解密 | 输入长度必须是 16 的倍数 |
| AES ECB | 无 Padding 的 ECB 加解密 | 仅建议用于兼容已有协议 |

AES Key 和 IV 使用十六进制文本，不包含 `0x` 前缀。

## Security

| 步骤 | 用途 | Key 参数 |
|---|---|---|
| ECC256 Sign | 使用 prime256v1 对 SHA256 摘要进行 ECDSA 签名，输出 64 字节 Raw `r || s` | PEM/DER 私钥路径或连接变量 |
| RSA PKCS1 v1.5 | 对 SHA256 摘要进行 PKCS#1 v1.5 签名 | PEM 私钥路径或连接变量 |
| RSA PSS | 对 SHA256 摘要进行 RSA-PSS 签名 | PEM 私钥路径或连接变量 |
| RSA Verify v1.5 | 用公钥验证 PKCS#1 v1.5 签名，失败即终止运行 | PEM 公钥路径或连接变量 |
| RSA Verify PSS | 用公钥验证 RSA-PSS 签名，失败即终止运行 | PEM 公钥路径或连接变量 |
| Embed Signature | 将签名写入固定大小的固件保留区 | Address、Size、Fill Byte |

建议使用单独的 Input 节点传入私钥路径，并将 Loader 设置为 `variable`。不要把生产私钥放入模板或公开的 `.ffc` 文件。

Verify 步骤不产生新文件：签名无效时工作流以非零状态退出，适合充当流水线或 CI 中的校验关卡。公钥支持 PEM/DER 以及 OpenSSL 文本格式。

Embed Signature 只负责将签名放在保留区起始位置，不会自动验签；剩余字节使用 Fill Byte 补齐。保留区长度必须为 1–512 字节，签名长度不能超过保留区。Hash Range 应排除签名保留区，避免写回后摘要发生变化。

ECC256 Sign 仅接受 prime256v1（secp256r1 / NIST P-256）私钥。`r` 和 `s` 均按 32 字节大端整数输出，不包含 ASN.1 DER 结构。

## 常见数据流

### Boot + App 合并

```text
Boot Input ─┐
            ├─ Merge → Output
App Input ──┘
```

### Post-build CRC

```text
Input → Fill → CRC32 → Output
```

### RSA 签名与写回

```text
Firmware Input ─┬─ RSA Sign ── Signature ─┐
Private Key ────┘                         ├─ Embed Signature ── Signed Firmware
Firmware Input ───────────────────────────┘
```

ECC256 使用相同的数据流，但签名步骤固定输出 64 字节 Raw `r || s`，模板中的签名保留区也固定为 64 字节。

### AES 加密

```text
Binary Input → AES CTR/CBC/ECB → Binary Output
```
