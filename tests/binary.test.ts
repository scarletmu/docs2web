import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { access } from "node:fs/promises";
import { join, resolve } from "node:path";
import test from "node:test";

const repoRoot = resolve(import.meta.dirname, "..");
const binary = join(repoRoot, "dist", process.platform === "win32" ? "docs2web.exe" : "docs2web");

test("built binary is executable and contains bundled skills", async () => {
  await access(binary);

  const version = spawnSync(binary, ["--version"], {
    cwd: repoRoot,
    encoding: "utf8"
  });
  assert.equal(version.status, 0, version.stderr);
  assert.equal(version.stdout.trim(), "0.1.0");

  const check = spawnSync(binary, ["skills", "check", "--tool", "codex"], {
    cwd: repoRoot,
    env: { ...process.env, HOME: join(repoRoot, "dist", "binary-home"), CODEX_HOME: join(repoRoot, "dist", "binary-home", ".codex") },
    encoding: "utf8"
  });
  assert.equal(check.status, 1);
  assert.match(check.stdout, /Codex/);
  assert.match(check.stdout, /docs2web-config/);
});
