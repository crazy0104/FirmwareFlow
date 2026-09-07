use crate::commands;
use crate::model::{GenerateOutputMode, GenerateProgressEvent};
use crate::toolchain;
use crate::workflow::validate_edge_directions;
use clap::{Parser, Subcommand, ValueEnum};
use std::path::PathBuf;
use tauri::Listener;

#[derive(Parser)]
#[command(name = "firmwareflow-desktop", about = "FirmwareFlow desktop app", version)]
struct Cli {
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    /// Generate a source project or executable from a saved workflow (.ffc) file.
    Generate {
        /// Path to the workflow (.ffc) file to load.
        #[arg(long)]
        workflow: PathBuf,
        /// Output directory that will contain the generated project folder.
        #[arg(long)]
        output: PathBuf,
        /// Project name (used for the folder, CMake target, and file names).
        #[arg(long)]
        name: String,
        /// Generate C source only, or build a compiled executable.
        #[arg(long, value_enum, default_value_t = Mode::Source)]
        mode: Mode,
        /// Overwrite the output directory if it already exists and is not empty.
        #[arg(long)]
        overwrite: bool,
        /// Toolchain selection: auto, system, bundled, or custom.
        #[arg(long)]
        toolchain: Option<String>,
        /// Custom CMake executable path (used when --toolchain custom).
        #[arg(long)]
        cmake: Option<String>,
        /// Custom Ninja executable path (used when --toolchain custom).
        #[arg(long)]
        ninja: Option<String>,
        /// Custom GCC compiler executable path (used when --toolchain custom).
        #[arg(long)]
        compiler: Option<String>,
    },
    /// Validate a workflow (.ffc) file's edge directions without generating anything.
    Validate {
        /// Path to the workflow (.ffc) file to load.
        #[arg(long)]
        workflow: PathBuf,
    },
    /// Print the detected/bundled build environment status.
    ToolchainStatus {
        /// Toolchain selection: auto, system, bundled, or custom.
        #[arg(long)]
        toolchain: Option<String>,
        #[arg(long)]
        cmake: Option<String>,
        #[arg(long)]
        ninja: Option<String>,
        #[arg(long)]
        compiler: Option<String>,
        /// Print machine-readable JSON instead of a human-readable summary.
        #[arg(long)]
        json: bool,
    },
}

#[derive(Clone, Copy, ValueEnum)]
enum Mode {
    Source,
    Executable,
}

impl std::fmt::Display for Mode {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(match self {
            Mode::Source => "source",
            Mode::Executable => "executable",
        })
    }
}

impl From<Mode> for GenerateOutputMode {
    fn from(mode: Mode) -> Self {
        match mode {
            Mode::Source => GenerateOutputMode::Source,
            Mode::Executable => GenerateOutputMode::Executable,
        }
    }
}

/// Entry point checked from `main`. Returns `None` when the process was
/// launched with no arguments (a normal double-click GUI launch), so the
/// caller can fall through to `run()` unchanged. Returns `Some(exit_code)`
/// once a CLI subcommand has been parsed and executed.
pub fn maybe_run() -> Option<i32> {
    if std::env::args_os().len() <= 1 {
        return None;
    }

    #[cfg(windows)]
    attach_parent_console();

    let cli = Cli::parse();
    Some(dispatch(cli.command))
}

fn dispatch(command: Command) -> i32 {
    match command {
        Command::Generate {
            workflow,
            output,
            name,
            mode,
            overwrite,
            toolchain,
            cmake,
            ninja,
            compiler,
        } => run_generate(workflow, output, name, mode, overwrite, toolchain, cmake, ninja, compiler),
        Command::Validate { workflow } => run_validate(workflow),
        Command::ToolchainStatus {
            toolchain,
            cmake,
            ninja,
            compiler,
            json,
        } => run_toolchain_status(toolchain, cmake, ninja, compiler, json),
    }
}

fn build_app_handle() -> Result<tauri::AppHandle, String> {
    let app = tauri::Builder::default()
        .build(tauri::generate_context!())
        .map_err(|error| format!("Failed to initialize application context: {error}"))?;
    Ok(app.handle().clone())
}

#[allow(clippy::too_many_arguments)]
fn run_generate(
    workflow: PathBuf,
    output: PathBuf,
    name: String,
    mode: Mode,
    overwrite: bool,
    toolchain_selection: Option<String>,
    cmake: Option<String>,
    ninja: Option<String>,
    compiler: Option<String>,
) -> i32 {
    let workflow = match commands::load_workflow(workflow.to_string_lossy().to_string()) {
        Ok(workflow) => workflow,
        Err(error) => {
            eprintln!("Failed to load workflow: {error}");
            return 1;
        }
    };

    let app_handle = match build_app_handle() {
        Ok(handle) => handle,
        Err(error) => {
            eprintln!("{error}");
            return 1;
        }
    };

    let build_id = format!("cli-{}", std::process::id());
    let listener_build_id = build_id.clone();
    app_handle.listen_any("generate-progress", move |event| {
        if let Ok(progress) = serde_json::from_str::<GenerateProgressEvent>(event.payload()) {
            if progress.build_id == listener_build_id {
                eprintln!("[{:>3}%] {} - {}", progress.progress, progress.phase, progress.detail);
            }
        }
    });

    let custom_paths = toolchain::CustomToolchainPaths {
        cmake,
        ninja,
        compiler,
    };

    let result = commands::generate_project_blocking(
        app_handle,
        build_id,
        workflow,
        name,
        output.to_string_lossy().to_string(),
        overwrite,
        toolchain_selection,
        Some(custom_paths),
        mode.into(),
    );

    match result {
        Ok(generated) => {
            println!("{}", generated.log);
            println!("Project root: {}", generated.project_root);
            for file in &generated.generated_files {
                println!("  {file}");
            }
            0
        }
        Err(error) => {
            eprintln!("Generate failed: {error}");
            1
        }
    }
}

fn run_validate(workflow: PathBuf) -> i32 {
    let workflow = match commands::load_workflow(workflow.to_string_lossy().to_string()) {
        Ok(workflow) => workflow,
        Err(error) => {
            eprintln!("Failed to load workflow: {error}");
            return 1;
        }
    };

    match validate_edge_directions(&workflow) {
        Ok(()) => {
            println!("Workflow edge directions are valid.");
            0
        }
        Err(error) => {
            eprintln!("Workflow validation failed: {error}");
            1
        }
    }
}

fn run_toolchain_status(
    toolchain_selection: Option<String>,
    cmake: Option<String>,
    ninja: Option<String>,
    compiler: Option<String>,
    json: bool,
) -> i32 {
    let app_handle = match build_app_handle() {
        Ok(handle) => handle,
        Err(error) => {
            eprintln!("{error}");
            return 1;
        }
    };

    let custom_paths = toolchain::CustomToolchainPaths {
        cmake,
        ninja,
        compiler,
    };
    let environment = toolchain::detect(&app_handle, toolchain_selection.as_deref(), Some(&custom_paths));
    let bundle = toolchain::bundled_status(&app_handle);

    if json {
        let payload = serde_json::json!({ "environment": environment, "bundle": bundle });
        println!(
            "{}",
            serde_json::to_string_pretty(&payload).unwrap_or_else(|_| "{}".to_string())
        );
    } else {
        println!("Source: {}", environment.source);
        println!("Ready: {}", environment.ready);
        println!("Message: {}", environment.message);
        if environment.ready {
            println!("CMake: {}", environment.cmake);
            println!("Ninja: {}", environment.ninja);
            println!("Compiler: {}", environment.compiler);
            println!("OpenSSL root: {}", environment.openssl_root);
        }
        println!("Bundled archive available: {}", bundle.archive_available);
        println!("Bundled prepared: {}", bundle.prepared);
    }

    0
}

#[cfg(windows)]
fn attach_parent_console() {
    use std::ptr;
    use windows_sys::Win32::Foundation::{GENERIC_READ, GENERIC_WRITE, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::Storage::FileSystem::{
        CreateFileW, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING,
    };
    use windows_sys::Win32::System::Console::{
        AllocConsole, AttachConsole, GetStdHandle, SetStdHandle, ATTACH_PARENT_PROCESS,
        STD_ERROR_HANDLE, STD_INPUT_HANDLE, STD_OUTPUT_HANDLE,
    };

    fn wide_null(text: &str) -> Vec<u16> {
        text.encode_utf16().chain(std::iter::once(0)).collect()
    }

    // Rust's stdio handles on Windows are fetched fresh on every write, so
    // re-pointing them at the parent console (or a freshly allocated one, if
    // launched with no parent console at all) makes println!/eprintln! show
    // up in the caller's terminal even though this binary is built with
    // windows_subsystem = "windows" in release.
    //
    // Only do this when stdout is genuinely unset: a console-subsystem build
    // (debug) or output already redirected to a file/pipe both give a valid
    // handle here already, and must be left alone.
    unsafe {
        let existing_stdout = GetStdHandle(STD_OUTPUT_HANDLE);
        if !existing_stdout.is_null() && existing_stdout != INVALID_HANDLE_VALUE {
            return;
        }

        if AttachConsole(ATTACH_PARENT_PROCESS) == 0 {
            AllocConsole();
        }

        let conout = wide_null("CONOUT$");
        let output_handle = CreateFileW(
            conout.as_ptr(),
            GENERIC_READ | GENERIC_WRITE,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            ptr::null(),
            OPEN_EXISTING,
            0,
            ptr::null_mut(),
        );
        if output_handle != INVALID_HANDLE_VALUE {
            SetStdHandle(STD_OUTPUT_HANDLE, output_handle);
            SetStdHandle(STD_ERROR_HANDLE, output_handle);
        }

        let conin = wide_null("CONIN$");
        let input_handle = CreateFileW(
            conin.as_ptr(),
            GENERIC_READ | GENERIC_WRITE,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            ptr::null(),
            OPEN_EXISTING,
            0,
            ptr::null_mut(),
        );
        if input_handle != INVALID_HANDLE_VALUE {
            SetStdHandle(STD_INPUT_HANDLE, input_handle);
        }
    }
}
