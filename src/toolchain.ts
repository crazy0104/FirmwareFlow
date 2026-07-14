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

export const TOOLCHAIN_SELECTION_KEY = "tool-firmware-editor.toolchain-selection";

const CUSTOM_PATH_KEYS: Record<CustomToolchainPathKey, string> = {
  cmake: "tool-firmware-editor.toolchain-cmake",
  ninja: "tool-firmware-editor.toolchain-ninja",
  compiler: "tool-firmware-editor.toolchain-compiler",
};

export function loadCustomToolchainPaths(): CustomToolchainPaths {
  return {
    cmake: window.localStorage.getItem(CUSTOM_PATH_KEYS.cmake) ?? "",
    ninja: window.localStorage.getItem(CUSTOM_PATH_KEYS.ninja) ?? "",
    compiler: window.localStorage.getItem(CUSTOM_PATH_KEYS.compiler) ?? "",
  };
}

export function saveCustomToolchainPath(key: CustomToolchainPathKey, path: string): void {
  window.localStorage.setItem(CUSTOM_PATH_KEYS[key], path);
}

export function getStoredToolchainSelection(): ToolchainSelection {
  const stored = window.localStorage.getItem(TOOLCHAIN_SELECTION_KEY);
  if (stored === "system" || stored === "bundled") {
    return stored;
  }
  if (stored === "custom" && Object.values(loadCustomToolchainPaths()).every(Boolean)) {
    return "custom";
  }
  return "bundled";
}
