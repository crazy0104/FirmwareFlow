import "@xyflow/react/dist/style.css";
import "./styles.css";

import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { loadRecentProjects, saveRecentProjects, upsertRecentProject } from "./recentProjects";
import { HomePage } from "./pages/HomePage";
import { WorkflowPage } from "./pages/WorkflowPage";
import type { RecentProject, WorkflowLaunchIntent } from "./types/project";

type AppView = "home" | "workflow";

export default function App() {
  const [view, setView] = useState<AppView>("home");
  const [hasOpenWorkflow, setHasOpenWorkflow] = useState(false);
  const [launchIntent, setLaunchIntent] = useState<WorkflowLaunchIntent | null>(null);
  const [isChoosingProject, setIsChoosingProject] = useState(false);
  const [recentProjects, setRecentProjects] = useState<RecentProject[]>([]);

  useEffect(() => {
    void loadRecentProjects().then(setRecentProjects);
  }, []);

  const updateRecentProject = (project: RecentProject) => {
    setRecentProjects((current) => {
      const next = upsertRecentProject(current, project);
      void saveRecentProjects(next);
      return next;
    });
  };

  const removeRecentProject = (project: RecentProject) => {
    setRecentProjects((current) => {
      const next = current.filter((item) => item.workflowPath !== project.workflowPath);
      void saveRecentProjects(next);
      return next;
    });
  };

  const launchWorkflow = (intent: WorkflowLaunchIntent) => {
    setLaunchIntent(intent);
    setHasOpenWorkflow(true);
    setView("workflow");
  };

  const chooseAndOpenWorkflow = async () => {
    setIsChoosingProject(true);
    try {
      const path = await invoke<string | null>("choose_workflow_file_for_open");
      if (!path) return;
      launchWorkflow({ type: "path", path });
    } finally {
      setIsChoosingProject(false);
    }
  };

  return (
    <>
      {view === "home" ? (
        <HomePage
          recentProjects={recentProjects}
          hasOpenWorkflow={hasOpenWorkflow}
          isChoosingProject={isChoosingProject}
          onResumeWorkflow={() => setView("workflow")}
          onCloseProject={() => {
            setHasOpenWorkflow(false);
            setLaunchIntent(null);
            setView("home");
          }}
          onNewProject={() => launchWorkflow({ type: "new" })}
          onOpenProject={() => void chooseAndOpenWorkflow()}
          onOpenRecent={(project) => {
            if (project.missing) {
              window.alert(
                "Project file not found. Remove it from Recent Projects or open it again from disk.",
              );
              return;
            }
            launchWorkflow({ type: "recent", project });
          }}
          onUseTemplate={(templateId) => launchWorkflow({ type: "template", templateId })}
          onRemoveRecentProject={removeRecentProject}
        />
      ) : null}
      {hasOpenWorkflow ? (
        <div style={{ display: view === "workflow" ? "contents" : "none" }}>
          <WorkflowPage
            isActive={view === "workflow"}
            launchIntent={launchIntent}
            onLaunchIntentConsumed={() => setLaunchIntent(null)}
            onRecentProjectChange={updateRecentProject}
            onBackHome={() => setView("home")}
            onCloseProject={() => {
              setHasOpenWorkflow(false);
              setLaunchIntent(null);
              setView("home");
            }}
          />
        </div>
      ) : null}
    </>
  );
}
