import { constants as fsConstants } from "node:fs";
import { access, chmod, copyFile, mkdir, rename, writeFile } from "node:fs/promises";
import { execFile as execFileCallback } from "node:child_process";
import { promisify } from "node:util";
import { basename, dirname, join, resolve } from "node:path";

const execFile = promisify(execFileCallback);

const repoRoot = resolve(import.meta.dirname, "..");
const distDir = join(repoRoot, "dist");
const cliEntry = join(distDir, "cli.cjs");
const seaBlob = join(distDir, "docs2web.blob");
const seaConfig = join(distDir, "sea-config.json");
const binaryName = process.platform === "win32" ? "docs2web.exe" : "docs2web";
const binaryPath = join(distDir, binaryName);
const postjectBin = process.platform === "win32" ? join(repoRoot, "node_modules", ".bin", "postject.cmd") : join(repoRoot, "node_modules", ".bin", "postject");
const seaFuse = "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2";

async function main(): Promise<void> {
  await assertFile(cliEntry, "Run npm run build:js before npm run build:binary.");
  await assertFile(postjectBin, "Install dev dependencies before building the binary.");
  await mkdir(distDir, { recursive: true });

  await writeSeaConfig();
  await exec(process.execPath, ["--experimental-sea-config", seaConfig]);
  await copyFile(process.execPath, binaryPath);

  if (process.platform === "darwin") {
    await thinMacosBinary(binaryPath);
  }

  if (process.platform === "darwin") {
    await execOptional("codesign", ["--remove-signature", binaryPath]);
  }

  const postjectArgs = [binaryPath, "NODE_SEA_BLOB", seaBlob, "--sentinel-fuse", seaFuse];
  if (process.platform === "darwin") {
    postjectArgs.push("--macho-segment-name", "NODE_SEA");
  }
  await exec(postjectBin, postjectArgs);

  if (process.platform === "darwin") {
    await exec("codesign", ["--sign", "-", binaryPath]);
  }

  await chmod(binaryPath, 0o755);
  console.log(`binary: ${relativeToRepo(binaryPath)}`);
}

async function writeSeaConfig(): Promise<void> {
  const assets = {
    "skills/docs2web-config/SKILL.md": join(repoRoot, "skills", "docs2web-config", "SKILL.md"),
    "skills/docs2web-generate/SKILL.md": join(repoRoot, "skills", "docs2web-generate", "SKILL.md")
  };

  for (const [key, path] of Object.entries(assets)) {
    await assertFile(path, `Missing SEA asset: ${key}`);
  }

  const config = {
    main: cliEntry,
    output: seaBlob,
    disableExperimentalSEAWarning: true,
    useCodeCache: false,
    assets
  };

  await writeFile(seaConfig, `${JSON.stringify(config, null, 2)}\n`, "utf8");
}

async function assertFile(path: string, message: string): Promise<void> {
  try {
    await access(path, fsConstants.R_OK);
  } catch {
    throw new Error(`${message}\nMissing file: ${path}`);
  }
}

async function thinMacosBinary(path: string): Promise<void> {
  const arch = process.arch === "x64" ? "x86_64" : process.arch;
  const thinPath = `${path}.${arch}`;
  await exec("lipo", [path, "-thin", arch, "-output", thinPath]);
  await rename(thinPath, path);
}

async function exec(command: string, args: string[]): Promise<void> {
  try {
    const result = await execFile(command, args, { cwd: repoRoot, encoding: "utf8" });
    if (result.stdout.trim()) console.log(result.stdout.trim());
    if (result.stderr.trim()) console.error(result.stderr.trim());
  } catch (error) {
    const detail = error && typeof error === "object" && "stderr" in error ? String((error as { stderr?: unknown }).stderr || "") : "";
    throw new Error(`Command failed: ${basename(command)} ${args.join(" ")}${detail ? `\n${detail}` : ""}`);
  }
}

async function execOptional(command: string, args: string[]): Promise<void> {
  try {
    await exec(command, args);
  } catch {
    // Some Node builds are unsigned. Removing a non-existent signature is harmless.
  }
}

function relativeToRepo(path: string): string {
  const relativePath = path.startsWith(repoRoot) ? path.slice(repoRoot.length + 1) : path;
  return relativePath || dirname(path);
}

await main();
