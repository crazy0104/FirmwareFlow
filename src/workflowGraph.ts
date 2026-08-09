import type { ExecutionMode, StepDefinition, StepKind, WorkflowEdge, WorkflowNode } from "./types";
import {
  isIoStepKind,
  collectCliOrderConflictMessages,
  isCliTargetOutput,
} from "./workflowIo";

export const CANVAS_NODE_WIDTH = 220;
export const CANVAS_NODE_HEIGHT = 84;
export const CONNECTION_COLOR = "#2364aa";

function parseUnsigned32(value: string): number | null {
  const text = value.trim();
  if (!/^(?:0x[0-9a-f]+|[0-9a-f]+)$/i.test(text)) {
    return null;
  }
  const radix = /^0x/i.test(text) || /[a-f]/i.test(text) ? 16 : 10;
  const parsed = Number.parseInt(text.replace(/^0x/i, ""), radix);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 0xffffffff ? parsed : null;
}

export const INPUT_FIELDS_BY_KIND: Partial<Record<StepKind, string[]>> = {
  input: [],
  fill: ["input"],
  crc: ["input"],
  delete: ["input"],
  sha256: ["input"],
  "sha256-bin": ["input"],
  "aes-cmac": ["input", "key"],
  "hmac-sha256": ["input", "key"],
  "aes-ctr": ["input"],
  "aes-cbc": ["input"],
  "aes-ecb": ["input"],
  "ecdsa-sign-p256": ["input", "key"],
  "rsa-sign-pkcs1-v15": ["input", "key"],
  "rsa-sign-pss": ["input", "key"],
  "rsa-verify-pkcs1-v15": ["input", "key", "signature"],
  "rsa-verify-pss": ["input", "key", "signature"],
  "embed-signature": ["base", "signature"],
  insert: ["base", "insert"],
  merge: ["file1", "file2"],
  output: ["input"],
};

export type WorkflowSnapshot = {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  executionMode: ExecutionMode;
  selectedId: string;
};

export function cloneNode(node: WorkflowNode): WorkflowNode {
  return {
    ...node,
    position: { ...node.position },
    data: { ...node.data, params: { ...node.data.params } },
  };
}

export function cloneEdge(edge: WorkflowEdge): WorkflowEdge {
  return {
    ...edge,
    data: edge.data ? { ...edge.data } : undefined,
  };
}

function getEdgeSemanticLabel(edge: WorkflowEdge, nodes: WorkflowNode[]): string | undefined {
  const target = nodes.find((node) => node.id === edge.target);
  if (target?.data.kind === "merge") {
    return getMergeEdgeOrder(edge) === "2" ? "file2" : "file1";
  }
  return undefined;
}

/** React Flow only renders edges when handle ids match; slot keys stay in edge metadata. */
export function toReactFlowEdges(edges: WorkflowEdge[], nodes: WorkflowNode[]): WorkflowEdge[] {
  return edges.map((edge) => ({
    ...edge,
    data: { ...(edge.data ?? {}), slotKey: edge.targetHandle ?? null },
    sourceHandle: null,
    targetHandle: null,
    label: getEdgeSemanticLabel(edge, nodes),
    labelShowBg: true,
    labelBgPadding: [6, 3] as [number, number],
    labelBgBorderRadius: 6,
    labelStyle: {
      fill: "#36566f",
      fontSize: 11,
      fontWeight: 700,
    },
    labelBgStyle: {
      fill: "#ffffff",
      stroke: "#cfddea",
      strokeWidth: 1,
    },
  }));
}

export function getEdgeSlotKey(edge: WorkflowEdge): string | null {
  const slotKey = edge.data?.slotKey;
  if (typeof slotKey === "string" && slotKey.length > 0) {
    return slotKey;
  }
  return edge.targetHandle ?? null;
}

export function getMergeEdgeOrder(edge: WorkflowEdge): "1" | "2" {
  return edge.data?.order === "2" ? "2" : "1";
}

export function isMergeIncomingEdge(
  edge: WorkflowEdge | undefined,
  nodes: WorkflowNode[],
): edge is WorkflowEdge {
  if (!edge) {
    return false;
  }
  return nodes.some((node) => node.id === edge.target && node.data.kind === "merge");
}

export function getNextMergeEdgeOrder(
  targetId: string,
  edges: WorkflowEdge[],
): "1" | "2" {
  return edges.some((edge) => edge.target === targetId && getMergeEdgeOrder(edge) === "1")
    ? "2"
    : "1";
}

function deriveMergeOrderParam(node: WorkflowNode, edges: WorkflowEdge[]): string {
  const incomingEdges = getIncomingEdges(node.id, edges);
  const inputKeys = getInputFieldKeys(node.data.kind);
  const firstEdge = incomingEdges.find((edge) => getMergeEdgeOrder(edge) === "1");
  const firstInput = firstEdge ? resolveInputKeyForEdge(firstEdge, inputKeys, incomingEdges) : null;
  return firstInput === "file2" ? "file2,file1" : "file1,file2";
}

export function deriveWorkflowNodeParams(
  node: WorkflowNode,
  edges: WorkflowEdge[],
): Record<string, string> {
  if (node.data.kind !== "merge") {
    return node.data.params;
  }
  return {
    ...node.data.params,
    order: deriveMergeOrderParam(node, edges),
  };
}

export function captureSnapshot(
  nodes: WorkflowNode[],
  edges: WorkflowEdge[],
  executionMode: ExecutionMode,
  selectedId: string,
): WorkflowSnapshot {
  return {
    nodes: nodes.map(cloneNode),
    edges: edges.map(cloneEdge),
    executionMode,
    selectedId,
  };
}

export function getInputFieldKeys(kind: StepKind): string[] {
  return INPUT_FIELDS_BY_KIND[kind] ?? [];
}

export function resolveInputKeyForEdge(
  edge: WorkflowEdge,
  inputKeys: string[],
  incomingEdges: WorkflowEdge[],
): string | undefined {
  const slotKey = getEdgeSlotKey(edge);
  if (slotKey && inputKeys.includes(slotKey)) {
    return slotKey;
  }
  const index = incomingEdges.indexOf(edge);
  return inputKeys[index];
}

export function getIncomingEdges(nodeId: string, edges: WorkflowEdge[]): WorkflowEdge[] {
  return edges.filter((edge) => edge.target === nodeId);
}

export function findFirstFreeInputSlot(node: WorkflowNode, edges: WorkflowEdge[]): string | null {
  const inputKeys = getInputFieldKeys(node.data.kind);
  if (inputKeys.length === 0) {
    return null;
  }
  const incomingEdges = getIncomingEdges(node.id, edges);
  for (const key of inputKeys) {
    const hasEdge = incomingEdges.some(
      (edge) => resolveInputKeyForEdge(edge, inputKeys, incomingEdges) === key,
    );
    if (!hasEdge) {
      return key;
    }
  }
  return null;
}

function isConnectableInputKey(kind: StepKind, key: string): boolean {
  return getInputFieldKeys(kind).includes(key);
}

export function isInputSlotFilled(
  node: WorkflowNode,
  key: string,
  edges: WorkflowEdge[],
): boolean {
  if (!isConnectableInputKey(node.data.kind, key)) {
    return false;
  }
  const inputKeys = getInputFieldKeys(node.data.kind);
  const incomingEdges = getIncomingEdges(node.id, edges);
  const hasEdge = incomingEdges.some(
    (edge) => resolveInputKeyForEdge(edge, inputKeys, incomingEdges) === key,
  );
  if (hasEdge) {
    return true;
  }
  return (node.data.params[key] ?? "").trim().length > 0;
}

export function shouldShowTargetHandleDot(
  node: WorkflowNode,
  _nodes: WorkflowNode[],
  edges: WorkflowEdge[],
): boolean {
  const inputKeys = getInputFieldKeys(node.data.kind);
  if (inputKeys.length === 0) {
    return false;
  }
  return inputKeys.some((key) => !isInputSlotFilled(node, key, edges));
}

function layoutKindRank(kind: StepKind): number {
  if (kind === "input") return 0;
  if (kind === "output") return 900;
  return 500;
}

export function layoutWorkflowNodes(nodes: WorkflowNode[], edges: WorkflowEdge[]): WorkflowNode[] {
  if (nodes.length === 0) {
    return nodes;
  }

  const layer = new Map<string, number>();
  nodes.forEach((node) => {
    if (node.data.kind === "input") {
      layer.set(node.id, 0);
      return;
    }
    if (!edges.some((edge) => edge.target === node.id)) {
      layer.set(node.id, 1);
    }
  });

  for (let pass = 0; pass < nodes.length; pass += 1) {
    edges.forEach((edge) => {
      const sourceLayer = layer.get(edge.source) ?? 0;
      layer.set(edge.target, Math.max(layer.get(edge.target) ?? 0, sourceLayer + 1));
    });
  }

  const maxLayer = Math.max(...layer.values(), 0);
  nodes.forEach((node) => {
    if (node.data.kind === "output") {
      layer.set(node.id, Math.max(layer.get(node.id) ?? 0, maxLayer));
    }
  });

  const nodesByLayer = new Map<number, WorkflowNode[]>();
  nodes.forEach((node) => {
    const nodeLayer = layer.get(node.id) ?? 0;
    const bucket = nodesByLayer.get(nodeLayer) ?? [];
    bucket.push(node);
    nodesByLayer.set(nodeLayer, bucket);
  });

  const centerX = 560;
  const xGap = CANVAS_NODE_WIDTH + 40;
  const yGap = CANVAS_NODE_HEIGHT + 26;

  return nodes.map((node) => {
    const nodeLayer = layer.get(node.id) ?? 0;
    const peers = nodesByLayer.get(nodeLayer) ?? [node];
    const sortedPeers = [...peers].sort((left, right) => {
      const rankDelta = layoutKindRank(left.data.kind) - layoutKindRank(right.data.kind);
      if (rankDelta !== 0) {
        return rankDelta;
      }
      return left.data.label.localeCompare(right.data.label);
    });
    const indexInLayer = sortedPeers.findIndex((peer) => peer.id === node.id);
    const xOffset = (indexInLayer - (sortedPeers.length - 1) / 2) * xGap;
    return {
      ...node,
      position: {
        x: centerX + xOffset,
        y: 20 + nodeLayer * yGap,
      },
    };
  });
}

export function serializeWorkflowContent(
  snapshot: Pick<WorkflowSnapshot, "nodes" | "edges" | "executionMode">,
): string {
  return JSON.stringify({
    executionMode: snapshot.executionMode,
    nodes: snapshot.nodes.map((node) => ({
      id: node.id,
      position: node.position,
      kind: node.data.kind,
      label: node.data.label,
      params: deriveWorkflowNodeParams(node, snapshot.edges),
    })),
    edges: snapshot.edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      sourceHandle: edge.sourceHandle ?? null,
      targetHandle: edge.targetHandle ?? edge.data?.slotKey ?? null,
      order: edge.data?.order ?? null,
    })),
  });
}

export function makeNode(step: StepDefinition, index: number): WorkflowNode {
  return {
    id: `step-${Date.now()}-${index}`,
    type: "step",
    position: { x: 240 + index * 28, y: 140 + index * 22 },
    data: {
      label: step.label,
      kind: step.kind,
      params: { ...step.defaults },
    },
  };
}

export function getFieldLabel(
  executionMode: ExecutionMode,
  stepKind: StepDefinition["kind"],
  field: StepDefinition["fields"][number],
) {
  if (field.key === "output" && stepKind !== "output" && executionMode === "one-shot") {
    return "File Name";
  }
  return field.label;
}

export function getFieldPlaceholder(
  executionMode: ExecutionMode,
  stepKind: StepDefinition["kind"],
  field: StepDefinition["fields"][number],
) {
  if (field.key === "output" && stepKind !== "output" && executionMode === "one-shot") {
    return "used for later steps; export with an Output step";
  }
  return field.placeholder;
}

export function buildConnectionAssignments(nodes: WorkflowNode[], edges: WorkflowEdge[]) {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  return new Map(
    nodes.map((node) => {
      const assignments = new Map<string, string>();
      const inputKeys = getInputFieldKeys(node.data.kind);
      const incomingEdges = edges.filter((edge) => edge.target === node.id);
      incomingEdges.forEach((edge) => {
        const inputKey = resolveInputKeyForEdge(edge, inputKeys, incomingEdges);
        if (!inputKey) return;
        const sourceNode = nodeById.get(edge.source);
        if (sourceNode?.data.kind === "input") {
          assignments.set(inputKey, (sourceNode.data.params.output ?? "").trim());
          return;
        }
        assignments.set(inputKey, sourceNode?.data.params.output ?? "");
      });
      return [node.id, assignments] as const;
    }),
  );
}

export function canConnectNodes(
  connection: {
    source?: string | null;
    target?: string | null;
    sourceHandle?: string | null;
    targetHandle?: string | null;
  },
  nodes: WorkflowNode[],
  edges: WorkflowEdge[],
) {
  if (!connection.source || !connection.target) return false;
  if (connection.source === connection.target) return false;
  if (
    edges.some(
      (edge) =>
        edge.source === connection.source &&
        edge.target === connection.target &&
        (!connection.targetHandle || edge.targetHandle === connection.targetHandle),
    )
  ) {
    return false;
  }

  const sourceNode = nodes.find((node) => node.id === connection.source);
  const targetNode = nodes.find((node) => node.id === connection.target);
  if (!sourceNode || !targetNode) return false;

  if (sourceNode.data.kind === "output") return false;
  if (targetNode.data.kind === "input") return false;

  const inputKeys = getInputFieldKeys(targetNode.data.kind);
  if (inputKeys.length === 0) return false;
  return findFirstFreeInputSlot(targetNode, edges) !== null;
}

function collectEdgeDirectionMessages(nodes: WorkflowNode[], edges: WorkflowEdge[]): string[] {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const messages: string[] = [];

  edges.forEach((edge) => {
    const sourceNode = nodeById.get(edge.source);
    const targetNode = nodeById.get(edge.target);
    if (!sourceNode || !targetNode) {
      return;
    }
    if (sourceNode.data.kind === "output") {
      messages.push(`${sourceNode.data.label}: Output steps cannot connect to downstream steps`);
    }
    if (targetNode.data.kind === "input") {
      messages.push(`${targetNode.data.label}: Input steps cannot receive incoming connections`);
    }
  });

  return messages;
}

export function hasMissingField(
  node: WorkflowNode | undefined,
  fieldKey: string,
  edges: WorkflowEdge[],
): boolean {
  if (!node) return false;
  const inputKeys = getInputFieldKeys(node.data.kind);
  if (inputKeys.includes(fieldKey)) {
    const usesConnection = edges.some(
      (edge) =>
        edge.target === node.id &&
        (edge.targetHandle === fieldKey ||
          edge.data?.slotKey === fieldKey ||
          (!getEdgeSlotKey(edge) &&
            resolveInputKeyForEdge(
              edge,
              inputKeys,
              edges.filter((item) => item.target === node.id),
            ) === fieldKey)),
    );
    const value = (node.data.params[fieldKey] ?? "").trim();
    return !usesConnection && value.length === 0;
  }
  if (fieldKey === "output") {
    if (isIoStepKind(node.data.kind)) return false;
    const outgoingCount = edges.filter((edge) => edge.source === node.id).length;
    return outgoingCount === 0 && (node.data.params.output ?? "").trim().length === 0;
  }
  if (
    node.data.kind === "embed-signature" &&
    ["address", "size", "fill"].includes(fieldKey)
  ) {
    return (node.data.params[fieldKey] ?? "").trim().length === 0;
  }
  return false;
}

export function collectValidationMessages(nodes: WorkflowNode[], edges: WorkflowEdge[]): string[] {
  const messages: string[] = [];

  if (!nodes.some((node) => node.data.kind === "input")) {
    messages.push("Workflow: at least one Input step is required");
  }

  if (!nodes.some((node) => node.data.kind === "output")) {
    messages.push("Workflow: at least one Output step is required");
  }

  const stepMessages = nodes.flatMap((node) => {
    const inputKeys = getInputFieldKeys(node.data.kind);
    const outgoingCount = edges.filter((edge) => edge.source === node.id).length;
    const incomingEdges = edges.filter((edge) => edge.target === node.id);
    const stepMessages: string[] = [];

    if (node.data.kind === "input") {
      if ((node.data.params.output ?? "").trim().length === 0) {
        stepMessages.push(`${node.data.label}: missing file name`);
      }
      if ((node.data.params.order ?? "").trim().length === 0) {
        stepMessages.push(`${node.data.label}: missing CLI order`);
      }
      return stepMessages;
    }

    if (isCliTargetOutput(node)) {
      if ((node.data.params.order ?? "").trim().length === 0) {
        stepMessages.push(`${node.data.label}: missing CLI order`);
      }
    }

    if (isIoStepKind(node.data.kind)) {
      return stepMessages;
    }

    const isVerificationStep =
      node.data.kind === "rsa-verify-pkcs1-v15" || node.data.kind === "rsa-verify-pss";
    inputKeys.forEach((key) => {
      if (isVerificationStep && key === "signature") {
        return; // blank signature falls back to the previous step's output
      }
      const usesConnection = edges.some(
        (edge) =>
          edge.target === node.id &&
          (getEdgeSlotKey(edge) === key ||
            resolveInputKeyForEdge(edge, inputKeys, incomingEdges) === key),
      );
      const value = (node.data.params[key] ?? "").trim();
      if (!usesConnection && value.length === 0) {
        stepMessages.push(`${node.data.label}: missing ${key}`);
      }
    });
    if (node.data.kind === "embed-signature") {
      const addressText = (node.data.params.address ?? "").trim();
      const sizeText = (node.data.params.size ?? "").trim();
      const fillText = (node.data.params.fill ?? "").trim();
      const address = parseUnsigned32(addressText);
      const size = parseUnsigned32(sizeText);
      const fill = parseUnsigned32(fillText);

      if (addressText.length === 0) {
        stepMessages.push(`${node.data.label}: missing address`);
      } else if (address === null) {
        stepMessages.push(`${node.data.label}: invalid address`);
      }
      if (sizeText.length === 0) {
        stepMessages.push(`${node.data.label}: missing size`);
      } else if (size === null || size < 1 || size > 512) {
        stepMessages.push(`${node.data.label}: size must be between 1 and 512 bytes`);
      }
      if (fillText.length === 0) {
        stepMessages.push(`${node.data.label}: missing fill byte`);
      } else if (fill === null || fill > 0xff) {
        stepMessages.push(`${node.data.label}: fill byte must be between 0x00 and 0xFF`);
      }
      if (address !== null && size !== null && size > 0 && address + size > 0x100000000) {
        stepMessages.push(`${node.data.label}: signature region exceeds 32-bit address space`);
      }
    }
    if (
      !isVerificationStep &&
      outgoingCount === 0 &&
      (node.data.params.output ?? "").trim().length === 0
    ) {
      stepMessages.push(`${node.data.label}: missing output`);
    }
    return stepMessages;
  });

  messages.push(...stepMessages);
  messages.push(...collectEdgeDirectionMessages(nodes, edges));

  messages.push(...collectCliOrderConflictMessages(nodes, "input"));
  messages.push(...collectCliOrderConflictMessages(nodes, "output"));

  return messages;
}
