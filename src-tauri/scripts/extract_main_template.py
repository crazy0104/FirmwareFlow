#!/usr/bin/env python3
"""Extract format! main.c strings from lib.rs into Handlebars templates."""

from __future__ import annotations

import os
import re
import sys

REPO_LIB = os.path.join(os.path.dirname(__file__), "..", "src", "lib.rs")
OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "templates")


def extract_format_body(source: str, fn_name: str, closing_marker: str) -> str:
    pattern = rf"fn {fn_name}\b[\s\S]*?Ok\(format!\(\n        \""
    match = re.search(pattern, source)
    if not match:
        raise RuntimeError(f"Could not find format! for {fn_name}")
    start = match.end()
    end = source.find(closing_marker, start)
    if end < 0:
        raise RuntimeError(f"Could not find closing marker for {fn_name}")
    return source[start:end]


def rust_string_to_text(body: str) -> str:
    body = body.replace("\\\\", "\x00BS\x00")
    body = body.replace('\\"', '"')
    body = body.replace("\\n", "\n")
    body = body.replace("\\t", "\t")
    body = body.replace("\x00BS\x00", "\\")
    body = re.sub(r"\\\n", "\n", body)
    lines = [line for line in body.splitlines() if line != "\\"]
    return "\n".join(lines) + ("\n" if body.endswith("\n") else "")


def to_handlebars(body: str, raw_vars: set[str]) -> str:
    body = body.replace("{{", "<<LB>>").replace("}}", "<<RB>>")
    for name in [
        "macro_prefix",
        "function_prefix",
        "target_name",
        "max_artifacts",
        "usage_section",
        "step_blocks",
        "placeholder_debug",
    ]:
        token = "{" + name + "}"
        if name in raw_vars:
            body = body.replace(token, "{{{" + name + "}}}")
        else:
            body = body.replace(token, "{{" + name + "}}")
    return body.replace("<<LB>>", "{").replace("<<RB>>", "}")


def write_template(rel_path: str, content: str) -> None:
    path = os.path.join(OUT_DIR, rel_path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(content)
    print(f"wrote {path} ({len(content)} chars)")


def main() -> int:
    source = open(REPO_LIB, encoding="utf-8").read()

    single_raw = {
        "usage_section",
        "step_blocks",
        "placeholder_debug",
    }
    single_body = rust_string_to_text(
        extract_format_body(
            source,
            "build_single_step_main_c",
            '",\n        macro_prefix = macro_prefix,\n        function_prefix = function_prefix,\n        target_name = sanitize_target_name(project_name),\n        usage_section = usage_section,\n        step_blocks = step_blocks,\n        placeholder_debug = placeholder_debug\n    ))',
        )
    )
    write_template(
        "single-step/main.c.hbs",
        to_handlebars(single_body, single_raw),
    )

    one_shot_raw = {
        "usage_section",
        "step_blocks",
        "placeholder_debug",
    }
    one_shot_body = rust_string_to_text(
        extract_format_body(
            source,
            "build_one_shot_main_c",
            '",\n        macro_prefix = macro_prefix,\n        function_prefix = function_prefix,\n        max_artifacts = ordered_nodes.len() + 4,\n        target_name = sanitize_target_name(project_name),\n        usage_section = usage_section,\n        step_blocks = step_blocks,\n        placeholder_debug = placeholder_debug\n    ))',
        )
    )
    write_template(
        "one-shot/main.c.hbs",
        to_handlebars(one_shot_body, one_shot_raw),
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
