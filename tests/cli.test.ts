import assert from "node:assert/strict";
import { cp, lstat, mkdir, mkdtemp, readFile, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

const repoRoot = resolve(import.meta.dirname, "..");
const cli = join(repoRoot, "dist", "cli.cjs");
const fixture = join(repoRoot, "tests", "fixtures", "sample-project");

function runDocs2web(args: string[], cwd = repoRoot) {
  return spawnSync(process.execPath, [cli, ...args], {
    cwd,
    encoding: "utf8"
  });
}

test("scan outputs structured document candidates", () => {
  const result = runDocs2web(["scan", fixture]);
  assert.equal(result.status, 0, result.stderr);
  const parsed = JSON.parse(result.stdout);
  assert.equal(parsed.entryCandidates[0].path, "README.md");
  assert.ok(parsed.sectionCandidates.some((item: { path: string }) => item.path === "docs/architecture.md"));
  assert.ok(parsed.resourceCandidates.some((item: { path: string }) => item.path === "assets/system.svg"));
});

test("init creates a conservative config", async () => {
  const temp = await mkdtemp(join(tmpdir(), "docs2web-init-"));
  await cp(fixture, temp, { recursive: true });
  const result = runDocs2web(["init", temp]);
  assert.equal(result.status, 0, result.stderr);
  const config = JSON.parse(await readFile(join(temp, "report.config.json"), "utf8"));
  assert.equal(config.title, "Sample Project");
  assert.deepEqual(config.sections, [{ title: "Sample Project", source: "README.md" }]);
});

test("validate and build render an offline HTML report", async () => {
  const temp = await mkdtemp(join(tmpdir(), "docs2web-build-"));
  await cp(fixture, temp, { recursive: true });
  await writeFile(
    join(temp, "report.config.json"),
    JSON.stringify(
      {
        title: "Sample Delivery Report",
        sections: [
          { title: "Overview", source: "README.md" },
          { title: "Architecture", source: "docs/architecture.md" }
        ]
      },
      null,
      2
    )
  );

  const validate = runDocs2web(["validate", temp]);
  assert.equal(validate.status, 0, validate.stderr);
  assert.match(validate.stdout, /ok: config is buildable/);

  const build = runDocs2web(["build", temp]);
  assert.equal(build.status, 0, build.stderr);
  assert.match(build.stdout, /output: build\/report\/index.html/);

  const html = await readFile(join(temp, "build", "report", "index.html"), "utf8");
  assert.match(html, /Sample Delivery Report/);
  assert.match(html, /Source: docs\/architecture.md/);
  assert.match(html, /<table>/);
  assert.match(html, /assets\/system-/);
  assert.match(html, /Mermaid block rendered as readable fallback/);
});

test("build rewrites asset URLs relative to the configured HTML output", async () => {
  const temp = await mkdtemp(join(tmpdir(), "docs2web-custom-output-"));
  await cp(fixture, temp, { recursive: true });
  await writeFile(
    join(temp, "report.config.json"),
    JSON.stringify(
      {
        title: "Custom Output Report",
        sections: [{ title: "Architecture", source: "docs/architecture.md" }]
      },
      null,
      2
    )
  );

  const build = runDocs2web(["build", temp, "--output", "out/index.html", "--assets", "public"]);
  assert.equal(build.status, 0, build.stderr);

  const html = await readFile(join(temp, "out", "index.html"), "utf8");
  assert.match(html, /\.\.\/public\/system-/);
  assert.doesNotMatch(html, /src="assets\/system-/);
});

test("html sources are rendered as escaped readable content", async () => {
  const temp = await mkdtemp(join(tmpdir(), "docs2web-html-source-"));
  await writeFile(
    join(temp, "report.config.json"),
    JSON.stringify(
      {
        title: "HTML Source Report",
        sections: [{ title: "HTML Source", source: "page.html" }]
      },
      null,
      2
    )
  );
  await writeFile(
    join(temp, "page.html"),
    '<!doctype html><html><body><h1>Unsafe</h1><img src=x onerror="alert(1)"><a href="javascript:alert(1)">run</a><script>alert(2)</script></body></html>',
    "utf8"
  );

  const build = runDocs2web(["build", temp]);
  assert.equal(build.status, 0, build.stderr);

  const html = await readFile(join(temp, "build", "report", "index.html"), "utf8");
  assert.match(html, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
  assert.match(html, /&lt;a href=&quot;javascript:alert\(1\)&quot;&gt;run&lt;\/a&gt;/);
  assert.doesNotMatch(html, /<img src=x onerror=/);
  assert.doesNotMatch(html, /href="javascript:/);
  assert.doesNotMatch(html, /<script>alert/);
});

test("validate rejects section sources that resolve outside the project through symlinks", async () => {
  const temp = await mkdtemp(join(tmpdir(), "docs2web-source-symlink-"));
  const project = join(temp, "project");
  await mkdir(project);
  await writeFile(join(temp, "secret.md"), "# Secret\n", "utf8");
  await symlink(join(temp, "secret.md"), join(project, "README.md"));
  await writeFile(
    join(project, "report.config.json"),
    JSON.stringify(
      {
        title: "Symlink Report",
        sections: [{ title: "Overview", source: "README.md" }]
      },
      null,
      2
    )
  );

  const validate = runDocs2web(["validate", project]);
  assert.equal(validate.status, 1);
  assert.match(validate.stdout, /Section source escapes project root after resolving symlinks/);
});

test("build rejects symlinked output directories that resolve outside the project", async () => {
  const temp = await mkdtemp(join(tmpdir(), "docs2web-output-symlink-"));
  const project = join(temp, "project");
  const outside = join(temp, "outside");
  await mkdir(project);
  await mkdir(outside);
  await writeFile(join(project, "README.md"), "# Project\n", "utf8");
  await symlink(outside, join(project, "build"));
  await writeFile(
    join(project, "report.config.json"),
    JSON.stringify(
      {
        title: "Output Symlink Report",
        sections: [{ title: "Overview", source: "README.md" }]
      },
      null,
      2
    )
  );

  const build = runDocs2web(["build", project]);
  assert.equal(build.status, 1);
  assert.match(build.stderr, /Output and assets paths must be inside project root/);
});

test("skills check can inspect a local HOME without installing", async () => {
  const temp = await mkdtemp(join(tmpdir(), "docs2web-skills-"));
  const result = spawnSync(process.execPath, [cli, "skills", "check", "--tool", "codex"], {
    cwd: repoRoot,
    env: { ...process.env, HOME: temp, CODEX_HOME: join(temp, ".codex") },
    encoding: "utf8"
  });
  assert.equal(result.status, 1);
  assert.match(result.stdout, /Codex/);
  assert.match(result.stdout, /missing docs2web-config/);
});

test("skills install links local bundled skills to selected local TUI", async () => {
  const temp = await mkdtemp(join(tmpdir(), "docs2web-install-"));
  const result = spawnSync(process.execPath, [cli, "skills", "install", "--tool", "codex", "--force"], {
    cwd: repoRoot,
    env: { ...process.env, HOME: temp, CODEX_HOME: join(temp, ".codex") },
    encoding: "utf8"
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /installed docs2web-config/);
  assert.match(result.stdout, /installed docs2web-generate/);

  const configSkillPath = join(temp, ".codex", "skills", "docs2web-config");
  const generateSkillPath = join(temp, ".codex", "skills", "docs2web-generate");
  assert.equal((await lstat(configSkillPath)).isSymbolicLink(), true);
  assert.equal((await lstat(generateSkillPath)).isSymbolicLink(), true);

  const configSkill = await readFile(join(configSkillPath, "SKILL.md"), "utf8");
  const generateSkill = await readFile(join(generateSkillPath, "SKILL.md"), "utf8");
  assert.match(configSkill, /name: docs2web-config/);
  assert.match(generateSkill, /name: docs2web-generate/);
});
