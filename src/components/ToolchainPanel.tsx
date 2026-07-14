import { invoke } from "@tauri-apps/api/core";
import {
  CheckCircle2,
  ExternalLink,
  FolderSearch,
  HardDriveDownload,
  LoaderCircle,
  MonitorCog,
  RefreshCw,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  getStoredToolchainSelection,
  loadCustomToolchainPaths,
  saveCustomToolchainPath,
  TOOLCHAIN_SELECTION_KEY,
  type BuildEnvironment,
  type CustomToolchainPathKey,
  type CustomToolchainPaths,
  type ToolchainSelection,
} from "../toolchain";

type ToolchainManifest = {
  generatedAt: string;
  cmake: string;
  ninja: string;
  gcc: string;
  openssl: string;
  fileCount: number;
  sizeBytes: number;
  archiveBytes: number;
};

type BundledToolchainStatus = {
  archiveAvailable: boolean;
  prepared: boolean;
  installRoot: string;
  manifest: ToolchainManifest | null;
};

const toolLinks = [
  { id: "cmake", name: "CMake", purpose: "Configure generated C projects" },
  { id: "ninja", name: "Ninja", purpose: "Run compact incremental builds" },
  { id: "msys2", name: "MSYS2 / MinGW-w64", purpose: "Provide GCC and Windows runtime headers" },
  { id: "openssl", name: "OpenSSL", purpose: "Provide the static cryptography implementation" },
];

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "Unavailable";
  return `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
}

export function ToolchainPanel() {
  const [selection, setSelection] = useState<ToolchainSelection>(getStoredToolchainSelection);
  const [customPaths, setCustomPaths] = useState<CustomToolchainPaths>(loadCustomToolchainPaths);
  const [environment, setEnvironment] = useState<BuildEnvironment | null>(null);
  const [bundle, setBundle] = useState<BundledToolchainStatus | null>(null);
  const [busyAction, setBusyAction] = useState<"refresh" | "system" | "bundled" | "custom" | null>(null);
  const [feedback, setFeedback] = useState("Choose the environment used when Generate builds an executable.");

  const detect = async (nextSelection: ToolchainSelection, nextCustomPaths = customPaths) => {
    return invoke<BuildEnvironment>("detect_build_environment", {
      selection: nextSelection,
      customPaths: nextCustomPaths,
    });
  };

  const refresh = async () => {
    setBusyAction("refresh");
    try {
      const [nextBundle, nextEnvironment] = await Promise.all([
        invoke<BundledToolchainStatus>("get_bundled_toolchain_status"),
        detect(selection),
      ]);
      setBundle(nextBundle);
      setEnvironment(nextEnvironment);
      setFeedback(nextEnvironment.message);
    } catch (error) {
      setFeedback(String(error));
    } finally {
      setBusyAction(null);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const selectSystem = async () => {
    setBusyAction("system");
    try {
      const result = await detect("system");
      setEnvironment(result);
      setFeedback(result.message);
      if (result.ready) {
        window.localStorage.setItem(TOOLCHAIN_SELECTION_KEY, "system");
        setSelection("system");
      }
    } catch (error) {
      setFeedback(String(error));
    } finally {
      setBusyAction(null);
    }
  };

  const selectBundled = async () => {
    setBusyAction("bundled");
    const isPrepared = bundle?.prepared === true;
    setFeedback(
      isPrepared
        ? "Switching to the prepared bundled subset."
        : "Preparing the bundled subset. This one-time extraction may take a few minutes.",
    );
    try {
      const result = isPrepared
        ? await detect("bundled")
        : await invoke<BuildEnvironment>("prepare_bundled_toolchain");
      const nextBundle = await invoke<BundledToolchainStatus>("get_bundled_toolchain_status");
      setBundle(nextBundle);
      setEnvironment(result);
      window.localStorage.setItem(TOOLCHAIN_SELECTION_KEY, "bundled");
      setSelection("bundled");
      setFeedback(isPrepared ? "Prepared bundled toolchain selected." : "Bundled toolchain is prepared and selected.");
    } catch (error) {
      setFeedback(String(error));
    } finally {
      setBusyAction(null);
    }
  };

  const selectCustom = async () => {
    setSelection("custom");
    setBusyAction("custom");
    try {
      const result = await detect("custom");
      setEnvironment(result);
      setFeedback(result.message);
      if (result.ready) {
        window.localStorage.setItem(TOOLCHAIN_SELECTION_KEY, "custom");
      }
    } catch (error) {
      setFeedback(String(error));
    } finally {
      setBusyAction(null);
    }
  };

  const chooseCustomTool = async (key: CustomToolchainPathKey) => {
    setSelection("custom");
    setBusyAction("custom");
    try {
      const path = await invoke<string | null>("choose_toolchain_file", {
        tool: key,
        currentPath: customPaths[key] || null,
      });
      if (!path) {
        setFeedback("Tool selection canceled.");
        return;
      }
      const nextPaths = { ...customPaths, [key]: path };
      setCustomPaths(nextPaths);
      saveCustomToolchainPath(key, path);
      const result = await detect("custom", nextPaths);
      setEnvironment(result);
      setFeedback(result.message);
      if (result.ready) {
        window.localStorage.setItem(TOOLCHAIN_SELECTION_KEY, "custom");
      }
    } catch (error) {
      setFeedback(String(error));
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <main className="toolchain-page">
      <header className="toolchain-heading">
        <div>
          <span>BUILD ENVIRONMENT</span>
          <h1>Toolchain</h1>
          <p>Select CMake, Ninja, and GCC. OpenSSL is always supplied by the app.</p>
        </div>
        <button className="toolchain-refresh" onClick={() => void refresh()} disabled={busyAction !== null}>
          <RefreshCw size={16} className={busyAction === "refresh" ? "spinning" : ""} />
          Refresh status
        </button>
      </header>

      <section className="toolchain-selection" aria-label="Toolchain selection">
        <button className={`toolchain-choice${selection === "system" ? " is-selected" : ""}`} onClick={() => void selectSystem()} disabled={busyAction !== null}>
          <MonitorCog size={22} />
          <span>
            <strong>System environment</strong>
            <small>Use CMake, Ninja, and GCC already available on this PC with packaged OpenSSL.</small>
          </span>
          {selection === "system" ? <CheckCircle2 size={18} /> : busyAction === "system" ? <LoaderCircle size={18} className="spinning" /> : null}
        </button>
        <button className={`toolchain-choice${selection === "bundled" ? " is-selected" : ""}`} onClick={() => void selectBundled()} disabled={busyAction !== null || bundle?.archiveAvailable === false}>
          <HardDriveDownload size={22} />
          <span>
            <strong>Bundled subset</strong>
            <small>Expanded once, then cached and reused whenever you switch back.</small>
          </span>
          {selection === "bundled" ? <CheckCircle2 size={18} /> : busyAction === "bundled" ? <LoaderCircle size={18} className="spinning" /> : null}
        </button>
        <button className={`toolchain-choice${selection === "custom" ? " is-selected" : ""}`} onClick={() => void selectCustom()} disabled={busyAction !== null}>
          <FolderSearch size={22} />
          <span>
            <strong>Custom paths</strong>
            <small>Choose CMake, Ninja, and GCC separately. OpenSSL is supplied automatically.</small>
          </span>
          {selection === "custom" ? <CheckCircle2 size={18} /> : busyAction === "custom" ? <LoaderCircle size={18} className="spinning" /> : null}
        </button>
      </section>

      {selection === "custom" ? (
        <section className="custom-toolchain-paths" aria-label="Custom tool paths">
          {([
            ["cmake", "CMake", "cmake.exe"],
            ["ninja", "Ninja", "ninja.exe"],
            ["compiler", "GCC", "gcc.exe"],
          ] as const).map(([key, label, fileName]) => (
            <div className="custom-toolchain-row" key={key}>
              <span><strong>{label}</strong><small>{fileName}</small></span>
              <code title={customPaths[key]}>{customPaths[key] || "Not selected"}</code>
              <button onClick={() => void chooseCustomTool(key)} disabled={busyAction !== null}>
                <FolderSearch size={15} /> Browse
              </button>
            </div>
          ))}
          <p>OpenSSL headers and static library are loaded from the application resources.</p>
        </section>
      ) : null}

      <section className="toolchain-status-band" aria-live="polite">
        <strong>{environment?.ready ? `${environment.source} environment ready` : "Environment not ready"}</strong>
        <span>{feedback}</span>
        {environment?.ready ? <code title={environment.root || environment.compiler}>{environment.root || environment.compiler}</code> : null}
      </section>

      <div className="toolchain-details-grid">
        <section className="toolchain-section">
          <div className="toolchain-section-title">
            <strong>Bundled contents</strong>
            <span>Curated for generated C projects, not a full MSYS2 distribution.</span>
          </div>
          <dl className="toolchain-manifest">
            <dt>Status</dt><dd>{bundle?.prepared ? "Prepared" : bundle?.archiveAvailable ? "Archive available" : "Not packaged"}</dd>
            <dt>CMake</dt><dd>{bundle?.manifest?.cmake ?? "Unavailable"}</dd>
            <dt>Ninja</dt><dd>{bundle?.manifest?.ninja ?? "Unavailable"}</dd>
            <dt>GCC</dt><dd>{bundle?.manifest?.gcc ?? "Unavailable"}</dd>
            <dt>OpenSSL</dt><dd>{bundle?.manifest?.openssl ?? "Unavailable"}</dd>
            <dt>Expanded</dt><dd>{formatSize(bundle?.manifest?.sizeBytes ?? 0)}</dd>
            <dt>Archive</dt><dd>{formatSize(bundle?.manifest?.archiveBytes ?? 0)}</dd>
            <dt>Files</dt><dd>{bundle?.manifest?.fileCount?.toLocaleString() ?? "Unavailable"}</dd>
          </dl>
        </section>

        <section className="toolchain-section">
          <div className="toolchain-section-title">
            <strong>Official downloads</strong>
            <span>Install complete upstream distributions when broader development features are needed.</span>
          </div>
          <div className="toolchain-links">
            {toolLinks.map((tool) => (
              <button key={tool.id} onClick={() => void invoke("open_toolchain_website", { website: tool.id })}>
                <span><strong>{tool.name}</strong><small>{tool.purpose}</small></span>
                <ExternalLink size={16} />
              </button>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
