import type { RecentProject } from "./types/project";
import { readMigratedStorageValue } from "./storage";

const RECENT_PROJECTS_KEY = "firmwareflow.recentProjects";
const LEGACY_RECENT_PROJECTS_KEY = "tool-firmware-editor.recentProjects";
const MAX_RECENT_PROJECTS = 20;

function parseRecentProjects(value: string | null): RecentProject[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is RecentProject => {
      return (
        typeof item === "object" &&
        item !== null &&
        typeof item.workflowPath === "string" &&
        typeof item.name === "string"
      );
    });
  } catch {
    return [];
  }
}

export async function loadRecentProjects(): Promise<RecentProject[]> {
  return parseRecentProjects(
    readMigratedStorageValue(RECENT_PROJECTS_KEY, LEGACY_RECENT_PROJECTS_KEY),
  );
}

export async function saveRecentProjects(projects: RecentProject[]): Promise<void> {
  window.localStorage.setItem(RECENT_PROJECTS_KEY, JSON.stringify(projects));
}

export function upsertRecentProject(
  projects: RecentProject[],
  project: RecentProject,
): RecentProject[] {
  const deduped = projects.filter((item) => item.workflowPath !== project.workflowPath);
  const next = [project, ...deduped];
  const pinned = next.filter((item) => item.pinned);
  const unpinned = next.filter((item) => !item.pinned);
  return [...pinned, ...unpinned].slice(0, MAX_RECENT_PROJECTS);
}
