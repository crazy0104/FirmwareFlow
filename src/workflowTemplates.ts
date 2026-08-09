import { STEP_BY_KIND } from "./steps";
import type { ExecutionMode, StepKind, WorkflowEdge, WorkflowNode } from "./types";

export type WorkflowTemplateId =
  | "boot-app-pack"
  | "cmake-dll-generator"
  | "post-build"
  | "sha256-digest"
  | "ecc256-sign"
  | "rsa-pkcs1-v15-sign"
  | "rsa-pss-sign"
  | "aes-cmac"
  | "hmac-sha256"
  | "aes-ctr"
  | "aes-cbc"
  | "aes-ecb";

export type TemplateSelectionId = "empty" | WorkflowTemplateId;

export type WorkflowTemplateDoc = {
  id: TemplateSelectionId;
  name: string;
  title: string;
  summary: string;
  sections: Array<{
    title: string;
    body: string[];
    code?: string;
  }>;
};

export type WorkflowTemplateGroup = {
  name: string;
  templates: WorkflowTemplateDoc[];
};

export const WORKFLOW_TEMPLATE_GROUPS: WorkflowTemplateGroup[] = [
  {
    name: "General",
    templates: [
      {
        id: "empty",
        name: "empty_project",
        title: "Create Starter Project",
        summary:
          "Start with Input and Output nodes already placed, then add the processing steps required by your release flow.",
        sections: [
          {
            title: "Overview",
            body: [
              "The starter project creates a minimal editable workflow without choosing a processing algorithm.",
              "Input and Output nodes are included so the first processing step can be connected immediately.",
            ],
          },
          {
            title: "Workflow Structure",
            body: ["Add Fill, CRC, signing, encryption, Insert, or Merge steps between the starter nodes."],
            code: "Input -> add processing steps -> Output",
          },
        ],
      },
    ],
  },
  {
    name: "Firmware",
    templates: [
      {
        id: "boot-app-pack",
        name: "boot_app_pack",
        title: "Boot + App Package Workflow",
        summary: "Merge Boot and App firmware inputs and export one packaged image.",
        sections: [
          {
            title: "Workflow Structure",
            body: ["Two firmware inputs feed a Merge step and one CLI output."],
            code: "Boot + App -> Merge -> Package",
          },
          {
            title: "Generated CLI Contract",
            body: ["Arguments are Boot, App, and the packaged output path, in that order."],
          },
        ],
      },
      {
        id: "post-build",
        name: "post_build_crc_fill",
        title: "Post-build Fill + CRC Workflow",
        summary: "Fill an image range, insert CRC32, and export the processed image.",
        sections: [
          {
            title: "Workflow Structure",
            body: ["Designed for repeatable IDE post-build processing."],
            code: "Input -> Fill -> CRC32 -> Output",
          },
        ],
      },
    ],
  },
  {
    name: "CMake",
    templates: [
      {
        id: "cmake-dll-generator",
        name: "cmake_static_core",
        title: "CMake Static Core Example",
        summary:
          "Generate a standalone CMake project that compiles the firmware processing core directly into the executable.",
        sections: [
          {
            title: "Overview",
            body: [
              "The generated project embeds the C core as a static library and does not require a separate DLL.",
            ],
          },
          {
            title: "Workflow Structure",
            body: ["A compact CRC example demonstrates input, core API processing, and output."],
            code: "Input image -> CRC32 -> Output image",
          },
        ],
      },
    ],
  },
  {
    name: "Security",
    templates: [
      {
        id: "sha256-digest",
        name: "sha256_digest_export",
        title: "SHA256 Digest Export",
        summary: "Calculate SHA256 over a firmware range and export the digest.",
        sections: [{ title: "Workflow Structure", body: ["Exports a 32-byte digest."], code: "Input -> SHA256 Bin -> Output" }],
      },
      {
        id: "hmac-sha256",
        name: "hmac_sha256_export",
        title: "HMAC-SHA256 Firmware Authentication",
        summary: "Calculate and export HMAC-SHA256 using a demonstration key.",
        sections: [
          { title: "Workflow Structure", body: ["Replace the public test key before production use."], code: "Input -> HMAC-SHA256 -> Output" },
        ],
      },
      {
        id: "ecc256-sign",
        name: "ecc256_firmware_sign",
        title: "ECC256 Firmware Signing",
        summary: "Sign firmware with ECDSA prime256v1 and embed the fixed 64-byte raw signature.",
        sections: [
          { title: "Workflow Structure", body: ["SHA-256 is signed as big-endian r || s without automatic verification."], code: "Firmware + P-256 Private Key -> ECC256 Sign -> Embed -> Signed Firmware" },
          { title: "Security Notice", body: ["Provide the private key at runtime; ECC private keys are not bundled with generated projects."] },
        ],
      },
      {
        id: "rsa-pkcs1-v15-sign",
        name: "rsa_pkcs1_v15_sign",
        title: "RSA PKCS#1 v1.5 Firmware Signing",
        summary: "Sign firmware, embed the signature, and export a flashable image.",
        sections: [
          { title: "Workflow Structure", body: ["The signature is written after the hashed firmware range without automatic verification."], code: "Firmware + Private Key -> RSA Sign -> Embed -> Signed Firmware" },
          { title: "Security Notice", body: ["Never use the bundled demonstration key for production firmware."] },
        ],
      },
      {
        id: "rsa-pss-sign",
        name: "rsa_pss_sign",
        title: "RSA-PSS Firmware Signing",
        summary: "Generate and embed an RSA-PSS signature in a flashable firmware image.",
        sections: [
          { title: "Workflow Structure", body: ["Hashes the firmware range, then writes the signature to its reserved region without automatic verification."], code: "Firmware + Private Key -> RSA-PSS -> Embed -> Signed Firmware" },
          { title: "Security Notice", body: ["Replace the bundled demonstration key before production use."] },
        ],
      },
    ],
  },
  {
    name: "AES",
    templates: [
      {
        id: "aes-cmac",
        name: "aes_cmac_export",
        title: "AES-CMAC Firmware Authentication",
        summary: "Calculate and export a 16-byte AES-CMAC.",
        sections: [{ title: "Workflow Structure", body: ["Uses a demonstration AES key."], code: "Input -> AES-CMAC -> Output" }],
      },
      {
        id: "aes-ctr",
        name: "aes_ctr_binary",
        title: "AES-CTR Binary Encrypt / Decrypt",
        summary: "Transform raw binary data with AES-CTR.",
        sections: [{ title: "Workflow Structure", body: ["Replace the demonstration key and IV."], code: "Input binary -> AES-CTR -> Output binary" }],
      },
      {
        id: "aes-cbc",
        name: "aes_cbc_binary",
        title: "AES-CBC Binary Encrypt / Decrypt",
        summary: "Encrypt or decrypt block-aligned binary data without padding.",
        sections: [{ title: "Workflow Structure", body: ["Input size must be a multiple of 16 bytes."], code: "Input binary -> AES-CBC -> Output binary" }],
      },
      {
        id: "aes-ecb",
        name: "aes_ecb_binary",
        title: "AES-ECB Compatibility Example",
        summary: "Use AES-ECB only when compatibility with an existing protocol requires it.",
        sections: [{ title: "Workflow Structure", body: ["ECB is not recommended for general-purpose encryption."], code: "Input binary -> AES-ECB -> Output binary" }],
      },
    ],
  },
];

const WORKFLOW_TEMPLATE_IDS = WORKFLOW_TEMPLATE_GROUPS.flatMap((group) =>
  group.templates
    .map((template) => template.id)
    .filter((id): id is WorkflowTemplateId => id !== "empty"),
);

export type WorkflowTemplate = {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  executionMode: ExecutionMode;
  selectedId: string;
};

export function isWorkflowTemplateId(templateId: string): templateId is WorkflowTemplateId {
  return WORKFLOW_TEMPLATE_IDS.includes(templateId as WorkflowTemplateId);
}

function templateNode(
  id: string,
  kind: StepKind,
  label: string,
  position: WorkflowNode["position"],
  params: Record<string, string> = {},
): WorkflowNode {
  return {
    id,
    type: "step",
    position,
    data: {
      kind,
      label,
      params: { ...STEP_BY_KIND[kind].defaults, ...params },
    },
  };
}

function templateEdge(
  source: string,
  target: string,
  targetHandle?: string,
  order?: "1" | "2",
): WorkflowEdge {
  return {
    id: `edge-${source}-${target}-${targetHandle ?? "default"}`,
    source,
    target,
    targetHandle,
    data: order ? { order } : undefined,
  };
}

export function createWorkflowTemplate(templateId: WorkflowTemplateId): WorkflowTemplate {
  if (templateId === "boot-app-pack") {
    const nodes: WorkflowNode[] = [
      templateNode("tpl-input-boot", "input", "Input1", { x: 140, y: 170 }, {
        order: "0", output: "Input1", example: "examples/boot.bin",
      }),
      templateNode("tpl-input-app", "input", "Input2", { x: 140, y: 300 }, {
        order: "1", output: "Input2", example: "examples/app.bin",
      }),
      templateNode("tpl-merge", "merge", "Merge", { x: 420, y: 235 }, { output: "BOOT_APP" }),
      templateNode("tpl-output", "output", "Output1", { x: 700, y: 235 }, {
        input: "BOOT_APP", order: "0", output: "Output1", example: "output_boot_app.bin",
      }),
    ];
    return {
      nodes,
      edges: [
        templateEdge("tpl-input-boot", "tpl-merge", "file1", "1"),
        templateEdge("tpl-input-app", "tpl-merge", "file2", "2"),
        templateEdge("tpl-merge", "tpl-output", "input"),
      ],
      executionMode: "single-step",
      selectedId: "tpl-input-boot",
    };
  }

  if (templateId === "cmake-dll-generator") {
    const nodes: WorkflowNode[] = [
      templateNode("tpl-input", "input", "Input1", { x: 140, y: 160 }, {
        order: "0", output: "Input1", example: "examples/firmware.bin",
      }),
      templateNode("tpl-crc", "crc", "CRC32", { x: 420, y: 160 }, { input: "Input1", output: "CRC_IMAGE" }),
      templateNode("tpl-output", "output", "Output1", { x: 700, y: 160 }, {
        input: "CRC_IMAGE", order: "0", output: "Output1", example: "output_crc.bin",
      }),
    ];
    return {
      nodes,
      edges: [
        templateEdge("tpl-input", "tpl-crc", "input"),
        templateEdge("tpl-crc", "tpl-output", "input"),
      ],
      executionMode: "single-step",
      selectedId: "tpl-input",
    };
  }

  if (templateId === "sha256-digest") {
    const nodes: WorkflowNode[] = [
      templateNode("tpl-input", "input", "Input1", { x: 140, y: 160 }, {
        order: "0", output: "Input1", example: "examples/firmware.bin",
      }),
      templateNode("tpl-sha256", "sha256-bin", "SHA256 Digest", { x: 420, y: 160 }, {
        input: "Input1",
        output: "SHA256_BIN",
      }),
      templateNode("tpl-output", "output", "Output1", { x: 700, y: 160 }, {
        input: "SHA256_BIN",
        order: "0",
        output: "Output1",
        example: "output_sha256.bin",
      }),
    ];
    return {
      nodes,
      edges: [
        templateEdge("tpl-input", "tpl-sha256", "input"),
        templateEdge("tpl-sha256", "tpl-output", "input"),
      ],
      executionMode: "one-shot",
      selectedId: "tpl-sha256",
    };
  }

  if (
    templateId === "ecc256-sign" ||
    templateId === "rsa-pkcs1-v15-sign" ||
    templateId === "rsa-pss-sign"
  ) {
    const isEcc = templateId === "ecc256-sign";
    const isPss = templateId === "rsa-pss-sign";
    const signKind = isEcc
      ? "ecdsa-sign-p256"
      : isPss
        ? "rsa-sign-pss"
        : "rsa-sign-pkcs1-v15";
    const signNodeId = isEcc ? "tpl-ecc-sign" : "tpl-rsa-sign";
    const signLabel = isEcc ? "ECC256 Sign" : isPss ? "RSA-PSS" : "RSA PKCS1 v1.5";
    const privateKeyExample = isEcc ? "" : "examples/rsa_private.pem";
    const signatureRegionSize = isEcc ? "64" : "512";
    const outputExample = isEcc
      ? "output_ecc256_signed.bin"
      : isPss
        ? "output_rsa_pss_signed.bin"
        : "output_rsa_pkcs1_v15_signed.bin";
    const nodes: WorkflowNode[] = [
      templateNode("tpl-input", "input", "Input1", { x: 80, y: 110 }, {
        order: "0", output: "Input1", example: "examples/firmware.bin",
      }),
      templateNode("tpl-private-key", "input", "Private Key", { x: 80, y: 255 }, {
        order: "1", output: "PrivateKey", loader: "variable", example: privateKeyExample,
      }),
      templateNode(signNodeId, signKind, signLabel, { x: 340, y: 180 }, {
        input: "Input1",
        range: "0x00000000:0x000003FF",
        key: "PrivateKey",
        output: "SIGNATURE_BIN",
      }),
      templateNode("tpl-embed-signature", "embed-signature", "Embed Signature", { x: 600, y: 180 }, {
        base: "Input1",
        signature: "SIGNATURE_BIN",
        address: "0x00000400",
        size: signatureRegionSize,
        fill: "0xFF",
        output: "SIGNED_IMAGE",
      }),
      templateNode("tpl-output", "output", "Output1", { x: 860, y: 180 }, {
        input: "SIGNED_IMAGE", order: "0", output: "Output1", example: outputExample,
      }),
    ];
    return {
      nodes,
      edges: [
        templateEdge("tpl-input", signNodeId, "input"),
        templateEdge("tpl-private-key", signNodeId, "key"),
        templateEdge("tpl-input", "tpl-embed-signature", "base"),
        templateEdge(signNodeId, "tpl-embed-signature", "signature"),
        templateEdge("tpl-embed-signature", "tpl-output", "input"),
      ],
      executionMode: "one-shot",
      selectedId: signNodeId,
    };
  }

  if (templateId === "aes-cmac") {
    const nodes: WorkflowNode[] = [
      templateNode("tpl-input", "input", "Input1", { x: 140, y: 160 }, {
        order: "0", output: "Input1", example: "examples/firmware.bin",
      }),
      templateNode("tpl-cmac", "aes-cmac", "AES-CMAC", { x: 420, y: 160 }, {
        input: "Input1",
        key: "000102030405060708090A0B0C0D0E0F",
        output: "CMAC_BIN",
      }),
      templateNode("tpl-output", "output", "Output1", { x: 700, y: 160 }, {
        input: "CMAC_BIN",
        order: "0",
        output: "Output1",
        example: "output_aes_cmac.bin",
      }),
    ];
    return {
      nodes,
      edges: [
        templateEdge("tpl-input", "tpl-cmac", "input"),
        templateEdge("tpl-cmac", "tpl-output", "input"),
      ],
      executionMode: "one-shot",
      selectedId: "tpl-cmac",
    };
  }

  if (templateId === "hmac-sha256") {
    const nodes: WorkflowNode[] = [
      templateNode("tpl-input", "input", "Input1", { x: 140, y: 160 }, {
        order: "0", output: "Input1", example: "examples/firmware.bin",
      }),
      templateNode("tpl-hmac", "hmac-sha256", "HMAC-SHA256", { x: 420, y: 160 }, {
        input: "Input1",
        key: "0B0B0B0B0B0B0B0B0B0B0B0B0B0B0B0B0B0B0B0B",
        output: "HMAC_BIN",
      }),
      templateNode("tpl-output", "output", "Output1", { x: 700, y: 160 }, {
        input: "HMAC_BIN",
        order: "0",
        output: "Output1",
        example: "output_hmac_sha256.bin",
      }),
    ];
    return {
      nodes,
      edges: [
        templateEdge("tpl-input", "tpl-hmac", "input"),
        templateEdge("tpl-hmac", "tpl-output", "input"),
      ],
      executionMode: "one-shot",
      selectedId: "tpl-hmac",
    };
  }

  if (templateId === "aes-ctr") {
    const nodes: WorkflowNode[] = [
      templateNode("tpl-input", "input", "Input1", { x: 140, y: 160 }, {
        order: "0", output: "Input1", loader: "binary", example: "examples/aes_input.bin",
      }),
      templateNode("tpl-aes-ctr", "aes-ctr", "AES-CTR", { x: 420, y: 160 }, {
        input: "Input1",
        key: "2B7E151628AED2A6ABF7158809CF4F3C",
        iv: "F0F1F2F3F4F5F6F7F8F9FAFBFCFDFEFF",
        output: "CRYPT_BIN",
      }),
      templateNode("tpl-output", "output", "Output1", { x: 700, y: 160 }, {
        input: "CRYPT_BIN",
        order: "0",
        output: "Output1",
        example: "output_aes_ctr.bin",
      }),
    ];
    return {
      nodes,
      edges: [
        templateEdge("tpl-input", "tpl-aes-ctr", "input"),
        templateEdge("tpl-aes-ctr", "tpl-output", "input"),
      ],
      executionMode: "one-shot",
      selectedId: "tpl-aes-ctr",
    };
  }

  if (templateId === "aes-cbc" || templateId === "aes-ecb") {
    const isCbc = templateId === "aes-cbc";
    const kind = isCbc ? "aes-cbc" : "aes-ecb";
    const params: Record<string, string> = {
      input: "Input1",
      operation: "encrypt",
      key: "2B7E151628AED2A6ABF7158809CF4F3C",
      output: "CRYPT_BIN",
    };
    if (isCbc) {
      params.iv = "000102030405060708090A0B0C0D0E0F";
    }
    const nodes: WorkflowNode[] = [
      templateNode("tpl-input", "input", "Input1", { x: 140, y: 160 }, {
        order: "0", output: "Input1", loader: "binary", example: "examples/aes_input.bin",
      }),
      templateNode("tpl-aes-block", kind, isCbc ? "AES-CBC" : "AES-ECB", { x: 420, y: 160 }, params),
      templateNode("tpl-output", "output", "Output1", { x: 700, y: 160 }, {
        input: "CRYPT_BIN",
        order: "0",
        output: "Output1",
        example: isCbc ? "output_aes_cbc.bin" : "output_aes_ecb.bin",
      }),
    ];
    return {
      nodes,
      edges: [
        templateEdge("tpl-input", "tpl-aes-block", "input"),
        templateEdge("tpl-aes-block", "tpl-output", "input"),
      ],
      executionMode: "one-shot",
      selectedId: "tpl-aes-block",
    };
  }

  if (templateId === "post-build") {
    const nodes: WorkflowNode[] = [
      templateNode("tpl-input", "input", "Input1", { x: 140, y: 160 }, {
        order: "0", output: "Input1", example: "examples/firmware.bin",
      }),
      templateNode("tpl-fill", "fill", "Fill", { x: 420, y: 160 }, {
        input: "Input1", output: "FILLED_IMAGE",
      }),
      templateNode("tpl-crc", "crc", "CRC32", { x: 700, y: 160 }, {
        input: "FILLED_IMAGE", output: "CRC_IMAGE",
      }),
      templateNode("tpl-output", "output", "Output1", { x: 980, y: 160 }, {
        input: "CRC_IMAGE", order: "0", output: "Output1", example: "output_post_build.bin",
      }),
    ];
    return {
      nodes,
      edges: [
        templateEdge("tpl-input", "tpl-fill", "input"),
        templateEdge("tpl-fill", "tpl-crc", "input"),
        templateEdge("tpl-crc", "tpl-output", "input"),
      ],
      executionMode: "single-step",
      selectedId: "tpl-input",
    };
  }

  const unsupportedTemplate: never = templateId;
  throw new Error(`Unsupported workflow template: ${unsupportedTemplate}`);
}
