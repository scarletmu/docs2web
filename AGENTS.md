# Agent Index

This repository is documentation-first. Do not start implementation until the human-facing Chinese documents under `docs/` are consistent with the requested product behavior.

## Repository Purpose

`docs2web` is a lightweight CLI plus companion skills that turn an existing project's documentation into an offline HTML report for handoff, audit, or partner review.

It must not become a documentation platform, CMS, server application, or AI-oriented bundle generator.

## Human-Facing Documentation

Human-facing documentation is written in Chinese:

- `README.md`: short introduction and getting started only
- `docs/product.md`: product definition and boundaries
- `docs/cli-design.md`: CLI commands, config shape, and safety rules
- `docs/ai-workflow.md`: AI coding TUI workflow and companion skills
- `docs/report-generation.md`: scanning, rendering, asset, and HTML output rules
- `docs/implementation-plan.md`: staged implementation plan

Keep README concise. Use `docs/` for detailed human-readable design notes.

## Agent-Facing Rules

- Treat `AGENTS.md` as the agent index and implementation guide.
- `CLAUDE.md` should be a symbolic link to `AGENTS.md`.
- Keep this file in English for agent interoperability.
- Keep human-facing docs in Chinese unless the user explicitly asks otherwise.
- Do not move, rename, or rewrite source project documents when implementing the CLI.
- Do not assume target projects have a `docs/` directory.
- Do not generate an LLM bundle or extra AI-friendly Markdown package.
- Generated HTML is a build artifact, not source documentation.
- Implement the CLI, internal modules, tests, and build scripts in TypeScript.
- Treat the local executable binary as the user-facing delivery artifact. TypeScript source and intermediate JavaScript are development/build inputs.
- Do not introduce Python, Pandoc, or another language as the core implementation path unless the human-facing docs are explicitly changed first.
- Use companion skills for project-specific config authoring and report generation orchestration.
- Keep AI reasoning outside `report.config.json`; put only report content mapping data in config.
- Do not put CLI flags, render switches, scan rules, output paths, or asset-copy strategies in `report.config.json` unless the human-facing docs are explicitly changed first.
- Derive config constraints from documentation: this repository's docs define the tool contract, and the target project's existing documents define valid report sources.
- Do not judge whether a report is deliverable, compliant, audit-ready, legally acceptable, or business-approved.
- Do not interfere with anything outside the functional path of generating an HTML report from existing documents.

## CLI Surface

```bash
docs2web skills <check|install>
docs2web scan [project]
docs2web init [project]
docs2web validate [project]
docs2web build [project]
```

`[project]` defaults to the current working directory.

Keep the CLI surface small. Do not add commands for serving, publishing, auditing, reviewing, fixing, rewriting, migrating documents, or managing unrelated skills unless the human-facing docs are explicitly changed first.

`docs2web skills install` should open an interactive selector for the target TUI, currently `codex` or `claude-code`. `--tool` is the non-interactive path for scripts. Do not install to every supported TUI without explicit confirmation. Only install this repository's companion skills.

## Default Report Output

```text
build/report/index.html
build/report/assets/
```

These paths must remain configurable.

Configure output paths through CLI behavior or invocation options, not through `report.config.json` unless the human-facing docs are explicitly changed first.

## Companion Skills

Bundled companion skills:

- `docs2web-config`: inspect a target project, read high-value documentation candidates, and create or update `report.config.json`.
- `docs2web-generate`: generate the HTML report by validating config and invoking the CLI. If `report.config.json` is missing or lacks executable section mapping, enter the `docs2web-config` workflow first.

The CLI provides deterministic operations. The skills guide Codex through contextual reading, config authoring, CLI invocation, and diagnostic interpretation.

## Implementation Order

1. Keep documentation accurate.
2. Create the minimal TypeScript package and executable.
3. Implement local binary build output for the executable CLI.
4. Implement local companion skill check/install for Codex and Claude Code.
5. Implement scanner behavior.
6. Implement conservative config initialization.
7. Create the companion skills for AI coding TUI usage.
8. Implement config validation.
9. Implement HTML report build.
10. Add focused tests and update Chinese docs to match reality.
