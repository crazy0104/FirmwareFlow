# Chapter 6: Step Type Reference

[Previous: Toolchain, Appearance, and Software Updates](05-toolchain-and-preferences.md) | [Back to Index](README.md) | [Next: Running Workflows Within the Software](07-running-workflows.md)

## Input / Output

| Step | Purpose |
|---|---|
| Input | Declare a command-line input file or variable |
| Output | Export the processing result to a command-line path or fixed path |

## Image Operations

| Step | Purpose | Key Parameters |
|---|---|---|
| Fill | Fill holes within an address range | Range, Value |
| Delete | Delete data in a specified range without shifting addresses | Delete Range |
| Insert | Insert another file into a base image | Base, Insert File, Address |
| Merge | Merge two image ranges | File 1, File 2, Range, Order |

## Checksum / Hash

| Step | Purpose | Output |
|---|---|---|
| CRC32 | Calculate CRC32 and write it into the image | New image |
| SHA256 | Calculate SHA256 and write it into the image | New image |
| SHA256 Bin | Export SHA256 digest | 32-byte binary |
| AES-CMAC | Calculate AES-CMAC | 16-byte binary |
| HMAC SHA256 | Calculate HMAC-SHA256 | 32-byte binary |

## AES

| Step | Purpose | Notes |
|---|---|---|
| AES CTR | Perform CTR transform on raw binary | Key is 16/24/32 bytes, IV is 16 bytes |
| AES CBC | CBC encryption/decryption without padding | Input length must be a multiple of 16 |
| AES ECB | ECB encryption/decryption without padding | Only recommended for compatibility with existing protocols |

AES Key and IV use hexadecimal text without the `0x` prefix.

## Security

| Step | Purpose | Key Parameter |
|---|---|---|
| ECC256 Sign | ECDSA prime256v1 signature over SHA256 with 64-byte raw `r || s` output | PEM/DER private key path or connection variable |
| RSA PKCS1 v1.5 | PKCS#1 v1.5 signature over SHA256 digest | PEM private key path or connection variable |
| RSA PSS | RSA-PSS signature over SHA256 digest | PEM private key path or connection variable |
| RSA Verify v1.5 | Verify a PKCS#1 v1.5 signature with the public key; the run fails when invalid | PEM public key path or connection variable |
| RSA Verify PSS | Verify an RSA-PSS signature with the public key; the run fails when invalid | PEM public key path or connection variable |
| Embed Signature | Write a signature into a fixed-size reserved firmware region | Address, Size, Fill Byte |

It is recommended to use a separate Input node to pass the private key path, with the Loader set to `variable`. Do not put production private keys into templates or public `.ffc` files.

Verify steps produce no new file: an invalid signature aborts the workflow with a non-zero exit status, which makes them a natural gate in pipelines and CI. Public keys load from PEM/DER as well as OpenSSL text dumps.

Embed Signature only writes the signature at the start of the reserved region and performs no automatic verification; it pads the remaining bytes with Fill Byte. The region must be 1–512 bytes and cannot be smaller than the signature. Exclude the signature region from Hash Range so embedding does not change the signed digest.

ECC256 Sign only accepts prime256v1 (secp256r1 / NIST P-256) private keys. Both `r` and `s` are emitted as 32-byte big-endian integers without an ASN.1 DER wrapper.

## Common Data Flows

### Boot + App Merge

```text
Boot Input ─┐
            ├─ Merge → Output
App Input ──┘
```

### Post-build CRC

```text
Input → Fill → CRC32 → Output
```

### RSA Signing and Embedding

```text
Firmware Input ─┬─ RSA Sign ── Signature ─┐
Private Key ────┘                         ├─ Embed Signature ── Signed Firmware
Firmware Input ───────────────────────────┘
```

ECC256 uses the same data flow, but its signing step always emits a 64-byte raw `r || s` signature and its template reserves exactly 64 bytes.

### AES Encryption

```text
Binary Input → AES CTR/CBC/ECB → Binary Output
```
