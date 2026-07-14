use crate::model::{CommandPreview, RunResult, Workflow, WorkflowError, WorkflowNode};
use crate::workflow::{merge_uses_file2_first, param, required_param, workflow_order};
use std::{
    fs,
    path::{Path, PathBuf},
    process::Command,
};
use tauri::Manager;

pub(crate) fn default_tool_path(app_handle: &tauri::AppHandle) -> PathBuf {
    let sidecar_name = if cfg!(windows) {
        "tool-firmware-editor.exe"
    } else {
        "tool-firmware-editor"
    };

    app_handle
        .path()
        .resolve(sidecar_name, tauri::path::BaseDirectory::Resource)
        .unwrap_or_else(|_| PathBuf::from("../build").join(sidecar_name))
}

fn temp_output(work_dir: &Path, index: usize, node: &WorkflowNode) -> String {
    let extension = if node.kind == "sha256-bin"
        || node.kind == "rsa-sign-pkcs1-v15"
        || node.kind == "rsa-sign-pss"
        || node.kind == "aes-cmac"
        || node.kind == "hmac-sha256"
        || node.kind == "aes-ctr"
        || node.kind == "aes-cbc"
        || node.kind == "aes-ecb"
        || node.kind == "rsa"
    {
        "bin"
    } else {
        "hex"
    };

    work_dir
        .join(format!("{:02}_{}_out.{}", index + 1, node.kind, extension))
        .to_string_lossy()
        .to_string()
}

fn build_command(
    node: &WorkflowNode,
    index: usize,
    previous_output: Option<&str>,
    work_dir: &Path,
) -> Result<CommandPreview, WorkflowError> {
    let mut args = Vec::new();
    let mut output = param(node, "output").map(ToOwned::to_owned);
    let primary_input = param(node, "input")
        .map(ToOwned::to_owned)
        .or_else(|| previous_output.map(ToOwned::to_owned));

    match node.kind.as_str() {
        "fill" => {
            let output_path = output.unwrap_or_else(|| temp_output(work_dir, index, node));
            args.extend([
                "-fill".to_string(),
                primary_input.ok_or_else(|| {
                    WorkflowError::Message(format!("{} requires input", node.label))
                })?,
                required_param(node, "range")?,
                param(node, "value").unwrap_or("0xFF").to_string(),
                output_path.clone(),
            ]);
            output = Some(output_path);
        }
        "crc" => {
            let output_path = output.unwrap_or_else(|| temp_output(work_dir, index, node));
            args.extend([
                "-crc".to_string(),
                primary_input.ok_or_else(|| {
                    WorkflowError::Message(format!("{} requires input", node.label))
                })?,
                required_param(node, "range")?,
                required_param(node, "address")?,
                output_path.clone(),
            ]);
            output = Some(output_path);
        }
        "delete" => {
            let output_path = output.unwrap_or_else(|| temp_output(work_dir, index, node));
            args.extend([
                "-delete".to_string(),
                primary_input.ok_or_else(|| {
                    WorkflowError::Message(format!("{} requires input", node.label))
                })?,
                required_param(node, "range")?,
                output_path.clone(),
            ]);
            output = Some(output_path);
        }
        "sha256" => {
            let output_path = output.unwrap_or_else(|| temp_output(work_dir, index, node));
            args.extend([
                "-sha256".to_string(),
                primary_input.ok_or_else(|| {
                    WorkflowError::Message(format!("{} requires input", node.label))
                })?,
                required_param(node, "range")?,
                required_param(node, "address")?,
                output_path.clone(),
            ]);
            output = Some(output_path);
        }
        "sha256-bin" => {
            let output_path = output.unwrap_or_else(|| temp_output(work_dir, index, node));
            args.extend([
                "-sha256-bin".to_string(),
                primary_input.ok_or_else(|| {
                    WorkflowError::Message(format!("{} requires input", node.label))
                })?,
                required_param(node, "range")?,
                output_path.clone(),
            ]);
            output = Some(output_path);
        }
        "rsa-sign-pkcs1-v15" | "rsa-sign-pss" => {
            let output_path = output.unwrap_or_else(|| temp_output(work_dir, index, node));
            args.extend([
                format!("-{}", node.kind),
                primary_input.ok_or_else(|| {
                    WorkflowError::Message(format!("{} requires input", node.label))
                })?,
                required_param(node, "range")?,
                required_param(node, "key")?,
                output_path.clone(),
            ]);
            output = Some(output_path);
        }
        "aes-cmac" | "hmac-sha256" => {
            let output_path = output.unwrap_or_else(|| temp_output(work_dir, index, node));
            args.extend([
                format!("-{}", node.kind),
                primary_input.ok_or_else(|| {
                    WorkflowError::Message(format!("{} requires input", node.label))
                })?,
                required_param(node, "range")?,
                required_param(node, "key")?,
                output_path.clone(),
            ]);
            output = Some(output_path);
        }
        "aes-ctr" => {
            let output_path = output.unwrap_or_else(|| temp_output(work_dir, index, node));
            args.extend([
                "-aes-ctr".to_string(),
                primary_input.ok_or_else(|| {
                    WorkflowError::Message(format!("{} requires input", node.label))
                })?,
                required_param(node, "key")?,
                required_param(node, "iv")?,
                output_path.clone(),
            ]);
            output = Some(output_path);
        }
        "aes-cbc" | "aes-ecb" => {
            let output_path = output.unwrap_or_else(|| temp_output(work_dir, index, node));
            let operation = param(node, "operation").unwrap_or("encrypt");
            args.push(format!("-{}-{}", node.kind, operation));
            args.push(
                primary_input.ok_or_else(|| {
                    WorkflowError::Message(format!("{} requires input", node.label))
                })?,
            );
            args.push(required_param(node, "key")?);
            if node.kind == "aes-cbc" {
                args.push(required_param(node, "iv")?);
            }
            args.push(output_path.clone());
            output = Some(output_path);
        }
        "insert" => {
            let output_path = output.unwrap_or_else(|| temp_output(work_dir, index, node));
            args.extend([
                "-insert".to_string(),
                param(node, "base")
                    .map(ToOwned::to_owned)
                    .or_else(|| previous_output.map(ToOwned::to_owned))
                    .ok_or_else(|| {
                        WorkflowError::Message(format!("{} requires base", node.label))
                    })?,
                required_param(node, "insert")?,
                required_param(node, "address")?,
                output_path.clone(),
            ]);
            output = Some(output_path);
        }
        "merge" => {
            let output_path = output.unwrap_or_else(|| temp_output(work_dir, index, node));
            let file1 = param(node, "file1")
                .map(ToOwned::to_owned)
                .or_else(|| previous_output.map(ToOwned::to_owned))
                .ok_or_else(|| WorkflowError::Message(format!("{} requires file1", node.label)))?;
            let range1 = required_param(node, "range1")?;
            let file2 = required_param(node, "file2")?;
            let range2 = required_param(node, "range2")?;
            if merge_uses_file2_first(node) {
                args.extend([
                    "-merge".to_string(),
                    file2,
                    range2,
                    file1,
                    range1,
                    output_path.clone(),
                ]);
            } else {
                args.extend([
                    "-merge".to_string(),
                    file1,
                    range1,
                    file2,
                    range2,
                    output_path.clone(),
                ]);
            }
            output = Some(output_path);
        }
        "output" => {
            let output_path = required_param(node, "output")?;
            let export_range = param(node, "range").filter(|value| !value.is_empty());
            let input_path = primary_input
                .ok_or_else(|| WorkflowError::Message(format!("{} requires input", node.label)))?;

            if export_range.is_some() {
                return Err(WorkflowError::Message(
                    "preview/run does not support ranged output export yet".to_string(),
                ));
            }

            args.extend(["__copy__".to_string(), input_path, output_path.clone()]);
            output = Some(output_path);
        }
        _ => {
            return Err(WorkflowError::Message(format!(
                "Unsupported step kind: {}",
                node.kind
            )));
        }
    }

    Ok(CommandPreview {
        node_id: node.id.clone(),
        label: node.label.clone(),
        command: args,
        output,
    })
}

fn build_commands(
    workflow: &Workflow,
    work_dir: &Path,
) -> Result<Vec<CommandPreview>, WorkflowError> {
    let mut previous_output: Option<String> = None;
    let mut commands = Vec::new();

    for (index, node) in workflow_order(workflow)?.into_iter().enumerate() {
        let command = build_command(node, index, previous_output.as_deref(), work_dir)?;
        if node.kind != "output" {
            previous_output = command.output.clone().or(previous_output);
        }
        commands.push(command);
    }

    Ok(commands)
}

#[tauri::command]
pub fn preview_commands(
    workflow: Workflow,
    work_dir: Option<String>,
) -> Result<Vec<CommandPreview>, WorkflowError> {
    let base_dir = work_dir
        .map(PathBuf::from)
        .unwrap_or_else(|| std::env::temp_dir().join("tool-firmware-editor-workflow"));
    build_commands(&workflow, &base_dir)
}

#[tauri::command]
pub fn run_workflow(
    app_handle: tauri::AppHandle,
    workflow: Workflow,
    tool_path: Option<String>,
    work_dir: Option<String>,
) -> Result<RunResult, WorkflowError> {
    let tool = tool_path
        .map(PathBuf::from)
        .unwrap_or_else(|| default_tool_path(&app_handle));
    if !tool.exists() {
        return Err(WorkflowError::Message(format!(
            "Tool executable not found: {}",
            tool.display()
        )));
    }

    let base_dir = work_dir
        .map(PathBuf::from)
        .unwrap_or_else(|| std::env::temp_dir().join("tool-firmware-editor-workflow"));
    fs::create_dir_all(&base_dir)?;

    let commands = build_commands(&workflow, &base_dir)?;
    let mut log = String::new();
    let mut final_output = None;

    for command in &commands {
        if command.command.first().map(String::as_str) == Some("__copy__") {
            if command.command.len() != 3 {
                return Err(WorkflowError::Message(format!(
                    "{} produced an invalid copy command",
                    command.label
                )));
            }
            let source = &command.command[1];
            let destination = &command.command[2];
            log.push_str(&format!("> copy {} {}\n", source, destination));
            if let Some(parent) = Path::new(destination).parent() {
                fs::create_dir_all(parent)?;
            }
            fs::copy(source, destination)?;
        } else {
            log.push_str(&format!(
                "> {} {}\n",
                tool.display(),
                command.command.join(" ")
            ));
            let mut process = Command::new(&tool);
            process.args(&command.command);
            hide_console_window(&mut process);
            let output = process.output()?;
            log.push_str(&String::from_utf8_lossy(&output.stdout));
            log.push_str(&String::from_utf8_lossy(&output.stderr));
            if !output.status.success() {
                return Err(WorkflowError::Message(format!(
                    "{} failed with status {}\n{}",
                    command.label, output.status, log
                )));
            }
        }
        final_output = command.output.clone().or(final_output);
    }

    Ok(RunResult {
        commands,
        log,
        final_output,
    })
}

#[cfg(windows)]
fn hide_console_window(command: &mut Command) {
    use std::os::windows::process::CommandExt;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    command.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
fn hide_console_window(_command: &mut Command) {}
