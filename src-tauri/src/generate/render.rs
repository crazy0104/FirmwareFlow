use crate::model::WorkflowError;
use handlebars::Handlebars;
use serde::Serialize;
use std::sync::OnceLock;

static ENGINE: OnceLock<Handlebars<'static>> = OnceLock::new();

fn engine() -> &'static Handlebars<'static> {
    ENGINE.get_or_init(|| {
        let mut handlebars = Handlebars::new();
        handlebars.set_strict_mode(false);
        handlebars
            .register_template_string(
                "single-step/main.c",
                include_str!("../../templates/single-step/main.c.hbs"),
            )
            .expect("register single-step main.c template");
        handlebars
            .register_template_string(
                "one-shot/main.c",
                include_str!("../../templates/one-shot/main.c.hbs"),
            )
            .expect("register one-shot main.c template");
        handlebars
            .register_template_string(
                "CMakeLists.txt",
                include_str!("../../templates/CMakeLists.txt.hbs"),
            )
            .expect("register CMakeLists.txt template");
        handlebars
            .register_template_string("README.md", include_str!("../../templates/README.md.hbs"))
            .expect("register README.md template");
        handlebars
            .register_template_string("run.bat", include_str!("../../templates/run.bat.hbs"))
            .expect("register run.bat template");
        handlebars
    })
}

fn render<T: Serialize>(template: &str, context: &T) -> Result<String, WorkflowError> {
    engine()
        .render(template, context)
        .map_err(|error| WorkflowError::Message(format!("Template render failed: {error}")))
}

#[derive(Serialize)]
pub struct MainCTemplateContext {
    pub macro_prefix: String,
    pub function_prefix: String,
    pub target_name: String,
    pub usage_section: String,
    pub parse_args_implementation: String,
    pub io_bootstrap_blocks: String,
    pub step_blocks: String,
    pub placeholder_debug: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max_artifacts: Option<usize>,
}

pub fn render_single_step_main_c(context: &MainCTemplateContext) -> Result<String, WorkflowError> {
    render("single-step/main.c", context)
}

pub fn render_one_shot_main_c(context: &MainCTemplateContext) -> Result<String, WorkflowError> {
    render("one-shot/main.c", context)
}

#[derive(Serialize)]
pub struct CMakeTemplateContext {
    pub target: String,
}

pub fn render_cmake_lists(context: &CMakeTemplateContext) -> Result<String, WorkflowError> {
    render("CMakeLists.txt", context)
}

#[derive(Serialize)]
pub struct ReadmeTemplateContext {
    pub target_name: String,
    pub variable_lines: String,
}

pub fn render_readme(context: &ReadmeTemplateContext) -> Result<String, WorkflowError> {
    render("README.md", context)
}

#[derive(Serialize)]
pub struct BatTemplateContext {
    pub target_name: String,
    pub variable_block: String,
    pub command_lines: String,
}

pub fn render_run_bat(context: &BatTemplateContext) -> Result<String, WorkflowError> {
    render("run.bat", context)
}
