use crate::generate::{
    escape_c_string, file_extension_for_kind, render, sanitize_project_identifier,
    sanitize_target_name, step_param,
};
use crate::io_contract::{
    build_parse_args_implementation, build_positional_usage_section,
    build_single_step_io_bootstrap, collect_cli_inputs, collect_cli_outputs, is_processing_step,
};
use crate::model::{Workflow, WorkflowError, WorkflowNode};
use crate::workflow::{merge_uses_file2_first, workflow_order};
use std::{collections::BTreeSet, fmt::Write};

fn write_step_block(
    code: &mut String,
    function_prefix: &str,
    index: usize,
    node: &WorkflowNode,
) -> Result<(), WorkflowError> {
    let step_label = escape_c_string(&node.label);
    let ext = file_extension_for_kind(&node.kind);
    let default_output_name = format!(
        "{:02}_{}_out.{}",
        index + 1,
        node.kind.replace('-', "_"),
        ext
    );
    let output_param = step_param(node, "output");
    let previous_output_source = if node.kind == "output" || node.kind.starts_with("rsa-verify-") {
        "resolved_input"
    } else {
        "resolved_output"
    };

    writeln!(code, "  /* {} */", node.label).ok();
    writeln!(code, "  error[0] = '\\0';").ok();

    match node.kind.as_str() {
        "fill" => {
            writeln!(
                code,
                "  if (!{0}_resolve_input(i_options, \"{1}\", s_previous_output, &resolved_input, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "input"))
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_prepare_output(i_options, \"{1}\", \"{2}\", &resolved_output, &owned_output, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&output_param),
                escape_c_string(&default_output_name)
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_resolve_value(i_options, \"{1}\", &resolved_value, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "value"))
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_parse_u8(resolved_value, &fill_value, error, sizeof(error))) {{",
                function_prefix
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  status = tool_firmware_editor_fill_file(resolved_input, \"{0}\", fill_value, resolved_output, error, sizeof(error));",
                escape_c_string(&step_param(node, "range"))
            )
            .ok();
        }
        "delete" => {
            writeln!(
                code,
                "  if (!{0}_resolve_input(i_options, \"{1}\", s_previous_output, &resolved_input, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "input"))
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_prepare_output(i_options, \"{1}\", \"{2}\", &resolved_output, &owned_output, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&output_param),
                escape_c_string(&default_output_name)
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  status = tool_firmware_editor_delete_file(resolved_input, \"{0}\", resolved_output, error, sizeof(error));",
                escape_c_string(&step_param(node, "range"))
            )
            .ok();
        }
        "crc" => {
            writeln!(
                code,
                "  if (!{0}_resolve_input(i_options, \"{1}\", s_previous_output, &resolved_input, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "input"))
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_prepare_output(i_options, \"{1}\", \"{2}\", &resolved_output, &owned_output, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&output_param),
                escape_c_string(&default_output_name)
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  status = tool_firmware_editor_crc_file(resolved_input, \"{0}\", \"{1}\", resolved_output, error, sizeof(error));",
                escape_c_string(&step_param(node, "range")),
                escape_c_string(&step_param(node, "address"))
            )
            .ok();
        }
        "sha256" => {
            writeln!(
                code,
                "  if (!{0}_resolve_input(i_options, \"{1}\", s_previous_output, &resolved_input, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "input"))
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_prepare_output(i_options, \"{1}\", \"{2}\", &resolved_output, &owned_output, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&output_param),
                escape_c_string(&default_output_name)
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  status = tool_firmware_editor_sha256_file(resolved_input, \"{0}\", \"{1}\", resolved_output, error, sizeof(error));",
                escape_c_string(&step_param(node, "range")),
                escape_c_string(&step_param(node, "address"))
            )
            .ok();
        }
        "sha256-bin" => {
            writeln!(
                code,
                "  if (!{0}_resolve_input(i_options, \"{1}\", s_previous_output, &resolved_input, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "input"))
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_prepare_output(i_options, \"{1}\", \"{2}\", &resolved_output, &owned_output, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&output_param),
                escape_c_string(&default_output_name)
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  status = tool_firmware_editor_sha256_bin_file(resolved_input, \"{0}\", resolved_output, error, sizeof(error));",
                escape_c_string(&step_param(node, "range"))
            )
            .ok();
        }
        "ecdsa-sign-p256" => {
            writeln!(
                code,
                "  if (!{0}_resolve_input(i_options, \"{1}\", s_previous_output, &resolved_input, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "input"))
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_prepare_output(i_options, \"{1}\", \"{2}\", &resolved_output, &owned_output, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&output_param),
                escape_c_string(&default_output_name)
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_resolve_value(i_options, \"{1}\", &resolved_key, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "key"))
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  status = tool_firmware_editor_ecdsa_p256_sign_raw_file(resolved_input, \"{0}\", resolved_key, resolved_output, error, sizeof(error));",
                escape_c_string(&step_param(node, "range"))
            )
            .ok();
        }
        "rsa-sign-pkcs1-v15" => {
            writeln!(
                code,
                "  if (!{0}_resolve_input(i_options, \"{1}\", s_previous_output, &resolved_input, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "input"))
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_prepare_output(i_options, \"{1}\", \"{2}\", &resolved_output, &owned_output, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&output_param),
                escape_c_string(&default_output_name)
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_resolve_value(i_options, \"{1}\", &resolved_key, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "key"))
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  status = tool_firmware_editor_rsa_sign_pkcs1_v15_file(resolved_input, \"{0}\", resolved_key, resolved_output, error, sizeof(error));",
                escape_c_string(&step_param(node, "range"))
            )
            .ok();
        }
        "rsa-sign-pss" => {
            writeln!(
                code,
                "  if (!{0}_resolve_input(i_options, \"{1}\", s_previous_output, &resolved_input, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "input"))
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_prepare_output(i_options, \"{1}\", \"{2}\", &resolved_output, &owned_output, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&output_param),
                escape_c_string(&default_output_name)
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_resolve_value(i_options, \"{1}\", &resolved_key, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "key"))
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  status = tool_firmware_editor_rsa_sign_pss_file(resolved_input, \"{0}\", resolved_key, resolved_output, error, sizeof(error));",
                escape_c_string(&step_param(node, "range"))
            )
            .ok();
        }
        "aes-cmac" | "hmac-sha256" => {
            writeln!(
                code,
                "  if (!{0}_resolve_input(i_options, \"{1}\", s_previous_output, &resolved_input, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "input"))
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_prepare_output(i_options, \"{1}\", \"{2}\", &resolved_output, &owned_output, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&output_param),
                escape_c_string(&default_output_name)
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_resolve_value(i_options, \"{1}\", &resolved_key, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "key"))
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  status = {0}(resolved_input, \"{1}\", resolved_key, resolved_output, error, sizeof(error));",
                if node.kind == "hmac-sha256" {
                    "tool_firmware_editor_hmac_sha256_file"
                } else {
                    "tool_firmware_editor_aes_cmac_file"
                },
                escape_c_string(&step_param(node, "range"))
            )
            .ok();
        }
        "rsa-verify-pkcs1-v15" | "rsa-verify-pss" => {
            // Verification produces no artifact: keep resolved_output NULL so
            // the previous output chain continues with the verified input.
            writeln!(code, "  resolved_output = NULL;").ok();
            writeln!(
                code,
                "  if (!{0}_resolve_input(i_options, \"{1}\", s_previous_output, &resolved_input, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "input"))
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_resolve_value(i_options, \"{1}\", &resolved_key, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "key"))
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            let signature_param = step_param(node, "signature");
            if signature_param.trim().is_empty() {
                writeln!(code, "  resolved_value = s_previous_output;").ok();
            } else {
                writeln!(
                    code,
                    "  if (!{0}_resolve_value(i_options, \"{1}\", &resolved_value, error, sizeof(error))) {{",
                    function_prefix,
                    escape_c_string(&signature_param)
                )
                .ok();
                writeln!(code, "    goto done;").ok();
                writeln!(code, "  }}").ok();
            }
            writeln!(
                code,
                "  if ((resolved_value == NULL) || (resolved_value[0] == '\\0')) {{"
            )
            .ok();
            writeln!(
                code,
                "    (void)snprintf(error, sizeof(error), \"{} requires a signature file path or an upstream signature output.\");",
                step_label
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  status = {0}(resolved_input, \"{1}\", resolved_key, resolved_value, error, sizeof(error));",
                if node.kind == "rsa-verify-pss" {
                    "tool_firmware_editor_rsa_verify_pss_file"
                } else {
                    "tool_firmware_editor_rsa_verify_pkcs1_v15_file"
                },
                escape_c_string(&step_param(node, "range"))
            )
            .ok();
        }
        "aes-ctr" | "aes-cbc" | "aes-ecb" => {
            writeln!(
                code,
                "  if (!{0}_resolve_input(i_options, \"{1}\", s_previous_output, &resolved_input, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "input"))
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_prepare_output(i_options, \"{1}\", \"{2}\", &resolved_output, &owned_output, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&output_param),
                escape_c_string(&default_output_name)
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_resolve_value(i_options, \"{1}\", &resolved_key, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "key"))
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            if node.kind != "aes-ecb" {
                writeln!(
                    code,
                    "  if (!{0}_resolve_value(i_options, \"{1}\", &resolved_value, error, sizeof(error))) {{",
                    function_prefix,
                    escape_c_string(&step_param(node, "iv"))
                )
                .ok();
                writeln!(code, "    goto done;").ok();
                writeln!(code, "  }}").ok();
            }
            let decrypt = if step_param(node, "operation") == "decrypt" {
                1
            } else {
                0
            };
            let call = match node.kind.as_str() {
                "aes-cbc" => format!(
                    "  status = tool_firmware_editor_aes_cbc_file(resolved_input, resolved_key, resolved_value, {decrypt}, resolved_output, error, sizeof(error));"
                ),
                "aes-ecb" => format!(
                    "  status = tool_firmware_editor_aes_ecb_file(resolved_input, resolved_key, {decrypt}, resolved_output, error, sizeof(error));"
                ),
                _ => "  status = tool_firmware_editor_aes_ctr_file(resolved_input, resolved_key, resolved_value, resolved_output, error, sizeof(error));".to_string(),
            };
            writeln!(code, "{call}").ok();
        }
        "embed-signature" => {
            writeln!(
                code,
                "  if (!{0}_resolve_input(i_options, \"{1}\", s_previous_output, &resolved_base, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "base"))
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_resolve_value(i_options, \"{1}\", &resolved_insert, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "signature"))
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_prepare_output(i_options, \"{1}\", \"{2}\", &resolved_output, &owned_output, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&output_param),
                escape_c_string(&default_output_name)
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  status = tool_firmware_editor_embed_signature_file(resolved_base, resolved_insert, \"{0}\", \"{1}\", \"{2}\", resolved_output, error, sizeof(error));",
                escape_c_string(&step_param(node, "address")),
                escape_c_string(&step_param(node, "size")),
                escape_c_string(&step_param(node, "fill"))
            )
            .ok();
        }
        "insert" => {
            writeln!(
                code,
                "  if (!{0}_resolve_input(i_options, \"{1}\", s_previous_output, &resolved_base, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "base"))
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_resolve_value(i_options, \"{1}\", &resolved_insert, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "insert"))
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_prepare_output(i_options, \"{1}\", \"{2}\", &resolved_output, &owned_output, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&output_param),
                escape_c_string(&default_output_name)
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  status = tool_firmware_editor_insert_file(resolved_base, resolved_insert, \"{0}\", resolved_output, error, sizeof(error));",
                escape_c_string(&step_param(node, "address"))
            )
            .ok();
        }
        "merge" => {
            let file2_first = merge_uses_file2_first(node);
            writeln!(
                code,
                "  if (!{0}_resolve_input(i_options, \"{1}\", s_previous_output, &resolved_file1, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "file1"))
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_resolve_value(i_options, \"{1}\", &resolved_file2, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "file2"))
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_prepare_output(i_options, \"{1}\", \"{2}\", &resolved_output, &owned_output, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&output_param),
                escape_c_string(&default_output_name)
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            if file2_first {
                writeln!(
                    code,
                    "  status = tool_firmware_editor_merge_files(resolved_file2, \"{0}\", resolved_file1, \"{1}\", resolved_output, error, sizeof(error));",
                    escape_c_string(&step_param(node, "range2")),
                    escape_c_string(&step_param(node, "range1"))
                )
                .ok();
            } else {
                writeln!(
                    code,
                    "  status = tool_firmware_editor_merge_files(resolved_file1, \"{0}\", resolved_file2, \"{1}\", resolved_output, error, sizeof(error));",
                    escape_c_string(&step_param(node, "range1")),
                    escape_c_string(&step_param(node, "range2"))
                )
                .ok();
            }
        }
        "output" => {
            writeln!(
                code,
                "  if (!{0}_resolve_input(i_options, \"{1}\", s_previous_output, &resolved_input, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "input"))
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_resolve_value(i_options, \"{1}\", &resolved_output, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&output_param)
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if ((resolved_output == NULL) || (resolved_output[0] == '\\0')) {{"
            )
            .ok();
            writeln!(
                code,
                "    (void)snprintf(error, sizeof(error), \"{} requires output file path.\");",
                step_label
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_create_parent_directories(resolved_output)) {{",
                function_prefix
            )
            .ok();
            writeln!(
                code,
                "    (void)snprintf(error, sizeof(error), \"Failed to create output directory: %s\", resolved_output);"
            )
            .ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            if step_param(node, "range").trim().is_empty() {
                writeln!(
                    code,
                    "  if (!{0}_copy_file(resolved_input, resolved_output, error, sizeof(error))) {{",
                    function_prefix
                )
                .ok();
                writeln!(code, "    goto done;").ok();
                writeln!(code, "  }}").ok();
                writeln!(code, "  status = 0;").ok();
            } else {
                writeln!(code, "  owned_image = NULL;").ok();
                writeln!(
                    code,
                    "  if (tool_firmware_editor_image_create(&owned_image, error, sizeof(error)) != 0) {{"
                )
                .ok();
                writeln!(code, "    goto done;").ok();
                writeln!(code, "  }}").ok();
                writeln!(code, "  current_image = owned_image;").ok();
                writeln!(
                    code,
                    "  if (tool_firmware_editor_image_load_file(current_image, resolved_input, NULL, error, sizeof(error)) != 0) {{"
                )
                .ok();
                writeln!(code, "    goto done;").ok();
                writeln!(code, "  }}").ok();
                writeln!(
                    code,
                    "  status = tool_firmware_editor_image_write_file(current_image, resolved_output, \"{0}\", 1, 0xFFU, error, sizeof(error));",
                    escape_c_string(&step_param(node, "range"))
                )
                .ok();
                writeln!(
                    code,
                    "  if (owned_image != NULL) {{ tool_firmware_editor_image_destroy(owned_image); owned_image = NULL; current_image = NULL; }}"
                )
                .ok();
            }
        }
        _ => {
            return Err(WorkflowError::Message(format!(
                "Unsupported generator step kind: {}",
                node.kind
            )));
        }
    }

    writeln!(
        code,
        "  if ({0}_run_step(i_options->debug, \"{1}\", status, resolved_output != NULL ? resolved_output : \"ok\", error) != 0) {{",
        function_prefix, step_label
    )
    .ok();
    writeln!(code, "    goto done;").ok();
    writeln!(code, "  }}").ok();
    writeln!(
        code,
        "  if ({1} != NULL && !{0}_set_previous_output(&s_previous_output, {1}, error, sizeof(error))) {{",
        function_prefix,
        previous_output_source
    )
    .ok();
    writeln!(code, "    goto done;").ok();
    writeln!(code, "  }}").ok();
    writeln!(code, "  free(owned_output);").ok();
    writeln!(code, "  owned_output = NULL;").ok();
    writeln!(code).ok();

    Ok(())
}

pub(crate) fn build_single_step_main_c(
    workflow: &Workflow,
    project_name: &str,
    placeholders: &BTreeSet<String>,
) -> Result<String, WorkflowError> {
    let function_prefix = sanitize_project_identifier(project_name);
    let macro_prefix = function_prefix.to_ascii_uppercase();
    let ordered_nodes = workflow_order(workflow)?;
    let cli_inputs = collect_cli_inputs(workflow);
    let cli_outputs = collect_cli_outputs(workflow);
    let processing_nodes = ordered_nodes
        .into_iter()
        .filter(|node| is_processing_step(&node.kind))
        .collect::<Vec<_>>();
    let mut step_blocks = String::new();
    let io_bootstrap_blocks = build_single_step_io_bootstrap(&function_prefix, &cli_inputs);
    let parse_args_implementation =
        build_parse_args_implementation(&function_prefix, &macro_prefix, &cli_inputs, &cli_outputs);

    for (index, node) in processing_nodes.iter().enumerate() {
        write_step_block(&mut step_blocks, &function_prefix, index, node)?;
    }

    let mut usage_section = build_positional_usage_section(&cli_inputs, &cli_outputs);
    let mut placeholder_debug = String::new();

    if !placeholders.is_empty() {
        usage_section.push_str("                \"\\nVariables:\\n\"\n");
        for placeholder in placeholders {
            writeln!(
                &mut usage_section,
                "                \"  --set {0} <value>\\n\"",
                escape_c_string(placeholder)
            )
            .ok();
            writeln!(
                &mut placeholder_debug,
                "    {0}_print_variable(\"{1}\", &options);\n",
                function_prefix,
                escape_c_string(placeholder)
            )
            .ok();
        }
    }

    render::render_single_step_main_c(&render::MainCTemplateContext {
        macro_prefix,
        function_prefix,
        target_name: sanitize_target_name(project_name),
        usage_section,
        parse_args_implementation,
        io_bootstrap_blocks,
        step_blocks,
        placeholder_debug,
        max_artifacts: None,
    })
}
