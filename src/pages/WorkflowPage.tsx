import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { addEdge, useEdgesState, useNodesState, type Connection } from "@xyflow/react";
import {
  FileUp,
  FileCode2,
  FolderX,
  Home,
  LayoutGrid,
  LoaderCircle,
  PackageCheck,
  Redo2,
  RotateCcw,
  Save,
  Sparkles,
  Undo2,
} from "lucide-react";
import {
  startTransition,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { StepInspector } from "../components/workflow/StepInspector";
import { StepRail } from "../components/workflow/StepRail";
import { WorkflowCanvas } from "../components/workflow/WorkflowCanvas";
import { WorkflowRunPanel } from "../components/workflow/WorkflowRunPanel";
import {
  initialSelectedWorkflowNodeId,
  initialWorkflowNodes,
} from "../initialWorkflow";
import { STEP_BY_KIND, STEP_DEFINITIONS } from "../steps";
import type {
  ExecutionMode,
  GeneratedProjectResult,
  RuntimeFileBinding,
  RuntimeOutputRequest,
  StepDefinition,
  Workflow,
  WorkflowEdge,
  WorkflowExecutionResult,
  WorkflowNode,
} from "../types";
import { MoreMenu } from "../components/MoreMenu";
import { useI18n } from "../i18n";
import type { RecentProject, WorkflowLaunchIntent } from "../types/project";
import { createWorkflowTemplate, isWorkflowTemplateId } from "../workflowTemplates";
import {
  directoryFromFilePath,
  fromWorkflow,
  projectNameFromWorkflowPath,
  sanitizeWorkflowForSharing,
  toWorkflow,
} from "../workflow";
import { getStoredToolchainSelection, loadCustomToolchainPaths } from "../toolchain";
import {
  CANVAS_NODE_HEIGHT,
  CANVAS_NODE_WIDTH,
  buildConnectionAssignments,
  canConnectNodes,
  captureSnapshot,
  cloneEdge,
  cloneNode,
  collectValidationMessages,
  findFirstFreeInputSlot,
  getMergeEdgeOrder,
  getNextMergeEdgeOrder,
  isMergeIncomingEdge,
  layoutWorkflowNodes,
  makeNode,
  serializeWorkflowContent,
  type WorkflowSnapshot,
} from "../workflowGraph";
import {
  applyCliOutputVariable,
  getCliOrderConflictMessage,
  isCliOutVariableName,
  isCliTargetOutput,
} from "../workflowIo";

type WorkflowPageProps = {
  isActive: boolean;
  launchIntent: WorkflowLaunchIntent | null;
  onLaunchIntentConsumed: () => void;
  onRecentProjectChange: (project: RecentProject) => void;
  onBackHome: () => void;
  onCloseProject: () => void;
};

type GenerateOutputMode = "source" | "executable";

type GenerateProgressEvent = {
  buildId: string;
  progress: number;
  phase: string;
  detail: string;
};

type ConfirmationDialogState = {
  title: string;
  message: string;
  confirmLabel: string;
  tone: "primary" | "danger";
};

export function WorkflowPage({
  isActive,
  launchIntent,
  onLaunchIntentConsumed,
  onRecentProjectChange,
  onBackHome,
  onCloseProject,
}: WorkflowPageProps) {
  const { t } = useI18n();
  const [nodes, setNodes, onNodesChange] = useNodesState<WorkflowNode>(initialWorkflowNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<WorkflowEdge>([]);
  const [selectedId, setSelectedId] = useState(initialSelectedWorkflowNodeId);
  const [selectedEdgeId, setSelectedEdgeId] = useState("");
  const [workflowPath, setWorkflowPath] = useState("workflow.ffc");
  const [projectName, setProjectName] = useState("firmwareflow-project");
  const [executionMode, setExecutionMode] = useState<ExecutionMode>("single-step");
  const [outputDirectory, setOutputDirectory] = useState("");
  const [generatedFiles, setGeneratedFiles] = useState<string[]>([]);
  const [generatedProjectRoot, setGeneratedProjectRoot] = useState("");
  const [runtimePaths, setRuntimePaths] = useState<Record<string, string>>({});
  const [generatedExecutablePath, setGeneratedExecutablePath] = useState("");
  const [lastBuiltFingerprint, setLastBuiltFingerprint] = useState("");
  const [executionResult, setExecutionResult] = useState<WorkflowExecutionResult | null>(null);
  const [status, setStatus] = useState("Workflow studio ready.");
  const [statusTone, setStatusTone] = useState<"neutral" | "success" | "error">("neutral");
  const [statusHistory, setStatusHistory] = useState<string[]>(["Workflow studio ready."]);
  const [stepFilter, setStepFilter] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateProgress, setGenerateProgress] = useState(0);
  const [generatePhase, setGeneratePhase] = useState("Waiting to start");
  const [generateDetail, setGenerateDetail] = useState("Preparing the build request.");
  const [isGenerateModeOpen, setIsGenerateModeOpen] = useState(false);
  const [selectedGenerateMode, setSelectedGenerateMode] = useState<GenerateOutputMode>("executable");
  const [activeGenerateMode, setActiveGenerateMode] = useState<GenerateOutputMode>("executable");
  const [dragState, setDragState] = useState<{
    kind: string;
    label: string;
    dropPreview: { x: number; y: number } | null;
  } | null>(null);
  const [inspectedStepKind, setInspectedStepKind] = useState<string | null>(null);
  const [copiedStep, setCopiedStep] = useState<WorkflowNode["data"] | null>(null);
  const [logPanelHeight, setLogPanelHeight] = useState(220);
  const [isResizingLogPanel, setIsResizingLogPanel] = useState(false);
  const [isLogPanelCollapsed, setIsLogPanelCollapsed] = useState(false);
  const [isWorkflowDirty, setIsWorkflowDirty] = useState(false);
  const isWorkflowDirtyRef = useRef(false);
  const [hasWorkflowFile, setHasWorkflowFile] = useState(false);
  const [isCanvasLocked, setIsCanvasLocked] = useState(false);
  const [historyAvailability, setHistoryAvailability] = useState({ canUndo: false, canRedo: false });
  const [fitViewRequest, setFitViewRequest] = useState(0);
  const [confirmationDialog, setConfirmationDialog] = useState<ConfirmationDialogState | null>(null);
  const deferredStepFilter = useDeferredValue(stepFilter);

  const flowSurfaceRef = useRef<HTMLDivElement>(null!);
  const flowInstanceRef = useRef<import("@xyflow/react").ReactFlowInstance<
    WorkflowNode,
    WorkflowEdge
  > | null>(null);
  const isNodeDragInProgressRef = useRef(false);
  const selectionRef = useRef({ nodeIds: [] as string[], edgeIds: [] as string[] });
  const undoStackRef = useRef<WorkflowSnapshot[]>([]);
  const redoStackRef = useRef<WorkflowSnapshot[]>([]);
  const isApplyingHistoryRef = useRef(false);
  const lastSnapshotRef = useRef<WorkflowSnapshot | null>(null);
  const confirmationResolverRef = useRef<((confirmed: boolean) => void) | null>(null);

  const requestConfirmation = (dialog: ConfirmationDialogState): Promise<boolean> =>
    new Promise((resolve) => {
      confirmationResolverRef.current = resolve;
      setConfirmationDialog(dialog);
    });

  const resolveConfirmation = (confirmed: boolean) => {
    const resolve = confirmationResolverRef.current;
    confirmationResolverRef.current = null;
    setConfirmationDialog(null);
    resolve?.(confirmed);
  };

  useEffect(
    () => () => {
      confirmationResolverRef.current?.(false);
      confirmationResolverRef.current = null;
    },
    [],
  );

  useEffect(() => {
    if (fitViewRequest === 0) return;

    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        flowInstanceRef.current?.fitView({ padding: 0.12, minZoom: 0.55, maxZoom: 1.6 });
      });
    });

    return () => {
      window.cancelAnimationFrame(firstFrame);
      if (secondFrame) {
        window.cancelAnimationFrame(secondFrame);
      }
    };
  }, [fitViewRequest]);

  const connectionAssignments = useMemo(() => buildConnectionAssignments(nodes, edges), [nodes, edges]);
  const effectiveNodes = useMemo(
    () =>
      nodes.map((node) => {
        const assignments = connectionAssignments.get(node.id) ?? new Map<string, string>();
        const params = { ...node.data.params };
        assignments.forEach((value, key) => {
          params[key] = value;
        });
        return { ...node, data: { ...node.data, params } };
      }),
    [connectionAssignments, nodes],
  );
  const currentWorkflow = useMemo(
    () => toWorkflow(effectiveNodes, edges, executionMode, { projectName, outputDirectory }),
    [effectiveNodes, edges, executionMode, outputDirectory, projectName],
  );
  const workflowFingerprint = useMemo(
    () =>
      JSON.stringify({
        projectName,
        workflow: serializeWorkflowContent({ nodes: effectiveNodes, edges, executionMode }),
      }),
    [effectiveNodes, edges, executionMode, projectName],
  );
  const runtimeInputs = useMemo<RuntimeFileBinding[]>(
    () =>
      effectiveNodes
        .filter((node) => node.data.kind === "input")
        .map((node) => ({
          nodeId: node.id,
          label: node.data.label,
          order: Number.parseInt(node.data.params.order || "0", 10) || 0,
          example: node.data.params.example || "",
        }))
        .sort((left, right) => left.order - right.order || left.label.localeCompare(right.label)),
    [effectiveNodes],
  );
  const runtimeOutputs = useMemo<RuntimeFileBinding[]>(
    () =>
      effectiveNodes
        .filter(
          (node) =>
            node.data.kind === "output" &&
            (node.data.params.target || "cli") === "cli",
        )
        .map((node) => ({
          nodeId: node.id,
          label: node.data.label,
          order: Number.parseInt(node.data.params.order || "0", 10) || 0,
          example: node.data.params.example || "",
        }))
        .sort((left, right) => left.order - right.order || left.label.localeCompare(right.label)),
    [effectiveNodes],
  );
  const selectedNode = useMemo(
    () => (selectedEdgeId ? undefined : nodes.find((node) => node.id === selectedId) ?? nodes[0]),
    [nodes, selectedEdgeId, selectedId],
  );
  const selectedEffectiveNode = useMemo(
    () =>
      selectedEdgeId
        ? undefined
        : effectiveNodes.find((node) => node.id === selectedId) ?? effectiveNodes[0],
    [effectiveNodes, selectedEdgeId, selectedId],
  );
  const selectedEdge = useMemo(
    () => edges.find((edge) => edge.id === selectedEdgeId),
    [edges, selectedEdgeId],
  );
  const selectedDefinition = selectedNode ? STEP_BY_KIND[selectedNode.data.kind] : undefined;
  const inspectedStep = inspectedStepKind ? STEP_BY_KIND[inspectedStepKind] : undefined;
  const filteredSteps = useMemo(() => {
    const keyword = deferredStepFilter.trim().toLowerCase();
    if (keyword.length === 0) return STEP_DEFINITIONS;
    return STEP_DEFINITIONS.filter((step) =>
      [step.label, step.kind, step.description].some((value) => value.toLowerCase().includes(keyword)),
    );
  }, [deferredStepFilter]);
  const validationMessages = useMemo(
    () => collectValidationMessages(effectiveNodes, edges),
    [effectiveNodes, edges],
  );
  const effectiveOutputDirectory = useMemo(() => {
    const trimmed = outputDirectory.trim();
    if (trimmed) return trimmed;
    if (hasWorkflowFile) {
      const dir = directoryFromFilePath(workflowPath);
      if (dir) return dir;
    }
    return "";
  }, [outputDirectory, hasWorkflowFile, workflowPath]);

  useEffect(() => {
    const bindings = [...runtimeInputs, ...runtimeOutputs];
    setRuntimePaths((current) =>
      Object.fromEntries(bindings.map((binding) => [binding.nodeId, current[binding.nodeId] ?? ""])),
    );
  }, [runtimeInputs, runtimeOutputs]);

  useEffect(() => {
    setExecutionResult(null);
  }, [workflowFingerprint]);

  const setFeedback = (message: string, tone: "neutral" | "success" | "error" = "neutral") => {
    setStatus(message);
    setStatusTone(tone);
    setStatusHistory((current) => [`${new Date().toLocaleTimeString()} ${message}`, ...current].slice(0, 80));
  };

  useEffect(() => {
    isWorkflowDirtyRef.current = isWorkflowDirty;
  }, [isWorkflowDirty]);

  const syncHistoryAvailability = () => {
    setHistoryAvailability({
      canUndo: undoStackRef.current.length > 0,
      canRedo: redoStackRef.current.length > 0,
    });
  };

  const applySnapshot = (snapshot: WorkflowSnapshot) => {
    isApplyingHistoryRef.current = true;
    startTransition(() => {
      setNodes(snapshot.nodes.map(cloneNode));
      setEdges(snapshot.edges.map(cloneEdge));
      setExecutionMode(snapshot.executionMode);
      setSelectedId(snapshot.selectedId);
      setSelectedEdgeId("");
    });
    setIsWorkflowDirty(true);
    syncHistoryAvailability();
  };

  const withBusy = async (action: () => Promise<void>) => {
    setIsBusy(true);
    try {
      await action();
    } finally {
      setIsBusy(false);
    }
  };

  const defaultBrowseDirectory = () => {
    const fromOutput = outputDirectory.trim();
    if (fromOutput.length > 0) {
      return fromOutput;
    }
    const fromWorkflow = directoryFromFilePath(workflowPath);
    if (fromWorkflow.length > 0) {
      return fromWorkflow;
    }
    return null;
  };

  const publishRecentProject = (
    targetPath = workflowPath,
    files = generatedFiles,
    projectNodes = nodes,
    projectEdges = edges,
    mode = executionMode,
    projectOutputDirectory = outputDirectory,
    displayName = projectName,
  ) => {
    const trimmedPath = targetPath.trim();
    if (!trimmedPath) return;
    const trimmedName = displayName.trim();
    onRecentProjectChange({
      id: trimmedPath,
      name:
        trimmedName.length > 0 && trimmedName !== "firmwareflow-project"
          ? trimmedName
          : projectNameFromWorkflowPath(trimmedPath),
      workflowPath: trimmedPath,
      projectDir: directoryFromFilePath(trimmedPath),
      outputFolder: projectOutputDirectory || undefined,
      stepCount: projectNodes.length,
      linkCount: projectEdges.length,
      fileCount: files.length,
      executionMode: mode,
      lastOpenedAt: Date.now(),
    });
  };

  const updateSelectedParam = (key: string, value: string) => {
    if (!selectedNode) return;
    setNodes((current) => {
      let next = current.map((node) =>
        node.id === selectedNode.id
          ? { ...node, data: { ...node.data, params: { ...node.data.params, [key]: value } } }
          : node,
      );
      if (selectedNode.data.kind === "output" && (key === "order" || key === "target")) {
        const updatedNode = next.find((node) => node.id === selectedNode.id);
        if (updatedNode && isCliTargetOutput(updatedNode)) {
          next = applyCliOutputVariable(next, selectedNode.id);
        } else if (
          updatedNode &&
          key === "target" &&
          isCliOutVariableName(updatedNode.data.params.output ?? "")
        ) {
          // Switching to a fixed file path: clear the auto CLI variable name.
          next = next.map((node) =>
            node.id === selectedNode.id
              ? { ...node, data: { ...node.data, params: { ...node.data.params, output: "" } } }
              : node,
          );
        }
      }
      if (key === "order") {
        const updatedNode = next.find((node) => node.id === selectedNode.id);
        const conflict = getCliOrderConflictMessage(updatedNode, next);
        if (conflict) {
          setFeedback(conflict, "error");
        }
      }
      return next;
    });
    setIsWorkflowDirty(true);
  };

  const setExecutionModeAndDirty = (mode: ExecutionMode) => {
    setExecutionMode(mode);
    setIsWorkflowDirty(true);
  };

  const updateSelectedLabel = (label: string) => {
    if (!selectedNode) return;
    setNodes((current) =>
      current.map((node) =>
        node.id === selectedNode.id ? { ...node, data: { ...node.data, label } } : node,
      ),
    );
    setIsWorkflowDirty(true);
  };

  const updateSelectedKind = (nextKind: StepDefinition["kind"]) => {
    if (!selectedNode) return;
    const currentDefinition = STEP_BY_KIND[selectedNode.data.kind];
    const nextDefinition = STEP_BY_KIND[nextKind];
    const nextParams: Record<string, string> = { ...nextDefinition.defaults };
    for (const field of nextDefinition.fields) {
      const currentValue = selectedNode.data.params[field.key];
      if (currentValue !== undefined) nextParams[field.key] = currentValue;
    }
    const nextLabel =
      selectedNode.data.label === currentDefinition.label ? nextDefinition.label : selectedNode.data.label;
    setNodes((current) =>
      current.map((node) =>
        node.id === selectedNode.id
          ? { ...node, data: { ...node.data, label: nextLabel, kind: nextKind, params: nextParams } }
          : node,
      ),
    );
    setIsWorkflowDirty(true);
    setFeedback(`Changed step type to ${nextDefinition.label}.`, "success");
  };

  const addStepAtPosition = (step: StepDefinition, x: number, y: number) => {
    const node = { ...makeNode(step, nodes.length + 1), position: { x, y } };
    setNodes((current) => [...current, node]);
    setSelectedId(node.id);
    setSelectedEdgeId("");
    setIsWorkflowDirty(true);
    setFeedback(`Dropped ${step.label} onto the canvas.`, "success");
  };

  const deleteSelectedEdges = () => {
    const edgeIds = new Set(selectionRef.current.edgeIds);
    if (edgeIds.size === 0) {
      return;
    }
    setEdges((current) => current.filter((edge) => !edgeIds.has(edge.id)));
    setSelectedEdgeId("");
    selectionRef.current = { nodeIds: selectionRef.current.nodeIds, edgeIds: [] };
    setIsWorkflowDirty(true);
    setFeedback(
      edgeIds.size === 1 ? "Removed workflow link." : `Removed ${edgeIds.size} workflow links.`,
      "success",
    );
  };

  const deleteSelectedNodesFromCanvas = () => {
    const nodeIds = new Set(selectionRef.current.nodeIds);
    if (nodeIds.size === 0) {
      return;
    }
    setNodes((current) => current.filter((node) => !nodeIds.has(node.id)));
    setEdges((current) =>
      current.filter((edge) => !nodeIds.has(edge.source) && !nodeIds.has(edge.target)),
    );
    if (nodeIds.has(selectedId)) {
      setSelectedId(nodes.find((node) => !nodeIds.has(node.id))?.id ?? "");
    }
    setSelectedEdgeId("");
    selectionRef.current = { nodeIds: [], edgeIds: [] };
    setIsWorkflowDirty(true);
    setFeedback(
      nodeIds.size === 1 ? "Removed selected step." : `Removed ${nodeIds.size} steps.`,
      "success",
    );
  };

  const removeSelected = () => {
    if (!selectedNode) return;
    setNodes((current) => current.filter((node) => node.id !== selectedNode.id));
    setEdges((current) =>
      current.filter((edge) => edge.source !== selectedNode.id && edge.target !== selectedNode.id),
    );
    setSelectedId(nodes.find((node) => node.id !== selectedNode.id)?.id ?? "");
    setSelectedEdgeId("");
    selectionRef.current = { nodeIds: [], edgeIds: [] };
    setIsWorkflowDirty(true);
    setFeedback(`Removed ${selectedNode.data.label}.`, "success");
  };

  const handleNodeClick = (node: WorkflowNode) => {
    setSelectedId(node.id);
    setSelectedEdgeId("");
    selectionRef.current = { nodeIds: [node.id], edgeIds: [] };
    setNodes((current) => current.map((item) => ({ ...item, selected: item.id === node.id })));
    setEdges((current) => current.map((item) => ({ ...item, selected: false })));
  };

  const handleEdgeClick = (edge: WorkflowEdge) => {
    setSelectedEdgeId(edge.id);
    selectionRef.current = { nodeIds: [], edgeIds: [edge.id] };
    setNodes((current) => current.map((item) => ({ ...item, selected: false })));
    setEdges((current) =>
      current.map((item) => ({ ...item, selected: item.id === edge.id })),
    );
  };

  const onConnect = (connection: Connection) => {
    if (isCanvasLocked) return;
    if (!canConnectNodes(connection, nodes, edges)) {
      setFeedback("Connection is not valid for the selected steps.", "error");
      return;
    }
    const targetNode = nodes.find((node) => node.id === connection.target);
    const targetHandle = targetNode ? findFirstFreeInputSlot(targetNode, edges) : null;

    const edgeData =
      targetNode?.data.kind === "merge"
        ? { order: getNextMergeEdgeOrder(targetNode.id, edges) }
        : undefined;

    const newEdge: WorkflowEdge = {
      id: `edge-${Date.now()}-${connection.source}-${connection.target}`,
      source: connection.source!,
      target: connection.target!,
      sourceHandle: connection.sourceHandle ?? null,
      targetHandle,
      data: edgeData,
    };

    setEdges((current) => addEdge(newEdge, current));
    setIsWorkflowDirty(true);
    setFeedback("Connected workflow steps.");
  };

  const updateSelectedEdgeMergeOrder = (edgeId: string, order: "1" | "2") => {
    setEdges((current) => {
      const selectedEdge = current.find((edge) => edge.id === edgeId);
      if (!selectedEdge) {
        return current;
      }
      const previousOrder = getMergeEdgeOrder(selectedEdge);
      return current.map((edge) => {
        if (edge.id === edgeId) {
          return { ...edge, data: { ...(edge.data ?? {}), order } };
        }
        if (
          edge.target === selectedEdge.target &&
          edge.id !== edgeId &&
          getMergeEdgeOrder(edge) === order
        ) {
          return { ...edge, data: { ...(edge.data ?? {}), order: previousOrder } };
        }
        return edge;
      });
    });
    setIsWorkflowDirty(true);
  };

  useEffect(() => {
    const snapshot = captureSnapshot(nodes, edges, executionMode, selectedId);
    if (isNodeDragInProgressRef.current) return;
    if (isApplyingHistoryRef.current) {
      lastSnapshotRef.current = snapshot;
      isApplyingHistoryRef.current = false;
      return;
    }
    if (!lastSnapshotRef.current) {
      lastSnapshotRef.current = snapshot;
      return;
    }
    if (serializeWorkflowContent(lastSnapshotRef.current) !== serializeWorkflowContent(snapshot)) {
      undoStackRef.current.push(lastSnapshotRef.current);
      if (undoStackRef.current.length > 100) undoStackRef.current.shift();
      redoStackRef.current = [];
      lastSnapshotRef.current = snapshot;
      syncHistoryAvailability();
    }
  }, [nodes, edges, executionMode, selectedId]);

  const undoWorkflowChange = () => {
    if (isBusy || isCanvasLocked) return;
    const previousSnapshot = undoStackRef.current.pop();
    if (!previousSnapshot) return;
    redoStackRef.current.push(captureSnapshot(nodes, edges, executionMode, selectedId));
    applySnapshot(previousSnapshot);
    syncHistoryAvailability();
    setFeedback("Undid the last canvas change.", "success");
  };

  const redoWorkflowChange = () => {
    if (isBusy || isCanvasLocked) return;
    const nextSnapshot = redoStackRef.current.pop();
    if (!nextSnapshot) return;
    undoStackRef.current.push(captureSnapshot(nodes, edges, executionMode, selectedId));
    applySnapshot(nextSnapshot);
    syncHistoryAvailability();
    setFeedback("Redid the last canvas change.", "success");
  };

  const saveWorkflow = async (forceChoosePath = false) => {
    const targetPath =
      !forceChoosePath && hasWorkflowFile && workflowPath.trim().length > 0
        ? workflowPath
        : await invoke<string | null>("choose_workflow_file_for_save", {
            currentPath: workflowPath || null,
          });
    if (!targetPath) {
      setFeedback("Save canceled.");
      return false;
    }
    const workflowDir = directoryFromFilePath(targetPath);
    const effectiveDir = outputDirectory.trim() || workflowDir;
    const workflowToSave = effectiveDir
      ? { ...currentWorkflow, settings: { ...currentWorkflow.settings, outputDirectory: effectiveDir } }
      : currentWorkflow;
    await invoke("save_workflow", { path: targetPath, workflow: workflowToSave });
    setWorkflowPath(targetPath);
    setHasWorkflowFile(true);
    if (workflowDir) {
      setOutputDirectory((current) => (current.trim().length > 0 ? current : workflowDir));
    }
    setProjectName((current) =>
      current.trim().length === 0 || current === "firmwareflow-project"
        ? projectNameFromWorkflowPath(targetPath)
        : current,
    );
    isWorkflowDirtyRef.current = false;
    setIsWorkflowDirty(false);
    publishRecentProject(targetPath);
    setFeedback(`Saved workflow to ${targetPath}.`, "success");
    return true;
  };

  const save = async () => {
    await withBusy(async () => {
      try {
        await saveWorkflow(false);
      } catch (error) {
        setFeedback(String(error), "error");
      }
    });
  };

  const exportShareCopy = async () => {
    await withBusy(async () => {
      try {
        const targetPath = await invoke<string | null>("choose_workflow_file_for_share", {
          currentPath: workflowPath || null,
        });
        if (!targetPath) {
          setFeedback("Share copy canceled.");
          return;
        }
        await invoke("save_workflow", {
          path: targetPath,
          workflow: sanitizeWorkflowForSharing(currentWorkflow),
        });
        setFeedback(`${t("shareCopySaved")} ${targetPath}.`, "success");
      } catch (error) {
        setFeedback(String(error), "error");
      }
    });
  };

  useEffect(() => {
    const isEditableTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      return target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable;
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isActive) return;
      const isEditable = isEditableTarget(event.target);

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (!isBusy) void save();
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        if (isEditable || isBusy || isCanvasLocked) return;
        event.preventDefault();
        if (event.shiftKey) {
          redoWorkflowChange();
        } else {
          undoWorkflowChange();
        }
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
        if (isEditable || isBusy || isCanvasLocked) return;
        event.preventDefault();
        redoWorkflowChange();
        return;
      }

      if (isEditable) return;

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "c") {
        if (isCanvasLocked) return;
        if (!selectedNode) return;
        event.preventDefault();
        setCopiedStep({ ...selectedNode.data, params: { ...selectedNode.data.params } });
        setFeedback(`Copied ${selectedNode.data.label}.`, "success");
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v") {
        if (isCanvasLocked) return;
        if (!copiedStep) return;
        event.preventDefault();
        const definition = STEP_BY_KIND[copiedStep.kind];
        const anchorNode = selectedNode ?? nodes[nodes.length - 1] ?? initialWorkflowNodes[0];
        const pastedNode: WorkflowNode = {
          ...makeNode(definition, nodes.length + 1),
          position: { x: anchorNode.position.x + 36, y: anchorNode.position.y + 28 },
          data: { label: copiedStep.label, kind: copiedStep.kind, params: { ...copiedStep.params } },
        };
        setNodes((current) => [...current, pastedNode]);
        setSelectedId(pastedNode.id);
        setIsWorkflowDirty(true);
        setFeedback(`Pasted ${copiedStep.label}.`, "success");
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") {
        event.preventDefault();
        return;
      }

      if (event.key === "Delete" || event.key === "Backspace") {
        if (isBusy || isCanvasLocked) return;
        event.preventDefault();
        event.stopPropagation();
        if (selectionRef.current.edgeIds.length > 0) {
          deleteSelectedEdges();
          return;
        }
        if (selectionRef.current.nodeIds.length > 0) {
          deleteSelectedNodesFromCanvas();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [copiedStep, edges, executionMode, isActive, isBusy, isCanvasLocked, nodes, selectedId, selectedNode]);

  useEffect(() => {
    if (isCanvasLocked) {
      setDragState(null);
    }
  }, [isCanvasLocked]);

  useEffect(() => {
    if (!isResizingLogPanel) return undefined;
    const handlePointerMove = (event: PointerEvent) => {
      const nextHeight = Math.max(150, Math.min(window.innerHeight - 260, window.innerHeight - event.clientY));
      setLogPanelHeight(nextHeight);
    };
    const handlePointerUp = () => setIsResizingLogPanel(false);
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp, { once: true });
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [isResizingLogPanel]);

  const isPointerInsideCanvas = (clientX: number, clientY: number) => {
    const surface = flowSurfaceRef.current;
    if (!surface) return false;
    const bounds = surface.getBoundingClientRect();
    return clientX >= bounds.left && clientX <= bounds.right && clientY >= bounds.top && clientY <= bounds.bottom;
  };

  const clientToNodeFlowPosition = (clientX: number, clientY: number) => {
    const instance = flowInstanceRef.current;
    if (!instance || !isPointerInsideCanvas(clientX, clientY)) {
      return null;
    }
    const flowPos = instance.screenToFlowPosition({ x: clientX, y: clientY });
    return {
      x: flowPos.x - CANVAS_NODE_WIDTH / 2,
      y: flowPos.y - CANVAS_NODE_HEIGHT / 2,
    };
  };

  const startStepDrag = (event: ReactPointerEvent<HTMLElement>, step: StepDefinition) => {
    if (isCanvasLocked || event.button !== 0) return;
    event.preventDefault();
    setDragState({
      kind: step.kind,
      label: step.label,
      dropPreview: clientToNodeFlowPosition(event.clientX, event.clientY),
    });
    setInspectedStepKind(step.kind);

    const handlePointerMove = (moveEvent: PointerEvent) => {
      setDragState({
        kind: step.kind,
        label: step.label,
        dropPreview: clientToNodeFlowPosition(moveEvent.clientX, moveEvent.clientY),
      });
    };

    const endDrag = (upEvent: PointerEvent) => {
      const nodePosition = clientToNodeFlowPosition(upEvent.clientX, upEvent.clientY);
      if (nodePosition) {
        addStepAtPosition(step, nodePosition.x, nodePosition.y);
      }
      setDragState(null);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", endDrag);
      window.removeEventListener("pointercancel", endDrag);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);
  };

  const duplicateSelected = () => {
    if (!selectedNode) return;
    const definition = STEP_BY_KIND[selectedNode.data.kind];
    const duplicate: WorkflowNode = {
      ...makeNode(definition, nodes.length + 1),
      position: { x: selectedNode.position.x + 48, y: selectedNode.position.y + 36 },
      data: {
        ...selectedNode.data,
        label: `${selectedNode.data.label} Copy`,
        params: { ...selectedNode.data.params },
      },
    };
    setNodes((current) => [...current, duplicate]);
    setSelectedId(duplicate.id);
    setIsWorkflowDirty(true);
    setFeedback(`Duplicated ${selectedNode.data.label}.`, "success");
  };

  const resetToNewWorkflow = () => {
    startTransition(() => {
      setNodes(initialWorkflowNodes.map(cloneNode));
      setEdges([]);
      setSelectedId(initialSelectedWorkflowNodeId);
      setSelectedEdgeId("");
      setGeneratedFiles([]);
    });
    setWorkflowPath("workflow.ffc");
    setProjectName("firmwareflow-project");
    setExecutionMode("single-step");
    setOutputDirectory("");
    setGeneratedExecutablePath("");
    setGeneratedProjectRoot("");
    setLastBuiltFingerprint("");
    setExecutionResult(null);
    setHasWorkflowFile(false);
    setIsWorkflowDirty(false);
    setFitViewRequest((current) => current + 1);
    setFeedback("Workflow reset to the default Input / Output layout.", "success");
  };

  const resetWorkflow = () => {
    if (isWorkflowDirty && !window.confirm("Reset workflow? Unsaved changes may be lost.")) return;
    resetToNewWorkflow();
  };

  const applyWorkflowTemplate = (templateId: string) => {
    if (!isWorkflowTemplateId(templateId)) {
      setFeedback(`Unknown workflow template: ${templateId}`, "error");
      return;
    }
    const template = createWorkflowTemplate(templateId);
    setNodes(template.nodes.map(cloneNode));
    setEdges(template.edges.map(cloneEdge));
    setExecutionMode(template.executionMode);
    setSelectedId(template.selectedId);
    setSelectedEdgeId("");
    setGeneratedFiles([]);
    setWorkflowPath(`${templateId}.ffc`);
    setProjectName(templateId);
    setOutputDirectory("");
    setGeneratedExecutablePath("");
    setGeneratedProjectRoot("");
    setLastBuiltFingerprint("");
    setExecutionResult(null);
    setHasWorkflowFile(false);
    setIsWorkflowDirty(true);
    setFitViewRequest((current) => current + 1);
    setFeedback("Workflow template applied.", "success");
  };

  const autoLayoutWorkflow = () => {
    if (isCanvasLocked) {
      return;
    }
    setNodes((current) => layoutWorkflowNodes(current, edges));
    setIsWorkflowDirty(true);
    setFeedback("Auto-arranged workflow steps.");
    requestAnimationFrame(() => {
      flowInstanceRef.current?.fitView({ padding: 0.12, minZoom: 0.55, maxZoom: 1.6 });
    });
  };

  const chooseOutputDirectory = async () => {
    await withBusy(async () => {
      try {
        const path = await invoke<string | null>("choose_project_directory", {
          initialDirectory: defaultBrowseDirectory(),
        });
        if (!path) {
          setFeedback("Folder selection canceled.");
          return;
        }
        setOutputDirectory(path);
        setFeedback(`Output directory selected: ${path}`, "success");
      } catch (error) {
        setFeedback(String(error), "error");
      }
    });
  };

  const generate = async (outputMode: GenerateOutputMode): Promise<GeneratedProjectResult | null> => {
    let generatedResult: GeneratedProjectResult | null = null;
    setActiveGenerateMode(outputMode);
    await withBusy(async () => {
      if (hasWorkflowFile && isWorkflowDirtyRef.current) {
        const shouldSave = window.confirm("Workflow has unsaved changes. Save before generate?");
        if (!shouldSave) {
          setFeedback("Generate canceled.");
          return;
        }
        try {
          const saved = await saveWorkflow(false);
          if (!saved) {
            setFeedback("Generate canceled.");
            return;
          }
        } catch (error) {
          setFeedback(String(error), "error");
          return;
        }
      }

      let resolvedOutputDirectory = effectiveOutputDirectory;
      if (resolvedOutputDirectory.length === 0) {
        try {
          const chosen = await invoke<string | null>("choose_project_directory", {
            initialDirectory: defaultBrowseDirectory(),
          });
          if (!chosen) {
            setFeedback("Generate canceled.");
            return;
          }
          resolvedOutputDirectory = chosen;
          setOutputDirectory(chosen);
        } catch (error) {
          setFeedback(String(error), "error");
          return;
        }
      } else if (!outputDirectory.trim()) {
        setOutputDirectory(resolvedOutputDirectory);
      }

      const runGenerate = async (overwriteExisting: boolean) => {
        const workflowForGenerate = {
          ...currentWorkflow,
          settings: { ...currentWorkflow.settings, outputDirectory: resolvedOutputDirectory },
        };
        const buildId = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
        setGenerateProgress(0);
        setGeneratePhase("Starting build");
        setGenerateDetail("Sending the current workflow to the build process.");
        setIsGenerating(true);
        let result: GeneratedProjectResult;
        let unlisten = () => {};
        try {
          unlisten = await listen<GenerateProgressEvent>("generate-progress", (event) => {
            if (event.payload.buildId !== buildId) return;
            setGenerateProgress(event.payload.progress);
            setGeneratePhase(event.payload.phase);
            setGenerateDetail(event.payload.detail);
          });
          result = await invoke<GeneratedProjectResult>("generate_project", {
            buildId,
            workflow: workflowForGenerate,
            projectName,
            outputDir: resolvedOutputDirectory,
            overwriteExisting,
            toolchainSelection: getStoredToolchainSelection(),
            customToolchainPaths: loadCustomToolchainPaths(),
            outputMode,
          });
          setGenerateProgress(100);
          setGeneratePhase("Build completed");
          setGenerateDetail("The requested project output is ready.");
          await new Promise((resolve) => window.setTimeout(resolve, 350));
        } finally {
          unlisten();
          setIsGenerating(false);
        }
        setGeneratedFiles(result.generated_files);
        setGeneratedProjectRoot(result.project_root);
        generatedResult = result;
        if (outputMode === "executable") {
          const executable = result.generated_files.find((file) => file.toLowerCase().endsWith(".exe")) ?? "";
          setGeneratedExecutablePath(executable);
          setLastBuiltFingerprint(workflowFingerprint);
        }
        const buildLogLines = result.log.split(/\r?\n/).filter(Boolean);
        setStatusHistory((current) => [...buildLogLines, ...current].slice(0, 80));
        publishRecentProject(
          workflowPath,
          result.generated_files,
          nodes,
          edges,
          executionMode,
          resolvedOutputDirectory,
        );
        setFeedback(
          `${outputMode === "source" ? "Generated source project" : "Generated executable"} at ${result.project_root}.`,
          "success",
        );
      };

      const reportGenerateError = (error: unknown) => {
        const message = String(error);
        const logLines = message.split(/\r?\n/).filter(Boolean).slice(-80);
        setStatusHistory((current) => [...logLines, ...current].slice(0, 80));
        setFeedback("Generate failed. See Generate Log for details.", "error");
      };

      try {
        await runGenerate(false);
      } catch (error) {
        const message = String(error);
        if (message.includes("already exists and is not empty")) {
          const shouldOverwrite = await requestConfirmation({
            title: "Overwrite generated project?",
            message:
              "The target folder already contains files. Continuing will remove the existing generated project folder and create it again.",
            confirmLabel: "Overwrite",
            tone: "danger",
          });
          if (!shouldOverwrite) {
            setFeedback("Generate canceled.");
            return;
          }
          try {
            await runGenerate(true);
          } catch (overwriteError) {
            reportGenerateError(overwriteError);
          }
          return;
        }
        reportGenerateError(error);
      }
    });
    return generatedResult;
  };

  const chooseRuntimeInput = async (binding: RuntimeFileBinding) => {
    await withBusy(async () => {
      try {
        const path = await invoke<string | null>("choose_runtime_input_file", {
          currentPath: runtimePaths[binding.nodeId] || defaultBrowseDirectory(),
        });
        if (path) {
          setRuntimePaths((current) => ({ ...current, [binding.nodeId]: path }));
        }
      } catch (error) {
        setFeedback(String(error), "error");
      }
    });
  };

  const chooseRuntimeOutput = async (binding: RuntimeFileBinding) => {
    await withBusy(async () => {
      try {
        const suggestedName = binding.example
          ? binding.example.replace(/^.*[\\/]/, "")
          : `${binding.label.replace(/[^a-zA-Z0-9_-]+/g, "_")}.hex`;
        const path = await invoke<string | null>("choose_runtime_output_file", {
          currentPath: runtimePaths[binding.nodeId] || undefined,
          suggestedName,
          initialDirectory: effectiveOutputDirectory || defaultBrowseDirectory(),
        });
        if (path) {
          setRuntimePaths((current) => ({ ...current, [binding.nodeId]: path }));
        }
      } catch (error) {
        setFeedback(String(error), "error");
      }
    });
  };

  const runGeneratedExecutable = async (executablePath: string) => {
    await withBusy(async () => {
      const inputPaths = runtimeInputs.map((binding) => runtimePaths[binding.nodeId]?.trim() ?? "");
      const outputRequests: RuntimeOutputRequest[] = runtimeOutputs.map((binding) => ({
        node_id: binding.nodeId,
        label: binding.label,
        path: runtimePaths[binding.nodeId]?.trim() ?? "",
      }));
      try {
        const result = await invoke<WorkflowExecutionResult>("run_generated_executable", {
          executablePath,
          inputPaths,
          outputRequests,
        });
        setExecutionResult(result);
        const resultLines = [
          `> ${result.command}`,
          `Exit code: ${result.exit_code ?? "unavailable"}`,
          ...result.stdout.split(/\r?\n/).filter(Boolean),
          ...result.stderr.split(/\r?\n/).filter(Boolean),
        ];
        setStatusHistory((current) => [...resultLines, ...current].slice(0, 80));
        setFeedback(
          result.success
            ? "Workflow execution completed and all output files were created."
            : "Workflow execution did not create all expected outputs. See Run Workflow for details.",
          result.success ? "success" : "error",
        );
      } catch (error) {
        setExecutionResult(null);
        setFeedback(String(error), "error");
      }
    });
  };

  const buildAndRunWorkflow = async () => {
    const result = await generate("executable");
    const executable = result?.generated_files.find((file) => file.toLowerCase().endsWith(".exe"));
    if (executable) {
      await runGeneratedExecutable(executable);
    }
  };

  const loadWorkflowFromPath = async (path: string) => {
    const workflow = await invoke<Workflow>("load_workflow", { path });
    const next = fromWorkflow(workflow);
    const workflowDir = directoryFromFilePath(path);
    const nextOutputDirectory = workflow.settings?.outputDirectory || workflowDir;
    startTransition(() => {
      setNodes(next.nodes);
      setEdges(next.edges);
      setSelectedId(next.nodes[0]?.id ?? "");
      setSelectedEdgeId("");
    });
    const nextProjectName = workflow.settings?.projectName || projectNameFromWorkflowPath(path);
    setWorkflowPath(path);
    setHasWorkflowFile(true);
    setOutputDirectory(nextOutputDirectory);
    setProjectName(nextProjectName);
    setExecutionMode(next.executionMode);
    setGeneratedFiles([]);
    setGeneratedProjectRoot("");
    setGeneratedExecutablePath("");
    setLastBuiltFingerprint("");
    setExecutionResult(null);
    setIsWorkflowDirty(false);
    setFitViewRequest((current) => current + 1);
    publishRecentProject(path, [], next.nodes, next.edges, next.executionMode, nextOutputDirectory, nextProjectName);
    setFeedback(`Loaded workflow from ${path}.`, "success");
  };

  const loadWorkflowFromDialog = async () => {
    const path = await invoke<string | null>("choose_workflow_file_for_open");
    if (!path) {
      setFeedback("Load canceled.");
      return;
    }
    await loadWorkflowFromPath(path);
  };

  const importWorkflowLayout = async () => {
    await withBusy(async () => {
      try {
        const path = await invoke<string | null>("choose_workflow_file_for_open");
        if (!path) {
          setFeedback("Import canceled.");
          return;
        }
        if (!window.confirm(t("confirmImportWorkflow"))) {
          setFeedback("Import canceled.");
          return;
        }

        const workflow = await invoke<Workflow>("load_workflow", { path });
        const imported = fromWorkflow(workflow);
        startTransition(() => {
          setNodes(imported.nodes);
          setEdges(imported.edges);
          setSelectedId(imported.nodes[0]?.id ?? "");
          setSelectedEdgeId("");
        });
        setExecutionMode(imported.executionMode);
        setGeneratedFiles([]);
        setGeneratedProjectRoot("");
        setGeneratedExecutablePath("");
        setLastBuiltFingerprint("");
        setExecutionResult(null);
        setRuntimePaths({});
        setIsWorkflowDirty(true);
        setFitViewRequest((current) => current + 1);
        setFeedback(`Imported workflow layout from ${path}.`, "success");
      } catch (error) {
        setFeedback(String(error), "error");
      }
    });
  };

  useEffect(() => {
    if (!launchIntent) return;
    onLaunchIntentConsumed();

    if (isWorkflowDirty && !window.confirm(t("confirmReplaceProject"))) {
      return;
    }

    if (launchIntent.type === "new") {
      resetToNewWorkflow();
      return;
    }

    if (launchIntent.type === "template") {
      applyWorkflowTemplate(launchIntent.templateId);
      return;
    }

    const runLaunchIntent = async () => {
      await withBusy(async () => {
        try {
          if (launchIntent.type === "open" || launchIntent.type === "import") {
            await loadWorkflowFromDialog();
            return;
          }
          if (launchIntent.type === "path") {
            await loadWorkflowFromPath(launchIntent.path);
            return;
          }
          if (launchIntent.type === "recent") {
            await loadWorkflowFromPath(launchIntent.project.workflowPath);
          }
        } catch (error) {
          if (launchIntent.type === "recent") {
            onRecentProjectChange({
              ...launchIntent.project,
              missing: true,
              lastOpenedAt: Date.now(),
            });
          }
          setFeedback(String(error), "error");
        }
      });
    };

    void runLaunchIntent();
  }, [launchIntent]);

  const handleRequestBackHome = () => {
    onBackHome();
  };

  const openGeneratedProjectFolder = async () => {
    if (!generatedProjectRoot) return;
    try {
      await invoke("open_directory", { path: generatedProjectRoot });
      setFeedback(`Opened output folder: ${generatedProjectRoot}`, "success");
    } catch (error) {
      setFeedback(String(error), "error");
    }
  };

  const handleCloseProject = () => {
    if (isWorkflowDirty) {
      const confirmed = window.confirm(t("confirmCloseProject"));
      if (!confirmed) return;
    }
    onCloseProject();
  };

  return (
    <div className="appShell">
      <StepRail
        filteredSteps={filteredSteps}
        stepFilter={stepFilter}
        setStepFilter={setStepFilter}
        dragStateKind={dragState?.kind}
        onStartStepDrag={startStepDrag}
        onInspectStep={setInspectedStepKind}
        inspectedStep={inspectedStep}
        stepCount={nodes.length}
        edgeCount={edges.length}
        generatedFileCount={generatedFiles.length}
        isCanvasLocked={isCanvasLocked}
      />

      <main className="canvasArea">
        <div className={`statusBar tone-${statusTone}`}>
          <div className="statusText">
            {isBusy ? <LoaderCircle size={15} className="spinning" /> : <Sparkles size={15} />}
            <span>{status}</span>
          </div>
          <div className="statusActions">
            {isCanvasLocked ? <span className="lockFlag">{t("canvasLocked")}</span> : null}
            <span className="dirtyFlag">{isWorkflowDirty ? t("unsavedChanges") : t("saved")}</span>
          </div>
        </div>
        <div className="topBar">
          <div className="topBarTitle">
            <strong>{projectName}</strong>
            <span>{t("workflowLabel")}: {workflowPath}</span>
            <span>{t("outputLabel")}: {effectiveOutputDirectory || t("chooseOutputHint")}</span>
          </div>
          <div className="topBarActions">
            <div className="toolbarGroup" role="group" aria-label="Project session">
              <button className="iconButton" onClick={handleRequestBackHome} title={t("backHome")} disabled={isBusy}>
                <Home size={18} />
              </button>
              <button
                className="iconButton"
                onClick={handleCloseProject}
                title={t("closeProject")}
                disabled={isBusy}
              >
                <FolderX size={18} />
              </button>
            </div>
            <div className="toolbarGroup" role="group" aria-label="History">
              <button
                className="iconButton"
                onClick={undoWorkflowChange}
                title={t("undo")}
                disabled={isBusy || isCanvasLocked || !historyAvailability.canUndo}
              >
                <Undo2 size={18} />
              </button>
              <button
                className="iconButton"
                onClick={redoWorkflowChange}
                title={t("redo")}
                disabled={isBusy || isCanvasLocked || !historyAvailability.canRedo}
              >
                <Redo2 size={18} />
              </button>
            </div>
            <div className="toolbarGroup" role="group" aria-label="Canvas">
              <button
                className="iconButton"
                onClick={autoLayoutWorkflow}
                title={t("autoLayout")}
                disabled={isBusy || isCanvasLocked}
              >
                <LayoutGrid size={18} />
              </button>
              <button className="iconButton" onClick={resetWorkflow} title={t("resetWorkflow")} disabled={isBusy || isCanvasLocked}>
                <RotateCcw size={18} />
              </button>
            </div>
            <div className="toolbarGroup" role="group" aria-label="Workflow file">
              <button
                className="iconButton"
                onClick={importWorkflowLayout}
                title={t("importWorkflowFile")}
                disabled={isBusy || isCanvasLocked}
              >
                <FileUp size={18} />
              </button>
              <button className="iconButton" onClick={save} title={t("saveWorkflowFile")} disabled={isBusy}>
                <Save size={18} />
              </button>
            </div>
            <MoreMenu />
          </div>
        </div>

        <WorkflowCanvas
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeClick={handleNodeClick}
          onEdgeClick={handleEdgeClick}
          onSelectionChange={({ nodes: selectedNodes, edges: selectedEdges }) => {
            const edgeIds = selectedEdges.map((edge) => edge.id);
            const nodeIds =
              edgeIds.length > 0 ? [] : selectedNodes.map((node) => node.id);
            selectionRef.current = { nodeIds, edgeIds };
            setSelectedEdgeId(edgeIds[0] ?? "");
            if (selectedNodes.length > 0 && edgeIds.length === 0) {
              setSelectedId(selectedNodes[selectedNodes.length - 1].id);
            }
          }}
          onNodeDragStart={() => {
            isNodeDragInProgressRef.current = true;
          }}
          onNodeDragEnd={() => {
            isNodeDragInProgressRef.current = false;
            setIsWorkflowDirty(true);
          }}
          flowSurfaceRef={flowSurfaceRef}
          flowInstanceRef={flowInstanceRef}
          validationMessages={validationMessages}
          generatedFiles={generatedFiles}
          generatedProjectRoot={generatedProjectRoot}
          onOpenOutputFolder={() => void openGeneratedProjectFolder()}
          generateLogMessages={statusHistory}
          logPanelHeight={logPanelHeight}
          isResizingLogPanel={isResizingLogPanel}
          onLogResizeStart={() => setIsResizingLogPanel(true)}
          isLogPanelCollapsed={isLogPanelCollapsed}
          onLogPanelCollapsedChange={setIsLogPanelCollapsed}
          isStepDragActive={dragState !== null}
          isCanvasLocked={isCanvasLocked}
          onCanvasLockChange={setIsCanvasLocked}
          stepDropPreview={
            dragState?.dropPreview
              ? {
                  label: dragState.label,
                  x: dragState.dropPreview.x,
                  y: dragState.dropPreview.y,
                }
              : null
          }
          runPanel={
            <WorkflowRunPanel
              inputs={runtimeInputs}
              outputs={runtimeOutputs}
              paths={runtimePaths}
              executablePath={generatedExecutablePath}
              executableIsCurrent={
                generatedExecutablePath.length > 0 && lastBuiltFingerprint === workflowFingerprint
              }
              isBusy={isBusy}
              result={executionResult}
              onPathChange={(nodeId, path) =>
                setRuntimePaths((current) => ({ ...current, [nodeId]: path }))
              }
              onBrowseInput={(binding) => void chooseRuntimeInput(binding)}
              onBrowseOutput={(binding) => void chooseRuntimeOutput(binding)}
              onBuildAndRun={() => void buildAndRunWorkflow()}
              onRun={() => void runGeneratedExecutable(generatedExecutablePath)}
            />
          }
        />
      </main>

      <StepInspector
        selectedNode={selectedNode}
        selectedEffectiveNode={selectedEffectiveNode}
        selectedEdge={selectedEdge}
        selectedEdgeIsMergeInput={isMergeIncomingEdge(selectedEdge, nodes)}
        selectedDefinition={selectedDefinition}
        connectionAssignments={connectionAssignments}
        executionMode={executionMode}
        nodes={nodes}
        edges={edges}
        isBusy={isBusy}
        projectName={projectName}
        workflowPath={workflowPath}
        outputDirectory={effectiveOutputDirectory}
        onProjectNameChange={(value) => {
          setProjectName(value);
          setIsWorkflowDirty(true);
        }}
        onExecutionModeChange={setExecutionModeAndDirty}
        onLabelChange={updateSelectedLabel}
        onKindChange={updateSelectedKind}
        onParamChange={updateSelectedParam}
        onEdgeMergeOrderChange={updateSelectedEdgeMergeOrder}
        onDuplicate={duplicateSelected}
        onRemove={removeSelected}
        onBrowseOutput={chooseOutputDirectory}
        onExportShareCopy={exportShareCopy}
        onGenerate={() => setIsGenerateModeOpen(true)}
        isCanvasLocked={isCanvasLocked}
      />

      {isGenerateModeOpen ? (
        <div className="generateModeOverlay" role="presentation">
          <section className="generateModeDialog" role="dialog" aria-modal="true" aria-labelledby="generate-mode-title">
            <div className="generateModeHeader">
              <div>
                <span className="generateModeEyebrow">{t("generateOutput")}</span>
                <h2 id="generate-mode-title">{t("chooseGenerateMode")}</h2>
              </div>
            </div>
            <div className="generateModeChoices" role="radiogroup" aria-label={t("chooseGenerateMode")}>
              <button
                type="button"
                className={selectedGenerateMode === "source" ? "generateModeChoice isSelected" : "generateModeChoice"}
                role="radio"
                aria-checked={selectedGenerateMode === "source"}
                onClick={() => setSelectedGenerateMode("source")}
              >
                <FileCode2 size={22} />
                <span>
                  <strong>{t("sourceProject")}</strong>
                  <small>{t("sourceProjectHint")}</small>
                </span>
              </button>
              <button
                type="button"
                className={selectedGenerateMode === "executable" ? "generateModeChoice isSelected" : "generateModeChoice"}
                role="radio"
                aria-checked={selectedGenerateMode === "executable"}
                onClick={() => setSelectedGenerateMode("executable")}
              >
                <PackageCheck size={22} />
                <span>
                  <strong>{t("executablePackage")}</strong>
                  <small>{t("executablePackageHint")}</small>
                </span>
              </button>
            </div>
            <div className="generateModeActions">
              <button type="button" onClick={() => setIsGenerateModeOpen(false)}>{t("cancel")}</button>
              <button
                type="button"
                className="primaryButton"
                onClick={() => {
                  setIsGenerateModeOpen(false);
                  void generate(selectedGenerateMode);
                }}
              >
                {selectedGenerateMode === "source" ? <FileCode2 size={17} /> : <PackageCheck size={17} />}
                {t("generate")}
              </button>
            </div>
          </section>
        </div>
      ) : null}

      {confirmationDialog ? (
        <div className="confirmationOverlay" role="presentation">
          <section
            className="confirmationDialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirmation-dialog-title"
            aria-describedby="confirmation-dialog-message"
          >
            <div className="confirmationDialogCopy">
              <span>CONFIRM ACTION</span>
              <h2 id="confirmation-dialog-title">{confirmationDialog.title}</h2>
              <p id="confirmation-dialog-message">{confirmationDialog.message}</p>
            </div>
            <div className="confirmationDialogActions">
              <button type="button" onClick={() => resolveConfirmation(false)}>
                {t("cancel")}
              </button>
              <button
                type="button"
                className={confirmationDialog.tone === "danger" ? "dangerButton" : "primaryButton"}
                onClick={() => resolveConfirmation(true)}
                autoFocus
              >
                {confirmationDialog.confirmLabel}
              </button>
            </div>
          </section>
        </div>
      ) : null}

      {isGenerating ? (
        <div className="buildOverlay" role="dialog" aria-modal="true" aria-label="Building project">
          <div className="buildProgressPanel">
            <div className="buildProgressIcon" aria-hidden="true">
              <LoaderCircle size={25} className="spinning" />
            </div>
            <div className="buildProgressCopy">
              <strong>{activeGenerateMode === "source" ? t("generatingSource") : t("buildingExecutable")}</strong>
              <span>{generatePhase}</span>
            </div>
            <span className="buildProgressValue">{generateProgress}%</span>
            <div
              className="buildProgressTrack"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={generateProgress}
            >
              <span style={{ width: `${generateProgress}%` }} />
            </div>
            <p>{generateDetail}</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
