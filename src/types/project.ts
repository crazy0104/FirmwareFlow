import type { ExecutionMode } from "../types";

export type RecentProject = {
  id: string;
  name: string;
  workflowPath: string;
  projectDir: string;
  outputFolder?: string;
  stepCount: number;
  linkCount: number;
  fileCount?: number;
  executionMode: ExecutionMode;
  lastOpenedAt: number;
  missing?: boolean;
  pinned?: boolean;
};

export type WorkflowLaunchIntent =
  | { type: "new" }
  | { type: "open" }
  | { type: "import" }
  | { type: "path"; path: string }
  | { type: "recent"; project: RecentProject }
  | { type: "template"; templateId: string };
