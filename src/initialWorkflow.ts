import { STEP_BY_KIND } from "./steps";
import type { WorkflowNode } from "./types";

export const initialWorkflowNodes: WorkflowNode[] = [
  {
    id: "step-input",
    type: "step",
    position: { x: 140, y: 180 },
    data: {
      label: "Input1",
      kind: "input",
      params: { ...STEP_BY_KIND["input"].defaults, output: "Input1" },
    },
  },
  {
    id: "step-output",
    type: "step",
    position: { x: 420, y: 180 },
    data: {
      label: "Output1",
      kind: "output",
      params: { ...STEP_BY_KIND["output"].defaults, output: "Output1" },
    },
  },
];

export const initialSelectedWorkflowNodeId = initialWorkflowNodes[0].id;

/** Backward-compatible alias for the first default node. */
export const initialWorkflowNode = initialWorkflowNodes[0];
