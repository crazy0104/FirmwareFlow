import type { ExecutionMode, Workflow, WorkflowEdge, WorkflowNode } from "./types";
import { STEP_BY_KIND } from "./steps";
import { deriveWorkflowNodeParams, layoutWorkflowNodes } from "./workflowGraph";
import { syncCliOutputVariables } from "./workflowIo";

export function directoryFromFilePath(filePath: string): string {
  const trimmed = filePath.trim();
  const index = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
  if (index <= 0) {
    return "";
  }
  return trimmed.slice(0, index);
}

export function projectNameFromWorkflowPath(filePath: string): string {
  const trimmed = filePath.trim();
  const baseIndex = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
  const fileName = baseIndex >= 0 ? trimmed.slice(baseIndex + 1) : trimmed;
  const stem = fileName.replace(/\.ffc$/i, "");
  if (stem.toLowerCase() === "workflow") {
    const parentDir = directoryFromFilePath(trimmed);
    if (parentDir) {
      const dirIndex = Math.max(parentDir.lastIndexOf("/"), parentDir.lastIndexOf("\\"));
      const dirName = dirIndex >= 0 ? parentDir.slice(dirIndex + 1) : parentDir;
      if (dirName.length > 0) {
        return dirName;
      }
    }
  }
  if (stem.length > 0) {
    return stem;
  }
  return "firmwareflow-project";
}

export function toWorkflow(
  nodes: WorkflowNode[],
  edges: WorkflowEdge[],
  executionMode: ExecutionMode,
  settings: { projectName?: string; outputDirectory?: string } = {},
): Workflow {
  const projectName = settings.projectName?.trim();
  const outputDirectory = settings.outputDirectory?.trim();
  return {
    version: 1,
    settings: {
      executionMode,
      ...(projectName ? { projectName } : {}),
      ...(outputDirectory ? { outputDirectory } : {}),
    },
    nodes: nodes.map((node) => ({
      id: node.id,
      kind: node.data.kind,
      label: node.data.label,
      params: deriveWorkflowNodeParams(node, edges),
      position: { ...node.position },
    })),
    edges: edges.map((edge) => ({
      source: edge.source,
      target: edge.target,
      ...(edge.sourceHandle ? { sourceHandle: edge.sourceHandle } : {}),
      ...(edge.targetHandle ? { targetHandle: edge.targetHandle } : {}),
      ...(edge.data?.order ? { order: edge.data.order } : {}),
    })),
  };
}

function isAbsolutePath(value: string): boolean {
  const trimmed = value.trim();
  return (
    /^[a-zA-Z]:[\\/]/.test(trimmed) ||
    /^\\\\/.test(trimmed) ||
    /^\//.test(trimmed) ||
    /^file:\/\//i.test(trimmed)
  );
}

export function sanitizeWorkflowForSharing(workflow: Workflow): Workflow {
  const symbolicOutputs = new Set(
    workflow.nodes
      .map((node) => node.params.output?.trim())
      .filter((value): value is string => Boolean(value)),
  );

  return {
    ...workflow,
    settings: workflow.settings
      ? {
          executionMode: workflow.settings.executionMode,
          ...(workflow.settings.projectName
            ? { projectName: workflow.settings.projectName }
            : {}),
        }
      : undefined,
    nodes: workflow.nodes.map((node) => ({
      ...node,
      params: Object.fromEntries(
        Object.entries(node.params).map(([key, value]) => {
          if (isAbsolutePath(value)) {
            return [key, ""];
          }
          if (key === "key" && value.trim() && !symbolicOutputs.has(value.trim())) {
            return [key, ""];
          }
          return [key, value];
        }),
      ),
      position: node.position ? { ...node.position } : undefined,
    })),
    edges: workflow.edges.map((edge) => ({ ...edge })),
  };
}

export function fromWorkflow(workflow: Workflow): {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  executionMode: ExecutionMode;
} {
  const migrateParams = (node: Workflow["nodes"][number]) => {
    const defaults = STEP_BY_KIND[node.kind]?.defaults ?? {};
    return { ...defaults, ...node.params };
  };

  const mappedNodes: WorkflowNode[] = workflow.nodes.map((node) => ({
    id: node.id,
    type: "step" as const,
    position: node.position ?? { x: 160, y: 140 },
    data: {
      label: node.label,
      kind: node.kind,
      params: migrateParams(node),
    },
  }));

  const inferMergeEdgeOrder = (edge: Workflow["edges"][number]) => {
    if (edge.order === "1" || edge.order === "2") {
      return edge.order;
    }
    const target = mappedNodes.find((node) => node.id === edge.target);
    if (target?.data.kind !== "merge") {
      return undefined;
    }
    const mergeOrder = target.data.params.order ?? "file1,file2";
    const incomingEdges = workflow.edges.filter((candidate) => candidate.target === edge.target);
    const inputKey =
      edge.targetHandle ??
      (incomingEdges.findIndex((candidate) => candidate === edge) === 1 ? "file2" : "file1");
    if (mergeOrder === "file2,file1" || mergeOrder === "file2-first" || mergeOrder === "2,1") {
      return inputKey === "file2" ? "1" : "2";
    }
    return inputKey === "file2" ? "2" : "1";
  };

  const edges = workflow.edges.map((edge, index) => {
    const order = inferMergeEdgeOrder(edge);
    return {
      id: `edge-${index}-${edge.source}-${edge.target}`,
      source: edge.source,
      target: edge.target,
      sourceHandle: edge.sourceHandle ?? undefined,
      targetHandle: edge.targetHandle ?? undefined,
      data: order ? { order } : undefined,
    };
  });

  const hasSavedLayout = workflow.nodes.some((node) => node.position !== undefined);
  const syncedNodes = syncCliOutputVariables(mappedNodes);

  return {
    nodes: hasSavedLayout ? syncedNodes : layoutWorkflowNodes(syncedNodes, edges),
    edges,
    executionMode: workflow.settings?.executionMode ?? "single-step",
  };
}
