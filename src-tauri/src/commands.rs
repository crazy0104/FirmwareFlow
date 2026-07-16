use crate::execution::default_tool_path;
use crate::generate::{
    build_generated_bat, build_generated_cmake_lists, build_generated_readme,
    copy_directory_recursive,
};
use crate::generate::{
    build_main_c, collect_placeholders, find_template_dir, sanitize_target_name,
};
use crate::model::{GenerateOutputMode, GeneratedProjectResult, Workflow, WorkflowError};
use crate::toolchain;
use crate::workflow::validate_edge_directions;
use rfd::FileDialog;
use std::{
    env, fs,
    path::{Path, PathBuf},
    process::Command,
};

#[cfg(windows)]
fn hide_console_window(command: &mut Command) {
    use std::os::windows::process::CommandExt;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    command.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
fn hide_console_window(_command: &mut Command) {}

fn run_build_command(command: &mut Command, label: &str) -> Result<String, WorkflowError> {
    hide_console_window(command);
    let output = command.output()?;
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let log = format!("[{label}]\n{stdout}{stderr}");
    if output.status.success() {
        Ok(log)
    } else {
        Err(WorkflowError::Message(format!("{label} failed.\n{log}")))
    }
}

fn build_path(environment: &toolchain::BuildEnvironment) -> String {
    let mut entries = vec![
        Path::new(&environment.compiler)
            .parent()
            .unwrap_or(Path::new(""))
            .to_path_buf(),
        Path::new(&environment.cmake)
            .parent()
            .unwrap_or(Path::new(""))
            .to_path_buf(),
        Path::new(&environment.ninja)
            .parent()
            .unwrap_or(Path::new(""))
            .to_path_buf(),
    ];
    if let Some(current) = env::var_os("PATH") {
        entries.extend(env::split_paths(&current));
    }
    env::join_paths(entries)
        .unwrap_or_default()
        .to_string_lossy()
        .to_string()
}

fn cmake_path(path: &str) -> String {
    path.replace('\\', "/")
}

fn openssl_crypto_library(root: &Path) -> PathBuf {
    [
        root.join("lib").join("libcrypto.a"),
        root.join("lib64").join("libcrypto.a"),
        root.join("lib").join("libcrypto.lib"),
    ]
    .into_iter()
    .find(|path| path.is_file())
    .unwrap_or_else(|| root.join("lib").join("libcrypto.a"))
}

#[tauri::command]
pub fn get_default_tool_path(app_handle: tauri::AppHandle) -> String {
    default_tool_path(&app_handle).to_string_lossy().to_string()
}

#[tauri::command]
pub fn choose_workflow_file_for_open() -> Option<String> {
    FileDialog::new()
        .add_filter("FirmwareFlow Project", &["ffc"])
        .pick_file()
        .map(|path| path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn choose_workflow_file_for_save(current_path: Option<String>) -> Option<String> {
    let mut dialog = FileDialog::new().add_filter("FirmwareFlow Project", &["ffc"]);

    if let Some(path) = current_path {
        let path = PathBuf::from(path);
        if let Some(parent) = path.parent() {
            dialog = dialog.set_directory(parent);
        }
        if let Some(file_name) = path.file_name().and_then(|value| value.to_str()) {
            dialog = dialog.set_file_name(file_name);
        }
    } else {
        dialog = dialog.set_file_name("workflow.ffc");
    }

    dialog
        .save_file()
        .map(|path| path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn choose_workflow_file_for_share(current_path: Option<String>) -> Option<String> {
    let mut dialog = FileDialog::new().add_filter("FirmwareFlow Project", &["ffc"]);

    if let Some(path) = current_path {
        let path = PathBuf::from(path);
        if let Some(parent) = path.parent() {
            dialog = dialog.set_directory(parent);
        }
        let shared_name = path
            .file_stem()
            .and_then(|value| value.to_str())
            .map(|stem| format!("{stem}.shared.ffc"))
            .unwrap_or_else(|| "workflow.shared.ffc".to_string());
        dialog = dialog.set_file_name(shared_name);
    } else {
        dialog = dialog.set_file_name("workflow.shared.ffc");
    }

    dialog
        .save_file()
        .map(|path| path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn choose_project_directory(initial_directory: Option<String>) -> Option<String> {
    let mut dialog = FileDialog::new();

    if let Some(path) = initial_directory {
        let path = PathBuf::from(path);
        if path.is_dir() {
            dialog = dialog.set_directory(path);
        } else if let Some(parent) = path.parent() {
            if parent.is_dir() {
                dialog = dialog.set_directory(parent);
            }
        }
    }

    dialog
        .pick_folder()
        .map(|path| path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn save_workflow(path: String, workflow: Workflow) -> Result<(), WorkflowError> {
    let text = serde_json::to_string_pretty(&workflow)?;
    fs::write(path, text)?;
    Ok(())
}

#[tauri::command]
pub fn load_workflow(path: String) -> Result<Workflow, WorkflowError> {
    let text = fs::read_to_string(path)?;
    Ok(serde_json::from_str(&text)?)
}

#[tauri::command]
pub async fn generate_project(
    app_handle: tauri::AppHandle,
    workflow: Workflow,
    project_name: String,
    output_dir: String,
    overwrite_existing: bool,
    toolchain_selection: Option<String>,
    custom_toolchain_paths: Option<toolchain::CustomToolchainPaths>,
    output_mode: GenerateOutputMode,
) -> Result<GeneratedProjectResult, WorkflowError> {
    tauri::async_runtime::spawn_blocking(move || {
        generate_project_blocking(
            app_handle,
            workflow,
            project_name,
            output_dir,
            overwrite_existing,
            toolchain_selection,
            custom_toolchain_paths,
            output_mode,
        )
    })
    .await
    .map_err(|error| WorkflowError::Message(format!("Build task failed: {error}")))?
}

fn generate_project_blocking(
    app_handle: tauri::AppHandle,
    workflow: Workflow,
    project_name: String,
    output_dir: String,
    overwrite_existing: bool,
    toolchain_selection: Option<String>,
    custom_toolchain_paths: Option<toolchain::CustomToolchainPaths>,
    output_mode: GenerateOutputMode,
) -> Result<GeneratedProjectResult, WorkflowError> {
    let template_dir = find_template_dir(&app_handle)?;
    let build_environment = (output_mode == GenerateOutputMode::Executable).then(|| {
        toolchain::resolve_for_build(
            &app_handle,
            toolchain_selection.as_deref(),
            custom_toolchain_paths.as_ref(),
        )
    });
    generate_project_output(
        workflow,
        project_name,
        output_dir,
        overwrite_existing,
        &template_dir,
        build_environment.as_ref(),
        output_mode,
    )
}

#[cfg(test)]
pub(crate) fn generate_project_with_environment(
    workflow: Workflow,
    project_name: String,
    output_dir: String,
    overwrite_existing: bool,
    template_dir: &Path,
    build_environment: &toolchain::BuildEnvironment,
) -> Result<GeneratedProjectResult, WorkflowError> {
    generate_project_output(
        workflow,
        project_name,
        output_dir,
        overwrite_existing,
        template_dir,
        Some(build_environment),
        GenerateOutputMode::Executable,
    )
}

pub(crate) fn generate_project_output(
    workflow: Workflow,
    project_name: String,
    output_dir: String,
    overwrite_existing: bool,
    template_dir: &Path,
    build_environment: Option<&toolchain::BuildEnvironment>,
    output_mode: GenerateOutputMode,
) -> Result<GeneratedProjectResult, WorkflowError> {
    let trimmed_name = project_name.trim();
    let trimmed_output_dir = output_dir.trim();

    if trimmed_name.is_empty() {
        return Err(WorkflowError::Message(
            "Project name is required.".to_string(),
        ));
    }
    if trimmed_output_dir.is_empty() {
        return Err(WorkflowError::Message(
            "Output directory is required.".to_string(),
        ));
    }
    validate_edge_directions(&workflow)?;

    if let Some(environment) = build_environment {
        if !environment.ready {
            return Err(WorkflowError::Message(environment.message.clone()));
        }
    } else if output_mode == GenerateOutputMode::Executable {
        return Err(WorkflowError::Message(
            "A build environment is required to generate an executable.".to_string(),
        ));
    }
    let target_name = sanitize_target_name(trimmed_name);
    let project_root = PathBuf::from(trimmed_output_dir).join(&target_name);

    if project_root.exists() {
        let mut entries = fs::read_dir(&project_root)?;
        if entries.next().is_some() {
            if !overwrite_existing {
                return Err(WorkflowError::Message(format!(
                    "Target directory already exists and is not empty: {}",
                    project_root.display()
                )));
            }
            fs::remove_dir_all(&project_root)?;
        }
    }

    fs::create_dir_all(&project_root)?;
    if workflow.nodes.iter().any(|node| {
        node.params
            .get("example")
            .map(|value| !value.trim().is_empty())
            .unwrap_or(false)
    }) {
        copy_directory_recursive(
            &template_dir.join("examples"),
            &project_root.join("examples"),
        )?;
    }
    let source_root = if output_mode == GenerateOutputMode::Source {
        project_root.clone()
    } else {
        project_root.join(".build-source")
    };
    let build_root = source_root.join("build");
    fs::create_dir_all(source_root.join("src"))?;
    copy_directory_recursive(&template_dir.join("core"), &source_root.join("core"))?;

    let placeholders = collect_placeholders(&workflow);
    let main_c = build_main_c(&workflow, trimmed_name, &placeholders)?;
    let cmake_lists = build_generated_cmake_lists(trimmed_name)?;
    let readme = build_generated_readme(&workflow, trimmed_name)?;
    let run_bat = build_generated_bat(&workflow, trimmed_name)?;

    fs::write(source_root.join("src").join("main.c"), main_c)?;
    fs::write(source_root.join("CMakeLists.txt"), cmake_lists)?;
    fs::write(source_root.join("README.md"), readme)?;

    let final_bat = project_root.join(format!("run_{}.bat", target_name));
    let final_workflow = project_root.join("workflow.ffc");
    fs::write(&final_bat, run_bat)?;
    fs::write(&final_workflow, serde_json::to_string_pretty(&workflow)?)?;

    if output_mode == GenerateOutputMode::Source {
        let generated_files = vec![
            source_root.join("src").join("main.c"),
            source_root.join("CMakeLists.txt"),
            source_root.join("README.md"),
            final_bat,
            final_workflow,
        ]
        .into_iter()
        .map(|path| path.to_string_lossy().to_string())
        .collect::<Vec<_>>();

        return Ok(GeneratedProjectResult {
            project_root: project_root.to_string_lossy().to_string(),
            generated_files,
            log: format!(
                "Generated source project: {}\nProject name: {}\nWorkflow steps: {}\nBuild with CMake and Ninja when ready.",
                project_root.display(),
                trimmed_name,
                workflow.nodes.len()
            ),
        });
    }

    let build_environment = build_environment.expect("executable mode requires an environment");

    let path = build_path(build_environment);
    let openssl_root = Path::new(&build_environment.openssl_root);
    let openssl_include = openssl_root.join("include");
    let openssl_crypto = openssl_crypto_library(openssl_root);
    let mut configure = Command::new(&build_environment.cmake);
    configure
        .current_dir(&source_root)
        .env("PATH", &path)
        .args([
            "-S",
            ".",
            "-B",
            "build",
            "-G",
            "Ninja",
            "-DCMAKE_BUILD_TYPE=Release",
        ])
        .arg(format!(
            "-DCMAKE_MAKE_PROGRAM={}",
            cmake_path(&build_environment.ninja)
        ))
        .arg(format!(
            "-DCMAKE_C_COMPILER={}",
            cmake_path(&build_environment.compiler)
        ))
        .arg(format!(
            "-DOPENSSL_ROOT_DIR={}",
            cmake_path(&build_environment.openssl_root)
        ))
        .arg(format!(
            "-DOPENSSL_INCLUDE_DIR={}",
            cmake_path(&openssl_include.to_string_lossy())
        ))
        .arg(format!(
            "-DOPENSSL_CRYPTO_LIBRARY={}",
            cmake_path(&openssl_crypto.to_string_lossy())
        ))
        .arg("-DOPENSSL_USE_STATIC_LIBS=TRUE");
    let configure_log = run_build_command(&mut configure, "CMake configure")?;

    let mut compile = Command::new(&build_environment.ninja);
    compile
        .current_dir(&source_root)
        .env("PATH", &path)
        .args(["-C", "build"]);
    let compile_log = run_build_command(&mut compile, "Ninja build")?;

    let executable = build_root.join(format!("{}.exe", target_name));
    if !executable.is_file() {
        return Err(WorkflowError::Message(format!(
            "Build completed but executable was not found: {}",
            executable.display()
        )));
    }
    let final_executable = project_root.join(format!("{}.exe", target_name));
    fs::copy(executable, &final_executable)?;
    fs::remove_dir_all(&source_root)?;

    let generated_files = vec![final_executable, final_bat, final_workflow]
        .into_iter()
        .map(|path| path.to_string_lossy().to_string())
        .collect::<Vec<_>>();

    Ok(GeneratedProjectResult {
        project_root: project_root.to_string_lossy().to_string(),
        generated_files,
        log: format!(
            "Generated executable: {}\nProject name: {}\nWorkflow steps: {}\n\n{}\n{}",
            project_root.display(),
            trimmed_name,
            workflow.nodes.len(),
            configure_log,
            compile_log
        ),
    })
}
