use crate::generate::render::{
    render_cmake_lists, render_readme, render_run_bat, BatTemplateContext, CMakeTemplateContext,
    ReadmeTemplateContext,
};
use crate::generate::sanitize_target_name;
use crate::io_contract::{collect_cli_inputs, collect_cli_outputs};
use crate::model::{Workflow, WorkflowError};
use std::fmt::Write;

pub fn build_generated_cmake_lists(project_name: &str) -> Result<String, WorkflowError> {
    render_cmake_lists(&CMakeTemplateContext {
        target: sanitize_target_name(project_name),
    })
}

pub fn build_generated_readme(
    workflow: &Workflow,
    project_name: &str,
) -> Result<String, WorkflowError> {
    let target_name = sanitize_target_name(project_name);
    let inputs = collect_cli_inputs(workflow);
    let outputs = collect_cli_outputs(workflow);
    let mut variable_lines = String::new();

    if inputs.is_empty() && outputs.is_empty() {
        variable_lines.push_str("- This workflow does not require positional file arguments.\n");
    } else {
        variable_lines
            .push_str("- Positional arguments are bound in order: inputs first, then outputs.\n");
        for (index, entry) in inputs.iter().enumerate() {
            let _ = writeln!(
                variable_lines,
                "- Argument {}: `{}` loads `{}` (input).",
                index + 1,
                entry.name,
                entry.label
            );
        }
        for (index, entry) in outputs.iter().enumerate() {
            let _ = writeln!(
                variable_lines,
                "- Argument {}: `{}` writes `{}` (output).",
                inputs.len() + index + 1,
                entry.name,
                entry.label
            );
        }
    }

    render_readme(&ReadmeTemplateContext {
        target_name,
        variable_lines,
    })
}

pub fn build_generated_bat(
    workflow: &Workflow,
    project_name: &str,
) -> Result<String, WorkflowError> {
    let target_name = sanitize_target_name(project_name);
    let inputs = collect_cli_inputs(workflow);
    let outputs = collect_cli_outputs(workflow);
    let mut variable_block = String::new();
    let mut command_lines = String::new();

    if inputs.is_empty() && outputs.is_empty() {
        variable_block
            .push_str("REM This workflow does not require positional file arguments.\r\n\r\n");
        command_lines.push_str("    %DEBUG_ARG% %*\r\n");
    } else {
        variable_block.push_str(
            "REM Run this script from the project root (same folder as CMakeLists.txt).\r\n",
        );
        variable_block
            .push_str("REM Template example paths can be replaced with your own files.\r\n");
        for entry in inputs.iter().chain(outputs.iter()) {
            let example = entry.example.replace('/', "\\");
            if example.is_empty() {
                let _ = writeln!(variable_block, "set \"{}=\"\r", entry.name);
            } else {
                let _ = writeln!(
                    variable_block,
                    "set \"{}=%SCRIPT_DIR%{}\"\r",
                    entry.name, example
                );
            }
        }
        variable_block.push_str("\r\n");

        command_lines.push_str("    %DEBUG_ARG% ^\r\n");
        for entry in inputs.iter().chain(outputs.iter()) {
            let _ = writeln!(command_lines, "    \"%{}%\" ^\r", entry.name);
        }
        command_lines.push_str("    %*\r\n");
    }

    render_run_bat(&BatTemplateContext {
        target_name,
        variable_block,
        command_lines,
    })
}
