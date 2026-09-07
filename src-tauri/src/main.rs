#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    if let Some(exit_code) = firmwareflow_desktop_lib::try_run_cli() {
        std::process::exit(exit_code);
    }
    firmwareflow_desktop_lib::run()
}
