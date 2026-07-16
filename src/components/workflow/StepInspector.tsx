import { useEffect, useState } from "react";
import { Copy, FolderOpen, LoaderCircle, Play, Share2, Trash2 } from "lucide-react";
import { STEP_DEFINITIONS } from "../../steps";
import type { ExecutionMode, StepDefinition, WorkflowEdge, WorkflowNode } from "../../types";
import {
  getFieldLabel,
  getFieldPlaceholder,
  getMergeEdgeOrder,
  hasMissingField,
} from "../../workflowGraph";
import { getCliOrderConflictMessage, isCliTargetOutput } from "../../workflowIo";
import { useI18n } from "../../i18n";
import { PathScroller } from "./PathScroller";

type StepInspectorProps = {
  selectedNode: WorkflowNode | undefined;
  selectedEffectiveNode: WorkflowNode | undefined;
  selectedEdge: WorkflowEdge | undefined;
  selectedEdgeIsMergeInput: boolean;
  selectedDefinition: StepDefinition | undefined;
  connectionAssignments: Map<string, Map<string, string>>;
  executionMode: ExecutionMode;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  isBusy: boolean;
  projectName: string;
  workflowPath: string;
  outputDirectory: string;
  onProjectNameChange: (value: string) => void;
  onExecutionModeChange: (mode: ExecutionMode) => void;
  onLabelChange: (label: string) => void;
  onKindChange: (kind: StepDefinition["kind"]) => void;
  onParamChange: (key: string, value: string) => void;
  onEdgeMergeOrderChange: (edgeId: string, order: "1" | "2") => void;
  onDuplicate: () => void;
  onRemove: () => void;
  onBrowseOutput: () => void;
  onExportShareCopy: () => void;
  onGenerate: () => void;
  isCanvasLocked: boolean;
};

type InspectorTab = "step" | "project";

export function StepInspector({
  selectedNode,
  selectedEffectiveNode,
  selectedEdge,
  selectedEdgeIsMergeInput,
  selectedDefinition,
  connectionAssignments,
  executionMode,
  nodes,
  edges,
  isBusy,
  projectName,
  workflowPath,
  outputDirectory,
  onProjectNameChange,
  onExecutionModeChange,
  onLabelChange,
  onKindChange,
  onParamChange,
  onEdgeMergeOrderChange,
  onDuplicate,
  onRemove,
  onBrowseOutput,
  onExportShareCopy,
  onGenerate,
  isCanvasLocked,
}: StepInspectorProps) {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<InspectorTab>("step");
  const selectionKey = selectedEdge?.id ?? selectedNode?.id ?? "";

  useEffect(() => {
    if (selectionKey) {
      setActiveTab("step");
    }
  }, [selectionKey]);

  const selectedEdgeSource = selectedEdge
    ? nodes.find((node) => node.id === selectedEdge.source)
    : undefined;
  const selectedEdgeTarget = selectedEdge
    ? nodes.find((node) => node.id === selectedEdge.target)
    : undefined;

  return (
    <aside className="inspector">
      <div className="inspectorTabs" role="tablist" aria-label="Workspace panels">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "step"}
          className={activeTab === "step" ? "isActive" : ""}
          onClick={() => setActiveTab("step")}
        >
          {t("stepTab")}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "project"}
          className={activeTab === "project" ? "isActive" : ""}
          onClick={() => setActiveTab("project")}
        >
          {t("projectTab")}
        </button>
      </div>

      {activeTab === "step" ? (
        selectedEdge ? (
          <div className="fieldStack">
            <div className="inspectorSectionTitle">{t("selectedLink")}</div>
            <div className="selectedSummary">
              <strong>Link</strong>
              <span>
                {selectedEdgeSource?.data.label ?? selectedEdge.source} to{" "}
                {selectedEdgeTarget?.data.label ?? selectedEdge.target}
              </span>
            </div>
            {selectedEdgeIsMergeInput ? (
              <label>
                Order
                <select
                  value={getMergeEdgeOrder(selectedEdge)}
                  onChange={(event) =>
                    onEdgeMergeOrderChange(selectedEdge.id, event.target.value as "1" | "2")
                  }
                  disabled={isCanvasLocked}
                >
                  <option value="1">First merge input</option>
                  <option value="2">Second merge input</option>
                </select>
              </label>
            ) : (
              <p className="inspectorHint">Select a link into Merge to set merge order.</p>
            )}
          </div>
        ) : selectedNode && selectedDefinition ? (
          <div className="fieldStack">
            <div className="inspectorSectionRow">
              <div className="inspectorSectionTitle">{t("selectedStep")}</div>
              <div className="inspectorActions">
                <button
                  className="iconButton"
                  onClick={onDuplicate}
                  title={t("duplicateStep")}
                  disabled={isBusy || isCanvasLocked}
                >
                  <Copy size={15} />
                </button>
                <button
                  className="iconButton danger"
                  onClick={onRemove}
                  title={t("deleteStep")}
                  disabled={isBusy || isCanvasLocked}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
            <div className="selectedSummary">
              <strong>{selectedDefinition.label}</strong>
              <span>{selectedDefinition.description}</span>
            </div>
            <label>
              {t("nameLabel")}
              <input
                value={selectedNode.data.label}
                onChange={(event) => onLabelChange(event.target.value)}
                disabled={isCanvasLocked}
              />
            </label>
            <label>
              {t("typeLabel")}
              <select
                value={selectedDefinition.kind}
                onChange={(event) => onKindChange(event.target.value as StepDefinition["kind"])}
                disabled={isCanvasLocked}
              >
                {STEP_DEFINITIONS.map((step) => (
                  <option key={step.kind} value={step.kind}>
                    {step.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="inspectorSectionTitle">{t("parameters")}</div>
            {selectedDefinition.fields
              .filter((field) => {
                if (
                  selectedDefinition.kind === "output" &&
                  field.key === "order" &&
                  selectedEffectiveNode &&
                  !isCliTargetOutput(selectedEffectiveNode)
                ) {
                  return false;
                }
                if (executionMode !== "one-shot") return true;
                const autoAssignedInputs =
                  connectionAssignments.get(selectedNode.id) ?? new Map<string, string>();
                return !autoAssignedInputs.has(field.key);
              })
              .map((field) => {
                const autoAssignedInputs =
                  connectionAssignments.get(selectedNode.id) ?? new Map<string, string>();
                const isCliBoundOutput =
                  selectedDefinition.kind === "output" &&
                  selectedEffectiveNode !== undefined &&
                  isCliTargetOutput(selectedEffectiveNode);
                const isAutoManaged =
                  autoAssignedInputs.has(field.key) ||
                  (field.key === "output" && isCliBoundOutput);
                const orderConflict =
                  field.key === "order"
                    ? getCliOrderConflictMessage(selectedEffectiveNode, nodes)
                    : null;
                const hasFieldError =
                  hasMissingField(selectedEffectiveNode, field.key, edges) || Boolean(orderConflict);
                const isPathLikeField = ["input", "output", "key", "base", "insert", "file1", "file2"].includes(field.key);
                return (
                  <label
                    key={field.key}
                    className={hasFieldError ? "fieldError" : undefined}
                  >
                    <span className="fieldLabelRow">
                      <span>{getFieldLabel(executionMode, selectedDefinition.kind, field)}</span>
                      {autoAssignedInputs.has(field.key) ? <small>From connection</small> : null}
                      {isAutoManaged && !autoAssignedInputs.has(field.key) ? <small>Locked</small> : null}
                    </span>
                    {orderConflict ? <small className="inspectorHint fieldErrorText">{orderConflict}</small> : null}
                    {field.options ? (
                      <select
                        value={selectedEffectiveNode?.data.params[field.key] ?? field.options[0]?.value ?? ""}
                        onChange={(event) => onParamChange(field.key, event.target.value)}
                        disabled={isAutoManaged || isCanvasLocked}
                        title={
                          orderConflict ??
                          (isAutoManaged
                            ? field.key === "output" && isCliBoundOutput
                              ? "Assigned from CLI output argument order."
                              : "Filled from the incoming connection."
                            : undefined)
                        }
                      >
                        {field.options.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="fieldInputRow">
                        <input
                          value={selectedEffectiveNode?.data.params[field.key] ?? ""}
                          placeholder={getFieldPlaceholder(executionMode, selectedDefinition.kind, field)}
                          onChange={(event) => onParamChange(field.key, event.target.value)}
                          readOnly={isAutoManaged || isCanvasLocked}
                          disabled={isAutoManaged || isCanvasLocked}
                          title={
                            orderConflict ??
                            (isAutoManaged
                              ? field.key === "output" && isCliBoundOutput
                                ? "Assigned from CLI output argument order."
                                : "Filled from the incoming connection."
                              : undefined)
                          }
                        />
                        {isPathLikeField ? (
                          <button className="fieldBrowseButton" type="button" disabled>
                            Browse
                          </button>
                        ) : null}
                      </div>
                    )}
                  </label>
                );
              })}
          </div>
        ) : (
          <div className="emptyInspector">{t("emptyInspector")}</div>
        )
      ) : (
        <div className="fieldStack">
          <div className="inspectorSection">
            <div className="inspectorSectionTitle">{t("projectSection")}</div>
            <label>
              {t("projectNameLabel")}
              <input
                value={projectName}
                onChange={(event) => onProjectNameChange(event.target.value)}
                placeholder="firmwareflow-project"
              />
            </label>
            <div className="modeField">
              <span className="modeFieldLabel">{t("executionMode")}</span>
              <div className="modeToggle" role="tablist" aria-label="Execution mode">
                <button
                  type="button"
                  className={executionMode === "single-step" ? "isActive" : ""}
                  onClick={() => onExecutionModeChange("single-step")}
                >
                  {t("singleStep")}
                </button>
                <button
                  type="button"
                  className={executionMode === "one-shot" ? "isActive" : ""}
                  onClick={() => onExecutionModeChange("one-shot")}
                >
                  {t("oneShot")}
                </button>
              </div>
              <small>
                {executionMode === "one-shot" ? t("modeHintOneShot") : t("modeHintSingleStep")}
              </small>
            </div>
          </div>

          <div className="inspectorSection">
            <div className="inspectorSectionTitle">{t("exportSection")}</div>
            <div className="pathGroup">
              <PathScroller label={t("workflowJson")} value={workflowPath} />
              <PathScroller label={t("outputFolder")} value={outputDirectory} />
            </div>
            <div className="buttonRow projectButtonRow">
              <button onClick={onBrowseOutput} disabled={isBusy}>
                <FolderOpen size={16} />
                {t("browse")}
              </button>
              <button onClick={onExportShareCopy} disabled={isBusy} title={t("shareCopyHint")}>
                <Share2 size={16} />
                {t("shareCopy")}
              </button>
              <button className="primaryButton" onClick={onGenerate} disabled={isBusy}>
                {isBusy ? <LoaderCircle size={17} className="spinning" /> : <Play size={17} />}
                <span>{isBusy ? t("generating") : t("generate")}</span>
              </button>
            </div>
          </div>

          <div className="inspectorSection">
            <div className="inspectorSectionTitle">{t("ideSection")}</div>
            <p className="inspectorHint">{t("ideHint")}</p>
            <div className="buttonRow stackedButtonRow">
              <button type="button" disabled>
                {t("copyMdkCommand")}
              </button>
              <button type="button" disabled>
                {t("copyIarCommand")}
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
