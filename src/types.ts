export type StepKind =
  | "input"
  | "fill"
  | "crc"
  | "delete"
  | "sha256"
  | "sha256-bin"
  | "aes-cmac"
  | "hmac-sha256"
  | "aes-ctr"
  | "aes-cbc"
  | "aes-ecb"
  | "ecdsa-sign-p256"
  | "rsa-sign-pkcs1-v15"
  | "rsa-sign-pss"
  | "rsa-verify-pkcs1-v15"
  | "rsa-verify-pss"
  | "embed-signature"
  | "insert"
  | "merge"
  | "output";

export type StepData = {
  label: string;
  kind: StepKind;
  params: Record<string, string>;
};

export type ExecutionMode = "single-step" | "one-shot";

export type WorkflowSettings = {
  executionMode: ExecutionMode;
  projectName?: string;
  outputDirectory?: string;
};

export type Workflow = {
  version: number;
  settings?: WorkflowSettings;
  nodes: Array<{
    id: string;
    kind: StepKind;
    label: string;
    params: Record<string, string>;
    position?: { x: number; y: number };
  }>;
  edges: Array<{
    source: string;
    target: string;
    sourceHandle?: string | null;
    targetHandle?: string | null;
    order?: string | null;
  }>;
};

export type WorkflowNode = {
  id: string;
  type?: string;
  position: {
    x: number;
    y: number;
  };
  data: StepData;
  selected?: boolean;
};

export type WorkflowEdge = {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  data?: { slotKey?: string | null; order?: string | null };
};

export type CommandPreview = {
  node_id: string;
  label: string;
  command: string[];
  output?: string;
};

export type RunResult = {
  commands: CommandPreview[];
  log: string;
  final_output?: string;
};

export type GeneratedProjectResult = {
  project_root: string;
  generated_files: string[];
  log: string;
};

export type RuntimeFileBinding = {
  nodeId: string;
  label: string;
  order: number;
  example: string;
};

export type RuntimeOutputRequest = {
  node_id: string;
  label: string;
  path: string;
};

export type RuntimeOutputResult = RuntimeOutputRequest & {
  exists: boolean;
  size_bytes: number | null;
};

export type WorkflowExecutionResult = {
  executable: string;
  arguments: string[];
  command: string;
  exit_code: number | null;
  success: boolean;
  stdout: string;
  stderr: string;
  outputs: RuntimeOutputResult[];
};

export type StepDefinition = {
  kind: StepKind;
  label: string;
  description: string;
  defaults: Record<string, string>;
  fields: Array<{
    key: string;
    label: string;
    placeholder?: string;
    options?: Array<{
      value: string;
      label: string;
    }>;
  }>;
};
