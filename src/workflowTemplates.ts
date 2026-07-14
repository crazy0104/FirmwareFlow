import { STEP_BY_KIND } from "./steps";
import type { ExecutionMode, StepKind, WorkflowEdge, WorkflowNode } from "./types";

export type WorkflowTemplateId =
  | "boot-app-pack"
  | "cmake-dll-generator"
  | "post-build"
  | "sha256-digest"
  | "rsa-pkcs1-v15-sign"
  | "rsa-pss-sign"
  | "aes-cmac"
  | "hmac-sha256"
  | "aes-ctr"
  | "aes-cbc"
  | "aes-ecb";

type WorkflowTemplate = {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  executionMode: ExecutionMode;
  selectedId: string;
};

export function isWorkflowTemplateId(templateId: string): templateId is WorkflowTemplateId {
  return [
    "boot-app-pack",
    "cmake-dll-generator",
    "post-build",
    "sha256-digest",
    "rsa-pkcs1-v15-sign",
    "rsa-pss-sign",
    "aes-cmac",
    "hmac-sha256",
    "aes-ctr",
    "aes-cbc",
    "aes-ecb",
  ].includes(templateId);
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

  if (templateId === "rsa-pkcs1-v15-sign" || templateId === "rsa-pss-sign") {
    const isPss = templateId === "rsa-pss-sign";
    const nodes: WorkflowNode[] = [
      templateNode("tpl-input", "input", "Input1", { x: 120, y: 125 }, {
        order: "0", output: "Input1", example: "examples/firmware.bin",
      }),
      templateNode("tpl-private-key", "input", "Private Key", { x: 120, y: 270 }, {
        order: "1", output: "PrivateKey", loader: "variable", example: "examples/rsa_private.pem",
      }),
      templateNode("tpl-rsa-sign", isPss ? "rsa-sign-pss" : "rsa-sign-pkcs1-v15", isPss ? "RSA-PSS" : "RSA PKCS1 v1.5", { x: 430, y: 195 }, {
        input: "Input1",
        key: "PrivateKey",
        output: "SIGNATURE_BIN",
      }),
      templateNode("tpl-output", "output", "Output1", { x: 750, y: 195 }, {
        input: "SIGNATURE_BIN", order: "0", output: "Output1", example: isPss ? "output_rsa_pss.bin" : "output_rsa_pkcs1_v15.bin",
      }),
    ];
    return {
      nodes,
      edges: [
        templateEdge("tpl-input", "tpl-rsa-sign", "input"),
        templateEdge("tpl-private-key", "tpl-rsa-sign", "key"),
        templateEdge("tpl-rsa-sign", "tpl-output", "input"),
      ],
      executionMode: "one-shot",
      selectedId: "tpl-rsa-sign",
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

  const nodes: WorkflowNode[] = [
    templateNode("tpl-input", "input", "Input1", { x: 140, y: 160 }, {
      order: "0", output: "Input1", example: "examples/firmware.bin",
    }),
    templateNode("tpl-fill", "fill", "Fill", { x: 420, y: 160 }, { input: "Input1", output: "FILLED_IMAGE" }),
    templateNode("tpl-crc", "crc", "CRC32", { x: 700, y: 160 }, { input: "FILLED_IMAGE", output: "CRC_IMAGE" }),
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
