use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct Workflow {
    pub version: u32,
    #[serde(default)]
    pub settings: WorkflowSettings,
    pub nodes: Vec<WorkflowNode>,
    pub edges: Vec<WorkflowEdge>,
}

#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct WorkflowSettings {
    #[serde(rename = "executionMode")]
    #[serde(default = "default_execution_mode")]
    pub execution_mode: String,
    #[serde(
        rename = "projectName",
        default,
        skip_serializing_if = "Option::is_none"
    )]
    pub project_name: Option<String>,
    #[serde(
        rename = "outputDirectory",
        default,
        skip_serializing_if = "Option::is_none"
    )]
    pub output_directory: Option<String>,
}

impl Default for WorkflowSettings {
    fn default() -> Self {
        Self {
            execution_mode: default_execution_mode(),
            project_name: None,
            output_directory: None,
        }
    }
}

#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct NodePosition {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct WorkflowNode {
    pub id: String,
    pub kind: String,
    pub label: String,
    pub params: HashMap<String, String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub position: Option<NodePosition>,
}

#[derive(Debug, Deserialize, Serialize, Clone)]
pub struct WorkflowEdge {
    pub source: String,
    pub target: String,
    #[serde(rename = "sourceHandle", default)]
    pub source_handle: Option<String>,
    #[serde(rename = "targetHandle", default)]
    pub target_handle: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub order: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct CommandPreview {
    pub node_id: String,
    pub label: String,
    pub command: Vec<String>,
    pub output: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct RunResult {
    pub commands: Vec<CommandPreview>,
    pub log: String,
    pub final_output: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct GeneratedProjectResult {
    pub project_root: String,
    pub generated_files: Vec<String>,
    pub log: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GenerateProgressEvent {
    pub build_id: String,
    pub progress: u8,
    pub phase: String,
    pub detail: String,
}

#[derive(Debug, Deserialize)]
pub struct RuntimeOutputRequest {
    pub node_id: String,
    pub label: String,
    pub path: String,
}

#[derive(Debug, Serialize)]
pub struct RuntimeOutputResult {
    pub node_id: String,
    pub label: String,
    pub path: String,
    pub exists: bool,
    pub size_bytes: Option<u64>,
}

#[derive(Debug, Serialize)]
pub struct WorkflowExecutionResult {
    pub executable: String,
    pub arguments: Vec<String>,
    pub command: String,
    pub exit_code: Option<i32>,
    pub success: bool,
    pub stdout: String,
    pub stderr: String,
    pub outputs: Vec<RuntimeOutputResult>,
}

#[derive(Debug, Deserialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum GenerateOutputMode {
    Source,
    Executable,
}

#[derive(Debug, thiserror::Error)]
pub enum WorkflowError {
    #[error("{0}")]
    Message(String),
    #[error(transparent)]
    Io(#[from] std::io::Error),
    #[error(transparent)]
    Json(#[from] serde_json::Error),
}

impl serde::Serialize for WorkflowError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}

pub(crate) fn default_execution_mode() -> String {
    "single-step".to_string()
}
