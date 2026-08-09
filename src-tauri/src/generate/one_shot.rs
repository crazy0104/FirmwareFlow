use crate::generate::{
    escape_c_string, file_extension_for_kind, render, sanitize_project_identifier,
    sanitize_target_name, step_param,
};
use crate::io_contract::{
    build_one_shot_io_bootstrap, build_parse_args_implementation, build_positional_usage_section,
    collect_cli_inputs, collect_cli_outputs, collect_io_placeholder_names, is_processing_step,
};
use crate::model::{Workflow, WorkflowError, WorkflowNode};
use crate::workflow::{merge_uses_file2_first, workflow_order_with_priority};
use std::{collections::BTreeSet, fmt::Write};

fn output_is_binary(kind: &str) -> bool {
    matches!(
        kind,
        "ecdsa-sign-p256"
            | "rsa-sign-pkcs1-v15"
            | "rsa-sign-pss"
            | "sha256-bin"
            | "aes-cmac"
            | "hmac-sha256"
            | "aes-ctr"
            | "aes-cbc"
            | "aes-ecb"
    )
}

fn is_bound_cli_variable(workflow: &Workflow, name: &str) -> bool {
    collect_io_placeholder_names(workflow)
        .iter()
        .any(|candidate| candidate == name)
}

fn emit_resolved_output(
    code: &mut String,
    workflow: &Workflow,
    function_prefix: &str,
    output_param: &str,
    default_output_name: &str,
) {
    if output_param.is_empty() {
        writeln!(
            code,
            "  resolved_output = \"{}\";",
            escape_c_string(default_output_name)
        )
        .ok();
        return;
    }

    if is_bound_cli_variable(workflow, output_param) {
        writeln!(
            code,
            "  if (!{0}_resolve_value(i_options, \"{1}\", &resolved_output, error, sizeof(error))) {{",
            function_prefix,
            escape_c_string(output_param)
        )
        .ok();
        writeln!(code, "    goto done;").ok();
        writeln!(code, "  }}").ok();
        return;
    }

    writeln!(
        code,
        "  resolved_output = \"{}\";",
        escape_c_string(output_param)
    )
    .ok();
}

fn emit_resolved_step_input(
    code: &mut String,
    function_prefix: &str,
    input_param: &str,
    target_var: &str,
) {
    if input_param.is_empty() {
        writeln!(
            code,
            "  if (!{0}_resolve_input(i_options, \"\", runtime.previous_output, &{1}, error, sizeof(error))) {{",
            function_prefix, target_var
        )
        .ok();
        writeln!(code, "    goto done;").ok();
        writeln!(code, "  }}").ok();
        return;
    }

    writeln!(
        code,
        "  {0} = \"{1}\";",
        target_var,
        escape_c_string(input_param)
    )
    .ok();
}

fn build_one_shot_step_block(
    code: &mut String,
    function_prefix: &str,
    index: usize,
    node: &WorkflowNode,
    workflow: &Workflow,
) -> Result<(), WorkflowError> {
    let step_label = escape_c_string(&node.label);
    let macro_prefix = function_prefix.to_ascii_uppercase();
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
    writeln!(code, "  resolved_input = NULL;").ok();
    writeln!(code, "  resolved_output = NULL;").ok();
    writeln!(code, "  resolved_value = NULL;").ok();
    writeln!(code, "  resolved_key = NULL;").ok();
    writeln!(code, "  resolved_base = NULL;").ok();
    writeln!(code, "  resolved_insert = NULL;").ok();
    writeln!(code, "  resolved_file1 = NULL;").ok();
    writeln!(code, "  resolved_file2 = NULL;").ok();
    writeln!(code, "  current_image = NULL;").ok();
    writeln!(code, "  source_artifact = NULL;").ok();
    writeln!(code, "  owned_image = NULL;").ok();
    writeln!(code, "  current_bytes = NULL;").ok();
    writeln!(code, "  current_size = 0U;").ok();
    writeln!(code, "  owned_bytes = NULL;").ok();
    writeln!(code, "  signature_size = 0U;").ok();
    emit_resolved_output(
        code,
        workflow,
        function_prefix,
        &output_param,
        &default_output_name,
    );

    match node.kind.as_str() {
        "fill" => {
            emit_resolved_step_input(
                code,
                function_prefix,
                &step_param(node, "input"),
                "resolved_input",
            );
            writeln!(
                code,
                "  if (!{0}_resolve_image_source(resolved_input, NULL, &runtime, &current_image, &source_artifact, &owned_image, error, sizeof(error))) {{",
                function_prefix
            ).ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_resolve_value(i_options, \"{1}\", &resolved_value, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "value"))
            ).ok();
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
                "  status = tool_firmware_editor_image_fill_gaps(current_image, \"{0}\", fill_value, error, sizeof(error));",
                escape_c_string(&step_param(node, "range"))
            ).ok();
        }
        "delete" => {
            emit_resolved_step_input(
                code,
                function_prefix,
                &step_param(node, "input"),
                "resolved_input",
            );
            writeln!(
                code,
                "  if (!{0}_resolve_image_source(resolved_input, NULL, &runtime, &current_image, &source_artifact, &owned_image, error, sizeof(error))) {{",
                function_prefix
            ).ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  status = tool_firmware_editor_image_delete_range(current_image, \"{0}\", error, sizeof(error));",
                escape_c_string(&step_param(node, "range"))
            ).ok();
        }
        "crc" => {
            emit_resolved_step_input(
                code,
                function_prefix,
                &step_param(node, "input"),
                "resolved_input",
            );
            writeln!(
                code,
                "  if (!{0}_resolve_image_source(resolved_input, NULL, &runtime, &current_image, &source_artifact, &owned_image, error, sizeof(error))) {{",
                function_prefix
            ).ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  status = tool_firmware_editor_image_crc(current_image, \"{0}\", \"{1}\", error, sizeof(error));",
                escape_c_string(&step_param(node, "range")),
                escape_c_string(&step_param(node, "address"))
            ).ok();
        }
        "sha256" => {
            emit_resolved_step_input(
                code,
                function_prefix,
                &step_param(node, "input"),
                "resolved_input",
            );
            writeln!(
                code,
                "  if (!{0}_resolve_image_source(resolved_input, NULL, &runtime, &current_image, &source_artifact, &owned_image, error, sizeof(error))) {{",
                function_prefix
            ).ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  status = tool_firmware_editor_image_sha256_insert(current_image, \"{0}\", \"{1}\", error, sizeof(error));",
                escape_c_string(&step_param(node, "range")),
                escape_c_string(&step_param(node, "address"))
            ).ok();
        }
        "sha256-bin" => {
            emit_resolved_step_input(
                code,
                function_prefix,
                &step_param(node, "input"),
                "resolved_input",
            );
            writeln!(
                code,
                "  if (!{0}_resolve_image_source(resolved_input, NULL, &runtime, &current_image, &source_artifact, &owned_image, error, sizeof(error))) {{",
                function_prefix
            ).ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  status = tool_firmware_editor_image_sha256(current_image, \"{0}\", signature_buffer, sizeof(signature_buffer), &signature_size, error, sizeof(error));",
                escape_c_string(&step_param(node, "range"))
            ).ok();
            writeln!(code, "  if (status == 0) {{").ok();
            writeln!(code, "    owned_bytes = (uint8_t *)malloc(signature_size);").ok();
            writeln!(
                code,
                "    if ((signature_size > 0U) && (owned_bytes == NULL)) {{"
            )
            .ok();
            writeln!(
                code,
                "      (void)snprintf(error, sizeof(error), \"Failed to allocate SHA256 buffer.\");"
            )
            .ok();
            writeln!(code, "      status = 1;").ok();
            writeln!(code, "    }}").ok();
            writeln!(code, "    if ((status == 0) && (signature_size > 0U)) {{ memcpy(owned_bytes, signature_buffer, signature_size); }}").ok();
            writeln!(code, "    current_bytes = owned_bytes;").ok();
            writeln!(code, "    current_size = signature_size;").ok();
            writeln!(code, "  }}").ok();
        }
        "ecdsa-sign-p256" | "rsa-sign-pkcs1-v15" | "rsa-sign-pss" => {
            emit_resolved_step_input(
                code,
                function_prefix,
                &step_param(node, "input"),
                "resolved_input",
            );
            writeln!(
                code,
                "  if (!{0}_resolve_image_source(resolved_input, NULL, &runtime, &current_image, &source_artifact, &owned_image, error, sizeof(error))) {{",
                function_prefix
            ).ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_resolve_value(i_options, \"{1}\", &resolved_key, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "key"))
            ).ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  status = {0}(current_image, \"{1}\", resolved_key, signature_buffer, sizeof(signature_buffer), &signature_size, error, sizeof(error));",
                match node.kind.as_str() {
                    "ecdsa-sign-p256" => "tool_firmware_editor_image_ecdsa_p256_sign_raw",
                    "rsa-sign-pss" => "tool_firmware_editor_image_rsa_sign_pss",
                    _ => "tool_firmware_editor_image_rsa_sign_pkcs1_v15",
                },
                escape_c_string(&step_param(node, "range"))
            ).ok();
            writeln!(code, "  if (status == 0) {{").ok();
            writeln!(code, "    owned_bytes = (uint8_t *)malloc(signature_size);").ok();
            writeln!(
                code,
                "    if ((signature_size > 0U) && (owned_bytes == NULL)) {{"
            )
            .ok();
            writeln!(code, "      (void)snprintf(error, sizeof(error), \"Failed to allocate signature buffer.\");").ok();
            writeln!(code, "      status = 1;").ok();
            writeln!(code, "    }}").ok();
            writeln!(code, "    if ((status == 0) && (signature_size > 0U)) {{ memcpy(owned_bytes, signature_buffer, signature_size); }}").ok();
            writeln!(code, "    current_bytes = owned_bytes;").ok();
            writeln!(code, "    current_size = signature_size;").ok();
            writeln!(code, "  }}").ok();
        }
        "rsa-verify-pkcs1-v15" | "rsa-verify-pss" => {
            // Verification produces no artifact: keep resolved_output NULL so
            // the source artifact keeps its name and the previous output chain
            // continues with the verified input.
            writeln!(code, "  resolved_output = NULL;").ok();
            emit_resolved_step_input(
                code,
                function_prefix,
                &step_param(node, "input"),
                "resolved_input",
            );
            writeln!(
                code,
                "  if (!{0}_resolve_image_source(resolved_input, NULL, &runtime, &current_image, &source_artifact, &owned_image, error, sizeof(error))) {{",
                function_prefix
            ).ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_resolve_value(i_options, \"{1}\", &resolved_key, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "key"))
            ).ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            emit_resolved_step_input(
                code,
                function_prefix,
                &step_param(node, "signature"),
                "resolved_value",
            );
            writeln!(
                code,
                "  if (!{0}_resolve_value(i_options, resolved_value, &resolved_value, error, sizeof(error))) {{",
                function_prefix
            ).ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_resolve_binary_source(resolved_value, &runtime, &current_bytes, &current_size, NULL, &owned_bytes, error, sizeof(error))) {{",
                function_prefix
            ).ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  status = {0}(current_image, \"{1}\", resolved_key, current_bytes, current_size, error, sizeof(error));",
                if node.kind == "rsa-verify-pss" {
                    "tool_firmware_editor_image_rsa_verify_pss"
                } else {
                    "tool_firmware_editor_image_rsa_verify_pkcs1_v15"
                },
                escape_c_string(&step_param(node, "range"))
            ).ok();
        }
        "aes-cmac" | "hmac-sha256" => {
            emit_resolved_step_input(
                code,
                function_prefix,
                &step_param(node, "input"),
                "resolved_input",
            );
            writeln!(
                code,
                "  if (!{0}_resolve_image_source(resolved_input, NULL, &runtime, &current_image, &source_artifact, &owned_image, error, sizeof(error))) {{",
                function_prefix
            ).ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_resolve_value(i_options, \"{1}\", &resolved_key, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "key"))
            ).ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  status = {0}(current_image, \"{1}\", resolved_key, signature_buffer, sizeof(signature_buffer), &signature_size, error, sizeof(error));",
                if node.kind == "hmac-sha256" {
                    "tool_firmware_editor_image_hmac_sha256"
                } else {
                    "tool_firmware_editor_image_aes_cmac"
                },
                escape_c_string(&step_param(node, "range"))
            ).ok();
            writeln!(code, "  if (status == 0) {{").ok();
            writeln!(code, "    owned_bytes = (uint8_t *)malloc(signature_size);").ok();
            writeln!(
                code,
                "    if ((signature_size > 0U) && (owned_bytes == NULL)) {{"
            )
            .ok();
            writeln!(
                code,
                "      (void)snprintf(error, sizeof(error), \"Failed to allocate MAC buffer.\");"
            )
            .ok();
            writeln!(code, "      status = 1;").ok();
            writeln!(code, "    }}").ok();
            writeln!(code, "    if ((status == 0) && (signature_size > 0U)) {{ memcpy(owned_bytes, signature_buffer, signature_size); }}").ok();
            writeln!(code, "    current_bytes = owned_bytes;").ok();
            writeln!(code, "    current_size = signature_size;").ok();
            writeln!(code, "  }}").ok();
        }
        "aes-ctr" | "aes-cbc" | "aes-ecb" => {
            emit_resolved_step_input(
                code,
                function_prefix,
                &step_param(node, "input"),
                "resolved_input",
            );
            writeln!(
                code,
                "  if (!{0}_resolve_binary_source(resolved_input, &runtime, &current_bytes, &current_size, &source_artifact, &owned_bytes, error, sizeof(error))) {{",
                function_prefix
            ).ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_resolve_value(i_options, \"{1}\", &resolved_key, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&step_param(node, "key"))
            ).ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            if node.kind != "aes-ecb" {
                writeln!(
                    code,
                    "  if (!{0}_resolve_value(i_options, \"{1}\", &resolved_value, error, sizeof(error))) {{",
                    function_prefix,
                    escape_c_string(&step_param(node, "iv"))
                ).ok();
                writeln!(code, "    goto done;").ok();
                writeln!(code, "  }}").ok();
            }
            writeln!(
                code,
                "  owned_binary_output = (uint8_t *)malloc(current_size > 0U ? current_size : 1U);"
            )
            .ok();
            writeln!(code, "  if (owned_binary_output == NULL) {{").ok();
            writeln!(code, "    (void)snprintf(error, sizeof(error), \"Failed to allocate AES output buffer.\");").ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            let decrypt = if step_param(node, "operation") == "decrypt" {
                1
            } else {
                0
            };
            let call = match node.kind.as_str() {
                "aes-cbc" => format!(
                    "  status = tool_firmware_editor_aes_cbc_data(current_bytes, current_size, resolved_key, resolved_value, {decrypt}, owned_binary_output, current_size, &signature_size, error, sizeof(error));"
                ),
                "aes-ecb" => format!(
                    "  status = tool_firmware_editor_aes_ecb_data(current_bytes, current_size, resolved_key, {decrypt}, owned_binary_output, current_size, &signature_size, error, sizeof(error));"
                ),
                _ => "  status = tool_firmware_editor_aes_ctr_data(current_bytes, current_size, resolved_key, resolved_value, owned_binary_output, current_size, &signature_size, error, sizeof(error));".to_string(),
            };
            writeln!(code, "{call}").ok();
            writeln!(code, "  if (status == 0) {{").ok();
            writeln!(code, "    current_bytes = owned_binary_output;").ok();
            writeln!(code, "    current_size = signature_size;").ok();
            writeln!(code, "    owned_bytes = owned_binary_output;").ok();
            writeln!(code, "    owned_binary_output = NULL;").ok();
            writeln!(code, "  }}").ok();
        }
        "embed-signature" => {
            emit_resolved_step_input(
                code,
                function_prefix,
                &step_param(node, "base"),
                "resolved_base",
            );
            emit_resolved_step_input(
                code,
                function_prefix,
                &step_param(node, "signature"),
                "resolved_insert",
            );
            writeln!(
                code,
                "  if (!{0}_resolve_image_source(resolved_base, NULL, &runtime, &current_image, &source_artifact, &owned_image, error, sizeof(error))) {{",
                function_prefix
            ).ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_resolve_binary_source(resolved_insert, &runtime, &current_bytes, &current_size, NULL, &owned_bytes, error, sizeof(error))) {{",
                function_prefix
            ).ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  status = tool_firmware_editor_image_embed_signature(current_image, current_bytes, current_size, \"{0}\", \"{1}\", \"{2}\", error, sizeof(error));",
                escape_c_string(&step_param(node, "address")),
                escape_c_string(&step_param(node, "size")),
                escape_c_string(&step_param(node, "fill"))
            ).ok();
        }
        "insert" => {
            emit_resolved_step_input(
                code,
                function_prefix,
                &step_param(node, "base"),
                "resolved_base",
            );
            emit_resolved_step_input(
                code,
                function_prefix,
                &step_param(node, "insert"),
                "resolved_insert",
            );
            writeln!(
                code,
                "  if (!{0}_resolve_image_source(resolved_base, NULL, &runtime, &current_image, &source_artifact, &owned_image, error, sizeof(error))) {{",
                function_prefix
            ).ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  if (!{0}_resolve_binary_source(resolved_insert, &runtime, &current_bytes, &current_size, NULL, &owned_bytes, error, sizeof(error))) {{",
                function_prefix
            ).ok();
            writeln!(code, "    goto done;").ok();
            writeln!(code, "  }}").ok();
            writeln!(
                code,
                "  status = tool_firmware_editor_image_insert_bytes(current_image, current_bytes, current_size, \"{0}\", error, sizeof(error));",
                escape_c_string(&step_param(node, "address"))
            ).ok();
        }
        "merge" => {
            let file2_first = merge_uses_file2_first(node);
            emit_resolved_step_input(
                code,
                function_prefix,
                &step_param(node, "file1"),
                "resolved_file1",
            );
            emit_resolved_step_input(
                code,
                function_prefix,
                &step_param(node, "file2"),
                "resolved_file2",
            );
            if file2_first {
                writeln!(
                    code,
                    "  if (!{0}_resolve_image_source(resolved_file2, \"{1}\", &runtime, &current_image, &source_artifact, &owned_image, error, sizeof(error))) {{",
                    function_prefix,
                    escape_c_string(&step_param(node, "range2"))
                ).ok();
                writeln!(code, "    goto done;").ok();
                writeln!(code, "  }}").ok();
                writeln!(
                    code,
                    "  if (!{0}_resolve_image_source(resolved_file1, \"{1}\", &runtime, &secondary_image, NULL, &owned_secondary_image, error, sizeof(error))) {{",
                    function_prefix,
                    escape_c_string(&step_param(node, "range1"))
                ).ok();
                writeln!(code, "    goto done;").ok();
                writeln!(code, "  }}").ok();
            } else {
                writeln!(
                    code,
                    "  if (!{0}_resolve_image_source(resolved_file1, \"{1}\", &runtime, &current_image, &source_artifact, &owned_image, error, sizeof(error))) {{",
                    function_prefix,
                    escape_c_string(&step_param(node, "range1"))
                ).ok();
                writeln!(code, "    goto done;").ok();
                writeln!(code, "  }}").ok();
                writeln!(
                    code,
                    "  if (!{0}_resolve_image_source(resolved_file2, \"{1}\", &runtime, &secondary_image, NULL, &owned_secondary_image, error, sizeof(error))) {{",
                    function_prefix,
                    escape_c_string(&step_param(node, "range2"))
                ).ok();
                writeln!(code, "    goto done;").ok();
                writeln!(code, "  }}").ok();
            }
            writeln!(code, "  status = tool_firmware_editor_image_merge(current_image, secondary_image, error, sizeof(error));").ok();
        }
        "output" => {
            emit_resolved_step_input(
                code,
                function_prefix,
                &step_param(node, "input"),
                "resolved_input",
            );
            writeln!(
                code,
                "  if (!{0}_resolve_value(i_options, \"{1}\", &resolved_output, error, sizeof(error))) {{",
                function_prefix,
                escape_c_string(&output_param)
            ).ok();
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
                "  source_artifact = {0}_find_artifact(&runtime, resolved_input);",
                function_prefix
            )
            .ok();
            if step_param(node, "range").trim().is_empty() {
                writeln!(code, "  if (source_artifact == NULL) {{").ok();
                writeln!(
                    code,
                    "    if (!{0}_copy_file(resolved_input, resolved_output, error, sizeof(error))) {{",
                    function_prefix
                ).ok();
                writeln!(code, "      goto done;").ok();
                writeln!(code, "    }}").ok();
                writeln!(code, "    status = 0;").ok();
                writeln!(
                    code,
                    "  }} else if (source_artifact->kind == {0}_ARTIFACT_IMAGE) {{",
                    macro_prefix
                )
                .ok();
                writeln!(code, "    current_image = source_artifact->image;").ok();
                writeln!(code, "    status = tool_firmware_editor_image_write_file(current_image, resolved_output, NULL, 1, 0xFFU, error, sizeof(error));").ok();
                writeln!(
                    code,
                    "  }} else if (source_artifact->kind == {0}_ARTIFACT_BINARY) {{",
                    macro_prefix
                )
                .ok();
                writeln!(
                    code,
                    "    if (!{0}_write_binary_file(resolved_output, source_artifact->bytes, source_artifact->size, error, sizeof(error))) {{",
                    function_prefix
                ).ok();
                writeln!(code, "      goto done;").ok();
                writeln!(code, "    }}").ok();
                writeln!(code, "    status = 0;").ok();
                writeln!(code, "  }} else {{").ok();
                writeln!(code, "    (void)snprintf(error, sizeof(error), \"Unsupported file kind for export.\");").ok();
                writeln!(code, "    goto done;").ok();
                writeln!(code, "  }}").ok();
            } else {
                writeln!(
                    code,
                    "  if (!{0}_resolve_image_source(resolved_input, NULL, &runtime, &current_image, &source_artifact, &owned_image, error, sizeof(error))) {{",
                    function_prefix
                ).ok();
                writeln!(code, "    goto done;").ok();
                writeln!(code, "  }}").ok();
                writeln!(
                    code,
                    "  status = tool_firmware_editor_image_write_file(current_image, resolved_output, \"{0}\", 1, 0xFFU, error, sizeof(error));",
                    escape_c_string(&step_param(node, "range"))
                ).ok();
            }
        }
        _ => {
            return Err(WorkflowError::Message(format!(
                "Unsupported one-shot step kind: {}",
                node.kind
            )));
        }
    }

    writeln!(
        code,
        "  if ({0}_run_step(i_options->debug, \"{1}\", status, resolved_output != NULL ? resolved_output : \"ok\", error) != 0) {{",
        function_prefix, step_label
    ).ok();
    writeln!(code, "    goto done;").ok();
    writeln!(code, "  }}").ok();

    if output_is_binary(&node.kind) {
        writeln!(
            code,
            "  if (!{0}_remember_binary_artifact(&runtime, NULL, resolved_output, owned_bytes != NULL ? owned_bytes : owned_binary_output, current_size, error, sizeof(error))) {{",
            function_prefix
        ).ok();
        writeln!(code, "    goto done;").ok();
        writeln!(code, "  }}").ok();
        writeln!(code, "  owned_bytes = NULL;").ok();
    } else if node.kind != "output" && !node.kind.starts_with("rsa-verify-") {
        writeln!(
            code,
            "  if (!{0}_remember_image_artifact(&runtime, source_artifact, resolved_output, current_image, error, sizeof(error))) {{",
            function_prefix
        ).ok();
        writeln!(code, "    goto done;").ok();
        writeln!(code, "  }}").ok();
        writeln!(code, "  owned_image = NULL;").ok();
    }

    writeln!(
        code,
        "  runtime.previous_output = {0};",
        previous_output_source
    )
    .ok();
    writeln!(code, "  if (owned_secondary_image != NULL) {{ tool_firmware_editor_image_destroy(owned_secondary_image); owned_secondary_image = NULL; }}").ok();
    writeln!(code, "  if (owned_image != NULL) {{ tool_firmware_editor_image_destroy(owned_image); owned_image = NULL; }}").ok();
    writeln!(code, "  free(owned_bytes);").ok();
    writeln!(code, "  owned_bytes = NULL;").ok();
    writeln!(code, "  free(owned_binary_output);").ok();
    writeln!(code, "  owned_binary_output = NULL;").ok();
    writeln!(code).ok();

    Ok(())
}

pub(crate) fn build_one_shot_main_c(
    workflow: &Workflow,
    project_name: &str,
    placeholders: &BTreeSet<String>,
) -> Result<String, WorkflowError> {
    let function_prefix = sanitize_project_identifier(project_name);
    let macro_prefix = function_prefix.to_ascii_uppercase();
    let ordered_nodes = workflow_order_with_priority(workflow, true)?;
    let cli_inputs = collect_cli_inputs(workflow);
    let cli_outputs = collect_cli_outputs(workflow);
    let processing_nodes = ordered_nodes
        .iter()
        .copied()
        .filter(|node| is_processing_step(&node.kind))
        .collect::<Vec<_>>();
    let mut usage_section = build_positional_usage_section(&cli_inputs, &cli_outputs);
    let mut placeholder_debug = String::new();
    let mut step_blocks = String::new();
    let io_bootstrap_blocks =
        build_one_shot_io_bootstrap(workflow, &function_prefix, &macro_prefix, &cli_inputs);
    let parse_args_implementation =
        build_parse_args_implementation(&function_prefix, &macro_prefix, &cli_inputs, &cli_outputs);

    if !placeholders.is_empty() {
        usage_section.push_str("                \"\\nVariables:\\n\"\n");
        for placeholder in placeholders {
            let _ = writeln!(
                usage_section,
                "                \"  --set {0} <value>\\n\"",
                escape_c_string(placeholder)
            );
            let _ = writeln!(
                placeholder_debug,
                "    {0}_print_variable(\"{1}\", &options);\n",
                function_prefix,
                escape_c_string(placeholder)
            );
        }
    }

    for (index, node) in processing_nodes.iter().enumerate() {
        build_one_shot_step_block(&mut step_blocks, &function_prefix, index, node, workflow)?;
    }

    render::render_one_shot_main_c(&render::MainCTemplateContext {
        macro_prefix,
        function_prefix,
        target_name: sanitize_target_name(project_name),
        usage_section,
        parse_args_implementation,
        io_bootstrap_blocks,
        step_blocks,
        placeholder_debug,
        max_artifacts: Some(processing_nodes.len() + cli_inputs.len() + 4),
    })
}
