use crate::generate::{escape_c_string, step_param};
use crate::model::{Workflow, WorkflowNode};
use std::fmt::Write;

#[derive(Debug, Clone)]
pub struct CliIoEntry {
    pub order: u32,
    pub name: String,
    pub label: String,
    pub example: String,
}

pub fn is_boundary_step(kind: &str) -> bool {
    kind == "input"
}

pub fn is_processing_step(kind: &str) -> bool {
    !is_boundary_step(kind)
}

pub fn parse_order(node: &WorkflowNode) -> u32 {
    step_param(node, "order").parse::<u32>().unwrap_or(0)
}

pub fn collect_cli_inputs(workflow: &Workflow) -> Vec<CliIoEntry> {
    let mut entries: Vec<CliIoEntry> = workflow
        .nodes
        .iter()
        .filter(|node| node.kind == "input")
        .map(|node| {
            let name = {
                let output = step_param(node, "output");
                if output.is_empty() {
                    format!("INPUT_{}", parse_order(node))
                } else {
                    output
                }
            };
            CliIoEntry {
                order: parse_order(node),
                name,
                label: node.label.clone(),
                example: step_param(node, "example"),
            }
        })
        .collect();
    entries.sort_by_key(|entry| entry.order);
    entries
}

/// An Output step exports as a CLI positional argument unless its `target`
/// param is "file" (missing param defaults to the CLI target).
fn is_cli_bound_output(node: &WorkflowNode) -> bool {
    node.kind == "output" && step_param(node, "target") != "file"
}

pub fn collect_cli_outputs(workflow: &Workflow) -> Vec<CliIoEntry> {
    let mut entries: Vec<CliIoEntry> = workflow
        .nodes
        .iter()
        .filter(|node| is_cli_bound_output(node))
        .map(|node| {
            let order = parse_order(node);
            let name = {
                let output = step_param(node, "output");
                if output.is_empty() {
                    format!("CLI_OUT_{order}")
                } else {
                    output
                }
            };
            CliIoEntry {
                order,
                name,
                label: node.label.clone(),
                example: step_param(node, "example"),
            }
        })
        .collect();

    entries.sort_by_key(|entry| entry.order);
    entries
}

pub fn collect_io_placeholder_names(workflow: &Workflow) -> Vec<String> {
    let mut names: Vec<String> = collect_cli_inputs(workflow)
        .into_iter()
        .map(|entry| entry.name)
        .collect();
    for entry in collect_cli_outputs(workflow) {
        if !names.iter().any(|name| name == &entry.name) {
            names.push(entry.name);
        }
    }
    names
}

pub fn build_positional_usage_section(inputs: &[CliIoEntry], outputs: &[CliIoEntry]) -> String {
    if inputs.is_empty() && outputs.is_empty() {
        return String::new();
    }

    let mut section = String::from("                \"\\nPositional arguments:\\n\"\n");
    for entry in inputs {
        let _ = writeln!(
            section,
            "                \"  <file>  {} (input)\\n\"",
            escape_c_string(&entry.label)
        );
    }
    for entry in outputs {
        let _ = writeln!(
            section,
            "                \"  <file>  {} (output)\\n\"",
            escape_c_string(&entry.label)
        );
    }
    section
}

pub fn build_parse_args_implementation(
    function_prefix: &str,
    macro_prefix: &str,
    inputs: &[CliIoEntry],
    outputs: &[CliIoEntry],
) -> String {
    let input_count = inputs.len();
    let output_count = outputs.len();
    let positional_count = input_count + output_count;

    let mut code = format!(
        "static bool {function_prefix}_parse_args(int i_argc, char **i_argv, {function_prefix}_options_type *o_options, char *o_error, size_t i_error_size) {{\n  int index = 1;\n  size_t positional_index = 0U;\n  memset(o_options, 0, sizeof(*o_options));\n  while (index < i_argc) {{\n    if ((strcmp(i_argv[index], \"--debug\") == 0) || (strcmp(i_argv[index], \"-d\") == 0)) {{\n      o_options->debug = true;\n      index++;\n    }} else if (strcmp(i_argv[index], \"--set\") == 0) {{\n      const char *name = NULL;\n      const char *value = NULL;\n      const char *separator = NULL;\n      size_t name_length = 0U;\n      char *owned_name = NULL;\n      if ((index + 1) >= i_argc) {{\n        (void)snprintf(o_error, i_error_size, \"--set requires NAME VALUE or NAME=VALUE.\");\n        return false;\n      }}\n      separator = strchr(i_argv[index + 1], '=');\n      if (separator != NULL) {{\n        name_length = (size_t)(separator - i_argv[index + 1]);\n        if ((name_length == 0U) || (name_length >= 128U)) {{\n          (void)snprintf(o_error, i_error_size, \"Invalid variable name in --set.\");\n          return false;\n        }}\n        owned_name = (char *)malloc(name_length + 1U);\n        if (owned_name == NULL) {{\n          (void)snprintf(o_error, i_error_size, \"Failed to allocate variable name.\");\n          return false;\n        }}\n        memcpy(owned_name, i_argv[index + 1], name_length);\n        owned_name[name_length] = '\\0';\n        name = owned_name;\n        value = separator + 1;\n        index += 2;\n      }} else {{\n        if ((index + 2) >= i_argc) {{\n          (void)snprintf(o_error, i_error_size, \"--set requires NAME VALUE.\");\n          return false;\n        }}\n        name = i_argv[index + 1];\n        value = i_argv[index + 2];\n        index += 3;\n      }}\n      if (o_options->variable_count >= {macro_prefix}_MAX_VARIABLES) {{\n        (void)snprintf(o_error, i_error_size, \"Too many variables; max is %u.\", {macro_prefix}_MAX_VARIABLES);\n        free(owned_name);\n        return false;\n      }}\n      o_options->variables[o_options->variable_count].name = name;\n      o_options->variables[o_options->variable_count].value = value;\n      o_options->variable_count++;\n    }} else if ({function_prefix}_is_help_argument(i_argv[index])) {{\n      return false;\n    }} else if ({function_prefix}_is_version_argument(i_argv[index])) {{\n      index++;\n    }} else {{\n"
    );

    if positional_count == 0 {
        code.push_str("      (void)snprintf(o_error, i_error_size, \"Unknown argument: %s\", i_argv[index]);\n      return false;\n");
    } else {
        code.push_str("      if (positional_index >= ");
        code.push_str(&positional_count.to_string());
        code.push_str("U) {\n        (void)snprintf(o_error, i_error_size, \"Too many positional arguments.\");\n        return false;\n      }\n");
        for (index, entry) in inputs.iter().enumerate() {
            let _ = writeln!(
                code,
                "      if (positional_index == {index}U) {{\n        if (o_options->variable_count >= {macro_prefix}_MAX_VARIABLES) {{\n          (void)snprintf(o_error, i_error_size, \"Too many variables; max is %u.\", {macro_prefix}_MAX_VARIABLES);\n          return false;\n        }}\n        o_options->variables[o_options->variable_count].name = \"{name}\";\n        o_options->variables[o_options->variable_count].value = i_argv[index];\n        o_options->variable_count++;\n        positional_index++;\n        index++;\n        continue;\n      }}",
                macro_prefix = macro_prefix,
                name = escape_c_string(&entry.name)
            );
        }
        for (offset, entry) in outputs.iter().enumerate() {
            let positional = input_count + offset;
            let _ = writeln!(
                code,
                "      if (positional_index == {positional}U) {{\n        if (o_options->variable_count >= {macro_prefix}_MAX_VARIABLES) {{\n          (void)snprintf(o_error, i_error_size, \"Too many variables; max is %u.\", {macro_prefix}_MAX_VARIABLES);\n          return false;\n        }}\n        o_options->variables[o_options->variable_count].name = \"{name}\";\n        o_options->variables[o_options->variable_count].value = i_argv[index];\n        o_options->variable_count++;\n        positional_index++;\n        index++;\n        continue;\n      }}",
                macro_prefix = macro_prefix,
                name = escape_c_string(&entry.name)
            );
        }
        code.push_str("      (void)snprintf(o_error, i_error_size, \"Unknown argument: %s\", i_argv[index]);\n      return false;\n");
    }

    code.push_str("    }\n  }\n");
    if !inputs.is_empty() || !outputs.is_empty() {
        let _ = writeln!(
            code,
            "  if (positional_index != {}U) {{\n    (void)snprintf(o_error, i_error_size, \"Expected {} positional argument(s).\");\n    return false;\n  }}",
            positional_count, positional_count
        );
    }
    code.push_str("  return true;\n}\n");
    code
}

pub fn build_one_shot_io_bootstrap(
    workflow: &Workflow,
    function_prefix: &str,
    macro_prefix: &str,
    inputs: &[CliIoEntry],
) -> String {
    let mut code = String::new();
    for entry in inputs {
        let input_node = find_cli_input_node(workflow, entry);
        let loader = input_node
            .map(|node| step_param(node, "loader"))
            .unwrap_or_default();
        if loader == "variable" {
            let _ = writeln!(
                code,
                "  /* Input: {} (CLI variable only) */",
                escape_c_string(&entry.label)
            );
            writeln!(code).ok();
            continue;
        }

        if loader == "binary" {
            let name = escape_c_string(&entry.name);
            let label = escape_c_string(&entry.label);
            let _ = writeln!(code, "  /* Input: {label} (binary) */");
            writeln!(code, "  error[0] = '\\0';").ok();
            writeln!(code, "  resolved_input = NULL;").ok();
            writeln!(code, "  current_bytes = NULL;").ok();
            writeln!(code, "  current_size = 0U;").ok();
            writeln!(code, "  source_artifact = NULL;").ok();
            writeln!(code, "  owned_bytes = NULL;").ok();
            let _ = writeln!(
                code,
                "  if (!{function_prefix}_resolve_value(i_options, \"{name}\", &resolved_input, error, sizeof(error))) {{\n    goto done;\n  }}"
            );
            let _ = writeln!(
                code,
                "  if (!{function_prefix}_resolve_binary_source(resolved_input, &runtime, &current_bytes, &current_size, &source_artifact, &owned_bytes, error, sizeof(error))) {{\n    goto done;\n  }}"
            );
            let _ = writeln!(
                code,
                "  if (!{function_prefix}_set_artifact_name(source_artifact, \"{name}\", error, sizeof(error))) {{\n    goto done;\n  }}"
            );
            let _ = writeln!(code, "  runtime.previous_output = \"{name}\";");
            let _ = writeln!(
                code,
                "  if ({function_prefix}_run_step(i_options->debug, \"Load {label}\", 0, \"{name}\", error) != 0) {{\n    goto done;\n  }}"
            );
            writeln!(code).ok();
            continue;
        }

        let _ = writeln!(code, "  /* Input: {} */", escape_c_string(&entry.label));
        writeln!(code, "  error[0] = '\\0';").ok();
        writeln!(code, "  resolved_input = NULL;").ok();
        writeln!(code, "  current_image = NULL;").ok();
        writeln!(code, "  source_artifact = NULL;").ok();
        writeln!(code, "  owned_image = NULL;").ok();
        let name = escape_c_string(&entry.name);
        let label = escape_c_string(&entry.label);
        let _ = writeln!(
            code,
            "  if (!{function_prefix}_resolve_value(i_options, \"{name}\", &resolved_input, error, sizeof(error))) {{\n    goto done;\n  }}",
            function_prefix = function_prefix,
            name = name
        );
        let _ = writeln!(
            code,
            "  if (!{function_prefix}_resolve_image_source(resolved_input, NULL, &runtime, &current_image, &source_artifact, &owned_image, error, sizeof(error))) {{\n    goto done;\n  }}",
            function_prefix = function_prefix
        );
        let _ = writeln!(
            code,
            "  if (!{function_prefix}_remember_image_artifact(&runtime, source_artifact, \"{name}\", current_image, error, sizeof(error))) {{\n    goto done;\n  }}",
            function_prefix = function_prefix,
            name = name
        );
        writeln!(code, "  owned_image = NULL;").ok();
        let _ = writeln!(code, "  runtime.previous_output = \"{name}\";", name = name);
        let _ = writeln!(
            code,
            "  if ({function_prefix}_run_step(i_options->debug, \"Load {label}\", 0, \"{name}\", error) != 0) {{\n    goto done;\n  }}",
            function_prefix = function_prefix,
            label = label,
            name = name
        );
        writeln!(code).ok();
    }
    let _ = macro_prefix;
    code
}

fn find_cli_input_node<'a>(workflow: &'a Workflow, entry: &CliIoEntry) -> Option<&'a WorkflowNode> {
    workflow.nodes.iter().find(|node| {
        if node.kind != "input" {
            return false;
        }
        let name = {
            let output = step_param(node, "output");
            if output.is_empty() {
                format!("INPUT_{}", parse_order(node))
            } else {
                output
            }
        };
        name == entry.name
    })
}

pub fn build_single_step_io_bootstrap(function_prefix: &str, inputs: &[CliIoEntry]) -> String {
    let mut code = String::new();
    for entry in inputs {
        let _ = writeln!(code, "  /* Input: {} */", escape_c_string(&entry.label));
        writeln!(code, "  error[0] = '\\0';").ok();
        writeln!(code, "  resolved_input = NULL;").ok();
        writeln!(code, "  resolved_output = NULL;").ok();
        writeln!(code, "  owned_output = NULL;").ok();
        let name = escape_c_string(&entry.name);
        let label = escape_c_string(&entry.label);
        let _ = writeln!(
            code,
            "  if (!{function_prefix}_resolve_value(i_options, \"{name}\", &resolved_input, error, sizeof(error))) {{\n    goto done;\n  }}",
            function_prefix = function_prefix,
            name = name
        );
        let _ = writeln!(
            code,
            "  if (!{function_prefix}_set_previous_output(&s_previous_output, \"{name}\", error, sizeof(error))) {{\n    goto done;\n  }}",
            function_prefix = function_prefix,
            name = name
        );
        let _ = writeln!(
            code,
            "  if ({function_prefix}_run_step(i_options->debug, \"Register {label}\", 0, resolved_input, error) != 0) {{\n    goto done;\n  }}",
            function_prefix = function_prefix,
            label = label
        );
        writeln!(code).ok();
    }
    code
}
