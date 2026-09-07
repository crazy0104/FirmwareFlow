use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::{Path, PathBuf},
    process::Command,
    sync::mpsc,
    thread,
    time::{Duration, Instant},
};
use tauri::Manager;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildEnvironment {
    pub source: String,
    pub ready: bool,
    pub root: String,
    pub cmake: String,
    pub ninja: String,
    pub compiler: String,
    pub openssl_root: String,
    pub message: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomToolchainPaths {
    pub cmake: Option<String>,
    pub ninja: Option<String>,
    pub compiler: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolchainManifest {
    pub generated_at: String,
    pub cmake: String,
    pub ninja: String,
    pub gcc: String,
    pub openssl: String,
    pub file_count: u64,
    pub size_bytes: f64,
    #[serde(default)]
    pub archive_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BundledToolchainStatus {
    pub archive_available: bool,
    pub prepared: bool,
    pub install_root: String,
    pub manifest: Option<ToolchainManifest>,
}

fn existing_file(candidates: &[PathBuf]) -> Option<PathBuf> {
    candidates.iter().find(|path| path.is_file()).cloned()
}

fn command_path(name: &str) -> Option<PathBuf> {
    let mut command = Command::new("where.exe");
    command.arg(name);
    hide_console_window(&mut command);
    let output = command.output().ok()?;
    if !output.status.success() {
        return None;
    }
    String::from_utf8_lossy(&output.stdout)
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .map(PathBuf::from)
        .find(|path| path.is_file())
}

#[cfg(windows)]
fn hide_console_window(command: &mut Command) {
    use std::os::windows::process::CommandExt;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    command.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
fn hide_console_window(_command: &mut Command) {}

fn unavailable(root: &str, message: impl Into<String>) -> BuildEnvironment {
    BuildEnvironment {
        source: "unavailable".to_string(),
        ready: false,
        root: root.to_string(),
        cmake: String::new(),
        ninja: String::new(),
        compiler: String::new(),
        openssl_root: String::new(),
        message: message.into(),
    }
}

fn openssl_root_is_valid(root: &Path) -> bool {
    root.join("include").join("openssl").is_dir()
        && [
            root.join("lib").join("libcrypto.a"),
            root.join("lib64").join("libcrypto.a"),
            root.join("lib").join("libcrypto.lib"),
        ]
        .iter()
        .any(|path| path.is_file())
}

fn environment_from_root(root: &Path, source: &str) -> Option<BuildEnvironment> {
    let cmake = existing_file(&[
        root.join("cmake").join("bin").join("cmake.exe"),
        root.join("bin").join("cmake.exe"),
    ])?;
    let ninja = existing_file(&[
        root.join("ninja").join("ninja.exe"),
        root.join("bin").join("ninja.exe"),
        root.join("ninja.exe"),
    ])?;
    let compiler = existing_file(&[
        root.join("mingw64").join("bin").join("gcc.exe"),
        root.join("bin").join("gcc.exe"),
    ])?;
    let openssl_root = [root.join("openssl"), root.to_path_buf()]
        .into_iter()
        .find(|candidate| openssl_root_is_valid(candidate))?;

    Some(BuildEnvironment {
        source: source.to_string(),
        ready: true,
        root: root.to_string_lossy().to_string(),
        cmake: cmake.to_string_lossy().to_string(),
        ninja: ninja.to_string_lossy().to_string(),
        compiler: compiler.to_string_lossy().to_string(),
        openssl_root: openssl_root.to_string_lossy().to_string(),
        message: "Build environment is ready.".to_string(),
    })
}

fn custom_file(value: Option<&str>) -> Option<PathBuf> {
    value
        .map(str::trim)
        .filter(|path| !path.is_empty())
        .map(PathBuf::from)
        .filter(|path| path.is_file())
}

fn environment_from_custom_paths(
    paths: &CustomToolchainPaths,
    openssl_root: &Path,
) -> Option<BuildEnvironment> {
    let cmake = custom_file(paths.cmake.as_deref())?;
    let ninja = custom_file(paths.ninja.as_deref())?;
    let compiler = custom_file(paths.compiler.as_deref())?;
    if !openssl_root_is_valid(openssl_root) {
        return None;
    }

    Some(BuildEnvironment {
        source: "custom".to_string(),
        ready: true,
        root: String::new(),
        cmake: cmake.to_string_lossy().to_string(),
        ninja: ninja.to_string_lossy().to_string(),
        compiler: compiler.to_string_lossy().to_string(),
        openssl_root: openssl_root.to_string_lossy().to_string(),
        message: "Custom tools and packaged OpenSSL are ready.".to_string(),
    })
}

fn system_environment(app_handle: &tauri::AppHandle) -> Option<BuildEnvironment> {
    let cmake = command_path("cmake.exe")?;
    let ninja = command_path("ninja.exe")?;
    let compiler = command_path("gcc.exe")?;
    let openssl_root = resource_openssl_root(app_handle)?;

    Some(BuildEnvironment {
        source: "system".to_string(),
        ready: true,
        root: String::new(),
        cmake: cmake.to_string_lossy().to_string(),
        ninja: ninja.to_string_lossy().to_string(),
        compiler: compiler.to_string_lossy().to_string(),
        openssl_root: openssl_root.to_string_lossy().to_string(),
        message: "System tools and packaged OpenSSL are ready.".to_string(),
    })
}

fn resource_toolchain_candidates(app_handle: &tauri::AppHandle) -> Vec<PathBuf> {
    let mut candidates = Vec::new();
    if let Ok(resource_dir) = app_handle.path().resource_dir() {
        candidates.push(resource_dir.join("toolchain"));
    }
    candidates.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("toolchain"));
    candidates
}

fn find_resource_file(candidates: &[PathBuf], relative_path: &Path) -> Option<PathBuf> {
    candidates
        .iter()
        .map(|root| root.join(relative_path))
        .find(|path| path.is_file())
}

fn find_openssl_root(candidates: &[PathBuf]) -> Option<PathBuf> {
    candidates
        .iter()
        .map(|root| root.join("openssl"))
        .find(|root| openssl_root_is_valid(root))
}

fn resource_openssl_root(app_handle: &tauri::AppHandle) -> Option<PathBuf> {
    find_openssl_root(&resource_toolchain_candidates(app_handle)).or_else(|| {
        bundled_install_root(app_handle)
            .ok()
            .map(|root| root.join("openssl"))
            .filter(|root| openssl_root_is_valid(root))
    })
}

fn bundled_install_root(app_handle: &tauri::AppHandle) -> Result<PathBuf, String> {
    app_handle
        .path()
        .app_local_data_dir()
        .map(|path| path.join("toolchain"))
        .map_err(|error| format!("Unable to resolve local toolchain directory: {error}"))
}

fn read_manifest(app_handle: &tauri::AppHandle) -> Option<ToolchainManifest> {
    let path = find_resource_file(
        &resource_toolchain_candidates(app_handle),
        Path::new("manifest.json"),
    )?;
    serde_json::from_str(&fs::read_to_string(path).ok()?).ok()
}

fn archive_path(app_handle: &tauri::AppHandle) -> Option<PathBuf> {
    find_resource_file(
        &resource_toolchain_candidates(app_handle),
        Path::new("toolchain.zip"),
    )
}

pub fn bundled_status(app_handle: &tauri::AppHandle) -> BundledToolchainStatus {
    let install_root = bundled_install_root(app_handle).unwrap_or_default();
    BundledToolchainStatus {
        archive_available: archive_path(app_handle).is_some(),
        prepared: environment_from_root(&install_root, "bundled").is_some(),
        install_root: install_root.to_string_lossy().to_string(),
        manifest: read_manifest(app_handle),
    }
}

fn prepare_bundled_blocking(
    app_handle: &tauri::AppHandle,
    report: &dyn Fn(u8, &str, &str),
) -> Result<BuildEnvironment, String> {
    let install_root = bundled_install_root(app_handle)?;
    if let Some(environment) = environment_from_root(&install_root, "bundled") {
        return Ok(environment);
    }

    let archive = archive_path(app_handle).ok_or_else(|| {
        "Bundled toolchain archive is not available in this installation.".to_string()
    })?;
    let parent = install_root
        .parent()
        .ok_or_else(|| "Bundled toolchain destination is invalid.".to_string())?;
    let staging_root = parent.join("toolchain.extracting");
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    if staging_root.exists() {
        fs::remove_dir_all(&staging_root).map_err(|error| error.to_string())?;
    }
    fs::create_dir_all(&staging_root).map_err(|error| error.to_string())?;

    let script = "Expand-Archive -LiteralPath $env:TFE_TOOLCHAIN_ARCHIVE -DestinationPath $env:TFE_TOOLCHAIN_DESTINATION -Force";
    let mut command = Command::new("powershell.exe");
    command.args([
        "-NoLogo",
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        script,
    ]);
    command
        .env("TFE_TOOLCHAIN_ARCHIVE", &archive)
        .env("TFE_TOOLCHAIN_DESTINATION", &staging_root);
    hide_console_window(&mut command);

    // Expand-Archive on a full MinGW/GCC toolchain (tens of thousands of small
    // files) can run for minutes with no incremental output, so this step runs
    // the command on its own thread and reports elapsed-time heartbeats back to
    // the caller while it waits, instead of leaving the UI frozen.
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || {
        let _ = tx.send(command.output());
    });

    let started = Instant::now();
    let output = loop {
        match rx.recv_timeout(Duration::from_millis(700)) {
            Ok(result) => break result.map_err(|error| error.to_string())?,
            Err(mpsc::RecvTimeoutError::Timeout) => {
                let elapsed = started.elapsed().as_secs();
                let progress = 12u8.saturating_add((elapsed / 5).min(8) as u8);
                report(
                    progress,
                    "Preparing toolchain",
                    &format!(
                        "Extracting the bundled build tools ({elapsed}s elapsed). First-time setup can take several minutes."
                    ),
                );
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                return Err("Toolchain extraction ended unexpectedly.".to_string());
            }
        }
    };

    if !output.status.success() {
        let _ = fs::remove_dir_all(&staging_root);
        return Err(format!(
            "Failed to prepare bundled toolchain.\n{}{}",
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr)
        ));
    }

    if install_root.exists() {
        fs::remove_dir_all(&install_root).map_err(|error| error.to_string())?;
    }
    fs::rename(&staging_root, &install_root).map_err(|error| error.to_string())?;
    environment_from_root(&install_root, "bundled").ok_or_else(|| {
        "Bundled archive was extracted, but the build environment is incomplete.".to_string()
    })
}

pub fn detect(
    app_handle: &tauri::AppHandle,
    selection: Option<&str>,
    custom_paths: Option<&CustomToolchainPaths>,
) -> BuildEnvironment {
    match selection.unwrap_or("auto") {
        "custom" => custom_paths
            .and_then(|paths| {
                resource_openssl_root(app_handle)
                    .and_then(|openssl_root| environment_from_custom_paths(paths, &openssl_root))
            })
            .unwrap_or_else(|| {
                unavailable(
                    "",
                    "Choose valid CMake, Ninja, and GCC executable paths. OpenSSL is provided by the app.",
                )
            }),
        "system" => system_environment(app_handle).unwrap_or_else(|| {
            unavailable(
                "",
                "No complete system CMake, Ninja, and GCC environment was found, or packaged OpenSSL is unavailable.",
            )
        }),
        "bundled" => {
            let root = bundled_install_root(app_handle).unwrap_or_default();
            environment_from_root(&root, "bundled").unwrap_or_else(|| {
                unavailable(
                    &root.to_string_lossy(),
                    "Bundled toolchain is available but has not been prepared yet.",
                )
            })
        }
        _ => {
            if let (Some(paths), Some(openssl_root)) =
                (custom_paths, resource_openssl_root(app_handle))
            {
                if let Some(environment) = environment_from_custom_paths(paths, &openssl_root) {
                    return environment;
                }
            }
            if let Some(environment) = system_environment(app_handle) {
                return environment;
            }
            let root = bundled_install_root(app_handle).unwrap_or_default();
            environment_from_root(&root, "bundled").unwrap_or_else(|| {
                unavailable(
                    "",
                    "No prepared build environment was found. Choose one on the Toolchain page.",
                )
            })
        }
    }
}

pub fn resolve_for_build(
    app_handle: &tauri::AppHandle,
    selection: Option<&str>,
    custom_paths: Option<&CustomToolchainPaths>,
    report: &dyn Fn(u8, &str, &str),
) -> BuildEnvironment {
    let environment = detect(app_handle, selection, custom_paths);
    if environment.ready {
        return environment;
    }
    if matches!(selection.unwrap_or("auto"), "bundled" | "auto") {
        return prepare_bundled_blocking(app_handle, report)
            .unwrap_or_else(|error| unavailable("", error));
    }
    environment
}

#[tauri::command]
pub fn detect_build_environment(
    app_handle: tauri::AppHandle,
    selection: Option<String>,
    custom_paths: Option<CustomToolchainPaths>,
) -> BuildEnvironment {
    detect(&app_handle, selection.as_deref(), custom_paths.as_ref())
}

#[tauri::command]
pub fn get_bundled_toolchain_status(app_handle: tauri::AppHandle) -> BundledToolchainStatus {
    bundled_status(&app_handle)
}

#[tauri::command]
pub async fn prepare_bundled_toolchain(
    app_handle: tauri::AppHandle,
) -> Result<BuildEnvironment, String> {
    tauri::async_runtime::spawn_blocking(move || prepare_bundled_blocking(&app_handle, &|_, _, _| {}))
        .await
        .map_err(|error| format!("Toolchain preparation task failed: {error}"))?
}

#[tauri::command]
pub fn choose_toolchain_file(tool: String, current_path: Option<String>) -> Option<String> {
    let file_name = match tool.as_str() {
        "cmake" => "cmake.exe",
        "ninja" => "ninja.exe",
        "compiler" => "gcc.exe",
        _ => return None,
    };
    let mut dialog = rfd::FileDialog::new()
        .add_filter("Executable", &["exe"])
        .set_file_name(file_name);
    if let Some(path) = current_path.map(PathBuf::from) {
        if let Some(parent) = path.parent().filter(|parent| parent.is_dir()) {
            dialog = dialog.set_directory(parent);
        }
    }
    dialog
        .pick_file()
        .map(|path| path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn open_toolchain_website(website: String) -> Result<(), String> {
    let url = match website.as_str() {
        "cmake" => "https://cmake.org/download/",
        "ninja" => "https://ninja-build.org/",
        "msys2" => "https://www.msys2.org/",
        "openssl" => "https://openssl-library.org/source/",
        _ => return Err("Unknown toolchain website.".to_string()),
    };
    let mut command = Command::new("rundll32.exe");
    command.args(["url.dll,FileProtocolHandler", url]);
    hide_console_window(&mut command);
    command.spawn().map_err(|error| error.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{
        environment_from_custom_paths, find_openssl_root, find_resource_file, CustomToolchainPaths,
    };
    use std::{
        fs,
        path::{Path, PathBuf},
    };

    fn test_root(name: &str) -> PathBuf {
        std::env::temp_dir().join(format!(
            "firmware-flow-toolchain-{name}-{}",
            std::process::id()
        ))
    }

    #[test]
    fn custom_paths_use_packaged_openssl() {
        let root = test_root("custom-paths");
        let bin = root.join("bin");
        let openssl = root.join("resource-openssl");
        fs::create_dir_all(openssl.join("include").join("openssl")).expect("OpenSSL include");
        fs::create_dir_all(openssl.join("lib")).expect("OpenSSL lib");
        fs::create_dir_all(&bin).expect("tool bin");
        for file in ["cmake.exe", "ninja.exe", "gcc.exe"] {
            fs::write(bin.join(file), []).expect("tool file");
        }
        fs::write(openssl.join("lib").join("libcrypto.a"), []).expect("libcrypto");

        let paths = CustomToolchainPaths {
            cmake: Some(bin.join("cmake.exe").to_string_lossy().to_string()),
            ninja: Some(bin.join("ninja.exe").to_string_lossy().to_string()),
            compiler: Some(bin.join("gcc.exe").to_string_lossy().to_string()),
        };
        let environment = environment_from_custom_paths(&paths, &openssl).expect("environment");

        assert!(environment.ready);
        assert_eq!(environment.source, "custom");
        assert_eq!(environment.openssl_root, openssl.to_string_lossy());

        fs::remove_dir_all(root).expect("remove fixture");
    }

    #[test]
    fn resource_lookup_falls_back_when_first_root_only_has_manifest() {
        let root = test_root("resource-fallback");
        let packaged = root.join("packaged");
        let source = root.join("source");
        fs::create_dir_all(&packaged).expect("packaged root");
        let openssl = source.join("openssl");
        fs::create_dir_all(openssl.join("include").join("openssl")).expect("OpenSSL include");
        fs::create_dir_all(openssl.join("lib")).expect("OpenSSL lib");
        fs::write(openssl.join("lib").join("libcrypto.a"), []).expect("libcrypto");
        fs::write(packaged.join("manifest.json"), "{}").expect("manifest");
        fs::write(source.join("toolchain.zip"), "archive").expect("archive");

        let candidates = vec![packaged.clone(), source.clone()];

        assert_eq!(
            find_resource_file(&candidates, Path::new("manifest.json")),
            Some(packaged.join("manifest.json"))
        );
        assert_eq!(
            find_resource_file(&candidates, Path::new("toolchain.zip")),
            Some(source.join("toolchain.zip"))
        );
        assert_eq!(find_openssl_root(&candidates), Some(openssl));

        fs::remove_dir_all(root).expect("cleanup");
    }
}
