use crate::generate::collect_placeholders;
use crate::generate::one_shot::build_one_shot_main_c;
use crate::generate::scaffold::{build_generated_bat, build_generated_cmake_lists};
use crate::generate::single_step::build_single_step_main_c;
use crate::model::{
    GenerateOutputMode, RuntimeOutputRequest, Workflow, WorkflowEdge, WorkflowNode,
    WorkflowSettings,
};
use crate::workflow::{validate_edge_directions, workflow_order, workflow_order_with_priority};
use crate::{
    commands::{
        build_runtime_arguments, generate_project_output, generate_project_with_environment,
    },
    toolchain::BuildEnvironment,
};
use std::collections::BTreeSet;
use std::{env, path::PathBuf, process::Command};

fn workflow_node(id: &str, kind: &str, label: &str, params: &[(&str, &str)]) -> WorkflowNode {
    WorkflowNode {
        id: id.to_string(),
        kind: kind.to_string(),
        label: label.to_string(),
        params: params
            .iter()
            .map(|(key, value)| (key.to_string(), value.to_string()))
            .collect(),
        position: None,
    }
}

fn workflow_edge(source: &str, target: &str) -> WorkflowEdge {
    WorkflowEdge {
        source: source.to_string(),
        target: target.to_string(),
        source_handle: None,
        target_handle: None,
        order: None,
    }
}

fn sign_embed_workflow(
    sign_kind: &str,
    sign_label: &str,
    private_key_example: &str,
    signature_region_size: &str,
    output_example: &str,
) -> Workflow {
    Workflow {
        version: 1,
        settings: WorkflowSettings {
            execution_mode: "one-shot".to_string(),
            ..WorkflowSettings::default()
        },
        nodes: vec![
            workflow_node(
                "input-firmware",
                "input",
                "Input1",
                &[
                    ("order", "0"),
                    ("output", "Input1"),
                    ("loader", "image"),
                    ("example", "examples/firmware.bin"),
                ],
            ),
            workflow_node(
                "input-private-key",
                "input",
                "Private Key",
                &[
                    ("order", "1"),
                    ("output", "PrivateKey"),
                    ("loader", "variable"),
                    ("example", private_key_example),
                ],
            ),
            workflow_node(
                "sign",
                sign_kind,
                sign_label,
                &[
                    ("input", "Input1"),
                    ("range", "0x0000:0x03FF"),
                    ("key", "PrivateKey"),
                    ("output", "SIGNATURE_BIN"),
                ],
            ),
            workflow_node(
                "embed",
                "embed-signature",
                "Embed Signature",
                &[
                    ("base", "Input1"),
                    ("signature", "SIGNATURE_BIN"),
                    ("address", "0x0400"),
                    ("size", signature_region_size),
                    ("fill", "0xFF"),
                    ("output", "SIGNED_IMAGE"),
                ],
            ),
            workflow_node(
                "output",
                "output",
                "Output1",
                &[
                    ("input", "SIGNED_IMAGE"),
                    ("target", "cli"),
                    ("order", "0"),
                    ("output", "Output1"),
                    ("example", output_example),
                ],
            ),
        ],
        edges: vec![
            workflow_edge("input-firmware", "sign"),
            workflow_edge("input-private-key", "sign"),
            workflow_edge("input-firmware", "embed"),
            workflow_edge("sign", "embed"),
            workflow_edge("embed", "output"),
        ],
    }
}

#[test]
fn runtime_arguments_put_ordered_inputs_before_ordered_outputs() {
    let inputs = vec![
        "C:\\firmware\\boot.hex".to_string(),
        "C:\\firmware\\app.hex".to_string(),
    ];
    let outputs = vec![
        RuntimeOutputRequest {
            node_id: "output-0".to_string(),
            label: "Combined HEX".to_string(),
            path: "C:\\firmware\\combined.hex".to_string(),
        },
        RuntimeOutputRequest {
            node_id: "output-1".to_string(),
            label: "Manifest".to_string(),
            path: "C:\\firmware\\manifest.bin".to_string(),
        },
    ];

    assert_eq!(
        build_runtime_arguments(&inputs, &outputs),
        vec![
            "C:\\firmware\\boot.hex",
            "C:\\firmware\\app.hex",
            "C:\\firmware\\combined.hex",
            "C:\\firmware\\manifest.bin",
        ]
    );
}

#[test]
fn hex_crypto_parameters_are_not_placeholders() {
    let workflow = Workflow {
        version: 1,
        settings: WorkflowSettings::default(),
        nodes: vec![workflow_node(
            "aes",
            "aes-cbc",
            "AES-CBC",
            &[
                ("input", "Input1"),
                ("key", "2B7E151628AED2A6ABF7158809CF4F3C"),
                ("iv", "000102030405060708090A0B0C0D0E0F"),
                ("output", "CRYPT_BIN"),
            ],
        )],
        edges: Vec::new(),
    };

    let placeholders = collect_placeholders(&workflow);
    assert!(!placeholders.contains("2B7E151628AED2A6ABF7158809CF4F3C"));
    assert!(!placeholders.contains("000102030405060708090A0B0C0D0E0F"));
    assert!(placeholders.contains("CRYPT_BIN"));
}

#[test]
fn generated_bat_uses_template_example_paths() {
    let workflow = Workflow {
        version: 1,
        settings: WorkflowSettings::default(),
        nodes: vec![
            workflow_node(
                "input",
                "input",
                "Firmware",
                &[
                    ("order", "0"),
                    ("output", "Input1"),
                    ("example", "examples/firmware.bin"),
                ],
            ),
            workflow_node(
                "output",
                "output",
                "Digest",
                &[
                    ("order", "0"),
                    ("output", "Output1"),
                    ("example", "output_sha256.bin"),
                ],
            ),
        ],
        edges: Vec::new(),
    };

    let run_bat = build_generated_bat(&workflow, "ExampleProject").expect("run script");
    assert!(run_bat.contains("set \"Input1=%SCRIPT_DIR%examples\\firmware.bin\""));
    assert!(run_bat.contains("set \"Output1=%SCRIPT_DIR%output_sha256.bin\""));
}

#[test]
#[ignore = "requires TFE_E2E_TOOLCHAIN_ROOT and TFE_E2E_OUTPUT_ROOT"]
fn offline_toolchain_generates_representative_projects() {
    let toolchain_root = PathBuf::from(
        env::var("TFE_E2E_TOOLCHAIN_ROOT").expect("TFE_E2E_TOOLCHAIN_ROOT must be set"),
    );
    let output_root = env::var("TFE_E2E_OUTPUT_ROOT").expect("TFE_E2E_OUTPUT_ROOT must be set");
    let template_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../template");
    let environment = BuildEnvironment {
        source: "e2e-offline".to_string(),
        ready: true,
        root: toolchain_root.to_string_lossy().to_string(),
        cmake: toolchain_root
            .join("cmake/bin/cmake.exe")
            .to_string_lossy()
            .to_string(),
        ninja: toolchain_root
            .join("ninja/ninja.exe")
            .to_string_lossy()
            .to_string(),
        compiler: toolchain_root
            .join("mingw64/bin/gcc.exe")
            .to_string_lossy()
            .to_string(),
        openssl_root: toolchain_root.join("openssl").to_string_lossy().to_string(),
        message: "Offline E2E environment is ready.".to_string(),
    };

    let workflows = [
        (
            "E2ESha256",
            Workflow {
                version: 1,
                settings: WorkflowSettings {
                    execution_mode: "one-shot".to_string(),
                    ..WorkflowSettings::default()
                },
                nodes: vec![
                    workflow_node(
                        "input",
                        "input",
                        "Input1",
                        &[("order", "0"), ("output", "Input1"), ("loader", "image")],
                    ),
                    workflow_node(
                        "sha",
                        "sha256-bin",
                        "SHA256 Digest",
                        &[
                            ("input", "Input1"),
                            ("range", "0x00000000:0x0000FFFF"),
                            ("output", "SHA256_BIN"),
                        ],
                    ),
                    workflow_node(
                        "output",
                        "output",
                        "Output1",
                        &[
                            ("input", "SHA256_BIN"),
                            ("target", "cli"),
                            ("order", "0"),
                            ("output", "Output1"),
                        ],
                    ),
                ],
                edges: vec![
                    workflow_edge("input", "sha"),
                    workflow_edge("sha", "output"),
                ],
            },
        ),
        (
            "E2EEcc256",
            sign_embed_workflow(
                "ecdsa-sign-p256",
                "ECC256 Sign",
                "",
                "64",
                "output_ecc256_signed.bin",
            ),
        ),
        (
            "E2ERsaPss",
            sign_embed_workflow(
                "rsa-sign-pss",
                "RSA-PSS",
                "examples/rsa_private.pem",
                "512",
                "output_rsa_pss_signed.bin",
            ),
        ),
        (
            "E2ERsaPkcs1",
            sign_embed_workflow(
                "rsa-sign-pkcs1-v15",
                "RSA PKCS1 v1.5",
                "examples/rsa_private.pem",
                "512",
                "output_rsa_pkcs1_v15_signed.bin",
            ),
        ),
        (
            "E2EAesCbc",
            Workflow {
                version: 1,
                settings: WorkflowSettings {
                    execution_mode: "one-shot".to_string(),
                    ..WorkflowSettings::default()
                },
                nodes: vec![
                    workflow_node(
                        "input",
                        "input",
                        "Input1",
                        &[("order", "0"), ("output", "Input1"), ("loader", "binary")],
                    ),
                    workflow_node(
                        "aes",
                        "aes-cbc",
                        "AES-CBC",
                        &[
                            ("input", "Input1"),
                            ("operation", "encrypt"),
                            ("key", "2B7E151628AED2A6ABF7158809CF4F3C"),
                            ("iv", "000102030405060708090A0B0C0D0E0F"),
                            ("output", "CRYPT_BIN"),
                        ],
                    ),
                    workflow_node(
                        "output",
                        "output",
                        "Output1",
                        &[
                            ("input", "CRYPT_BIN"),
                            ("target", "cli"),
                            ("order", "0"),
                            ("output", "Output1"),
                        ],
                    ),
                ],
                edges: vec![
                    workflow_edge("input", "aes"),
                    workflow_edge("aes", "output"),
                ],
            },
        ),
    ];

    for (project_name, workflow) in workflows {
        let result = generate_project_with_environment(
            workflow,
            project_name.to_string(),
            output_root.clone(),
            true,
            &template_dir,
            &environment,
        )
        .unwrap_or_else(|error| panic!("{project_name} generation failed: {error}"));

        assert_eq!(result.generated_files.len(), 3);
        let project_root = PathBuf::from(&result.project_root);
        assert!(project_root.join(format!("{project_name}.exe")).is_file());
        assert!(project_root
            .join(format!("run_{project_name}.bat"))
            .is_file());
        assert!(project_root.join("workflow.ffc").is_file());
        assert!(!project_root.join(".build-source").exists());

        if project_name.starts_with("E2ERsa") {
            let signed_firmware = project_root.join("e2e_signed.bin");
            let status = Command::new(project_root.join(format!("{project_name}.exe")))
                .args([
                    project_root.join("examples/firmware.bin"),
                    project_root.join("examples/rsa_private.pem"),
                    signed_firmware.clone(),
                ])
                .status()
                .unwrap_or_else(|error| panic!("{project_name} execution failed: {error}"));
            assert!(status.success(), "{project_name} returned {status}");

            let signed_bytes = std::fs::read(&signed_firmware)
                .unwrap_or_else(|error| panic!("{project_name} output read failed: {error}"));
            assert_eq!(signed_bytes.len(), 1536);
            assert!(signed_bytes[1280..].iter().all(|byte| *byte == 0xFFu8));
        } else if project_name == "E2EEcc256" {
            if let Ok(private_key) = env::var("TFE_E2E_ECC_PRIVATE_KEY") {
                let signed_firmware = project_root.join("e2e_signed.bin");
                let status = Command::new(project_root.join(format!("{project_name}.exe")))
                    .args([
                        project_root.join("examples/firmware.bin"),
                        PathBuf::from(private_key),
                        signed_firmware.clone(),
                    ])
                    .status()
                    .unwrap_or_else(|error| panic!("{project_name} execution failed: {error}"));
                assert!(status.success(), "{project_name} returned {status}");

                let signed_bytes = std::fs::read(&signed_firmware)
                    .unwrap_or_else(|error| panic!("{project_name} output read failed: {error}"));
                assert_eq!(signed_bytes.len(), 1088);
                assert!(signed_bytes[1024..1056].iter().any(|byte| *byte != 0u8));
                assert!(signed_bytes[1056..1088].iter().any(|byte| *byte != 0u8));
            }
        }
    }

    let mut invalid_environment = environment.clone();
    invalid_environment.openssl_root = toolchain_root
        .join("missing-openssl")
        .to_string_lossy()
        .to_string();
    let invalid_workflow = Workflow {
        version: 1,
        settings: WorkflowSettings::default(),
        nodes: Vec::new(),
        edges: Vec::new(),
    };
    let error = generate_project_with_environment(
        invalid_workflow,
        "E2EInvalidEnvironment".to_string(),
        output_root,
        true,
        &template_dir,
        &invalid_environment,
    )
    .expect_err("invalid OpenSSL root should fail generation")
    .to_string();
    assert!(error.contains("CMake configure failed"));
    assert!(error.contains("[CMake configure]"));
}

#[test]
fn generated_cmake_embeds_static_core_without_dll_dependency() {
    let cmake = build_generated_cmake_lists("StaticCoreProject").expect("CMakeLists.txt");

    assert!(cmake.contains("add_library(tool_firmware_editor_core STATIC"));
    assert!(cmake.contains("find_package(OpenSSL 3.0 REQUIRED COMPONENTS Crypto)"));
    assert!(cmake
        .contains("target_link_libraries(StaticCoreProject PRIVATE tool_firmware_editor_core)"));
    assert!(!cmake.contains("tool-firmware-editor.dll"));
    assert!(!cmake.contains("IMPORTED_IMPLIB"));
}

#[test]
fn source_generation_exports_buildable_project_without_toolchain() {
    let output_root = env::temp_dir().join(format!(
        "tool-firmware-editor-source-test-{}",
        std::process::id()
    ));
    let template_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../template");
    let workflow = Workflow {
        version: 1,
        settings: WorkflowSettings::default(),
        nodes: Vec::new(),
        edges: Vec::new(),
    };

    let result = generate_project_output(
        workflow,
        "SourceOnlyProject".to_string(),
        output_root.to_string_lossy().to_string(),
        true,
        &template_dir,
        None,
        GenerateOutputMode::Source,
    )
    .expect("source project generation");

    let project_root = PathBuf::from(result.project_root);
    assert!(project_root.join("src/main.c").is_file());
    assert!(project_root
        .join("core/src/tool_firmware_editor_api.c")
        .is_file());
    assert!(project_root.join("CMakeLists.txt").is_file());
    assert!(project_root.join("README.md").is_file());
    assert!(project_root.join("run_SourceOnlyProject.bat").is_file());
    assert!(project_root.join("workflow.ffc").is_file());
    assert!(!project_root.join("SourceOnlyProject.exe").exists());
    assert!(!project_root.join(".build-source").exists());

    std::fs::remove_dir_all(output_root).expect("remove source test output");
}

#[test]
fn source_generation_copies_template_examples() {
    let output_root = env::temp_dir().join(format!(
        "tool-firmware-editor-example-test-{}",
        std::process::id()
    ));
    let template_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../template");
    let workflow = Workflow {
        version: 1,
        settings: WorkflowSettings::default(),
        nodes: vec![workflow_node(
            "input",
            "input",
            "Firmware",
            &[
                ("order", "0"),
                ("output", "Input1"),
                ("example", "examples/firmware.bin"),
            ],
        )],
        edges: Vec::new(),
    };

    let result = generate_project_output(
        workflow,
        "ExampleProject".to_string(),
        output_root.to_string_lossy().to_string(),
        true,
        &template_dir,
        None,
        GenerateOutputMode::Source,
    )
    .expect("source project generation");

    let project_root = PathBuf::from(result.project_root);
    assert!(project_root.join("examples/firmware.bin").is_file());
    assert!(project_root.join("examples/rsa_private.pem").is_file());
    assert!(project_root.join("examples/rsa_public.pem").is_file());

    std::fs::remove_dir_all(output_root).expect("remove source test output");
}

#[test]
fn workflow_serde_round_trip_preserves_frontend_fields() {
    // save_workflow deserializes the frontend payload into these structs before
    // writing the file, so any field missing here is silently dropped on save.
    let source = r#"{
        "version": 1,
        "settings": {
            "executionMode": "one-shot",
            "projectName": "MyProject",
            "outputDirectory": "E:/work/out"
        },
        "nodes": [
            {
                "id": "n1",
                "kind": "input",
                "label": "Input",
                "params": {"order": "0"},
                "position": {"x": 120.5, "y": 240.0}
            }
        ],
        "edges": [
            {"source": "n1", "target": "n2", "targetHandle": "file2", "order": "2"}
        ]
    }"#;

    let workflow: Workflow = serde_json::from_str(source).expect("parse workflow");
    let json = serde_json::to_string(&workflow).expect("serialize workflow");
    let round_tripped: serde_json::Value = serde_json::from_str(&json).expect("reparse");

    assert_eq!(round_tripped["settings"]["projectName"], "MyProject");
    assert_eq!(round_tripped["settings"]["outputDirectory"], "E:/work/out");
    assert_eq!(round_tripped["nodes"][0]["position"]["x"], 120.5);
    assert_eq!(round_tripped["nodes"][0]["position"]["y"], 240.0);
    assert_eq!(round_tripped["edges"][0]["order"], "2");
    assert_eq!(round_tripped["edges"][0]["targetHandle"], "file2");
}

#[test]
fn collect_cli_outputs_uses_target_param() {
    use crate::io_contract::collect_cli_outputs;

    let workflow = Workflow {
        version: 1,
        settings: WorkflowSettings::default(),
        nodes: vec![
            workflow_node(
                "out-cli",
                "output",
                "Export CLI",
                &[("target", "cli"), ("order", "1"), ("output", "CLI_OUT_1")],
            ),
            workflow_node(
                "out-file",
                "output",
                "Export File",
                &[("target", "file"), ("output", "dist\\side.hex")],
            ),
            // Missing target param defaults to the CLI target.
            workflow_node(
                "out-default",
                "output",
                "Export Default",
                &[("order", "0"), ("output", "CLI_OUT_0")],
            ),
        ],
        edges: Vec::new(),
    };
    let entries = collect_cli_outputs(&workflow);
    assert_eq!(entries.len(), 2);
    assert_eq!(entries[0].name, "CLI_OUT_0");
    assert_eq!(entries[0].label, "Export Default");
    assert_eq!(entries[1].name, "CLI_OUT_1");
    assert_eq!(entries[1].label, "Export CLI");
}

#[test]
fn validate_edge_directions_rejects_input_targets_and_output_sources() {
    let input_target_workflow = Workflow {
        version: 1,
        settings: WorkflowSettings::default(),
        nodes: vec![
            workflow_node("source", "fill", "Fill", &[("output", "FILLED")]),
            workflow_node(
                "target",
                "input",
                "Input",
                &[("order", "0"), ("output", "INPUT")],
            ),
        ],
        edges: vec![workflow_edge("source", "target")],
    };
    let input_error = validate_edge_directions(&input_target_workflow)
        .expect_err("input target should be rejected")
        .to_string();
    assert!(input_error.contains("cannot receive incoming connections"));

    let output_source_workflow = Workflow {
        version: 1,
        settings: WorkflowSettings::default(),
        nodes: vec![
            workflow_node(
                "source",
                "output",
                "Output",
                &[("order", "0"), ("output", "CLI_OUT_0")],
            ),
            workflow_node(
                "target",
                "fill",
                "Fill",
                &[("input", "INPUT"), ("output", "FILLED")],
            ),
        ],
        edges: vec![workflow_edge("source", "target")],
    };
    let output_error = validate_edge_directions(&output_source_workflow)
        .expect_err("output source should be rejected")
        .to_string();
    assert!(output_error.contains("cannot connect to downstream steps"));
}

#[test]
fn workflow_order_prioritizes_ready_output_steps_only_when_requested() {
    let workflow = Workflow {
        version: 1,
        settings: WorkflowSettings::default(),
        nodes: vec![
            workflow_node(
                "fill",
                "fill",
                "Fill",
                &[
                    ("input", "INPUT.hex"),
                    ("range", "0x0:0xF"),
                    ("value", "0xFF"),
                ],
            ),
            workflow_node(
                "delete",
                "delete",
                "Delete",
                &[("range", "0x0:0x1"), ("output", "file-delete")],
            ),
            workflow_node("export", "output", "Export", &[("output", "final.hex")]),
        ],
        edges: vec![
            workflow_edge("fill", "delete"),
            workflow_edge("fill", "export"),
        ],
    };

    let normal_order = workflow_order(&workflow)
        .expect("normal order")
        .into_iter()
        .map(|node| node.id.as_str())
        .collect::<Vec<_>>();
    let prioritized_order = workflow_order_with_priority(&workflow, true)
        .expect("prioritized order")
        .into_iter()
        .map(|node| node.id.as_str())
        .collect::<Vec<_>>();

    assert_eq!(normal_order, vec!["fill", "delete", "export"]);
    assert_eq!(prioritized_order, vec!["fill", "export", "delete"]);
}

#[test]
fn single_step_output_step_keeps_previous_output_on_input_source() {
    let workflow = Workflow {
        version: 1,
        settings: WorkflowSettings::default(),
        nodes: vec![workflow_node(
            "export",
            "output",
            "Export",
            &[("input", "INPUT.hex"), ("output", "final.hex")],
        )],
        edges: Vec::new(),
    };

    let main_c =
        build_single_step_main_c(&workflow, "OutputStepSingle", &BTreeSet::new()).expect("main.c");

    assert!(main_c.contains(
        "if (resolved_input != NULL && !outputstepsingle_set_previous_output(&s_previous_output, resolved_input, error, sizeof(error))) {"
    ));
    assert!(!main_c.contains(
        "if (resolved_output != NULL && !outputstepsingle_set_previous_output(&s_previous_output, resolved_output, error, sizeof(error))) {"
    ));
}

#[test]
fn one_shot_output_step_keeps_previous_output_and_exports_side_effect_only() {
    let workflow = Workflow {
        version: 1,
        settings: WorkflowSettings {
            execution_mode: "one-shot".to_string(),
            ..WorkflowSettings::default()
        },
        nodes: vec![workflow_node(
            "export",
            "output",
            "Export",
            &[("input", "ARTIFACT_A"), ("output", "final.hex")],
        )],
        edges: Vec::new(),
    };

    let main_c =
        build_one_shot_main_c(&workflow, "OutputStepOneShot", &BTreeSet::new()).expect("main.c");

    assert!(main_c.contains("runtime.previous_output = resolved_input;"));
    assert!(!main_c.contains("runtime.previous_output = resolved_output;"));
    assert!(!main_c.contains("if (!outputsteponeshot_remember_image_artifact(&runtime"));
}

#[test]
fn single_step_generation_supports_common_crypto_steps() {
    let workflow = Workflow {
        version: 1,
        settings: WorkflowSettings::default(),
        nodes: vec![
            workflow_node(
                "cmac",
                "aes-cmac",
                "AES-CMAC",
                &[
                    ("input", "app.hex"),
                    ("range", "0x0:0xF"),
                    ("key", "00112233445566778899AABBCCDDEEFF"),
                    ("output", "app.cmac.bin"),
                ],
            ),
            workflow_node(
                "hmac",
                "hmac-sha256",
                "HMAC-SHA256",
                &[
                    ("input", "app.hex"),
                    ("range", "0x0:0xF"),
                    ("key", "00112233445566778899AABBCCDDEEFF"),
                    ("output", "app.hmac.bin"),
                ],
            ),
            workflow_node(
                "ctr",
                "aes-ctr",
                "AES-CTR",
                &[
                    ("input", "plain.bin"),
                    ("key", "00112233445566778899AABBCCDDEEFF"),
                    ("iv", "000102030405060708090A0B0C0D0E0F"),
                    ("output", "cipher.bin"),
                ],
            ),
            workflow_node(
                "cbc",
                "aes-cbc",
                "AES-CBC",
                &[
                    ("input", "plain.bin"),
                    ("operation", "encrypt"),
                    ("key", "00112233445566778899AABBCCDDEEFF"),
                    ("iv", "000102030405060708090A0B0C0D0E0F"),
                    ("output", "cbc.bin"),
                ],
            ),
            workflow_node(
                "ecb",
                "aes-ecb",
                "AES-ECB",
                &[
                    ("input", "plain.bin"),
                    ("operation", "decrypt"),
                    ("key", "00112233445566778899AABBCCDDEEFF"),
                    ("output", "ecb.bin"),
                ],
            ),
        ],
        edges: Vec::new(),
    };

    let main_c =
        build_single_step_main_c(&workflow, "CryptoSingleStep", &BTreeSet::new()).expect("main.c");

    assert!(main_c.contains("tool_firmware_editor_aes_cmac_file"));
    assert!(main_c.contains("tool_firmware_editor_hmac_sha256_file"));
    assert!(main_c.contains("tool_firmware_editor_aes_ctr_file"));
    assert!(main_c.contains("tool_firmware_editor_aes_cbc_file"));
    assert!(main_c.contains("tool_firmware_editor_aes_ecb_file"));
}

#[test]
fn one_shot_generation_supports_common_crypto_steps_as_binary_artifacts() {
    let workflow = Workflow {
        version: 1,
        settings: WorkflowSettings {
            execution_mode: "one-shot".to_string(),
            ..WorkflowSettings::default()
        },
        nodes: vec![
            workflow_node(
                "input-image",
                "input",
                "Input Image",
                &[("order", "0"), ("output", "APP"), ("loader", "image")],
            ),
            workflow_node(
                "input-bin",
                "input",
                "Input Bin",
                &[("order", "1"), ("output", "PLAIN"), ("loader", "binary")],
            ),
            workflow_node(
                "cmac",
                "aes-cmac",
                "AES-CMAC",
                &[
                    ("input", "APP"),
                    ("range", "0x0:0xF"),
                    ("key", "00112233445566778899AABBCCDDEEFF"),
                    ("output", "CMAC"),
                ],
            ),
            workflow_node(
                "hmac",
                "hmac-sha256",
                "HMAC-SHA256",
                &[
                    ("input", "APP"),
                    ("range", "0x0:0xF"),
                    ("key", "00112233445566778899AABBCCDDEEFF"),
                    ("output", "HMAC"),
                ],
            ),
            workflow_node(
                "ctr",
                "aes-ctr",
                "AES-CTR",
                &[
                    ("input", "PLAIN"),
                    ("key", "00112233445566778899AABBCCDDEEFF"),
                    ("iv", "000102030405060708090A0B0C0D0E0F"),
                    ("output", "CIPHER"),
                ],
            ),
            workflow_node(
                "cbc",
                "aes-cbc",
                "AES-CBC",
                &[
                    ("input", "PLAIN"),
                    ("operation", "encrypt"),
                    ("key", "00112233445566778899AABBCCDDEEFF"),
                    ("iv", "000102030405060708090A0B0C0D0E0F"),
                    ("output", "CBC"),
                ],
            ),
            workflow_node(
                "ecb",
                "aes-ecb",
                "AES-ECB",
                &[
                    ("input", "PLAIN"),
                    ("operation", "decrypt"),
                    ("key", "00112233445566778899AABBCCDDEEFF"),
                    ("output", "ECB"),
                ],
            ),
        ],
        edges: Vec::new(),
    };

    let main_c =
        build_one_shot_main_c(&workflow, "CryptoOneShot", &BTreeSet::new()).expect("main.c");

    assert!(main_c.contains("tool_firmware_editor_image_aes_cmac"));
    assert!(main_c.contains("tool_firmware_editor_image_hmac_sha256"));
    assert!(main_c.contains("tool_firmware_editor_aes_ctr_data"));
    assert!(main_c.contains("tool_firmware_editor_aes_cbc_data"));
    assert!(main_c.contains("tool_firmware_editor_aes_ecb_data"));
    assert!(main_c.contains("owned_bytes = owned_binary_output;"));
    assert!(main_c.contains("cryptooneshot_remember_binary_artifact"));
}

#[test]
fn single_step_generation_supports_rsa_verify_steps() {
    let workflow = Workflow {
        version: 1,
        settings: WorkflowSettings::default(),
        nodes: vec![
            workflow_node(
                "verify-v15",
                "rsa-verify-pkcs1-v15",
                "RSA Verify v1.5",
                &[
                    ("input", "app.hex"),
                    ("range", "0x0:0xF"),
                    ("key", "public.pem"),
                    ("signature", "app.sig.bin"),
                ],
            ),
            workflow_node(
                "verify-pss",
                "rsa-verify-pss",
                "RSA Verify PSS",
                &[("range", "0x0:0xF"), ("key", "public.pem")],
            ),
        ],
        edges: Vec::new(),
    };

    let main_c =
        build_single_step_main_c(&workflow, "VerifySingleStep", &BTreeSet::new()).expect("main.c");

    assert!(main_c.contains(
        "tool_firmware_editor_rsa_verify_pkcs1_v15_file(resolved_input, \"0x0:0xF\", resolved_key, resolved_value, error, sizeof(error))"
    ));
    assert!(main_c.contains(
        "tool_firmware_editor_rsa_verify_pss_file(resolved_input, \"0x0:0xF\", resolved_key, resolved_value, error, sizeof(error))"
    ));
    assert!(main_c.contains("resolved_output = NULL;"));
    // Blank signature falls back to the previous output in the chain.
    assert!(main_c.contains("resolved_value = s_previous_output;"));
    assert!(main_c.contains("requires a signature file path or an upstream signature output."));
    // Verification adds no artifact: the verified input stays on the chain.
    assert!(main_c.contains(
        "!verifysinglestep_set_previous_output(&s_previous_output, resolved_input, error, sizeof(error))"
    ));
}

#[test]
fn one_shot_generation_supports_rsa_verify_steps_as_image_passthrough() {
    let workflow = Workflow {
        version: 1,
        settings: WorkflowSettings {
            execution_mode: "one-shot".to_string(),
            ..WorkflowSettings::default()
        },
        nodes: vec![
            workflow_node(
                "input-image",
                "input",
                "Input Image",
                &[("order", "0"), ("output", "APP"), ("loader", "image")],
            ),
            workflow_node(
                "sign",
                "rsa-sign-pss",
                "RSA-PSS",
                &[
                    ("input", "APP"),
                    ("range", "0x0:0xF"),
                    ("key", "PRIV"),
                    ("output", "SIG"),
                ],
            ),
            workflow_node(
                "verify",
                "rsa-verify-pss",
                "RSA Verify PSS",
                &[
                    ("input", "APP"),
                    ("range", "0x0:0xF"),
                    ("key", "PUB"),
                    ("signature", "SIG"),
                ],
            ),
            workflow_node(
                "verify-v15",
                "rsa-verify-pkcs1-v15",
                "RSA Verify v1.5",
                &[("input", "APP"), ("range", "0x0:0xF"), ("key", "PUB")],
            ),
        ],
        edges: Vec::new(),
    };

    let main_c =
        build_one_shot_main_c(&workflow, "VerifyOneShot", &BTreeSet::new()).expect("main.c");

    assert!(main_c.contains(
        "tool_firmware_editor_image_rsa_verify_pss(current_image, \"0x0:0xF\", resolved_key, current_bytes, current_size, error, sizeof(error))"
    ));
    assert!(main_c.contains("tool_firmware_editor_image_rsa_verify_pkcs1_v15"));
    // Signature bytes resolve through variables and the binary artifact cache.
    assert!(main_c.contains(
        "verifyoneshot_resolve_value(i_options, resolved_value, &resolved_value, error, sizeof(error))"
    ));
    assert!(main_c.contains("verifyoneshot_resolve_binary_source(resolved_value, &runtime"));
    // Verification is transparent: the source artifact must keep its name
    // (no re-registration) and the previous output chain continues with the
    // verified input.
    assert!(!main_c.contains(
        "verifyoneshot_remember_image_artifact(&runtime, source_artifact, resolved_output"
    ));
    assert!(main_c.contains("runtime.previous_output = resolved_input;"));
}

#[test]
fn generation_supports_ecdsa_p256_raw_sign_step() {
    let mut workflow = Workflow {
        version: 1,
        settings: WorkflowSettings::default(),
        nodes: vec![workflow_node(
            "ecc-sign",
            "ecdsa-sign-p256",
            "ECC256 Sign",
            &[
                ("input", "firmware.bin"),
                ("range", "0x0:0x3FF"),
                ("key", "ecc256_private.pem"),
                ("output", "firmware.sig.bin"),
            ],
        )],
        edges: Vec::new(),
    };

    let single_step =
        build_single_step_main_c(&workflow, "EccSingleStep", &BTreeSet::new()).expect("main.c");
    assert!(single_step.contains(
        "tool_firmware_editor_ecdsa_p256_sign_raw_file(resolved_input, \"0x0:0x3FF\", resolved_key, resolved_output, error, sizeof(error))"
    ));

    workflow.settings.execution_mode = "one-shot".to_string();
    let one_shot =
        build_one_shot_main_c(&workflow, "EccOneShot", &BTreeSet::new()).expect("main.c");
    assert!(one_shot.contains(
        "tool_firmware_editor_image_ecdsa_p256_sign_raw(current_image, \"0x0:0x3FF\", resolved_key, signature_buffer"
    ));
    assert!(one_shot.contains("ecconeshot_remember_binary_artifact"));
}

#[test]
fn generation_supports_embed_signature_step() {
    let mut workflow = Workflow {
        version: 1,
        settings: WorkflowSettings::default(),
        nodes: vec![workflow_node(
            "embed",
            "embed-signature",
            "Embed Signature",
            &[
                ("base", "firmware.bin"),
                ("signature", "firmware.sig.bin"),
                ("address", "0x400"),
                ("size", "256"),
                ("fill", "0xFF"),
                ("output", "signed.bin"),
            ],
        )],
        edges: Vec::new(),
    };

    let single_step =
        build_single_step_main_c(&workflow, "EmbedSingleStep", &BTreeSet::new()).expect("main.c");
    assert!(single_step.contains(
        "tool_firmware_editor_embed_signature_file(resolved_base, resolved_insert, \"0x400\", \"256\", \"0xFF\", resolved_output, error, sizeof(error))"
    ));

    workflow.settings.execution_mode = "one-shot".to_string();
    let one_shot =
        build_one_shot_main_c(&workflow, "EmbedOneShot", &BTreeSet::new()).expect("main.c");
    assert!(one_shot.contains("embedoneshot_resolve_image_source(resolved_base"));
    assert!(one_shot.contains("embedoneshot_resolve_binary_source(resolved_insert"));
    assert!(one_shot.contains(
        "tool_firmware_editor_image_embed_signature(current_image, current_bytes, current_size, \"0x400\", \"256\", \"0xFF\", error, sizeof(error))"
    ));
    assert!(one_shot.contains("embedoneshot_remember_image_artifact"));
}

#[test]
fn one_shot_generation_supports_sha256_binary_artifact() {
    let workflow = Workflow {
        version: 1,
        settings: WorkflowSettings {
            execution_mode: "one-shot".to_string(),
            ..WorkflowSettings::default()
        },
        nodes: vec![workflow_node(
            "sha",
            "sha256-bin",
            "SHA256 Digest",
            &[
                ("input", "Input1"),
                ("range", "0x0:0xF"),
                ("output", "SHA256_BIN"),
            ],
        )],
        edges: Vec::new(),
    };

    let main_c =
        build_one_shot_main_c(&workflow, "Sha256OneShot", &BTreeSet::new()).expect("main.c");

    assert!(main_c.contains("tool_firmware_editor_image_sha256"));
    assert!(main_c.contains("sha256oneshot_remember_binary_artifact"));
}

#[test]
fn one_shot_binary_input_uses_binary_loader() {
    let workflow = Workflow {
        version: 1,
        settings: WorkflowSettings {
            execution_mode: "one-shot".to_string(),
            ..WorkflowSettings::default()
        },
        nodes: vec![workflow_node(
            "input",
            "input",
            "Input1",
            &[("order", "0"), ("output", "Input1"), ("loader", "binary")],
        )],
        edges: Vec::new(),
    };

    let main_c = build_one_shot_main_c(&workflow, "BinaryInput", &BTreeSet::new()).expect("main.c");

    assert!(main_c.contains("binaryinput_resolve_binary_source"));
    assert!(main_c.contains("binaryinput_set_artifact_name(source_artifact, \"Input1\""));
    assert!(!main_c.contains("binaryinput_resolve_image_source(resolved_input"));
}

#[test]
fn one_shot_generation_caches_loaded_sources_in_runtime_artifacts() {
    let workflow = Workflow {
        version: 1,
        settings: WorkflowSettings {
            execution_mode: "one-shot".to_string(),
            ..WorkflowSettings::default()
        },
        nodes: vec![workflow_node(
            "fill",
            "fill",
            "Fill",
            &[("input", "Input1"), ("range", "0x0:0xF"), ("value", "0xFF")],
        )],
        edges: Vec::new(),
    };
    let main_c = build_one_shot_main_c(&workflow, "VinfastPackageCacheTest", &BTreeSet::new())
        .expect("main.c");

    assert!(main_c.contains("file = &io_runtime->artifacts[io_runtime->artifact_count++];"));
    assert!(
        main_c.contains("tool_firmware_editor_image_create(&file->image, o_error, i_error_size)")
    );
    assert!(
        main_c.contains("set_artifact_name(file, i_name, o_error, i_error_size)) return false;")
    );
    assert!(main_c.contains(
        "read_binary_file(i_name, &file->bytes, &file->size, o_error, i_error_size)) return false;"
    ));
    assert!(
        !main_c.contains("tool_firmware_editor_image_create(o_owned_image, o_error, i_error_size)")
    );
}

#[test]
fn one_shot_generation_prioritizes_exports_before_dependent_steps() {
    let workflow = Workflow {
        version: 1,
        settings: WorkflowSettings {
            execution_mode: "one-shot".to_string(),
            ..WorkflowSettings::default()
        },
        nodes: vec![
            workflow_node(
                "fill",
                "fill",
                "Fill",
                &[
                    ("input", "INPUT_HEX"),
                    ("range", "0x00000000:0x0000000F"),
                    ("value", "0xFF"),
                    ("output", "file-fill"),
                ],
            ),
            workflow_node(
                "delete",
                "delete",
                "Delete",
                &[
                    ("range", "0x00000000:0x00000001"),
                    ("output", "file-delete"),
                ],
            ),
            workflow_node(
                "export",
                "output",
                "Export",
                &[("output", "dist\\final.hex")],
            ),
        ],
        edges: vec![
            workflow_edge("fill", "delete"),
            workflow_edge("fill", "export"),
        ],
    };

    let main_c =
        build_one_shot_main_c(&workflow, "PriorityExportTest", &BTreeSet::new()).expect("main.c");
    let export_pos = main_c.find("/* Export */").expect("export step comment");
    let delete_pos = main_c.find("/* Delete */").expect("delete step comment");
    assert!(export_pos < delete_pos);
}
