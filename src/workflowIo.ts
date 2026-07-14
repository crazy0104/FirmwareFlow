import type { StepKind, WorkflowNode } from "./types";

export const IO_STEP_KINDS = new Set<StepKind>(["input"]);

export function isIoStepKind(kind: StepKind): boolean {
  return IO_STEP_KINDS.has(kind);
}

export function isProcessingStepKind(kind: StepKind): boolean {
  return !isIoStepKind(kind);
}

export function cliOutVariableName(order: number): string {
  return `CLI_OUT_${order}`;
}

export function cliInputVariableName(order: number): string {
  return `INPUT_${order}`;
}

export function parseStepOrder(params: Record<string, string>): number {
  const parsed = Number.parseInt((params.order ?? "").trim(), 10);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function isCliOutVariableName(value: string): boolean {
  return /^CLI_OUT_\d+$/.test(value.trim());
}

/** Output steps export as CLI positional arguments unless target is "file". */
export function isCliTargetOutput(node: WorkflowNode): boolean {
  return node.data.kind === "output" && (node.data.params.target ?? "cli") !== "file";
}

export function listCliOutputSteps(nodes: WorkflowNode[]): WorkflowNode[] {
  return nodes
    .filter(isCliTargetOutput)
    .sort((left, right) => parseStepOrder(left.data.params) - parseStepOrder(right.data.params));
}

export function applyCliOutputVariable(
  nodes: WorkflowNode[],
  sourceId: string,
): WorkflowNode[] {
  const sourceNode = nodes.find((node) => node.id === sourceId);
  if (!sourceNode || !isCliTargetOutput(sourceNode)) {
    return nodes;
  }

  const variableName = cliOutVariableName(parseStepOrder(sourceNode.data.params));

  return nodes.map((node) =>
    node.id === sourceId
      ? {
          ...node,
          data: {
            ...node.data,
            params: {
              ...node.data.params,
              output: variableName,
            },
          },
        }
      : node,
  );
}

export function syncCliOutputVariables(nodes: WorkflowNode[]): WorkflowNode[] {
  let current = nodes;
  nodes.forEach((node) => {
    if (isCliTargetOutput(node)) {
      current = applyCliOutputVariable(current, node.id);
    }
  });
  return current;
}

export function countCliInputs(nodes: WorkflowNode[]): number {
  return nodes.filter((node) => node.data.kind === "input").length;
}

export function collectCliOrderConflictMessages(
  nodes: WorkflowNode[],
  kind: "input" | "output",
): string[] {
  const steps =
    kind === "input"
      ? nodes.filter((node) => node.data.kind === "input")
      : listCliOutputSteps(nodes);
  const firstOwnerByOrder = new Map<string, string>();
  const messages: string[] = [];

  steps.forEach((node) => {
    const order = (node.data.params.order ?? "").trim();
    if (order.length === 0) {
      return;
    }
    const existingOwner = firstOwnerByOrder.get(order);
    if (existingOwner) {
      messages.push(
        `${node.data.label}: CLI order ${order} is already used by "${existingOwner}". Choose another value.`,
      );
      return;
    }
    firstOwnerByOrder.set(order, node.data.label);
  });

  return messages;
}

export function getCliOrderConflictMessage(
  node: WorkflowNode | undefined,
  nodes: WorkflowNode[],
): string | null {
  if (!node) {
    return null;
  }
  const order = (node.data.params.order ?? "").trim();
  if (order.length === 0) {
    return null;
  }

  if (node.data.kind === "input") {
    const other = nodes.find(
      (candidate) =>
        candidate.data.kind === "input" &&
        candidate.id !== node.id &&
        (candidate.data.params.order ?? "").trim() === order,
    );
    if (other) {
      return `CLI order ${order} is already used by "${other.data.label}". Choose another value.`;
    }
  }

  if (isCliTargetOutput(node)) {
    const other = listCliOutputSteps(nodes).find(
      (candidate) =>
        candidate.id !== node.id && (candidate.data.params.order ?? "").trim() === order,
    );
    if (other) {
      return `CLI order ${order} is already used by "${other.data.label}". Choose another value.`;
    }
  }

  return null;
}
