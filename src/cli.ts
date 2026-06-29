#!/usr/bin/env node
import { createHash } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { constants as fsConstants } from "node:fs";
import { access, cp, mkdir, readFile, readdir, realpath, rm, stat, symlink, writeFile } from "node:fs/promises";
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { createRequire } from "node:module";

type SectionConfig = {
  title: string;
  source: string;
};

type ReportConfig = {
  title: string;
  sections: SectionConfig[];
};

type CliOptions = {
  project: string;
  config: string;
  output: string;
  assets: string;
  tool?: string;
  force: boolean;
  yes: boolean;
};

type Diagnostic = {
  level: "warning" | "error";
  message: string;
  source?: string;
};

type ValidationResult = {
  config: ReportConfig | null;
  configPath: string;
  projectRoot: string;
  diagnostics: Diagnostic[];
};

type AssetRewrite = {
  original: string;
  rewritten: string;
  absolutePath: string;
};

const VERSION = "0.1.0";
const DEFAULT_CONFIG = "report.config.json";
const DEFAULT_HTML_OUTPUT = join("build", "report", "index.html");
const DEFAULT_ASSETS_OUTPUT = join("build", "report", "assets");
const SKILL_NAMES = ["docs2web-config", "docs2web-generate"];
const SUPPORTED_TOOLS = ["codex", "claude-code"];

const SKIP_DIRS = new Set([
  ".git",
  "node_modules",
  "vendor",
  ".venv",
  "venv",
  "__pycache__",
  "dist",
  "build",
  "coverage",
  ".next",
  ".nuxt",
  ".cache"
]);

const RESOURCE_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".svg",
  ".webp",
  ".drawio",
  ".excalidraw",
  ".puml",
  ".plantuml"
]);

const DOC_EXTENSIONS = new Set([
  ".md",
  ".mdx",
  ".html",
  ".htm",
  ".json",
  ".yaml",
  ".yml"
]);

const moduleRequire = createRequire(resolve(process.argv[1] || "docs2web"));

async function main(): Promise<void> {
  try {
    const exitCode = await run(process.argv.slice(2));
    process.exitCode = exitCode;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}

export async function run(argv: string[]): Promise<number> {
  const [command, subcommand, ...rest] = argv;

  if (!command || command === "--help" || command === "-h") {
    printHelp();
    return command ? 0 : 2;
  }

  if (command === "--version" || command === "-v") {
    console.log(VERSION);
    return 0;
  }

  if (command === "skills") {
    return runSkills(subcommand, rest);
  }

  const options = parseOptions([subcommand, ...rest].filter(Boolean));

  if (command === "scan") {
    const result = await scanProject(options.project);
    console.log(JSON.stringify(result, null, 2));
    return 0;
  }

  if (command === "init") {
    return initConfig(options);
  }

  if (command === "validate") {
    const result = await validateProject(options);
    printValidation(result);
    return result.diagnostics.some((diagnostic) => diagnostic.level === "error") ? 1 : 0;
  }

  if (command === "build") {
    return buildReport(options);
  }

  console.error(`Unknown command: ${command}`);
  printHelp();
  return 2;
}

function printHelp(): void {
  console.log(`docs2web ${VERSION}

Usage:
  docs2web skills <check|install> [--tool codex|claude-code] [--force] [--yes]
  docs2web scan [project]
  docs2web init [project] [--force] [--config report.config.json]
  docs2web validate [project] [--config report.config.json]
  docs2web build [project] [--config report.config.json] [--output build/report/index.html] [--assets build/report/assets]
`);
}

function parseOptions(args: string[]): CliOptions {
  const options: CliOptions = {
    project: ".",
    config: DEFAULT_CONFIG,
    output: DEFAULT_HTML_OUTPUT,
    assets: DEFAULT_ASSETS_OUTPUT,
    force: false,
    yes: false
  };

  const positionals: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (!arg) continue;
    if (arg === "--config") {
      options.config = readOptionValue(args, index, arg);
      index += 1;
    } else if (arg === "--output") {
      options.output = readOptionValue(args, index, arg);
      index += 1;
    } else if (arg === "--assets") {
      options.assets = readOptionValue(args, index, arg);
      index += 1;
    } else if (arg === "--tool") {
      options.tool = readOptionValue(args, index, arg);
      index += 1;
    } else if (arg === "--force") {
      options.force = true;
    } else if (arg === "--yes" || arg === "-y") {
      options.yes = true;
    } else if (arg.startsWith("--")) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      positionals.push(arg);
    }
  }

  if (positionals[0]) {
    options.project = positionals[0];
  }

  return options;
}

function readOptionValue(args: string[], index: number, name: string): string {
  const value = args[index + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(`Missing value for ${name}`);
  }
  return value;
}

async function runSkills(subcommand: string | undefined, args: string[]): Promise<number> {
  if (!subcommand || !["check", "install"].includes(subcommand)) {
    console.error("Usage: docs2web skills <check|install>");
    return 2;
  }

  const options = parseOptions(args);
  if (options.tool && !SUPPORTED_TOOLS.includes(options.tool)) {
    console.error(`Unsupported tool: ${options.tool}. Supported tools: ${SUPPORTED_TOOLS.join(", ")}`);
    return 2;
  }

  if (subcommand === "check") {
    const targets = await detectSkillTargets(options.tool);
    for (const target of targets) {
      printTargetStatus(target);
    }
    return targets.every((target) => target.installed.every((item) => item.exists)) ? 0 : 1;
  }

  if (options.tool) {
    const target = (await detectSkillTargets(options.tool))[0];
    return installSkillsToTarget(target, options);
  }

  return installSkillsInteractively(options);
}

async function installSkillsInteractively(options: CliOptions): Promise<number> {
  const targets = await detectSkillTargets();
  const rl = createInterface({ input, output });
  try {
    console.log("Select target AI coding TUI:");
    targets.forEach((target, index) => {
      const installed = target.installed.filter((item) => item.exists).length;
      console.log(`  ${index + 1}. ${target.label} (${installed}/${SKILL_NAMES.length} installed)`);
      console.log(`     path: ${target.skillRoot}`);
    });

    const answer = await rl.question("Target number: ");
    const selectedIndex = Number(answer.trim()) - 1;
    const target = targets[selectedIndex];
    if (!target) {
      console.error("Invalid target selection.");
      return 2;
    }

    printTargetStatus(target);
    const hasExisting = target.installed.some((item) => item.exists);
    let force = options.force;
    if (hasExisting && !force) {
      const overwrite = await rl.question("Existing docs2web skills found. Overwrite them? [y/N] ");
      force = overwrite.trim().toLowerCase() === "y" || overwrite.trim().toLowerCase() === "yes";
      if (!force) {
        console.log("Install cancelled: existing skills were left unchanged.");
        return 1;
      }
    }

    const confirm = await rl.question(`Install docs2web skills to ${target.label}? [y/N] `);
    if (!(confirm.trim().toLowerCase() === "y" || confirm.trim().toLowerCase() === "yes")) {
      console.log("Install cancelled.");
      return 1;
    }

    return installSkillsToTarget(target, { ...options, force });
  } finally {
    rl.close();
  }
}

type SkillTarget = {
  tool: string;
  label: string;
  executable: string | null;
  skillRoot: string;
  installed: { name: string; path: string; exists: boolean }[];
};

async function detectSkillTargets(tool?: string): Promise<SkillTarget[]> {
  const tools = tool ? [tool] : SUPPORTED_TOOLS;
  const home = process.env.HOME || process.cwd();
  const codexHome = process.env.CODEX_HOME || join(home, ".codex");
  const targets = tools.map((item) => {
    const skillRoot = item === "codex" ? join(codexHome, "skills") : join(home, ".claude", "skills");
    const executable = item === "codex" ? findExecutable(["codex"]) : findExecutable(["claude", "claude-code"]);
    return {
      tool: item,
      label: item === "codex" ? "Codex" : "Claude Code",
      executable,
      skillRoot,
      installed: SKILL_NAMES.map((name) => ({
        name,
        path: join(skillRoot, name),
        exists: false
      }))
    };
  });

  for (const target of targets) {
    for (const skill of target.installed) {
      skill.exists = await exists(join(skill.path, "SKILL.md"));
    }
  }

  return targets;
}

function findExecutable(names: string[]): string | null {
  const pathEnv = process.env.PATH || "";
  const dirs = pathEnv.split(":").filter(Boolean);
  for (const dir of dirs) {
    for (const name of names) {
      const candidate = join(dir, name);
      try {
        // Synchronous access would simplify this, but keeping the detector side-effect free is enough here.
        const fs = requireNodeFs();
        fs.accessSync(candidate, fsConstants.X_OK);
        return candidate;
      } catch {
        // continue
      }
    }
  }
  return null;
}

function requireNodeFs(): typeof import("node:fs") {
  return moduleRequire("node:fs");
}

function printTargetStatus(target: SkillTarget): void {
  console.log(`${target.label}`);
  console.log(`  executable: ${target.executable || "not found"}`);
  console.log(`  skills path: ${target.skillRoot}`);
  for (const skill of target.installed) {
    console.log(`  ${skill.exists ? "ok" : "missing"} ${skill.name}: ${skill.path}`);
  }
}

async function installSkillsToTarget(target: SkillTarget, options: CliOptions): Promise<number> {
  for (const skillName of SKILL_NAMES) {
    const destination = join(target.skillRoot, skillName);
    const sourceDirectory = await findLocalSkillSourceDirectory(skillName);
    const skillMarkdown = sourceDirectory ? null : await loadBundledSkill(skillName);
    if (!sourceDirectory && !skillMarkdown) {
      console.error(`Bundled skill is missing: ${skillName}`);
      return 1;
    }
    if ((await exists(destination)) && !options.force) {
      console.error(`Skill already exists, pass --force to overwrite: ${destination}`);
      return 1;
    }
    if (await exists(destination)) {
      await rm(destination, { recursive: true, force: true });
    }
    await mkdir(dirname(destination), { recursive: true });
    if (sourceDirectory) {
      await symlink(sourceDirectory, destination, "dir");
      console.log(`installed ${skillName}: ${destination} -> ${sourceDirectory}`);
    } else {
      await mkdir(destination, { recursive: true });
      await writeFile(join(destination, "SKILL.md"), skillMarkdown!, "utf8");
      console.log(`installed ${skillName}: ${destination}`);
    }
  }
  return 0;
}

async function loadBundledSkill(skillName: string): Promise<string | null> {
  const seaAsset = loadSeaAssetText(`skills/${skillName}/SKILL.md`);
  if (seaAsset !== null) return seaAsset;

  const sourceDirectory = await findLocalSkillSourceDirectory(skillName);
  const candidate = sourceDirectory ? join(sourceDirectory, "SKILL.md") : "";
  if (await exists(candidate)) {
    return readFile(candidate, "utf8");
  }
  return null;
}

async function findLocalSkillSourceDirectory(skillName: string): Promise<string | null> {
  const candidates = await executableRelativeSkillCandidates(skillName);
  for (const candidate of candidates) {
    if (await exists(join(candidate, "SKILL.md"))) {
      return candidate;
    }
  }
  return null;
}

async function executableRelativeSkillCandidates(skillName: string): Promise<string[]> {
  const rawEntries = [process.argv[1], process.execPath].filter((item): item is string => Boolean(item));
  const entries = new Set<string>();
  for (const entry of rawEntries) {
    const resolved = resolve(entry);
    entries.add(resolved);
    try {
      entries.add(await realpath(resolved));
    } catch {
      // keep the lexical path candidate
    }
  }

  const candidates = new Set<string>();
  for (const entry of entries) {
    const entryDir = dirname(entry);
    candidates.add(resolve(entryDir, "..", "skills", skillName));
  }
  return [...candidates];
}

function loadSeaAssetText(key: string): string | null {
  try {
    const sea = moduleRequire("node:sea") as {
      isSea: () => boolean;
      getAsset: (key: string, encoding?: BufferEncoding) => string | ArrayBuffer;
    };
    if (!sea.isSea()) return null;
    const asset = sea.getAsset(key, "utf8");
    return typeof asset === "string" ? asset : Buffer.from(asset).toString("utf8");
  } catch {
    return null;
  }
}

async function initConfig(options: CliOptions): Promise<number> {
  const projectRoot = await realpath(resolve(options.project));
  const configPath = resolve(projectRoot, options.config);
  if (!isInside(projectRoot, configPath)) {
    console.error(`Config path must be inside project root: ${options.config}`);
    return 1;
  }
  if ((await exists(configPath)) && !options.force) {
    console.error(`Config already exists: ${relative(projectRoot, configPath)}. Pass --force to overwrite.`);
    return 1;
  }

  const scan = await scanProject(projectRoot);
  const title = await inferProjectTitle(projectRoot);
  const firstEntry = scan.entryCandidates[0] || scan.sectionCandidates[0];
  const config: ReportConfig = {
    title,
    sections: firstEntry
      ? [
          {
            title: firstEntry.title || title,
            source: firstEntry.path
          }
        ]
      : []
  };

  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  console.log(`created ${relative(projectRoot, configPath)}`);
  if (config.sections.length === 0) {
    console.log("warning: no source document was found; add sections manually before build.");
  }
  return 0;
}

async function validateProject(options: CliOptions): Promise<ValidationResult> {
  const projectRoot = await realpath(resolve(options.project));
  const configPath = resolve(projectRoot, options.config);
  const diagnostics: Diagnostic[] = [];
  let config: ReportConfig | null = null;

  if (!isInside(projectRoot, configPath)) {
    diagnostics.push({ level: "error", message: `Config path must be inside project root: ${options.config}` });
    return { config, configPath, projectRoot, diagnostics };
  }

  const configCheck = await resolveExistingInsideProject(projectRoot, configPath);
  if (!configCheck.ok) {
    diagnostics.push({
      level: "error",
      message:
        configCheck.reason === "outside"
          ? `Config path escapes project root after resolving symlinks: ${options.config}`
          : `Cannot read or parse config ${relative(projectRoot, configPath)}: file does not exist`
    });
    return { config, configPath, projectRoot, diagnostics };
  }

  try {
    const raw = await readFile(configCheck.realPath, "utf8");
    config = JSON.parse(raw) as ReportConfig;
  } catch (error) {
    diagnostics.push({
      level: "error",
      message: `Cannot read or parse config ${relative(projectRoot, configPath)}: ${error instanceof Error ? error.message : String(error)}`
    });
    return { config, configPath, projectRoot, diagnostics };
  }

  diagnostics.push(...validateConfigShape(config));
  if (diagnostics.some((diagnostic) => diagnostic.level === "error") || !config) {
    return { config, configPath, projectRoot, diagnostics };
  }

  for (const section of config.sections) {
    const sourcePath = resolve(projectRoot, section.source);
    if (!isInside(projectRoot, sourcePath)) {
      diagnostics.push({ level: "error", message: `Section source escapes project root: ${section.source}`, source: section.source });
      continue;
    }
    const sourceCheck = await resolveExistingInsideProject(projectRoot, sourcePath);
    if (!sourceCheck.ok) {
      diagnostics.push({
        level: "error",
        message:
          sourceCheck.reason === "outside"
            ? `Section source escapes project root after resolving symlinks: ${section.source}`
            : `Section source does not exist: ${section.source}`,
        source: section.source
      });
      continue;
    }

    const sourceStat = await stat(sourceCheck.realPath);
    if (!sourceStat.isFile()) {
      diagnostics.push({ level: "error", message: `Section source is not a file: ${section.source}`, source: section.source });
      continue;
    }

    const ext = extname(sourcePath).toLowerCase();
    if (!isSupportedSourceFile(sourcePath)) {
      diagnostics.push({ level: "warning", message: `Source type will be rendered conservatively: ${section.source}`, source: section.source });
    }
    if (ext === ".md" || ext === ".mdx" || ext === ".html" || ext === ".htm") {
      const raw = await readFile(sourceCheck.realPath, "utf8");
      diagnostics.push(...(await validateLocalAssets(projectRoot, sourcePath, raw)));
    }
  }

  return { config, configPath, projectRoot, diagnostics };
}

function validateConfigShape(config: ReportConfig): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  if (!config || typeof config !== "object") {
    return [{ level: "error", message: "Config must be a JSON object." }];
  }
  if (typeof config.title !== "string" || config.title.trim() === "") {
    diagnostics.push({ level: "error", message: "Config field title must be a non-empty string." });
  }
  if (!Array.isArray(config.sections)) {
    diagnostics.push({ level: "error", message: "Config field sections must be an array." });
    return diagnostics;
  }
  if (config.sections.length === 0) {
    diagnostics.push({ level: "error", message: "Config must contain at least one section." });
  }
  config.sections.forEach((section, index) => {
    if (!section || typeof section !== "object") {
      diagnostics.push({ level: "error", message: `sections[${index}] must be an object.` });
      return;
    }
    if (typeof section.title !== "string" || section.title.trim() === "") {
      diagnostics.push({ level: "error", message: `sections[${index}].title must be a non-empty string.` });
    }
    if (typeof section.source !== "string" || section.source.trim() === "") {
      diagnostics.push({ level: "error", message: `sections[${index}].source must be a non-empty string.` });
    }
  });
  return diagnostics;
}

function printValidation(result: ValidationResult): void {
  console.log(`config: ${relative(result.projectRoot, result.configPath)}`);
  console.log(`project: ${result.projectRoot}`);
  if (result.config) {
    console.log(`sections: ${result.config.sections.length}`);
    for (const section of result.config.sections) {
      console.log(`  - ${section.title}: ${section.source}`);
    }
  }
  for (const diagnostic of result.diagnostics) {
    console.log(`${diagnostic.level}: ${diagnostic.message}`);
  }
  if (result.diagnostics.length === 0) {
    console.log("ok: config is buildable");
  }
}

async function buildReport(options: CliOptions): Promise<number> {
  const validation = await validateProject(options);
  printValidation(validation);
  if (!validation.config || validation.diagnostics.some((diagnostic) => diagnostic.level === "error")) {
    return 1;
  }

  const projectRoot = validation.projectRoot;
  const outputPath = resolve(projectRoot, options.output);
  const assetRoot = resolve(projectRoot, options.assets);
  if (
    !isInside(projectRoot, outputPath) ||
    !isInside(projectRoot, assetRoot) ||
    !(await isWritableTargetInsideProject(projectRoot, outputPath, "file")) ||
    !(await isWritableTargetInsideProject(projectRoot, assetRoot, "directory"))
  ) {
    console.error("Output and assets paths must be inside project root.");
    return 1;
  }

  await mkdir(dirname(outputPath), { recursive: true });
  await mkdir(assetRoot, { recursive: true });
  if (
    !(await isExistingPathInsideProject(projectRoot, dirname(outputPath))) ||
    !(await isExistingPathInsideProject(projectRoot, assetRoot))
  ) {
    console.error("Output and assets paths must be inside project root.");
    return 1;
  }

  const copiedAssets = new Map<string, AssetRewrite>();
  const buildDiagnostics = [...validation.diagnostics.filter((diagnostic) => diagnostic.level === "warning")];
  const sectionsHtml: string[] = [];
  const toc: { title: string; id: string; source: string }[] = [];
  const headingState = new Map<string, number>();

  for (let index = 0; index < validation.config.sections.length; index += 1) {
    const section = validation.config.sections[index];
    const sectionId = uniqueSlug(section.title || `section-${index + 1}`, headingState);
    const sourcePath = resolve(projectRoot, section.source);
    const sourceCheck = await resolveExistingInsideProject(projectRoot, sourcePath);
    if (!sourceCheck.ok) {
      buildDiagnostics.push({ level: "error", message: `Section source is no longer readable: ${section.source}`, source: section.source });
      continue;
    }
    toc.push({ title: section.title, id: sectionId, source: section.source });
    console.log(`render: ${section.source}`);

    const raw = await readFile(sourceCheck.realPath, "utf8");
    const ext = extname(sourcePath).toLowerCase();
    let body = "";
    if (ext === ".md" || ext === ".mdx") {
      const rewritten = await rewriteMarkdownAssets(raw, projectRoot, sourcePath, assetRoot, outputPath, copiedAssets, buildDiagnostics);
      body = renderMarkdown(rewritten, buildDiagnostics, section.source);
    } else if (ext === ".html" || ext === ".htm") {
      body = renderHtmlSource(raw);
    } else if (isOpenApiFile(sourcePath)) {
      body = renderOpenApiSource(raw, section.source);
    } else {
      body = `<pre><code>${escapeHtml(raw)}</code></pre>`;
    }

    sectionsHtml.push(`<section class="report-section" id="${sectionId}">
  <div class="source-path">Source: ${escapeHtml(section.source)}</div>
  <h2>${escapeHtml(section.title)}</h2>
  ${body}
</section>`);
  }

  if (buildDiagnostics.some((diagnostic) => diagnostic.level === "error")) {
    for (const diagnostic of buildDiagnostics) {
      console.log(`${diagnostic.level}: ${diagnostic.message}`);
    }
    return 1;
  }

  const html = renderReportHtml(validation.config.title, toc, sectionsHtml, buildDiagnostics);
  await writeFile(outputPath, html, "utf8");

  for (const asset of copiedAssets.values()) {
    console.log(`asset: ${relative(projectRoot, asset.absolutePath)} -> ${asset.rewritten}`);
  }
  for (const diagnostic of buildDiagnostics) {
    console.log(`${diagnostic.level}: ${diagnostic.message}`);
  }
  console.log(`output: ${relative(projectRoot, outputPath)}`);
  console.log(`assets: ${relative(projectRoot, assetRoot)}`);
  return 0;
}

async function scanProject(project: string): Promise<{
  projectRoot: string;
  entryCandidates: { path: string; title: string | null; reason: string }[];
  sectionCandidates: { path: string; title: string | null; reason: string }[];
  resourceCandidates: { path: string; kind: string }[];
  generatedOrBuildArtifacts: { path: string; reason: string }[];
  excluded: { path: string; reason: string }[];
  warnings: string[];
}> {
  const projectRoot = resolve(project);
  const files: string[] = [];
  const excluded: { path: string; reason: string }[] = [];
  await walk(projectRoot, projectRoot, files, excluded);
  files.sort((a, b) => a.localeCompare(b));

  const entryCandidates = [];
  const sectionCandidates = [];
  const resourceCandidates = [];
  const generatedOrBuildArtifacts = [];
  const warnings: string[] = [];

  for (const file of files) {
    const rel = toPosix(relative(projectRoot, file));
    if (isGeneratedPath(rel)) {
      generatedOrBuildArtifacts.push({ path: rel, reason: "common generated or build output path" });
      continue;
    }
    if (isResourceFile(file)) {
      resourceCandidates.push({ path: rel, kind: resourceKind(file) });
      continue;
    }
    if (isCandidateDocument(file)) {
      const title = await readTitle(file);
      const reason = documentReason(rel);
      if (isEntryCandidate(rel)) {
        entryCandidates.push({ path: rel, title, reason });
      } else {
        sectionCandidates.push({ path: rel, title, reason });
      }
      if ((extname(file).toLowerCase() === ".md" || extname(file).toLowerCase() === ".mdx") && (await hasMermaid(file))) {
        warnings.push(`Mermaid blocks detected in ${rel}; build will render a readable fallback unless a local Mermaid runtime is available.`);
      }
    }
  }

  return {
    projectRoot,
    entryCandidates,
    sectionCandidates,
    resourceCandidates,
    generatedOrBuildArtifacts,
    excluded: excluded.map((item) => ({ path: toPosix(item.path), reason: item.reason })),
    warnings
  };
}

async function walk(root: string, dir: string, files: string[], excluded: { path: string; reason: string }[]): Promise<void> {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = join(dir, entry.name);
    const rel = relative(root, fullPath);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) {
        excluded.push({ path: rel, reason: "default skipped directory" });
        continue;
      }
      await walk(root, fullPath, files, excluded);
    } else if (entry.isFile() || entry.isSymbolicLink()) {
      files.push(fullPath);
    }
  }
}

function isCandidateDocument(file: string): boolean {
  const base = basename(file).toLowerCase();
  const ext = extname(file).toLowerCase();
  if (/^(readme|changelog|security|contributing)(\..*)?$/.test(base)) return true;
  if (isOpenApiFile(file)) return true;
  return DOC_EXTENSIONS.has(ext) && (ext !== ".json" && ext !== ".yaml" && ext !== ".yml");
}

function isSupportedSourceFile(file: string): boolean {
  const ext = extname(file).toLowerCase();
  return ext === ".md" || ext === ".mdx" || ext === ".html" || ext === ".htm" || isOpenApiFile(file);
}

function isOpenApiFile(file: string): boolean {
  const base = basename(file).toLowerCase();
  return (
    base === "openapi.json" ||
    base === "openapi.yaml" ||
    base === "swagger.json" ||
    base === "swagger.yaml" ||
    base.endsWith(".openapi.json") ||
    base.endsWith(".openapi.yaml") ||
    base.endsWith(".swagger.json") ||
    base.endsWith(".swagger.yaml")
  );
}

function isEntryCandidate(rel: string): boolean {
  const base = basename(rel).toLowerCase();
  const depth = rel.split("/").length;
  return depth <= 2 && (base.startsWith("readme") || base.includes("overview") || base.includes("index"));
}

function documentReason(rel: string): string {
  const lower = rel.toLowerCase();
  if (basename(lower).startsWith("readme")) return "README candidate";
  if (lower.includes("architecture") || lower.includes("arch")) return "architecture-related path";
  if (lower.includes("deploy")) return "deployment-related path";
  if (lower.includes("runbook") || lower.includes("ops")) return "operations-related path";
  if (lower.includes("security") || lower.includes("audit")) return "security or audit-related path";
  if (lower.includes("adr") || lower.includes("rfc")) return "decision record path";
  if (isOpenApiFile(rel)) return "API specification";
  if (lower.includes("changelog")) return "change history";
  return "document candidate";
}

function isResourceFile(file: string): boolean {
  return RESOURCE_EXTENSIONS.has(extname(file).toLowerCase());
}

function resourceKind(file: string): string {
  const ext = extname(file).toLowerCase();
  if ([".png", ".jpg", ".jpeg", ".gif", ".webp"].includes(ext)) return "image";
  if (ext === ".svg") return "svg";
  if ([".drawio", ".excalidraw"].includes(ext)) return "diagram-source";
  if ([".puml", ".plantuml"].includes(ext)) return "plantuml";
  return "resource";
}

function isGeneratedPath(rel: string): boolean {
  return rel.split("/").some((part) => ["dist", "build", "coverage", ".next", ".nuxt", ".cache"].includes(part));
}

async function readTitle(file: string): Promise<string | null> {
  try {
    const raw = await readFile(file, "utf8");
    const markdownTitle = raw.match(/^#\s+(.+)$/m);
    if (markdownTitle) return markdownTitle[1].trim();
    const htmlTitle = raw.match(/<title[^>]*>([^<]+)<\/title>/i);
    if (htmlTitle) return htmlTitle[1].trim();
    const jsonTitle = raw.match(/"title"\s*:\s*"([^"]+)"/);
    if (jsonTitle) return jsonTitle[1].trim();
  } catch {
    return null;
  }
  return null;
}

async function hasMermaid(file: string): Promise<boolean> {
  const raw = await readFile(file, "utf8");
  return /```\s*mermaid\b/i.test(raw);
}

async function inferProjectTitle(projectRoot: string): Promise<string> {
  const packagePath = join(projectRoot, "package.json");
  if (await exists(packagePath)) {
    try {
      const parsed = JSON.parse(await readFile(packagePath, "utf8")) as { name?: string };
      if (parsed.name) return parsed.name;
    } catch {
      // fall through
    }
  }

  for (const readme of ["README.md", "README.mdx", "README"]) {
    const candidate = join(projectRoot, readme);
    if (await exists(candidate)) {
      const title = await readTitle(candidate);
      if (title) return title;
    }
  }

  return basename(projectRoot) || "Project Delivery Report";
}

async function validateLocalAssets(projectRoot: string, sourcePath: string, raw: string): Promise<Diagnostic[]> {
  const diagnostics: Diagnostic[] = [];
  for (const match of findLocalAssetReferences(raw)) {
    if (isRemoteOrSpecialUrl(match.url)) {
      diagnostics.push({
        level: "warning",
        source: toPosix(relative(projectRoot, sourcePath)),
        message: `Remote or special asset reference is left unchanged: ${match.url}`
      });
      continue;
    }
    const assetPath = resolve(dirname(sourcePath), decodeUriPath(match.url));
    if (!isInside(projectRoot, assetPath)) {
      diagnostics.push({
        level: "warning",
        source: toPosix(relative(projectRoot, sourcePath)),
        message: `Asset reference escapes project root: ${match.url}`
      });
      continue;
    }
    const assetCheck = await resolveExistingInsideProject(projectRoot, assetPath);
    if (!assetCheck.ok) {
      diagnostics.push({
        level: "warning",
        source: toPosix(relative(projectRoot, sourcePath)),
        message:
          assetCheck.reason === "outside"
            ? `Asset reference escapes project root after resolving symlinks: ${match.url}`
            : `Missing asset reference near line ${lineNumber(raw, match.index)}: ${match.url}`
      });
    }
  }
  return diagnostics;
}

function findLocalAssetReferences(raw: string): { url: string; index: number }[] {
  const refs: { url: string; index: number }[] = [];
  const markdownImage = /!\[[^\]]*]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  const htmlImage = /<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi;
  for (const match of raw.matchAll(markdownImage)) {
    refs.push({ url: match[1], index: match.index ?? 0 });
  }
  for (const match of raw.matchAll(htmlImage)) {
    refs.push({ url: match[1], index: match.index ?? 0 });
  }
  return refs;
}

async function rewriteMarkdownAssets(
  raw: string,
  projectRoot: string,
  sourcePath: string,
  assetRoot: string,
  outputPath: string,
  copiedAssets: Map<string, AssetRewrite>,
  diagnostics: Diagnostic[]
): Promise<string> {
  const markdownImage = /!\[([^\]]*)]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  let result = "";
  let lastIndex = 0;
  for (const match of raw.matchAll(markdownImage)) {
    const index = match.index ?? 0;
    result += raw.slice(lastIndex, index);
    const alt = match[1];
    const url = match[2];
    if (isRemoteOrSpecialUrl(url)) {
      result += match[0];
      lastIndex = index + match[0].length;
      continue;
    }
    const assetPath = resolve(dirname(sourcePath), decodeUriPath(url));
    const assetCheck = await resolveExistingInsideProject(projectRoot, assetPath);
    if (!isInside(projectRoot, assetPath) || !assetCheck.ok) {
      diagnostics.push({
        level: "warning",
        source: toPosix(relative(projectRoot, sourcePath)),
        message: `Missing or invalid asset near line ${lineNumber(raw, index)}: ${url}`
      });
      result += match[0];
      lastIndex = index + match[0].length;
      continue;
    }
    const rewritten = await copyReportAsset(assetCheck.realPath, assetRoot, outputPath, copiedAssets);
    result += `![${alt}](${rewritten})`;
    lastIndex = index + match[0].length;
  }
  result += raw.slice(lastIndex);
  return result;
}

async function copyReportAsset(assetPath: string, assetRoot: string, outputPath: string, copiedAssets: Map<string, AssetRewrite>): Promise<string> {
  const key = await realpath(resolve(assetPath));
  const existing = copiedAssets.get(key);
  if (existing) return existing.rewritten;

  const ext = extname(key);
  const stem = basename(key, ext).replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 48) || "asset";
  const digest = createHash("sha1").update(key).digest("hex").slice(0, 8);
  const filename = `${stem}-${digest}${ext}`;
  const destination = join(assetRoot, filename);
  await mkdir(assetRoot, { recursive: true });
  await cp(key, destination);
  const rewritten = toPosix(relative(dirname(outputPath), destination));
  const rewrite: AssetRewrite = {
    original: key,
    rewritten,
    absolutePath: destination
  };
  copiedAssets.set(key, rewrite);
  return rewrite.rewritten;
}

function renderMarkdown(raw: string, diagnostics: Diagnostic[], source: string): string {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const html: string[] = [];
  const headingState = new Map<string, number>();
  let paragraph: string[] = [];
  let listType: "ul" | "ol" | null = null;
  let quote: string[] = [];
  let codeLang = "";
  let codeLines: string[] | null = null;
  let mermaidWarned = false;

  const flushParagraph = () => {
    if (paragraph.length > 0) {
      html.push(`<p>${renderInline(paragraph.join(" "))}</p>`);
      paragraph = [];
    }
  };
  const flushList = () => {
    if (listType) {
      html.push(`</${listType}>`);
      listType = null;
    }
  };
  const flushQuote = () => {
    if (quote.length > 0) {
      html.push(`<blockquote>${quote.map((line) => `<p>${renderInline(line)}</p>`).join("")}</blockquote>`);
      quote = [];
    }
  };
  const flushBlocks = () => {
    flushParagraph();
    flushList();
    flushQuote();
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const fence = line.match(/^```\s*([A-Za-z0-9_-]*)\s*$/);
    if (codeLines) {
      if (fence) {
        const code = codeLines.join("\n");
        if (codeLang.toLowerCase() === "mermaid") {
          if (!mermaidWarned) {
            diagnostics.push({
              level: "warning",
              source,
              message: "Mermaid block rendered as readable fallback because no local Mermaid runtime is bundled."
            });
            mermaidWarned = true;
          }
          html.push(`<pre class="mermaid-fallback"><code>${escapeHtml(code)}</code></pre>`);
        } else {
          html.push(`<pre><code class="language-${escapeAttr(codeLang)}">${highlightCode(code, codeLang)}</code></pre>`);
        }
        codeLines = null;
        codeLang = "";
      } else {
        codeLines.push(line);
      }
      continue;
    }

    if (fence) {
      flushBlocks();
      codeLang = fence[1] || "";
      codeLines = [];
      continue;
    }

    if (line.trim() === "") {
      flushBlocks();
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      flushBlocks();
      const level = Math.min(6, heading[1].length + 1);
      const text = heading[2].replace(/\s+#*$/, "").trim();
      const id = uniqueSlug(text, headingState);
      html.push(`<h${level} id="${id}">${renderInline(text)}</h${level}>`);
      continue;
    }

    if (isTableStart(lines, index)) {
      flushBlocks();
      const tableLines = [line];
      index += 2;
      while (index < lines.length && lines[index].includes("|") && lines[index].trim() !== "") {
        tableLines.push(lines[index]);
        index += 1;
      }
      index -= 1;
      html.push(renderTable(tableLines));
      continue;
    }

    const unordered = line.match(/^\s*[-*+]\s+(.+)$/);
    const ordered = line.match(/^\s*\d+\.\s+(.+)$/);
    if (unordered || ordered) {
      flushParagraph();
      flushQuote();
      const nextType = unordered ? "ul" : "ol";
      if (listType && listType !== nextType) flushList();
      if (!listType) {
        listType = nextType;
        html.push(`<${listType}>`);
      }
      html.push(`<li>${renderInline((unordered || ordered)![1])}</li>`);
      continue;
    }

    const quoted = line.match(/^>\s?(.*)$/);
    if (quoted) {
      flushParagraph();
      flushList();
      quote.push(quoted[1]);
      continue;
    }

    paragraph.push(line.trim());
  }

  if (codeLines) {
    html.push(`<pre><code class="language-${escapeAttr(codeLang)}">${highlightCode(codeLines.join("\n"), codeLang)}</code></pre>`);
  }
  flushBlocks();
  return html.join("\n");
}

function isTableStart(lines: string[], index: number): boolean {
  const current = lines[index];
  const next = lines[index + 1];
  return Boolean(current?.includes("|") && next && /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(next));
}

function renderTable(lines: string[]): string {
  const header = splitTableRow(lines[0]);
  const rows = lines.slice(1).map(splitTableRow);
  return `<table>
  <thead><tr>${header.map((cell) => `<th>${renderInline(cell)}</th>`).join("")}</tr></thead>
  <tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${renderInline(cell)}</td>`).join("")}</tr>`).join("")}</tbody>
</table>`;
}

function splitTableRow(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
}

function renderInline(raw: string): string {
  let result = escapeHtml(raw);
  result = result.replace(/`([^`]+)`/g, "<code>$1</code>");
  result = result.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  result = result.replace(/!\[([^\]]*)]\(([^)]+)\)/g, (_all, alt: string, src: string) => {
    return `<img src="${escapeAttr(src)}" alt="${escapeAttr(alt)}">`;
  });
  result = result.replace(/\[([^\]]+)]\(([^)]+)\)/g, (_all, text: string, href: string) => {
    return `<a href="${escapeAttr(href)}">${text}</a>`;
  });
  return result;
}

function highlightCode(code: string, lang: string): string {
  const escaped = escapeHtml(code);
  const normalized = lang.toLowerCase();
  if (["json"].includes(normalized)) {
    return escaped
      .replace(/(&quot;[^&]*?&quot;)(\s*:)?/g, (_all, str: string, colon: string) => `<span class="tok-string">${str}</span>${colon || ""}`)
      .replace(/\b(true|false|null)\b/g, '<span class="tok-keyword">$1</span>')
      .replace(/\b(-?\d+(?:\.\d+)?)\b/g, '<span class="tok-number">$1</span>');
  }
  if (["js", "jsx", "ts", "tsx", "javascript", "typescript"].includes(normalized)) {
    return escaped
      .replace(/\b(const|let|var|function|return|if|else|for|while|import|from|export|await|async|type|interface)\b/g, '<span class="tok-keyword">$1</span>')
      .replace(/(&quot;.*?&quot;|'.*?')/g, '<span class="tok-string">$1</span>')
      .replace(/(\/\/.*)$/gm, '<span class="tok-comment">$1</span>');
  }
  if (["bash", "sh", "shell"].includes(normalized)) {
    return escaped
      .replace(/(#.*)$/gm, '<span class="tok-comment">$1</span>')
      .replace(/\b(cd|cp|mv|rm|mkdir|npm|pnpm|node|docs2web)\b/g, '<span class="tok-keyword">$1</span>');
  }
  return escaped;
}

function renderHtmlSource(raw: string): string {
  const body = raw.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] || raw;
  const cleaned = body.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "").trim();
  return `<pre class="embedded-html"><code>${escapeHtml(cleaned || body)}</code></pre>`;
}

function renderOpenApiSource(raw: string, source: string): string {
  let summary = "";
  try {
    const parsed = JSON.parse(raw) as { openapi?: string; swagger?: string; info?: { title?: string; version?: string; description?: string } };
    summary = `<dl>
  <dt>Spec</dt><dd>${escapeHtml(parsed.openapi || parsed.swagger || "OpenAPI/Swagger")}</dd>
  <dt>Title</dt><dd>${escapeHtml(parsed.info?.title || basename(source))}</dd>
  <dt>Version</dt><dd>${escapeHtml(parsed.info?.version || "unknown")}</dd>
</dl>`;
  } catch {
    summary = `<p>OpenAPI or Swagger source rendered as readable code because structured parsing is not available for this file.</p>`;
  }
  return `${summary}<pre><code class="language-json">${highlightCode(raw, "json")}</code></pre>`;
}

function renderReportHtml(title: string, toc: { title: string; id: string; source: string }[], sectionsHtml: string[], diagnostics: Diagnostic[]): string {
  const generatedAt = new Date().toISOString();
  const warnings = diagnostics.length
    ? `<section class="warnings"><h2>Build Diagnostics</h2><ul>${diagnostics.map((item) => `<li>${escapeHtml(item.message)}</li>`).join("")}</ul></section>`
    : "";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>
    :root { color-scheme: light; --text: #20242a; --muted: #5c6672; --line: #d8dee6; --panel: #f7f8fa; --accent: #1f6feb; }
    * { box-sizing: border-box; }
    body { margin: 0; font: 15px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: var(--text); background: #fff; }
    .layout { display: grid; grid-template-columns: 280px minmax(0, 1fr); min-height: 100vh; }
    aside { border-right: 1px solid var(--line); padding: 28px 22px; background: var(--panel); position: sticky; top: 0; height: 100vh; overflow: auto; }
    main { max-width: 980px; padding: 42px 52px 72px; }
    h1 { margin: 0 0 8px; font-size: 30px; line-height: 1.2; }
    h2 { margin-top: 36px; padding-top: 18px; border-top: 1px solid var(--line); font-size: 24px; }
    h3 { margin-top: 28px; font-size: 20px; }
    h4, h5, h6 { margin-top: 22px; }
    a { color: var(--accent); text-decoration: none; }
    a:hover { text-decoration: underline; }
    nav ol { list-style: none; padding: 0; margin: 18px 0 0; }
    nav li { margin: 0 0 10px; }
    nav .source { display: block; color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
    .meta, .source-path { color: var(--muted); font-size: 13px; }
    .source-path { margin-top: 18px; }
    pre { overflow: auto; padding: 14px 16px; border: 1px solid var(--line); background: #f6f8fa; border-radius: 6px; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.92em; }
    :not(pre) > code { background: #eef1f4; padding: 1px 4px; border-radius: 4px; }
    table { width: 100%; border-collapse: collapse; margin: 18px 0; }
    th, td { border: 1px solid var(--line); padding: 8px 10px; text-align: left; vertical-align: top; }
    th { background: var(--panel); }
    img { max-width: 100%; height: auto; border: 1px solid var(--line); border-radius: 6px; }
    blockquote { margin: 18px 0; padding-left: 16px; border-left: 3px solid var(--line); color: var(--muted); }
    .warnings { margin: 28px 0; padding: 16px 18px; border: 1px solid #e2b203; background: #fff8d6; border-radius: 6px; }
    .tok-keyword { color: #953800; font-weight: 600; }
    .tok-string { color: #0a3069; }
    .tok-number { color: #0550ae; }
    .tok-comment { color: #6e7781; }
    @media (max-width: 820px) {
      .layout { display: block; }
      aside { position: static; height: auto; border-right: 0; border-bottom: 1px solid var(--line); }
      main { padding: 28px 22px 56px; }
    }
    @media print {
      .layout { display: block; }
      aside { position: static; height: auto; border: 0; padding: 0 0 22px; background: #fff; }
      main { max-width: none; padding: 0; }
      a { color: inherit; }
    }
  </style>
</head>
<body>
  <div class="layout">
    <aside>
      <h1>${escapeHtml(title)}</h1>
      <div class="meta">Generated at ${escapeHtml(generatedAt)}</div>
      <nav aria-label="Table of contents">
        <ol>
          ${toc.map((item) => `<li><a href="#${item.id}">${escapeHtml(item.title)}</a><span class="source">${escapeHtml(item.source)}</span></li>`).join("\n")}
        </ol>
      </nav>
    </aside>
    <main>
      ${warnings}
      ${sectionsHtml.join("\n")}
    </main>
  </div>
</body>
</html>`;
}

function uniqueSlug(text: string, state: Map<string, number>): string {
  const base = slugify(text);
  const count = state.get(base) || 0;
  state.set(base, count + 1);
  return count === 0 ? base : `${base}-${count + 1}`;
}

function slugify(text: string): string {
  const slug = text
    .toLowerCase()
    .trim()
    .replace(/<[^>]+>/g, "")
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "section";
}

function lineNumber(raw: string, index: number): number {
  return raw.slice(0, index).split("\n").length;
}

function isRemoteOrSpecialUrl(url: string): boolean {
  return /^(https?:|data:|mailto:|#)/i.test(url);
}

function decodeUriPath(url: string): string {
  const clean = url.split("#")[0].split("?")[0];
  try {
    return decodeURIComponent(clean);
  } catch {
    return clean;
  }
}

function isInside(root: string, candidate: string): boolean {
  const rel = relative(resolve(root), resolve(candidate));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

async function resolveExistingInsideProject(
  projectRoot: string,
  candidate: string
): Promise<{ ok: true; realPath: string } | { ok: false; reason: "missing" | "outside" }> {
  if (!isInside(projectRoot, candidate)) {
    return { ok: false, reason: "outside" };
  }
  try {
    const realCandidate = await realpath(candidate);
    if (!isInside(projectRoot, realCandidate)) {
      return { ok: false, reason: "outside" };
    }
    return { ok: true, realPath: realCandidate };
  } catch {
    return { ok: false, reason: "missing" };
  }
}

async function isExistingPathInsideProject(projectRoot: string, candidate: string): Promise<boolean> {
  const checked = await resolveExistingInsideProject(projectRoot, candidate);
  return checked.ok;
}

async function isWritableTargetInsideProject(projectRoot: string, targetPath: string, targetKind: "file" | "directory"): Promise<boolean> {
  if (!isInside(projectRoot, targetPath)) {
    return false;
  }
  if (await exists(targetPath)) {
    return isExistingPathInsideProject(projectRoot, targetPath);
  }

  const start = targetKind === "file" ? dirname(targetPath) : targetPath;
  const ancestor = await nearestExistingAncestor(start);
  if (!ancestor || !isInside(projectRoot, ancestor)) {
    return false;
  }
  return isExistingPathInsideProject(projectRoot, ancestor);
}

async function nearestExistingAncestor(pathValue: string): Promise<string | null> {
  let current = resolve(pathValue);
  while (!(await exists(current))) {
    const parent = dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
  return current;
}

function toPosix(pathValue: string): string {
  return pathValue.split(sep).join("/");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeAttr(value: string): string {
  return escapeHtml(value).replace(/'/g, "&#39;");
}

async function exists(pathValue: string): Promise<boolean> {
  try {
    await access(pathValue);
    return true;
  } catch {
    return false;
  }
}

void main();
