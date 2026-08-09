pub mod one_shot;
pub mod render;
pub mod scaffold;
pub mod single_step;

use crate::model::{Workflow, WorkflowError, WorkflowNode};
use crate::workflow::validate_edge_directions;
use std::{
    collections::BTreeSet,
    fs,
    path::{Path, PathBuf},
};
use tauri::Manager;

pub(crate) fn sanitize_project_identifier(project_name: &str) -> String {
    let mut result = String::new();
    let mut last_was_separator = false;

    for ch in project_name.chars() {
        if ch.is_ascii_alphanumeric() {
            result.push(ch.to_ascii_lowercase());
            last_was_separator = false;
        } else if !last_was_separator && !result.is_empty() {
            result.push('_');
            last_was_separator = true;
        }
    }

    let result = result.trim_matches('_').to_string();
    if result.is_empty() {
        "firmware_project".to_string()
    } else if result
        .chars()
        .next()
        .map(|ch| ch.is_ascii_digit())
        .unwrap_or(false)
    {
        format!("project_{}", result)
    } else {
        result
    }
}

pub(crate) fn sanitize_target_name(project_name: &str) -> String {
    let mut result = String::new();
    let mut last_was_separator = false;

    for ch in project_name.chars() {
        if ch.is_ascii_alphanumeric() || ch == '_' || ch == '-' {
            result.push(ch);
            last_was_separator = false;
        } else if !last_was_separator && !result.is_empty() {
            result.push('-');
            last_was_separator = true;
        }
    }

    let result = result.trim_matches('-').to_string();
    if result.is_empty() {
        "firmwareflow-project".to_string()
    } else if result
        .chars()
        .next()
        .map(|ch| ch.is_ascii_digit())
        .unwrap_or(false)
    {
        format!("project-{}", result)
    } else {
        result
    }
}

pub(crate) fn escape_c_string(value: &str) -> String {
    let mut escaped = String::new();

    for ch in value.chars() {
        match ch {
            '\\' => escaped.push_str("\\\\"),
            '"' => escaped.push_str("\\\""),
            '\n' => escaped.push_str("\\n"),
            '\r' => {}
            '\t' => escaped.push_str("\\t"),
            _ => escaped.push(ch),
        }
    }

    escaped
}

fn is_placeholder_token(value: &str) -> Option<String> {
    let trimmed = value.trim();

    if trimmed.is_empty() {
        return None;
    }

    if trimmed.starts_with("${") && trimmed.ends_with('}') && trimmed.len() > 3 {
        let inner = &trimmed[2..trimmed.len() - 1];
        return Some(inner.to_string());
    }

    if trimmed.contains(['\\', '/', '.', ':', ' ']) {
        return None;
    }

    if (trimmed.len() % 2 == 0) && trimmed.chars().all(|ch| ch.is_ascii_hexdigit()) {
        return None;
    }

    if trimmed
        .chars()
        .all(|ch| ch.is_ascii_uppercase() || ch.is_ascii_digit() || ch == '_')
        && trimmed.chars().any(|ch| ch.is_ascii_alphabetic())
    {
        Some(trimmed.to_string())
    } else {
        None
    }
}

pub fn collect_placeholders(workflow: &Workflow) -> BTreeSet<String> {
    let mut placeholders = BTreeSet::new();

    for name in crate::io_contract::collect_io_placeholder_names(workflow) {
        placeholders.insert(name);
    }

    for node in &workflow.nodes {
        for value in node.params.values() {
            if let Some(name) = is_placeholder_token(value) {
                placeholders.insert(name);
            }
        }
    }

    placeholders
}

pub(crate) fn file_extension_for_kind(kind: &str) -> &'static str {
    match kind {
        "sha256-bin" | "ecdsa-sign-p256" | "rsa-sign-pkcs1-v15" | "rsa-sign-pss" | "aes-cmac"
        | "hmac-sha256" | "aes-ctr" | "aes-cbc" | "aes-ecb" => "bin",
        _ => "hex",
    }
}

pub(crate) fn step_param(node: &WorkflowNode, key: &str) -> String {
    node.params.get(key).cloned().unwrap_or_default()
}

pub fn build_main_c(
    workflow: &Workflow,
    project_name: &str,
    placeholders: &BTreeSet<String>,
) -> Result<String, WorkflowError> {
    validate_edge_directions(workflow)?;
    match workflow.settings.execution_mode.as_str() {
        "one-shot" => one_shot::build_one_shot_main_c(workflow, project_name, placeholders),
        _ => single_step::build_single_step_main_c(workflow, project_name, placeholders),
    }
}

pub(crate) fn copy_directory_recursive(
    source: &Path,
    destination: &Path,
) -> Result<(), WorkflowError> {
    fs::create_dir_all(destination)?;

    for entry in fs::read_dir(source)? {
        let entry = entry?;
        let entry_type = entry.file_type()?;
        let next_destination = destination.join(entry.file_name());

        if entry_type.is_dir() {
            copy_directory_recursive(&entry.path(), &next_destination)?;
        } else {
            fs::copy(entry.path(), next_destination)?;
        }
    }

    Ok(())
}

pub fn find_template_dir(app_handle: &tauri::AppHandle) -> Result<PathBuf, WorkflowError> {
    let mut candidates = Vec::new();

    if let Ok(resource_template) = app_handle
        .path()
        .resolve("template", tauri::path::BaseDirectory::Resource)
    {
        candidates.push(resource_template);
    }

    if let Ok(current_exe) = std::env::current_exe() {
        if let Some(parent) = current_exe.parent() {
            candidates.push(parent.to_path_buf());
            // Tauri bundle resources are beside the exe in a "resources" subdirectory
            candidates.push(parent.join("resources"));
            // Keep compatibility with older bundles that nested parent resources under "_up_".
            candidates.push(parent.join("_up_").join("_up_"));
        }
    }
    if let Ok(current_dir) = std::env::current_dir() {
        candidates.push(current_dir);
    }

    for candidate in candidates {
        for ancestor in candidate.ancestors() {
            let template_dir = ancestor.join("template");
            if template_dir
                .join("core")
                .join("src")
                .join("tool_firmware_editor_api.c")
                .exists()
                && template_dir
                    .join("core")
                    .join("include")
                    .join("tool_firmware_editor_api.h")
                    .exists()
            {
                return Ok(template_dir);
            }
        }
    }

    Err(WorkflowError::Message(
        "Template directory not found beside the current checkout.".to_string(),
    ))
}

pub use scaffold::{build_generated_bat, build_generated_cmake_lists, build_generated_readme};
