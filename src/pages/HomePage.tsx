import "./HomePage.css";

import {
  ArrowRight,
  ChevronDown,
  Clock3,
  FileCode2,
  FolderOpen,
  FolderX,
  Home as HomeIcon,
  LayoutTemplate,
  Plus,
  Search,
  ScrollText,
  Settings,
  Wrench,
} from "lucide-react";
import { useMemo, useState } from "react";
import { LicensePanel } from "../components/LicensePanel";
import { MoreMenu } from "../components/MoreMenu";
import { ToolchainPanel } from "../components/ToolchainPanel";
import { useI18n } from "../i18n";
import type { RecentProject } from "../types/project";
import {
  WORKFLOW_TEMPLATE_GROUPS,
  type TemplateSelectionId,
} from "../workflowTemplates";

type HomePageProps = {
  recentProjects: RecentProject[];
  hasOpenWorkflow?: boolean;
  isChoosingProject?: boolean;
  onResumeWorkflow?: () => void;
  onCloseProject?: () => void;
  onNewProject: () => void;
  onOpenProject: () => void;
  onOpenRecent: (project: RecentProject) => void;
  onUseTemplate: (templateId: string) => void;
  onRemoveRecentProject?: (project: RecentProject) => void;
};

const flattenedTemplates = WORKFLOW_TEMPLATE_GROUPS.flatMap((group) => group.templates);

const formatRecentTime = (timestamp: number, todayLabel: string) => {
  const date = new Date(timestamp);
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const time = new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);

  if (isToday) {
    return `${todayLabel} ${time}`;
  }

  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
};

export function HomePage({
  recentProjects,
  hasOpenWorkflow,
  isChoosingProject,
  onResumeWorkflow,
  onCloseProject,
  onNewProject,
  onOpenProject,
  onOpenRecent,
  onUseTemplate,
  onRemoveRecentProject,
}: HomePageProps) {
  const { t } = useI18n();
  const [viewMode, setViewMode] = useState<"home" | "templates" | "toolchain" | "license">("home");
  const [keyword, setKeyword] = useState("");
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState<TemplateSelectionId>("empty");
  const [collapsedTemplateGroups, setCollapsedTemplateGroups] = useState<Set<string>>(
    () => new Set(),
  );
  const selectedTemplate = useMemo(
    () =>
      flattenedTemplates.find((template) => template.id === selectedTemplateId) ??
      flattenedTemplates[0],
    [selectedTemplateId],
  );
  const filteredProjects = useMemo(() => {
    const normalizedKeyword = keyword.trim().toLowerCase();
    if (!normalizedKeyword) return recentProjects;
    return recentProjects.filter((project) => {
      const text = `${project.name} ${project.workflowPath} ${project.projectDir}`.toLowerCase();
      return text.includes(normalizedKeyword);
    });
  }, [keyword, recentProjects]);

  function handleCloseProject() {
    const confirmed = window.confirm(t("confirmCloseProject"));
    if (!confirmed) return;
    onCloseProject?.();
  }

  function toggleTemplateGroup(groupName: string) {
    setCollapsedTemplateGroups((current) => {
      const next = new Set(current);
      if (next.has(groupName)) {
        next.delete(groupName);
      } else {
        next.add(groupName);
      }
      return next;
    });
  }

  function createSelectedTemplate() {
    if (selectedTemplate.id === "empty") {
      onNewProject();
      return;
    }
    onUseTemplate(selectedTemplate.id);
  }

  return (
    <div className="home-page">
      <nav className="home-rail" aria-label="Project navigation">
        <button
          className={`home-rail-button${viewMode === "home" ? " is-active" : ""}`}
          onClick={() => setViewMode("home")}
        >
          <HomeIcon size={23} />
          <span>Home</span>
        </button>
        <button
          className={`home-rail-button${viewMode === "templates" ? " is-active" : ""}`}
          onClick={() => setViewMode("templates")}
        >
          <Plus size={24} />
          <span>New</span>
        </button>
        <button className="home-rail-button" onClick={onOpenProject}>
          <FolderOpen size={25} />
          <span>Open</span>
        </button>
        <button
          className={`home-rail-button${viewMode === "toolchain" ? " is-active" : ""}`}
          onClick={() => setViewMode("toolchain")}
        >
          <Wrench size={23} />
          <span>Toolchain</span>
        </button>
        <button
          className={`home-rail-button${viewMode === "license" ? " is-active" : ""}`}
          onClick={() => setViewMode("license")}
        >
          <ScrollText size={23} />
          <span>License</span>
        </button>
        <MoreMenu
          className="home-rail-more"
          placement="rail"
          trigger={
            <>
              <Settings size={24} />
              <span>More</span>
            </>
          }
        />
      </nav>

      <div className="home-content">
        <header className="home-titlebar">
          <div className="home-titlebar-text">
            <strong>FirmwareFlow</strong>
            <span>{t("appSubtitle")}</span>
          </div>
          <div className="home-titlebar-actions">
            {hasOpenWorkflow ? (
              <>
                <button className="resume-workspace" onClick={onResumeWorkflow}>
                  <span>{t("resumeWorkspace")}</span>
                  <ArrowRight size={16} />
                </button>
                <button className="close-workspace" onClick={handleCloseProject}>
                  <span>{t("closeProject")}</span>
                  <FolderX size={16} />
                </button>
              </>
            ) : null}
          </div>
        </header>

        {viewMode === "home" ? (
          <main className="home-layout">
            <section className="start-panel">
              <div className="start-actions">
                <button className="primary-action" onClick={() => setViewMode("templates")}>
                  <Plus size={18} />
                  <span>{t("newProject")}</span>
                </button>
                <button className="secondary-action" onClick={onOpenProject}>
                  <FolderOpen size={18} />
                  <span>{t("openProject")}</span>
                </button>
              </div>

              <div className="welcome-block">
                <span className="welcome-badge">{t("welcomeBadge")}</span>
                <h1>{t("welcomeTitle")}</h1>
                <p>{t("welcomeBody")}</p>
              </div>
            </section>

            <section className="recent-panel">
              <div className="recent-header">
                <div>
                  <strong>{t("recentProjects")}</strong>
                  <span>{t("recentProjectsHint")}</span>
                </div>
              </div>

              <label className="recent-search">
                <Search size={17} />
                <input
                  value={keyword}
                  onChange={(event) => setKeyword(event.target.value)}
                  placeholder={t("filterRecent")}
                />
              </label>

              <div className="recent-list">
                {filteredProjects.length > 0 ? (
                  filteredProjects.map((project) => (
                    <div
                      className={`recent-card${project.missing ? " is-missing" : ""}${
                        selectedProjectId === project.id ? " is-selected" : ""
                      }`}
                      key={project.id}
                      role="button"
                      tabIndex={0}
                      aria-pressed={selectedProjectId === project.id}
                      onClick={() => setSelectedProjectId(project.id)}
                      onDoubleClick={() => onOpenRecent(project)}
                      onKeyDown={(event) => {
                        if (event.key !== "Enter" && event.key !== " ") return;
                        event.preventDefault();
                        onOpenRecent(project);
                      }}
                    >
                      <span className="recent-card-main">
                        <strong className="recent-name">{project.name}</strong>
                        <span className="recent-path">{project.workflowPath}</span>
                        <span className="recent-meta">
                          {project.missing
                            ? t("projectFileNotFound")
                            : `${project.stepCount} ${t("stepSuffix")} · ${project.linkCount} ${t("linkSuffix")} · ${project.executionMode}`}
                        </span>
                      </span>
                      <span className="recent-card-side">
                        <span>
                          <Clock3 size={14} />
                          {formatRecentTime(project.lastOpenedAt, t("today"))}
                        </span>
                        <span className="recent-card-actions">
                          <button
                            className="recent-open"
                            onClick={(event) => {
                              event.stopPropagation();
                              onOpenRecent(project);
                            }}
                          >
                            {t("open")}
                          </button>
                          <button
                            className="recent-remove"
                            onClick={(event) => {
                              event.stopPropagation();
                              onRemoveRecentProject?.(project);
                            }}
                          >
                            {t("remove")}
                          </button>
                        </span>
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="empty-recent">
                    <strong>
                      {recentProjects.length > 0
                        ? t("noMatchingProjects")
                        : t("noRecentProjects")}
                    </strong>
                    <span>
                      {recentProjects.length > 0
                        ? t("tryAnotherKeyword")
                        : t("createOrOpenHint")}
                    </span>
                  </div>
                )}
              </div>
            </section>
          </main>
        ) : viewMode === "templates" ? (
          <main className="home-layout template-layout">
            <section className="template-browser-panel">
              <div className="template-tree">
                {WORKFLOW_TEMPLATE_GROUPS.map((group) => (
                  <div
                    className={`template-group${
                      collapsedTemplateGroups.has(group.name) ? " is-collapsed" : ""
                    }`}
                    key={group.name}
                  >
                    <button
                      className="template-group-title"
                      onClick={() => toggleTemplateGroup(group.name)}
                    >
                      <ChevronDown size={13} />
                      <span>{group.name}</span>
                    </button>
                    {collapsedTemplateGroups.has(group.name) ? null : (
                      <div className="template-group-items">
                        {group.templates.map((template) => (
                          <button
                            className={`template-tree-item${
                              selectedTemplate.id === template.id ? " is-selected" : ""
                            }`}
                            key={template.id}
                            onClick={() => setSelectedTemplateId(template.id)}
                          >
                            <FileCode2 size={14} />
                            <span>{template.name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>

            <section className="template-preview-panel">
              <div className="template-preview-toolbar">
                <button className="primary-action" onClick={createSelectedTemplate}>
                  <LayoutTemplate size={16} />
                  <span>Create Project</span>
                </button>
              </div>

              <div className="template-preview-content">
                <h1>{selectedTemplate.title}</h1>
                <p className="template-summary">{selectedTemplate.summary}</p>
                {selectedTemplate.sections.map((section) => (
                  <section className="template-doc-section" key={section.title}>
                    <h2>{section.title}</h2>
                    {section.body.map((paragraph) => (
                      <p key={paragraph}>{paragraph}</p>
                    ))}
                    {section.code ? <pre>{section.code}</pre> : null}
                  </section>
                ))}
              </div>
            </section>
          </main>
        ) : viewMode === "toolchain" ? (
          <ToolchainPanel />
        ) : (
          <LicensePanel />
        )}
        {isChoosingProject ? (
          <div className="home-loading-overlay" role="status" aria-live="polite">
            <span className="home-loading-spinner" />
          </div>
        ) : null}
      </div>
    </div>
  );
}
