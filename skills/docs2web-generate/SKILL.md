---
name: docs2web-generate
description: Generate an offline HTML report with docs2web from an existing project. Use when the user asks an AI coding TUI to validate report.config.json, build the HTML report, interpret docs2web diagnostics, or generate the report and first create the config if it is missing.
---

# docs2web-generate

Use this skill to generate an offline HTML report through the `docs2web` CLI.

## Workflow

1. Check whether `report.config.json` exists in the target project.
2. If the config is missing or has no executable section mapping, use `docs2web-config` first.
3. Run `docs2web validate <project>`.
4. Fix only configuration problems needed for the HTML report build.
5. Run `docs2web build <project>`.
6. Report the HTML output path, copied assets path, rendered source files, and CLI warnings.

## Boundaries

Do not generate HTML yourself. Do not bypass the CLI. Do not put temporary build parameters into `report.config.json`.

Do not judge whether the report is deliverable, compliant, audit-ready, legally acceptable, or business-approved. Do not suggest rewriting source documents unless the user explicitly asks for a document editing task.
