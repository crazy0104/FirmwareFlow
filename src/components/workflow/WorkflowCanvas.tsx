import {
  Background,
  Controls,
  MarkerType,
  ReactFlow,
  ViewportPortal,
  type Connection,
  type OnSelectionChangeParams,
  type ReactFlowInstance,
} from "@xyflow/react";
import { ChevronDown, ChevronUp, Grip } from "lucide-react";
import { useMemo, useState, type MutableRefObject, type ReactNode, type RefObject } from "react";
import { CONNECTION_COLOR, canConnectNodes, toReactFlowEdges } from "../../workflowGraph";
import type { WorkflowEdge, WorkflowNode } from "../../types";
import { StepDropPreview, type StepDropPreviewState } from "./StepDropPreview";
import { workflowNodeTypes } from "./StepNode";

type WorkflowCanvasProps = {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  onNodesChange: ReturnType<typeof import("@xyflow/react").useNodesState<WorkflowNode>>[2];
  onEdgesChange: ReturnType<typeof import("@xyflow/react").useEdgesState<WorkflowEdge>>[2];
  onConnect: (connection: Connection) => void;
  onNodeClick: (node: WorkflowNode) => void;
  onEdgeClick: (edge: WorkflowEdge) => void;
  onSelectionChange: (params: OnSelectionChangeParams) => void;
  onNodeDragStart: () => void;
  onNodeDragEnd: () => void;
  flowSurfaceRef: RefObject<HTMLDivElement>;
  flowInstanceRef: MutableRefObject<ReactFlowInstance<WorkflowNode, WorkflowEdge> | null>;
  validationMessages: string[];
  generatedFiles: string[];
  generatedProjectRoot: string;
  onOpenOutputFolder: () => void;
  generateLogMessages: string[];
  logPanelHeight: number;
  isResizingLogPanel: boolean;
  onLogResizeStart: () => void;
  isLogPanelCollapsed: boolean;
  onLogPanelCollapsedChange: (collapsed: boolean) => void;
  isStepDragActive: boolean;
  stepDropPreview: StepDropPreviewState | null;
  isCanvasLocked: boolean;
  onCanvasLockChange: (locked: boolean) => void;
  runPanel: ReactNode;
};

export function WorkflowCanvas({
  nodes,
  edges,
  onNodesChange,
  onEdgesChange,
  onConnect,
  onNodeClick,
  onEdgeClick,
  onSelectionChange,
  onNodeDragStart,
  onNodeDragEnd,
  flowSurfaceRef,
  flowInstanceRef,
  validationMessages,
  generatedFiles,
  generatedProjectRoot,
  onOpenOutputFolder,
  generateLogMessages,
  logPanelHeight,
  isResizingLogPanel,
  onLogResizeStart,
  isLogPanelCollapsed,
  onLogPanelCollapsedChange,
  isStepDragActive,
  stepDropPreview,
  isCanvasLocked,
  onCanvasLockChange,
  runPanel,
}: WorkflowCanvasProps) {
  const [activeLogTab, setActiveLogTab] =
    useState<"issues" | "generate" | "outputs" | "run" | "ide">("issues");
  const flowEdges = useMemo(() => toReactFlowEdges(edges, nodes), [edges, nodes]);

  const isValidConnection = (connection: Connection | WorkflowEdge) =>
    !isCanvasLocked && canConnectNodes(connection, nodes, edges);

  const handleNodesChange: WorkflowCanvasProps["onNodesChange"] = (changes) => {
    if (isCanvasLocked) {
      return;
    }
    const filtered = changes.filter((change) => change.type !== "remove");
    if (filtered.length === 0) {
      return;
    }
    onNodesChange(filtered);
    if (filtered.some((change) => change.type === "position" && change.dragging === true)) {
      onNodeDragStart();
    }
    if (filtered.some((change) => change.type === "position" && change.dragging === false)) {
      onNodeDragEnd();
    }
  };

  const handleEdgesChange: WorkflowCanvasProps["onEdgesChange"] = (changes) => {
    if (isCanvasLocked) {
      return;
    }
    const filtered = changes.filter((change) => change.type !== "remove");
    if (filtered.length === 0) {
      return;
    }
    onEdgesChange(filtered);
  };

  return (
    <>
      <div
        ref={flowSurfaceRef}
        className={`flowSurface${isStepDragActive ? " dragActive" : ""}${isCanvasLocked ? " isLocked" : ""}`}
      >
        <ReactFlow
          nodes={nodes}
          edges={flowEdges}
          onNodesChange={handleNodesChange}
          onEdgesChange={handleEdgesChange}
          onConnect={isCanvasLocked ? undefined : onConnect}
          onSelectionChange={isCanvasLocked ? undefined : onSelectionChange}
          onNodeClick={isCanvasLocked ? undefined : (_, node) => onNodeClick(node)}
          onEdgeClick={isCanvasLocked ? undefined : (_, edge) => onEdgeClick(edge)}
          nodeTypes={workflowNodeTypes}
          isValidConnection={isValidConnection}
          nodesDraggable={!isCanvasLocked}
          nodesConnectable={!isCanvasLocked}
          edgesReconnectable={!isCanvasLocked}
          elementsSelectable={!isCanvasLocked}
          panOnDrag
          connectionRadius={36}
          zoomOnScroll
          zoomOnPinch
          zoomOnDoubleClick={!isCanvasLocked}
          onInit={(instance) => {
            flowInstanceRef.current = instance;
          }}
          deleteKeyCode={null}
          defaultEdgeOptions={{
            markerEnd: {
              type: MarkerType.ArrowClosed,
              color: CONNECTION_COLOR,
              width: 20,
              height: 20,
            } as const,
          }}
          fitView
          fitViewOptions={{ padding: 0.12, minZoom: 0.55, maxZoom: 1.6 }}
          minZoom={0.3}
          maxZoom={1.6}
        >
          <Background gap={40} color="rgba(104, 124, 145, 0.35)" />
          <Controls
            onInteractiveChange={(interactive) => onCanvasLockChange(!interactive)}
          />
          {stepDropPreview ? (
            <ViewportPortal>
              <StepDropPreview preview={stepDropPreview} />
            </ViewportPortal>
          ) : null}
        </ReactFlow>
      </div>

      <div className={`logResizeHandle ${isResizingLogPanel ? "active" : ""}`}>
        <button
          className="logCollapseButton"
          onClick={() => onLogPanelCollapsedChange(!isLogPanelCollapsed)}
          title={isLogPanelCollapsed ? "Expand issues panel" : "Collapse issues panel"}
          type="button"
        >
          {isLogPanelCollapsed ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
        <div className="logResizeGrip" onPointerDown={isLogPanelCollapsed ? undefined : onLogResizeStart}>
          <Grip size={14} />
        </div>
      </div>
      {isLogPanelCollapsed ? null : (
        <section className="logPanel singlePanel" style={{ height: `${logPanelHeight}px` }}>
          <div className="logColumn singleColumn">
            <div className="logTabs" role="tablist" aria-label="Workflow diagnostics">
              <button
                className={activeLogTab === "issues" ? "isActive" : ""}
                onClick={() => setActiveLogTab("issues")}
                type="button"
              >
                Issues <span>{validationMessages.length}</span>
              </button>
              <button
                className={activeLogTab === "generate" ? "isActive" : ""}
                onClick={() => setActiveLogTab("generate")}
                type="button"
              >
                Generate Log
              </button>
              <button
                className={activeLogTab === "outputs" ? "isActive" : ""}
                onClick={() => setActiveLogTab("outputs")}
                type="button"
              >
                Output Files <span>{generatedFiles.length}</span>
              </button>
              <button
                className={activeLogTab === "run" ? "isActive" : ""}
                onClick={() => setActiveLogTab("run")}
                type="button"
              >
                Run Workflow
              </button>
              <button
                className={activeLogTab === "ide" ? "isActive" : ""}
                onClick={() => setActiveLogTab("ide")}
                type="button"
              >
                IDE Command
              </button>
            </div>
            <div className="commandList">
              {activeLogTab === "issues" ? (
                validationMessages.length === 0 ? (
                  <span className="mutedText">
                    Workflow checks passed. Inputs, CLI outputs, and required fields are configured.
                  </span>
                ) : (
                  validationMessages.map((message) => (
                    <code key={message} className="warningCode">
                      {message}
                    </code>
                  ))
                )
              ) : null}
              {activeLogTab === "generate" ? (
                generateLogMessages.length > 0 ? (
                  generateLogMessages.map((message, index) => <code key={`${message}-${index}`}>{message}</code>)
                ) : (
                  <span className="mutedText">Generate activity will appear here.</span>
                )
              ) : null}
              {activeLogTab === "outputs" ? (
                generatedFiles.length > 0 ? (
                  <>
                    <div className="outputActionRow">
                      <button
                        type="button"
                        onClick={onOpenOutputFolder}
                        disabled={!generatedProjectRoot}
                      >
                        Open Output Folder
                      </button>
                    </div>
                    {generatedFiles.map((file) => (
                      <code key={file}>{file}</code>
                    ))}
                  </>
                ) : (
                  <span className="mutedText">Generated output files will appear after Generate succeeds.</span>
                )
              ) : null}
              {activeLogTab === "run" ? runPanel : null}
              {activeLogTab === "ide" ? (
                <div className="ideCommandPanel">
                  <span className="mutedText">
                    MDK and IAR post-build command previews will be available after project generation.
                  </span>
                  <div className="outputActionRow">
                    <button type="button" disabled>
                      Copy MDK Command
                    </button>
                    <button type="button" disabled>
                      Copy IAR Command
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
