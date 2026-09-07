use crate::execution::default_tool_path;
use crate::generate::{
    build_generated_bat, build_generated_cmake_lists, build_generated_readme,
    copy_directory_recursive,
};
use crate::generate::{
    build_main_c, collect_placeholders, find_template_dir, sanitize_target_name,
};
use crate::model::{
    GenerateOutputMode, GenerateProgressEvent, GeneratedProjectResult, RuntimeOutputRequest,
    RuntimeOutputResult, Workflow, WorkflowError, WorkflowExecutionResult,
};
use crate::toolchain;
use crate::workflow::validate_edge_directions;
use rfd::FileDialog;
use std::{
    env, fs,
    path::{Path, PathBuf},
    process::Command,
};
use tauri::Emitter;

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
pub fn open_directory(path: String) -> Result<(), WorkflowError> {
    let directory = PathBuf::from(path.trim());
    if !directory.is_dir() {
        return Err(WorkflowError::Message(format!(
            "Output directory was not found: {}",
            directory.display()
        )));
    }

    #[cfg(windows)]
    {
        let mut command = Command::new("explorer.exe");
        command.arg(&directory);
        hide_console_window(&mut command);
        command.spawn()?;
        Ok(())
    }

    #[cfg(not(windows))]
    {
        let _ = directory;
        Err(WorkflowError::Message(
            "Opening folders is currently supported on Windows only.".to_string(),
        ))
    }
}

#[tauri::command]
pub fn choose_runtime_input_file(current_path: Option<String>) -> Option<String> {
    let mut dialog = FileDialog::new();

    if let Some(path) = current_path {
        let path = PathBuf::from(path);
        if path.is_file() {
            if let Some(parent) = path.parent() {
                dialog = dialog.set_directory(parent);
            }
        } else if path.is_dir() {
            dialog = dialog.set_directory(path);
        } else if let Some(parent) = path.parent().filter(|parent| parent.is_dir()) {
            dialog = dialog.set_directory(parent);
        }
    }

    dialog
        .pick_file()
        .map(|path| path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn choose_runtime_output_file(
    current_path: Option<String>,
    suggested_name: Option<String>,
    initial_directory: Option<String>,
) -> Option<String> {
    let mut dialog = FileDialog::new();

    if let Some(path) = current_path {
        let path = PathBuf::from(path);
        if let Some(parent) = path.parent().filter(|parent| parent.is_dir()) {
            dialog = dialog.set_directory(parent);
        }
        if let Some(file_name) = path.file_name().and_then(|value| value.to_str()) {
            dialog = dialog.set_file_name(file_name);
        }
    } else {
        if let Some(path) = initial_directory {
            let path = PathBuf::from(path);
            if path.is_dir() {
                dialog = dialog.set_directory(path);
            }
        }
        if let Some(name) = suggested_name.filter(|name| !name.trim().is_empty()) {
            dialog = dialog.set_file_name(name);
        }
    }

    dialog
        .save_file()
        .map(|path| path.to_string_lossy().to_string())
}

fn quote_command_argument(argument: &str) -> String {
    if argument.chars().any(char::is_whitespace) || argument.contains('"') {
        format!("\"{}\"", argument.replace('"', "\\\""))
    } else {
        argument.to_string()
    }
}

pub(crate) fn build_runtime_arguments(
    input_paths: &[String],
    output_requests: &[RuntimeOutputRequest],
) -> Vec<String> {
    input_paths
        .iter()
        .cloned()
        .chain(output_requests.iter().map(|output| output.path.clone()))
        .collect()
}

#[tauri::command]
pub async fn run_generated_executable(
    executable_path: String,
    input_paths: Vec<String>,
    output_requests: Vec<RuntimeOutputRequest>,
) -> Result<WorkflowExecutionResult, WorkflowError> {
    tauri::async_runtime::spawn_blocking(move || {
        run_generated_executable_blocking(executable_path, input_paths, output_requests)
    })
    .await
    .map_err(|error| WorkflowError::Message(format!("Run task failed: {error}")))?
}

fn run_generated_executable_blocking(
    executable_path: String,
    input_paths: Vec<String>,
    output_requests: Vec<RuntimeOutputRequest>,
) -> Result<WorkflowExecutionResult, WorkflowError> {
    let executable = PathBuf::from(executable_path.trim());
    if !executable.is_file() {
        return Err(WorkflowError::Message(format!(
            "Generated executable was not found: {}",
            executable.display()
        )));
    }

    if input_paths.is_empty() {
        return Err(WorkflowError::Message(
            "At least one runtime input file is required.".to_string(),
        ));
    }
    for path in &input_paths {
        let input = PathBuf::from(path.trim());
        if !input.is_file() {
            return Err(WorkflowError::Message(format!(
                "Runtime input file was not found: {}",
                input.display()
            )));
        }
    }
    if output_requests.is_empty() {
        return Err(WorkflowError::Message(
            "At least one CLI output path is required.".to_string(),
        ));
    }
    for output in &output_requests {
        if output.path.trim().is_empty() {
            return Err(WorkflowError::Message(format!(
                "Output path is required for {}.",
                output.label
            )));
        }
        if let Some(parent) = Path::new(output.path.trim()).parent() {
            if !parent.as_os_str().is_empty() {
                fs::create_dir_all(parent)?;
            }
        }
    }

    let arguments = build_runtime_arguments(&input_paths, &output_requests);
    let command_text = std::iter::once(executable.to_string_lossy().to_string())
        .chain(arguments.iter().cloned())
        .map(|argument| quote_command_argument(&argument))
        .collect::<Vec<_>>()
        .join(" ");

    let mut command = Command::new(&executable);
    command.args(&arguments);
    if let Some(parent) = executable.parent() {
        command.current_dir(parent);
    }
    hide_console_window(&mut command);
    let process_output = command.output()?;

    let outputs = output_requests
        .into_iter()
        .map(|output| {
            let metadata = fs::metadata(&output.path).ok();
            RuntimeOutputResult {
                node_id: output.node_id,
                label: output.label,
                path: output.path,
                exists: metadata.is_some(),
                size_bytes: metadata.map(|value| value.len()),
            }
        })
        .collect::<Vec<_>>();
    let success = process_output.status.success() && outputs.iter().all(|output| output.exists);

    Ok(WorkflowExecutionResult {
        executable: executable.to_string_lossy().to_string(),
        arguments,
        command: command_text,
        exit_code: process_output.status.code(),
        success,
        stdout: String::from_utf8_lossy(&process_output.stdout).to_string(),
        stderr: String::from_utf8_lossy(&process_output.stderr).to_string(),
        outputs,
    })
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
    build_id: String,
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
            build_id,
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

pub(crate) fn generate_project_blocking(
    app_handle: tauri::AppHandle,
    build_id: String,
    workflow: Workflow,
    project_name: String,
    output_dir: String,
    overwrite_existing: bool,
    toolchain_selection: Option<String>,
    custom_toolchain_paths: Option<toolchain::CustomToolchainPaths>,
    output_mode: GenerateOutputMode,
) -> Result<GeneratedProjectResult, WorkflowError> {
    let report = |progress: u8, phase: &str, detail: &str| {
        let _ = app_handle.emit(
            "generate-progress",
            GenerateProgressEvent {
                build_id: build_id.clone(),
                progress,
                phase: phase.to_string(),
                detail: detail.to_string(),
            },
        );
    };

    report(
        5,
        "Locating project resources",
        "Checking templates and packaged build resources.",
    );
    let template_dir = find_template_dir(&app_handle)?;
    let build_environment = (output_mode == GenerateOutputMode::Executable).then(|| {
        report(
            12,
            "Preparing toolchain",
            "Resolving CMake, Ninja, GCC, and OpenSSL. First-time bundled setup may take longer.",
        );
        let environment = toolchain::resolve_for_build(
            &app_handle,
            toolchain_selection.as_deref(),
            custom_toolchain_paths.as_ref(),
            &report,
        );
        report(
            22,
            "Toolchain ready",
            if environment.ready {
                "The build environment is ready."
            } else {
                "The selected build environment is incomplete."
            },
        );
        environment
    });
    let mut progress_callback = |progress, phase: &str, detail: &str| {
        report(progress, phase, detail);
    };
    generate_project_output_with_progress(
        workflow,
        project_name,
        output_dir,
        overwrite_existing,
        &template_dir,
        build_environment.as_ref(),
        output_mode,
        Some(&mut progress_callback),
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

#[cfg(test)]
pub(crate) fn generate_project_output(
    workflow: Workflow,
    project_name: String,
    output_dir: String,
    overwrite_existing: bool,
    template_dir: &Path,
    build_environment: Option<&toolchain::BuildEnvironment>,
    output_mode: GenerateOutputMode,
) -> Result<GeneratedProjectResult, WorkflowError> {
    generate_project_output_with_progress(
        workflow,
        project_name,
        output_dir,
        overwrite_existing,
        template_dir,
        build_environment,
        output_mode,
        None,
    )
}

type GenerateProgressCallback<'a> = &'a mut dyn FnMut(u8, &str, &str);

fn report_generate_progress(
    callback: &mut Option<GenerateProgressCallback<'_>>,
    progress: u8,
    phase: &str,
    detail: &str,
) {
    if let Some(callback) = callback.as_deref_mut() {
        callback(progress, phase, detail);
    }
}

fn generate_project_output_with_progress(
    workflow: Workflow,
    project_name: String,
    output_dir: String,
    overwrite_existing: bool,
    template_dir: &Path,
    build_environment: Option<&toolchain::BuildEnvironment>,
    output_mode: GenerateOutputMode,
    mut progress_callback: Option<GenerateProgressCallback<'_>>,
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
    let final_bat = project_root.join(format!("run_{}.bat", target_name));
    let existing_bat = fs::read(&final_bat).ok();

    report_generate_progress(
        &mut progress_callback,
        28,
        "Preparing output directory",
        "Creating a clean project output directory.",
    );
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

    report_generate_progress(
        &mut progress_callback,
        36,
        "Generating workflow sources",
        "Writing generated C sources, CMake files, workflow metadata, and run scripts.",
    );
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

    let final_workflow = project_root.join("workflow.ffc");
    match existing_bat {
        Some(preserved_bat) => fs::write(&final_bat, preserved_bat)?,
        None => fs::write(&final_bat, run_bat)?,
    }
    fs::write(&final_workflow, serde_json::to_string_pretty(&workflow)?)?;

    if output_mode == GenerateOutputMode::Source {
        report_generate_progress(
            &mut progress_callback,
            100,
            "Source project completed",
            "All source project files have been written.",
        );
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
    report_generate_progress(
        &mut progress_callback,
        52,
        "Configuring CMake",
        "CMake is detecting the compiler and preparing Ninja build files.",
    );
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

    report_generate_progress(
        &mut progress_callback,
        72,
        "Compiling with Ninja",
        "Ninja is compiling and linking the generated executable.",
    );
    let mut compile = Command::new(&build_environment.ninja);
    compile
        .current_dir(&source_root)
        .env("PATH", &path)
        .args(["-C", "build"]);
    let compile_log = run_build_command(&mut compile, "Ninja build")?;

    report_generate_progress(
        &mut progress_callback,
        92,
        "Finalizing output files",
        "Verifying and copying the executable into the project output directory.",
    );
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

    report_generate_progress(
        &mut progress_callback,
        100,
        "Build completed",
        "The executable and supporting files are ready.",
    );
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
