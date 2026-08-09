import type { StepDefinition } from "./types";

export const STEP_DEFINITIONS: StepDefinition[] = [
  {
    kind: "input",
    label: "Input",
    description: "Declare a CLI input file by positional order. The path comes from argv at runtime.",
    defaults: { order: "0", output: "INPUT_0", loader: "image", example: "" },
    fields: [
      { key: "order", label: "CLI Order", placeholder: "0 = first positional argument" },
      {
        key: "output",
        label: "File Name",
        placeholder: "internal name referenced by downstream steps",
      },
      {
        key: "loader",
        label: "CLI Loader",
        placeholder: "image = firmware hex, variable = path/key only (no image preload)",
      },
      {
        key: "example",
        label: "Example Path",
        placeholder: "relative path copied into generated template projects",
      },
    ],
  },
  {
    kind: "fill",
    label: "Fill",
    description: "Fill gaps in an inclusive address range (start:end, end included).",
    defaults: { range: "0x00000000:0x0000FFFF", value: "0xFF", output: "" },
    fields: [
      { key: "input", label: "Input", placeholder: "blank uses previous output" },
      { key: "range", label: "Range", placeholder: "start:end (inclusive), e.g. 0x3E0C:0x3E0C = 1 byte" },
      { key: "value", label: "Value" },
      { key: "output", label: "Output", placeholder: "blank creates temp output" },
    ],
  },
  {
    kind: "crc",
    label: "CRC32",
    description: "Calculate CRC32 and insert it.",
    defaults: { range: "0x00000000:0x0000FFFF", address: "0x00000000", output: "" },
    fields: [
      { key: "input", label: "Input", placeholder: "blank uses previous output" },
      { key: "range", label: "CRC Range" },
      { key: "address", label: "Insert Address" },
      { key: "output", label: "Output", placeholder: "blank creates temp output" },
    ],
  },
  {
    kind: "delete",
    label: "Delete",
    description: "Remove data without shifting addresses.",
    defaults: { range: "0x00000000:0x0000FFFF", output: "" },
    fields: [
      { key: "input", label: "Input", placeholder: "blank uses previous output" },
      { key: "range", label: "Delete Range" },
      { key: "output", label: "Output", placeholder: "blank creates temp output" },
    ],
  },
  {
    kind: "sha256",
    label: "SHA256",
    description: "Calculate SHA256 and insert the digest.",
    defaults: { range: "0x00000000:0x0000FFFF", address: "0x00000000", output: "" },
    fields: [
      { key: "input", label: "Input", placeholder: "blank uses previous output" },
      { key: "range", label: "Hash Range" },
      { key: "address", label: "Insert Address" },
      { key: "output", label: "Output", placeholder: "blank creates temp output" },
    ],
  },
  {
    kind: "sha256-bin",
    label: "SHA256 Bin",
    description: "Export a SHA256 digest as binary.",
    defaults: { range: "0x00000000:0x0000FFFF", output: "" },
    fields: [
      { key: "input", label: "Input", placeholder: "blank uses previous output" },
      { key: "range", label: "Hash Range" },
      { key: "output", label: "Output Bin", placeholder: "blank creates temp output" },
    ],
  },
  {
    kind: "aes-cmac",
    label: "AES-CMAC",
    description: "Calculate AES-CMAC over an image range.",
    defaults: { range: "0x00000000:0x0000FFFF", key: "", output: "" },
    fields: [
      { key: "input", label: "Input", placeholder: "blank uses previous output" },
      { key: "range", label: "MAC Range" },
      { key: "key", label: "AES Key Hex" },
      { key: "output", label: "MAC Bin", placeholder: "blank creates temp output" },
    ],
  },
  {
    kind: "hmac-sha256",
    label: "HMAC SHA256",
    description: "Calculate HMAC-SHA256 over an image range.",
    defaults: { range: "0x00000000:0x0000FFFF", key: "", output: "" },
    fields: [
      { key: "input", label: "Input", placeholder: "blank uses previous output" },
      { key: "range", label: "MAC Range" },
      { key: "key", label: "HMAC Key Hex" },
      { key: "output", label: "MAC Bin", placeholder: "blank creates temp output" },
    ],
  },
  {
    kind: "aes-ctr",
    label: "AES CTR",
    description: "Apply AES-CTR to binary data.",
    defaults: { key: "", iv: "", output: "" },
    fields: [
      { key: "input", label: "Input Bin", placeholder: "blank uses previous output" },
      { key: "key", label: "AES Key Hex" },
      { key: "iv", label: "IV Hex" },
      { key: "output", label: "Output Bin", placeholder: "blank creates temp output" },
    ],
  },
  {
    kind: "aes-cbc",
    label: "AES CBC",
    description: "Encrypt or decrypt block-aligned binary data using AES-CBC without padding.",
    defaults: { operation: "encrypt", key: "", iv: "", output: "" },
    fields: [
      { key: "input", label: "Input Bin", placeholder: "blank uses previous output" },
      {
        key: "operation",
        label: "Operation",
        options: [
          { value: "encrypt", label: "Encrypt" },
          { value: "decrypt", label: "Decrypt" },
        ],
      },
      { key: "key", label: "AES Key Hex" },
      { key: "iv", label: "IV Hex" },
      { key: "output", label: "Output Bin", placeholder: "blank creates temp output" },
    ],
  },
  {
    kind: "aes-ecb",
    label: "AES ECB",
    description: "Encrypt or decrypt block-aligned binary data using AES-ECB without padding.",
    defaults: { operation: "encrypt", key: "", output: "" },
    fields: [
      { key: "input", label: "Input Bin", placeholder: "blank uses previous output" },
      {
        key: "operation",
        label: "Operation",
        options: [
          { value: "encrypt", label: "Encrypt" },
          { value: "decrypt", label: "Decrypt" },
        ],
      },
      { key: "key", label: "AES Key Hex" },
      { key: "output", label: "Output Bin", placeholder: "blank creates temp output" },
    ],
  },
  {
    kind: "ecdsa-sign-p256",
    label: "ECC256 Sign",
    description: "Sign a SHA256 digest with ECDSA prime256v1 and output raw r || s.",
    defaults: { range: "0x00000000:0x0000FFFF", key: "", output: "" },
    fields: [
      { key: "input", label: "Input", placeholder: "blank uses previous output" },
      { key: "range", label: "Hash Range" },
      { key: "key", label: "P-256 Private Key" },
      { key: "output", label: "Raw Signature Bin", placeholder: "blank creates temp output" },
    ],
  },
  {
    kind: "rsa-sign-pkcs1-v15",
    label: "RSA PKCS1 v1.5",
    description: "Sign a SHA256 digest with RSASSA-PKCS1-v1_5.",
    defaults: { range: "0x00000000:0x0000FFFF", key: "", output: "" },
    fields: [
      { key: "input", label: "Input", placeholder: "blank uses previous output" },
      { key: "range", label: "Hash Range" },
      { key: "key", label: "Private Key" },
      { key: "output", label: "Signature Bin", placeholder: "blank creates temp output" },
    ],
  },
  {
    kind: "rsa-sign-pss",
    label: "RSA PSS",
    description: "Sign a SHA256 digest with RSASSA-PSS.",
    defaults: { range: "0x00000000:0x0000FFFF", key: "", output: "" },
    fields: [
      { key: "input", label: "Input", placeholder: "blank uses previous output" },
      { key: "range", label: "Hash Range" },
      { key: "key", label: "Private Key" },
      { key: "output", label: "Signature Bin", placeholder: "blank creates temp output" },
    ],
  },
  {
    kind: "rsa-verify-pkcs1-v15",
    label: "RSA Verify v1.5",
    description:
      "Verify an RSASSA-PKCS1-v1_5 signature over a hash range. The run fails when the signature is invalid.",
    defaults: { range: "0x00000000:0x0000FFFF", key: "", signature: "" },
    fields: [
      { key: "input", label: "Input", placeholder: "blank uses previous output" },
      { key: "range", label: "Hash Range" },
      { key: "key", label: "Public Key" },
      { key: "signature", label: "Signature Bin", placeholder: "blank uses previous output" },
    ],
  },
  {
    kind: "rsa-verify-pss",
    label: "RSA Verify PSS",
    description:
      "Verify an RSASSA-PSS signature over a hash range. The run fails when the signature is invalid.",
    defaults: { range: "0x00000000:0x0000FFFF", key: "", signature: "" },
    fields: [
      { key: "input", label: "Input", placeholder: "blank uses previous output" },
      { key: "range", label: "Hash Range" },
      { key: "key", label: "Public Key" },
      { key: "signature", label: "Signature Bin", placeholder: "blank uses previous output" },
    ],
  },
  {
    kind: "embed-signature",
    label: "Embed Signature",
    description: "Write signature bytes into a fixed-size reserved firmware region.",
    defaults: {
      base: "",
      signature: "",
      address: "0x00000400",
      size: "256",
      fill: "0xFF",
      output: "",
    },
    fields: [
      { key: "base", label: "Firmware", placeholder: "blank uses previous output" },
      { key: "signature", label: "Signature Bin" },
      { key: "address", label: "Region Address" },
      { key: "size", label: "Region Size" },
      { key: "fill", label: "Fill Byte" },
      { key: "output", label: "Signed Firmware", placeholder: "blank creates temp output" },
    ],
  },
  {
    kind: "insert",
    label: "Insert",
    description: "Insert another file at an address.",
    defaults: { base: "", insert: "", address: "0x00000000", output: "" },
    fields: [
      { key: "base", label: "Base", placeholder: "blank uses previous output" },
      { key: "insert", label: "Insert File" },
      { key: "address", label: "Address" },
      { key: "output", label: "Output", placeholder: "blank creates temp output" },
    ],
  },
  {
    kind: "merge",
    label: "Merge",
    description: "Merge two address ranges.",
    defaults: {
      file1: "",
      range1: "0x00000000:0x0000FFFF",
      file2: "",
      range2: "0x00000000:0x0000FFFF",
      order: "file1,file2",
      output: "",
    },
    fields: [
      { key: "file1", label: "File 1", placeholder: "blank uses previous output" },
      { key: "range1", label: "Range 1" },
      { key: "file2", label: "File 2" },
      { key: "range2", label: "Range 2" },
      {
        key: "order",
        label: "Order",
        options: [
          { value: "file1,file2", label: "File 1 then File 2" },
          { value: "file2,file1", label: "File 2 then File 1" },
        ],
      },
      { key: "output", label: "Output", placeholder: "blank creates temp output" },
    ],
  },
  {
    kind: "output",
    label: "Output",
    description:
      "Export the current file to a CLI output argument or a fixed file path.",
    defaults: { input: "", range: "", target: "cli", order: "0", output: "", example: "" },
    fields: [
      { key: "input", label: "Input", placeholder: "blank uses previous output" },
      { key: "range", label: "Range", placeholder: "optional image export range" },
      {
        key: "target",
        label: "Target",
        options: [
          { value: "cli", label: "CLI output argument" },
          { value: "file", label: "Fixed file path" },
        ],
      },
      { key: "order", label: "CLI Order", placeholder: "0 = first CLI output argument after inputs" },
      { key: "output", label: "Output", placeholder: "auto CLI_OUT_n for CLI target; file path otherwise" },
      {
        key: "example",
        label: "Example Path",
        placeholder: "default output path used by the generated run script",
      },
    ],
  },
];

export const STEP_BY_KIND = Object.fromEntries(STEP_DEFINITIONS.map((step) => [step.kind, step]));
