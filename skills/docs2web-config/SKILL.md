---
name: docs2web-config
description: Generate or maintain docs2web report.config.json for an existing project. Use when the user asks an AI coding TUI to scan project documents, decide which existing docs should enter an offline HTML report, create or update the report section mapping, or adjust report section order for docs2web.
---

# docs2web-config

Use this skill to create or maintain `report.config.json` for `docs2web`.

## Workflow

1. Run `docs2web scan <project>` to gather structured document facts.
2. Read high-value candidate documents before choosing sections.
3. Identify report entry documents, section documents, resources, generated artifacts, duplicates, and obvious exclusions.
4. Create or update `report.config.json` with only the report content mapping.
5. Run `docs2web validate <project>` after writing the config.
6. Explain the chosen sections and exclusions in the conversation, not in the config file.

## Config Boundary

`report.config.json` may contain:

- `title`
- ordered `sections`
- each section's `title`
- each section's existing `source`

Do not put these in config:

- CLI flags or build parameters
- output paths
- asset-copy strategy
- scan include/exclude rules
- Mermaid, code-highlight, TOC, or source-label switches
- AI reasoning, ratings, summaries, or long explanations
- compliance, audit, legal, business, or delivery judgments
- source document rewrite suggestions

Config constraints must come from the target project's real existing documents and the docs2web repository documentation.

## Safety

Do not move, delete, rename, rewrite, or reorganize source documents. Do not create an LLM bundle or AI-friendly Markdown package. Keep the configuration minimal and reviewable.
