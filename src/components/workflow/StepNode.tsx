import { Handle, Position, useNodeConnections, useStore, type NodeProps } from "@xyflow/react";
import { memo, useMemo } from "react";
import {
  CANVAS_NODE_HEIGHT,
  CANVAS_NODE_WIDTH,
  getInputFieldKeys,
  hasMissingField,
  shouldShowTargetHandleDot,
} from "../../workflowGraph";
import { getCliOrderConflictMessage, isIoStepKind } from "../../workflowIo";
import { STEP_BY_KIND } from "../../steps";
import type { StepData, WorkflowEdge, WorkflowNode } from "../../types";

function shouldShowTargetHandle(kind: StepData["kind"]): boolean {
  return getInputFieldKeys(kind).length > 0;
}

function shouldShowSourceHandle(kind: StepData["kind"]): boolean {
  return kind !== "output";
}

type NodeHandleProps = {
  type: "source" | "target";
  position: Position;
  showDot: boolean;
};

function NodeHandle({ type, position, showDot }: NodeHandleProps) {
  const isSource = type === "source";

  return (
    <Handle
      type={type}
      position={position}
      className={[
        "rfHandle",
        isSource ? "rfHandleSource" : "rfHandleTarget",
        showDot ? "rfHandleVisible" : "",
      ].join(" ")}
    />
  );
}

function getNodeSummary(data: StepData): string[] {
  const params = data.params;
  if (data.kind === "input") {
    return [`order ${params.order || "-"}`, params.output ? `file ${params.output}` : "missing file"];
  }
  if (data.kind === "output") {
    if ((params.target ?? "cli") === "file") {
      return ["file target", params.output ? `path ${params.output}` : "path pending"];
    }
    return [`order ${params.order || "-"}`, params.output ? `var ${params.output}` : "output variable pending"];
  }
  if (data.kind === "crc" || data.kind === "sha256") {
    return [`range ${params.range || "-"}`, `address ${params.address || "-"}`];
  }
  if (data.kind === "sha256-bin") {
    return [`range ${params.range || "-"}`, params.output ? `bin ${params.output}` : "output pending"];
  }
  if (data.kind === "aes-cmac" || data.kind === "hmac-sha256") {
    return [params.key ? "key set" : "key missing", params.range ? `range ${params.range}` : "range pending"];
  }
  if (data.kind === "aes-ctr" || data.kind === "aes-cbc") {
    return [params.operation || "crypt", params.iv ? "iv set" : "iv missing"];
  }
  if (data.kind === "aes-ecb") {
    return [params.operation || "encrypt", params.key ? "key set" : "key missing"];
  }
  if (data.kind === "fill") {
    return [`range ${params.range || "-"}`, `value ${params.value || "-"}`];
  }
  if (data.kind === "delete") {
    return [`range ${params.range || "-"}`, params.output ? `out ${params.output}` : "output pending"];
  }
  if (data.kind === "merge") {
    return [params.file1 ? "file1 set" : "file1 pending", params.file2 ? "file2 set" : "file2 pending"];
  }
  if (data.kind === "insert") {
    return [params.base ? "base set" : "base pending", params.insert ? "insert set" : "insert pending"];
  }
  if (
    data.kind === "ecdsa-sign-p256" ||
    data.kind === "rsa-sign-pkcs1-v15" ||
    data.kind === "rsa-sign-pss"
  ) {
    return [params.key ? "key set" : "key missing", params.range ? `range ${params.range}` : "range pending"];
  }
  if (data.kind === "rsa-verify-pkcs1-v15" || data.kind === "rsa-verify-pss") {
    return [
      params.key ? "key set" : "key missing",
      params.signature ? `sig ${params.signature}` : "sig from chain",
    ];
  }
  if (data.kind === "embed-signature") {
    return [
      params.address ? `at ${params.address}` : "address pending",
      params.size ? `${params.size} bytes` : "size pending",
    ];
  }
  return [];
}

function getNodeStatus(node: WorkflowNode, nodes: WorkflowNode[], edges: WorkflowEdge[]) {
  const definition = STEP_BY_KIND[node.data.kind];
  if (!definition) return "warning";
  const conflict = getCliOrderConflictMessage(node, nodes);
  if (conflict) return "error";
  if (definition.fields.some((field) => hasMissingField(node, field.key, edges))) {
    return "warning";
  }
  return "valid";
}

export const StepNode = memo(function StepNode({ id, data, selected }: NodeProps) {
  const stepData = data as StepData;
  const outgoing = useNodeConnections({ id, handleType: "source" });
  const nodes = useStore((state) => state.nodes as WorkflowNode[]);
  const edges = useStore((state) => state.edges as WorkflowEdge[]);
  const node = useMemo<WorkflowNode>(
    () => ({
      id,
      type: "step",
      position: { x: 0, y: 0 },
      data: stepData,
    }),
    [id, stepData],
  );

  const showTargetDot = useMemo(
    () => shouldShowTargetHandleDot(node, nodes, edges),
    [node, nodes, edges],
  );
  const showSourceHandle = shouldShowSourceHandle(stepData.kind);
  const showSourceDot = showSourceHandle && outgoing.length === 0;
  const summary = getNodeSummary(stepData).slice(0, 2);
  const status = getNodeStatus(node, nodes, edges);

  return (
    <div
      className={`canvasNode${isIoStepKind(stepData.kind) ? " canvasNodeIo" : ""}${selected ? " isSelected" : ""} status-${status}`}
      style={{ width: `${CANVAS_NODE_WIDTH}px`, minHeight: `${CANVAS_NODE_HEIGHT}px` }}
    >
      {shouldShowTargetHandle(stepData.kind) ? (
        <NodeHandle type="target" position={Position.Top} showDot={showTargetDot} />
      ) : null}
      <div className="canvasNodeStatus" title={status}>{status}</div>
      <div className="canvasNodeBody">
        <strong>{stepData.label}</strong>
        {summary.length > 0 ? (
          <span className="canvasNodeSummary">
            {summary.map((item) => (
              <small key={item}>{item}</small>
            ))}
          </span>
        ) : null}
      </div>
      {showSourceHandle ? (
        <NodeHandle type="source" position={Position.Bottom} showDot={showSourceDot} />
      ) : null}
    </div>
  );
});

export const workflowNodeTypes = { step: StepNode };
