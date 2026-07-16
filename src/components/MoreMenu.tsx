import { Check, EllipsisVertical, Info, Languages, Palette, RefreshCw } from "lucide-react";
import { check } from "@tauri-apps/plugin-updater";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useI18n, type Locale } from "../i18n";
import { readMigratedStorageValue } from "../storage";

type MoreMenuPlacement = "default" | "rail";
type MoreMenuTab = "language" | "theme" | "updates";
type ThemeChoice = "system" | "light" | "dark";

type MoreMenuProps = {
  className?: string;
  placement?: MoreMenuPlacement;
  trigger?: ReactNode;
};

const themeStorageKey = "firmwareflow.theme";
const legacyThemeStorageKey = "tool-firmware-editor.theme";
function readStoredTheme(): ThemeChoice {
  const stored = readMigratedStorageValue(themeStorageKey, legacyThemeStorageKey);
  if (stored === "light" || stored === "dark" || stored === "system") {
    return stored;
  }
  return "system";
}

export function MoreMenu({ className, placement = "default", trigger }: MoreMenuProps) {
  const { locale, setLocale, t } = useI18n();
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<MoreMenuTab>("language");
  const [theme, setTheme] = useState<ThemeChoice>(() => readStoredTheme());
  const [updateStatus, setUpdateStatus] = useState("No update check has been run.");
  const [isCheckingForUpdates, setIsCheckingForUpdates] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    window.localStorage.setItem(themeStorageKey, theme);
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const chooseLocale = (next: Locale) => {
    setLocale(next);
  };

  const chooseTheme = (next: ThemeChoice) => {
    setTheme(next);
  };

  const checkForUpdates = async () => {
    if (isCheckingForUpdates) return;

    setIsCheckingForUpdates(true);
    setUpdateStatus("Checking for updates...");
    try {
      const update = await check();
      if (!update) {
        setUpdateStatus("You are using the latest version.");
        return;
      }

      setUpdateStatus(`Version ${update.version} is available.`);
      const shouldInstall = window.confirm(
        `FirmwareFlow ${update.version} is available. Download and install it now?`,
      );
      if (!shouldInstall) return;

      setUpdateStatus(`Downloading FirmwareFlow ${update.version}...`);
      await update.downloadAndInstall();
      setUpdateStatus("Update installed. The application will restart.");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setUpdateStatus(`Update check failed: ${message}`);
    } finally {
      setIsCheckingForUpdates(false);
    }
  };

  return (
    <div className={`moreMenu${className ? ` ${className}` : ""}`} ref={rootRef}>
      <button
        className={trigger ? `home-rail-button moreMenuTrigger${open ? " is-active" : ""}` : `iconButton${open ? " isActive" : ""}`}
        title={t("more")}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        {trigger ?? <EllipsisVertical size={18} />}
      </button>
      {open ? (
        <div className={`moreMenuPanel${placement === "rail" ? " isRail" : ""}`} role="menu">
          <div className="moreMenuRow">
            <Info size={15} />
            <span className="moreMenuLabel">{t("version")}</span>
            <span className="moreMenuValue">v{__APP_VERSION__}</span>
          </div>
          <div className="moreMenuDivider" />

          <div className="moreMenuTabs" role="tablist" aria-label="More options">
            <button
              className={`moreMenuTab${activeTab === "language" ? " isActive" : ""}`}
              role="tab"
              aria-selected={activeTab === "language"}
              onClick={() => setActiveTab("language")}
            >
              <Languages size={14} />
              <span>{t("language")}</span>
            </button>
            <button
              className={`moreMenuTab${activeTab === "theme" ? " isActive" : ""}`}
              role="tab"
              aria-selected={activeTab === "theme"}
              onClick={() => setActiveTab("theme")}
            >
              <Palette size={14} />
              <span>Theme</span>
            </button>
            <button
              className={`moreMenuTab${activeTab === "updates" ? " isActive" : ""}`}
              role="tab"
              aria-selected={activeTab === "updates"}
              onClick={() => setActiveTab("updates")}
            >
              <RefreshCw size={14} />
              <span>Updates</span>
            </button>
          </div>

          <div className="moreMenuTabBody">
            {activeTab === "language" ? (
              <>
                <button
                  className="moreMenuOption"
                  role="menuitemradio"
                  aria-checked={locale === "en"}
                  onClick={() => chooseLocale("en")}
                >
                  <span>{t("languageEnglish")}</span>
                  {locale === "en" ? <Check size={15} /> : null}
                </button>
                <button
                  className="moreMenuOption"
                  role="menuitemradio"
                  aria-checked={locale === "zh"}
                  onClick={() => chooseLocale("zh")}
                >
                  <span>{t("languageChinese")}</span>
                  {locale === "zh" ? <Check size={15} /> : null}
                </button>
              </>
            ) : null}

            {activeTab === "theme" ? (
              <>
                {(["system", "light", "dark"] as const).map((choice) => (
                  <button
                    className="moreMenuOption"
                    key={choice}
                    role="menuitemradio"
                    aria-checked={theme === choice}
                    onClick={() => chooseTheme(choice)}
                  >
                    <span>{choice === "system" ? "System" : choice === "light" ? "Light" : "Dark"}</span>
                    {theme === choice ? <Check size={15} /> : null}
                  </button>
                ))}
              </>
            ) : null}

            {activeTab === "updates" ? (
              <div className="moreMenuStack">
                <p className="moreMenuNote">{updateStatus}</p>
                <button
                  className="moreMenuAction"
                  disabled={isCheckingForUpdates}
                  onClick={() => void checkForUpdates()}
                >
                  <RefreshCw size={14} />
                  <span>{isCheckingForUpdates ? "Checking..." : "Check for updates"}</span>
                </button>
              </div>
            ) : null}

          </div>
        </div>
      ) : null}
    </div>
  );
}
