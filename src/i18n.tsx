import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { readMigratedStorageValue } from "./storage";

export type Locale = "en" | "zh";

const STORAGE_KEY = "firmwareflow.locale";
const LEGACY_STORAGE_KEY = "tool-firmware-editor.locale";

const MESSAGES = {
  en: {
    // More menu
    more: "More",
    version: "Version",
    language: "Language",
    languageEnglish: "English",
    languageChinese: "中文",

    // Home page
    appSubtitle: "Firmware workflow studio",
    welcomeBadge: "Workflow Studio",
    welcomeTitle: "Build firmware packaging workflows.",
    welcomeBody:
      "Create visual workflows for Boot/App integration, CMake project generation and IDE post-build automation.",
    newProject: "New Project",
    openProject: "Open Project",
    importWorkflow: "Import .ffc Project",
    quickTemplates: "Quick Templates",
    quickTemplatesHint: "Start from a focused workflow shape.",
    templateBootAppDesc: "Start from an input-to-output packaging flow.",
    templateCmakeDllDesc: "Prepare a CMake project with an embedded static core.",
    recentProjects: "Recent Projects",
    recentProjectsHint: "Continue editing an existing firmware workflow.",
    filterRecent: "Filter recent projects",
    open: "Open",
    remove: "Remove",
    projectFileNotFound: "Project file not found",
    noMatchingProjects: "No matching projects",
    tryAnotherKeyword: "Try another keyword.",
    noRecentProjects: "No recent projects",
    createOrOpenHint: "Create or open a workflow project to get started.",
    today: "Today",
    stepSuffix: "step(s)",
    linkSuffix: "link(s)",

    // Workflow top bar
    backHome: "Back to home (project stays open)",
    closeProject: "Close project",
    confirmCloseProject: "Workflow has unsaved changes. Close the project anyway?",
    confirmReplaceProject:
      "Current project has unsaved changes. Opening another workflow will discard them. Continue?",
    confirmImportWorkflow:
      "Importing this .ffc will replace the current workflow layout, steps, connections, and execution mode. The current project name, output folder, and project file will be kept. Continue?",
    resumeWorkspace: "Back to workspace",
    undo: "Undo",
    redo: "Redo",
    autoLayout: "Auto-arrange workflow layout",
    resetWorkflow: "Reset workflow",
    importWorkflowFile: "Import workflow layout",
    saveWorkflowFile: "Save workflow",
    saved: "Saved",
    unsavedChanges: "Unsaved changes",
    canvasLocked: "Canvas locked",
    workflowLabel: "Workflow",
    outputLabel: "Output",
    chooseOutputHint: "Choose an output folder for generated project files.",

    // Inspector
    stepTab: "Step",
    projectTab: "Project",
    selectedStep: "Selected Step",
    selectedLink: "Selected Link",
    parameters: "Parameters",
    nameLabel: "Name",
    typeLabel: "Type",
    duplicateStep: "Duplicate selected step",
    deleteStep: "Delete selected step",
    emptyInspector: "Select a step or link on the canvas to edit its settings.",
    projectSection: "Project",
    exportSection: "Export",
    ideSection: "IDE Integration",
    projectNameLabel: "Project Name",
    executionMode: "Execution Mode",
    singleStep: "Single-step",
    oneShot: "One-shot",
    modeHintSingleStep: "Run each step as a file-based operation and persist step outputs.",
    modeHintOneShot:
      "Load images once, keep artifacts in memory, and export files only with Output steps.",
    workflowJson: "Project File (.ffc)",
    outputFolder: "Output Folder",
    notSelected: "Not selected",
    browse: "Browse",
    shareCopy: "Share Copy",
    shareCopyHint: "Save a privacy-cleaned copy without local paths or literal keys.",
    shareCopySaved: "Privacy-cleaned copy saved to",
    generate: "Generate",
    generating: "Generating",
    generateOutput: "Generate Output",
    chooseGenerateMode: "Choose what to generate",
    sourceProject: "Source Project",
    sourceProjectHint: "Export C sources and CMake files for manual compilation.",
    executablePackage: "Executable",
    executablePackageHint: "Build the project now with CMake and Ninja.",
    generatingSource: "Generating source project",
    generatingSourceHint: "Writing the CMake project and workflow files.",
    buildingExecutable: "Building executable",
    buildingExecutableHint: "Please wait while CMake and Ninja create the executable.",
    cancel: "Cancel",
    ideHint: "Post-build command helpers for generated projects.",
    copyMdkCommand: "Copy MDK Command",
    copyIarCommand: "Copy IAR Command",
  },
  zh: {
    // More menu
    more: "更多",
    version: "版本",
    language: "语言",
    languageEnglish: "English",
    languageChinese: "中文",

    // Home page
    appSubtitle: "固件工作流工作室",
    welcomeBadge: "工作流工作室",
    welcomeTitle: "构建固件打包工作流。",
    welcomeBody: "以可视化方式编排 Boot/App 合并、CMake 工程生成和 IDE 编译后处理。",
    newProject: "新建工程",
    openProject: "打开工程",
    importWorkflow: "导入 .ffc 工程",
    quickTemplates: "快速模板",
    quickTemplatesHint: "从一个典型的工作流形态开始。",
    templateBootAppDesc: "从输入到输出的打包流程开始。",
    templateCmakeDllDesc: "生成内嵌静态处理核心的 CMake 工程。",
    recentProjects: "最近工程",
    recentProjectsHint: "继续编辑已有的固件工作流。",
    filterRecent: "筛选最近工程",
    open: "打开",
    remove: "移除",
    projectFileNotFound: "工程文件不存在",
    noMatchingProjects: "没有匹配的工程",
    tryAnotherKeyword: "换个关键词试试。",
    noRecentProjects: "暂无最近工程",
    createOrOpenHint: "新建或打开一个工作流工程即可开始。",
    today: "今天",
    stepSuffix: "个步骤",
    linkSuffix: "条连线",

    // Workflow top bar
    backHome: "返回主页（工程保持打开）",
    closeProject: "关闭工程",
    confirmCloseProject: "工作流有未保存的更改，仍要关闭工程吗？",
    confirmReplaceProject: "当前工程有未保存的更改，打开其他工作流将丢弃这些更改。继续？",
    confirmImportWorkflow:
      "导入此 .ffc 将覆盖当前工作流的布局、步骤、连线和执行模式，但会保留当前工程名称、输出目录和工程文件路径。是否继续？",
    resumeWorkspace: "返回工作区",
    undo: "撤销",
    redo: "重做",
    autoLayout: "自动排列工作流布局",
    resetWorkflow: "重置工作流",
    importWorkflowFile: "导入工作流布局",
    saveWorkflowFile: "保存工作流",
    saved: "已保存",
    unsavedChanges: "有未保存的更改",
    canvasLocked: "画布已锁定",
    workflowLabel: "工作流",
    outputLabel: "输出",
    chooseOutputHint: "请选择生成工程文件的输出文件夹。",

    // Inspector
    stepTab: "步骤",
    projectTab: "工程",
    selectedStep: "选中的步骤",
    selectedLink: "选中的连线",
    parameters: "参数",
    nameLabel: "名称",
    typeLabel: "类型",
    duplicateStep: "复制选中的步骤",
    deleteStep: "删除选中的步骤",
    emptyInspector: "在画布上选择一个步骤或连线以编辑其设置。",
    projectSection: "工程",
    exportSection: "导出",
    ideSection: "IDE 集成",
    projectNameLabel: "工程名称",
    executionMode: "执行模式",
    singleStep: "单步模式",
    oneShot: "一次性模式",
    modeHintSingleStep: "每个步骤作为独立的文件操作运行，并保留中间输出。",
    modeHintOneShot: "镜像只加载一次并保留在内存中，仅由 Output 步骤导出文件。",
    workflowJson: "工程文件（.ffc）",
    outputFolder: "输出文件夹",
    notSelected: "未选择",
    browse: "浏览",
    shareCopy: "分享副本",
    shareCopyHint: "保存不含本机路径和明文密钥的隐私副本。",
    shareCopySaved: "隐私副本已保存到",
    generate: "生成",
    generating: "生成中",
    generateOutput: "生成内容",
    chooseGenerateMode: "请选择生成方式",
    sourceProject: "源码工程",
    sourceProjectHint: "导出 C 源码和 CMake 工程，由用户自行编译。",
    executablePackage: "可执行程序",
    executablePackageHint: "立即使用 CMake 和 Ninja 编译生成 EXE。",
    generatingSource: "正在生成源码工程",
    generatingSourceHint: "正在写入 CMake 工程和工作流文件。",
    buildingExecutable: "正在编译可执行程序",
    buildingExecutableHint: "请等待 CMake 和 Ninja 完成编译。",
    cancel: "取消",
    ideHint: "为生成的工程提供编译后命令辅助。",
    copyMdkCommand: "复制 MDK 命令",
    copyIarCommand: "复制 IAR 命令",
  },
} as const;

export type MessageKey = keyof (typeof MESSAGES)["en"];

type I18nValue = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: MessageKey) => string;
};

const I18nContext = createContext<I18nValue | null>(null);

function loadStoredLocale(): Locale {
  try {
    return readMigratedStorageValue(STORAGE_KEY, LEGACY_STORAGE_KEY) === "zh" ? "zh" : "en";
  } catch {
    return "en";
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(loadStoredLocale);

  const value = useMemo<I18nValue>(
    () => ({
      locale,
      setLocale: (next: Locale) => {
        setLocaleState(next);
        try {
          window.localStorage.setItem(STORAGE_KEY, next);
        } catch {
          // Persisting the preference is best-effort.
        }
      },
      t: (key: MessageKey) => MESSAGES[locale][key],
    }),
    [locale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const context = useContext(I18nContext);
  if (!context) {
    throw new Error("useI18n must be used within I18nProvider");
  }
  return context;
}
