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
import { MoreMenu } from "../components/MoreMenu";
import { LicensePanel } from "../components/LicensePanel";
import { ToolchainPanel } from "../components/ToolchainPanel";
import { useI18n } from "../i18n";
import type { RecentProject } from "../types/project";
import type { WorkflowTemplateId } from "../workflowTemplates";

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

type TemplateSelectionId = "empty" | WorkflowTemplateId;

type TemplateDoc = {
  id: TemplateSelectionId;
  name: string;
  title: string;
  summary: string;
  sections: Array<{
    title: string;
    body: string[];
    code?: string;
  }>;
};

type TemplateGroup = {
  name: string;
  templates: TemplateDoc[];
};

const templateGroups: TemplateGroup[] = [
  {
    name: "General",
    templates: [
      {
        id: "empty",
        name: "empty_project",
        title: "Create Empty Project",
        summary:
          "Start from a clean workflow project with no predefined steps. Use this when the project structure is known and the workflow should be assembled manually.",
        sections: [
          {
            title: "Overview",
            body: [
              "The empty template creates a blank workflow canvas and keeps project generation settings ready for later export.",
              "It is the right starting point when you do not want Boot/App, CRC, or DLL example nodes to be inserted automatically.",
            ],
          },
          {
            title: "Workflow Structure",
            body: ["No steps are created by default. Add Input, processing, and Output steps from the workflow editor."],
            code: "Empty workflow -> add steps manually",
          },
          {
            title: "Recommended Use",
            body: [
              "Use this for production workflows where the required sequence is already defined outside the built-in examples.",
              "After creation, save the workflow and choose an output folder before generating the C project.",
            ],
          },
        ],
      },
    ],
  },
  {
    name: "Firmware",
    templates: [
      {
        id: "boot-app-pack",
        name: "boot_app_pack",
        title: "Boot + App Package Workflow",
        summary:
          "Create a generated project that accepts Boot and App firmware images, merges them, and exports the packaged result through a CLI output path.",
        sections: [
          {
            title: "Overview",
            body: [
              "This template is the smallest useful packaging workflow for Boot/App integration.",
              "It creates two input nodes, one merge step, and one output node. The generated project calls the file-based DLL APIs in single-step mode.",
            ],
          },
          {
            title: "Workflow Structure",
            body: ["Input Boot and Input App feed a Merge step. The merged image is then passed to an Output step."],
            code: "Input1 -> Merge(file1)\nInput2 -> Merge(file2)\nMerge  -> Output1",
          },
          {
            title: "Generated CLI Contract",
            body: [
              "Argument 0 is the Boot image path.",
              "Argument 1 is the App image path.",
              "Argument 2 is the final output path.",
            ],
          },
        ],
      },
      {
        id: "post-build",
        name: "post_build_crc_fill",
        title: "Post-build Fill + CRC Workflow",
        summary:
          "Prepare a post-build project that fills image gaps, calculates CRC32 over the selected range, and exports the processed image.",
        sections: [
          {
            title: "Overview",
            body: [
              "This template is intended for IDE post-build hooks and repeatable release image processing.",
              "It keeps the sequence explicit: load input, fill missing bytes, calculate CRC, then export.",
            ],
          },
          {
            title: "Workflow Structure",
            body: ["The generated workflow uses a linear chain so it is easy to inspect and edit after creation."],
            code: "Input -> Fill gaps -> CRC32 insert -> Output",
          },
          {
            title: "Default Parameters",
            body: [
              "Fill uses the step defaults from the workflow editor.",
              "CRC range and write address remain editable in the inspector after the project is created.",
            ],
          },
        ],
      },
    ],
  },
  {
    name: "DLL",
    templates: [
      {
        id: "cmake-dll-generator",
        name: "cmake_dll_generator",
        title: "CMake DLL Generator Example",
        summary:
          "Create a compact generated CMake project around DLL-facing APIs, starting from an input image and a CRC processing step.",
        sections: [
          {
            title: "Overview",
            body: [
              "This template demonstrates how a workflow becomes a generated C project that links against tool-firmware-editor.dll.",
              "It is useful as a starting point when integrating the DLL into another build system.",
            ],
          },
          {
            title: "Workflow Structure",
            body: ["The template keeps only the minimum nodes required to show input, API processing, and output."],
            code: "Input image -> tool_firmware_editor_crc_file -> Output image",
          },
          {
            title: "Project Output",
            body: [
              "Generated files include main.c, CMakeLists.txt, workflow.ffc, and helper batch scripts.",
              "The project remains editable in the visual workflow after creation.",
            ],
          },
        ],
      },
    ],
  },
  {
    name: "Security",
    templates: [
      {
        id: "sha256-digest",
        name: "sha256_digest_export",
        title: "SHA256 Digest Export",
        summary:
          "Calculate SHA256 over a firmware image range and export the 32-byte digest as a binary artifact.",
        sections: [
          {
            title: "Overview",
            body: [
              "Use this template when a build pipeline needs a standalone digest for a manifest, signing service, or verification step.",
              "The hash range can be changed in the SHA256 step after the project is created.",
            ],
          },
          {
            title: "Workflow Structure",
            body: ["The firmware image remains unchanged; the workflow exports only the digest artifact."],
            code: "Input image -> SHA256 Bin -> Output digest.bin",
          },
          {
            title: "Generated CLI Contract",
            body: ["Argument 0 is the firmware image path.", "Argument 1 is the output digest path."],
          },
        ],
      },
      {
        id: "hmac-sha256",
        name: "hmac_sha256_export",
        title: "HMAC-SHA256 Firmware Authentication",
        summary:
          "Calculate a 32-byte HMAC-SHA256 over a firmware range and export the MAC as a binary artifact.",
        sections: [
          {
            title: "Overview",
            body: [
              "This example demonstrates symmetric firmware authentication using a Hex-encoded HMAC key.",
              "The included key is a public test value and must be replaced for production use.",
            ],
          },
          {
            title: "Workflow Structure",
            body: ["The selected address range is read from the image and authenticated without modifying the source image."],
            code: "Input image -> HMAC-SHA256 -> Output hmac.bin",
          },
          {
            title: "Generated CLI Contract",
            body: ["Argument 0 is the firmware image path.", "Argument 1 is the output HMAC path."],
          },
        ],
      },
      {
        id: "rsa-pkcs1-v15-sign",
        name: "rsa_pkcs1_v15_sign",
        title: "RSA PKCS#1 v1.5 Firmware Signing",
        summary:
          "Sign the demonstration firmware with the included RSA private key and export a binary PKCS#1 v1.5 signature.",
        sections: [
          {
            title: "Included Examples",
            body: [
              "The generated project includes firmware.bin plus a matching 2048-bit RSA public/private key pair.",
              "The private key is wired into the run script. Use rsa_public.pem to verify the generated signature.",
            ],
          },
          {
            title: "Workflow Structure",
            body: ["The firmware and private-key paths are supplied as separate CLI inputs."],
            code: "Firmware + RSA private key -> PKCS#1 v1.5 Sign -> signature.bin",
          },
          {
            title: "Security Notice",
            body: ["The bundled key pair is public test material. Never use it to sign production firmware."],
          },
        ],
      },
      {
        id: "rsa-pss-sign",
        name: "rsa_pss_sign",
        title: "RSA-PSS Firmware Signing",
        summary:
          "Sign the demonstration firmware with RSA-PSS and the included test key pair, then export the signature as binary.",
        sections: [
          {
            title: "Included Examples",
            body: [
              "The generated project includes firmware.bin, rsa_private.pem, and its matching rsa_public.pem.",
              "All example paths are already populated in workflow.ffc and the generated run script.",
            ],
          },
          {
            title: "Workflow Structure",
            body: ["RSA-PSS hashes the selected firmware range with SHA256 before signing it."],
            code: "Firmware + RSA private key -> RSA-PSS Sign -> signature.bin",
          },
          {
            title: "Security Notice",
            body: ["Replace the bundled test key before adapting this workflow for a real release process."],
          },
        ],
      },
    ],
  },
  {
    name: "AES",
    templates: [
      {
        id: "aes-cmac",
        name: "aes_cmac_export",
        title: "AES-CMAC Firmware Authentication",
        summary:
          "Calculate a 16-byte AES-CMAC over a firmware range and export the MAC as a binary artifact.",
        sections: [
          {
            title: "Overview",
            body: [
              "This example uses a 128-bit demonstration key and the default image range.",
              "Replace the key and range with production values before generating a release workflow.",
            ],
          },
          {
            title: "Workflow Structure",
            body: ["The image is loaded once, authenticated, and the resulting MAC is written to the CLI output path."],
            code: "Input image -> AES-CMAC -> Output mac.bin",
          },
          {
            title: "Key Format",
            body: ["The key is a Hex string. AES-128, AES-192, and AES-256 key lengths are supported."],
          },
        ],
      },
      {
        id: "aes-ctr",
        name: "aes_ctr_binary",
        title: "AES-CTR Binary Encrypt / Decrypt",
        summary:
          "Apply AES-CTR to raw binary data. Running the generated project again with the same key and IV restores the original bytes.",
        sections: [
          {
            title: "Overview",
            body: [
              "AES-CTR uses the same operation for encryption and decryption.",
              "This template processes raw binary bytes and does not preserve HEX or SREC address records.",
            ],
          },
          {
            title: "Workflow Structure",
            body: ["The input binary is transformed with the demonstration AES-128 key and 16-byte counter value."],
            code: "Input binary -> AES-CTR -> Output binary",
          },
          {
            title: "Key and IV",
            body: [
              "Replace both demonstration values before production use.",
              "The AES key must be 16, 24, or 32 bytes and the IV must be exactly 16 bytes.",
            ],
          },
        ],
      },
      {
        id: "aes-cbc",
        name: "aes_cbc_binary",
        title: "AES-CBC Binary Encrypt / Decrypt",
        summary:
          "Encrypt or decrypt block-aligned binary data using AES-CBC with a 16-byte IV and no padding.",
        sections: [
          {
            title: "Overview",
            body: [
              "Choose encrypt or decrypt in the AES-CBC step inspector.",
              "No padding is added or removed, so the input size must be a multiple of 16 bytes.",
            ],
          },
          {
            title: "Workflow Structure",
            body: ["The template uses demonstration AES-128 key and IV values that must be replaced for production."],
            code: "Input binary -> AES-CBC -> Output binary",
          },
        ],
      },
      {
        id: "aes-ecb",
        name: "aes_ecb_binary",
        title: "AES-ECB Binary Encrypt / Decrypt",
        summary:
          "Encrypt or decrypt block-aligned binary data using AES-ECB without padding or an IV.",
        sections: [
          {
            title: "Compatibility Use",
            body: [
              "ECB exposes repeated plaintext patterns and should only be used for compatibility with an existing protocol or device.",
              "No padding is added or removed, so the input size must be a multiple of 16 bytes.",
            ],
          },
          {
            title: "Workflow Structure",
            body: ["Choose encrypt or decrypt in the step inspector and replace the demonstration key before production use."],
            code: "Input binary -> AES-ECB -> Output binary",
          },
        ],
      },
    ],
  },
];

const flattenedTemplates = templateGroups.flatMap((group) => group.templates);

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
  const [collapsedTemplateGroups, setCollapsedTemplateGroups] = useState<Set<string>>(() => new Set());
  const selectedTemplate = useMemo(
    () => flattenedTemplates.find((template) => template.id === selectedTemplateId) ?? flattenedTemplates[0],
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

  async function handleNewProject() {
    setViewMode("templates");
  }

  async function handleOpenProject() {
    onOpenProject();
  }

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
          onClick={() => void handleNewProject()}
        >
          <Plus size={24} />
          <span>New</span>
        </button>
        <button className="home-rail-button" onClick={() => void handleOpenProject()}>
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
            <strong>tool-firmware-editor</strong>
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
              <button className="primary-action" onClick={() => void handleNewProject()}>
                <Plus size={18} />
                <span>{t("newProject")}</span>
              </button>
              <button className="secondary-action" onClick={() => void handleOpenProject()}>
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
                          : `${project.stepCount} ${t("stepSuffix")} \u00b7 ${project.linkCount} ${t("linkSuffix")} \u00b7 ${project.executionMode}`}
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
                  <strong>{recentProjects.length > 0 ? t("noMatchingProjects") : t("noRecentProjects")}</strong>
                  <span>
                    {recentProjects.length > 0 ? t("tryAnotherKeyword") : t("createOrOpenHint")}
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
            {templateGroups.map((group) => (
              <div
                className={`template-group${collapsedTemplateGroups.has(group.name) ? " is-collapsed" : ""}`}
                key={group.name}
              >
                <button className="template-group-title" onClick={() => toggleTemplateGroup(group.name)}>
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
      ) : viewMode === "toolchain" ? <ToolchainPanel /> : <LicensePanel />}
      {isChoosingProject ? (
        <div className="home-loading-overlay" role="status" aria-live="polite">
          <span className="home-loading-spinner" />
        </div>
      ) : null}
      </div>
    </div>
  );
}
