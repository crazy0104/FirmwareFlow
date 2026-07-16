import { readMigratedStorageValue } from "./storage";

export type ToolchainSelection = "system" | "bundled" | "custom";

export type CustomToolchainPaths = {
  cmake: string;
  ninja: string;
  compiler: string;
};

export type CustomToolchainPathKey = keyof CustomToolchainPaths;

export type BuildEnvironment = {
  source: string;
  ready: boolean;
  root: string;
  cmake: string;
  ninja: string;
  compiler: string;
  opensslRoot: string;
  message: string;
};

export const TOOLCHAIN_SELECTION_KEY = "firmwareflow.toolchain-selection";
const LEGACY_TOOLCHAIN_SELECTION_KEY = "tool-firmware-editor.toolchain-selection";

const CUSTOM_PATH_KEYS: Record<CustomToolchainPathKey, string> = {
  cmake: "firmwareflow.toolchain-cmake",
  ninja: "firmwareflow.toolchain-ninja",
  compiler: "firmwareflow.toolchain-compiler",
};

const LEGACY_CUSTOM_PATH_KEYS: Record<CustomToolchainPathKey, string> = {
  cmake: "tool-firmware-editor.toolchain-cmake",
  ninja: "tool-firmware-editor.toolchain-ninja",
  compiler: "tool-firmware-editor.toolchain-compiler",
};

export function loadCustomToolchainPaths(): CustomToolchainPaths {
  return {
    cmake: readMigratedStorageValue(CUSTOM_PATH_KEYS.cmake, LEGACY_CUSTOM_PATH_KEYS.cmake) ?? "",
    ninja: readMigratedStorageValue(CUSTOM_PATH_KEYS.ninja, LEGACY_CUSTOM_PATH_KEYS.ninja) ?? "",
    compiler:
      readMigratedStorageValue(CUSTOM_PATH_KEYS.compiler, LEGACY_CUSTOM_PATH_KEYS.compiler) ?? "",
  };
}

export function saveCustomToolchainPath(key: CustomToolchainPathKey, path: string): void {
  window.localStorage.setItem(CUSTOM_PATH_KEYS[key], path);
}

export function getStoredToolchainSelection(): ToolchainSelection {
  const stored = readMigratedStorageValue(
    TOOLCHAIN_SELECTION_KEY,
    LEGACY_TOOLCHAIN_SELECTION_KEY,
  );
  if (stored === "system" || stored === "bundled") {
    return stored;
  }
  if (stored === "custom" && Object.values(loadCustomToolchainPaths()).every(Boolean)) {
    return "custom";
  }
  return "bundled";
}
