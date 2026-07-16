mod commands;
mod execution;
mod generate;
mod io_contract;
mod model;
mod toolchain;
mod workflow;

#[cfg(test)]
mod tests;

pub use model::{
    CommandPreview, GeneratedProjectResult, RunResult, Workflow, WorkflowEdge, WorkflowError,
    WorkflowNode, WorkflowSettings,
};

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            commands::choose_workflow_file_for_open,
            commands::choose_workflow_file_for_save,
            commands::choose_workflow_file_for_share,
            commands::choose_project_directory,
            toolchain::choose_toolchain_file,
            toolchain::detect_build_environment,
            toolchain::get_bundled_toolchain_status,
            toolchain::prepare_bundled_toolchain,
            toolchain::open_toolchain_website,
            commands::generate_project,
            commands::get_default_tool_path,
            commands::load_workflow,
            execution::preview_commands,
            execution::run_workflow,
            commands::save_workflow,
        ])
        .run(tauri::generate_context!())
        .expect("failed to run application");
}
