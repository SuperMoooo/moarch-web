// B3's package check: the tarball npm would get holds exactly `dist/cli.mjs`,
// the files npm always packs, and every template git tracks. No real pack
// runs here; `npm pack` and `git ls-files` are answered by a recording runner.
import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { describe, expect, it } from "vitest";

import {
  ALWAYS_PACKED,
  checkPackage,
  comparePackage,
  formatResult,
  isEntryPoint,
} from "../scripts/package-check.ts";

import { RecordingRunner, type ProcessScript } from "./fakes.ts";

const TRACKED_TEMPLATES = [
  "templates/common/gitignore.eta",
  "templates/feature/index.ts.eta",
  "templates/next/next.config.ts.eta",
  "templates/start/vite.config.ts.eta",
  "templates/ui-plain/button.tsx.eta",
  "templates/vite/vite.config.ts.eta",
  "templates/vite/nginx.conf.eta",
];

const FULL_PACKAGE = [...ALWAYS_PACKED, ...TRACKED_TEMPLATES];

/** [paths] without the ones under [folder]. */
function without(paths: readonly string[], folder: string): string[] {
  return paths.filter((path) => !path.startsWith(folder));
}

/** `npm pack --dry-run --json` output listing [paths]. */
function packJson(paths: readonly string[]): string {
  return JSON.stringify([{ id: "moarch-web@0.1.1", files: paths.map((path) => ({ path })) }]);
}

/** A runner where npm packs [packed] and git tracks [templates] (NUL-separated, as `-z` prints). */
function repository(
  packed: Partial<{ exitCode: number; output: string }>,
  templates: Partial<{ exitCode: number; output: string }>,
): RecordingRunner {
  const script: ProcessScript = (command) => (command === "npm" ? packed : templates);
  return new RecordingRunner(script);
}

const TRACKED_OUTPUT = { output: TRACKED_TEMPLATES.map((path) => `${path}\0`).join("") };

describe("comparePackage", () => {
  it("finds no problem when the package holds exactly the expected files", () => {
    expect(comparePackage(FULL_PACKAGE, TRACKED_TEMPLATES)).toEqual({
      missing: [],
      unexpected: [],
    });
  });

  it("names every template when the package has no templates/", () => {
    const problems = comparePackage(without(FULL_PACKAGE, "templates/"), TRACKED_TEMPLATES);
    expect(problems.missing).toEqual([...TRACKED_TEMPLATES].sort());
  });

  it("names the framework's files when one framework's folder is missing", () => {
    const problems = comparePackage(without(FULL_PACKAGE, "templates/vite/"), TRACKED_TEMPLATES);
    expect(problems.missing).toEqual([
      "templates/vite/nginx.conf.eta",
      "templates/vite/vite.config.ts.eta",
    ]);
  });

  it("names templates/feature/, which neither the catalog nor init reaches", () => {
    const problems = comparePackage(without(FULL_PACKAGE, "templates/feature/"), TRACKED_TEMPLATES);
    expect(problems.missing).toEqual(["templates/feature/index.ts.eta"]);
  });

  it("names dist/cli.mjs when the build is missing", () => {
    const problems = comparePackage(without(FULL_PACKAGE, "dist/"), TRACKED_TEMPLATES);
    expect(problems.missing).toEqual(["dist/cli.mjs"]);
  });

  it("names an untracked file under templates/", () => {
    const packed = [...FULL_PACKAGE, "templates/vite/notes.local.md"];
    expect(comparePackage(packed, TRACKED_TEMPLATES)).toEqual({
      missing: [],
      unexpected: ["templates/vite/notes.local.md"],
    });
  });

  it("names a second file in dist/", () => {
    const packed = [...FULL_PACKAGE, "dist/chunk-old.mjs"];
    expect(comparePackage(packed, TRACKED_TEMPLATES)).toEqual({
      missing: [],
      unexpected: ["dist/chunk-old.mjs"],
    });
  });
});

describe("checkPackage", () => {
  it("passes and counts the files when the package is complete", async () => {
    const runner = repository({ output: packJson(FULL_PACKAGE) }, TRACKED_OUTPUT);
    const result = await checkPackage(runner, "/repo");
    expect(result).toEqual({ kind: "complete", fileCount: FULL_PACKAGE.length });
    expect(runner.commandLines).toEqual([
      "npm pack --dry-run --json --loglevel=error",
      "git ls-files -z templates",
    ]);
    expect(runner.started.every((started) => started.cwd === "/repo")).toBe(true);
  });

  it("reports the missing and unexpected files", async () => {
    const packed = [...without(FULL_PACKAGE, "templates/vite/"), "dist/chunk-old.mjs"];
    const runner = repository({ output: packJson(packed) }, TRACKED_OUTPUT);
    expect(await checkPackage(runner, "/repo")).toEqual({
      kind: "wrong files",
      missing: ["templates/vite/nginx.conf.eta", "templates/vite/vite.config.ts.eta"],
      unexpected: ["dist/chunk-old.mjs"],
    });
  });

  it("fails with npm's output when npm pack exits non-zero", async () => {
    const runner = repository({ exitCode: 1, output: "npm error code ENOENT" }, TRACKED_OUTPUT);
    const result = await checkPackage(runner, "/repo");
    expect(result.kind).toBe("listing failed");
    expect(result).toHaveProperty("reason", expect.stringContaining("npm error code ENOENT"));
  });

  it("fails when npm pack prints something that is not its JSON file list", async () => {
    const runner = repository(
      { output: `> prepack\nbuilding…\n${packJson(FULL_PACKAGE)}` },
      TRACKED_OUTPUT,
    );
    const result = await checkPackage(runner, "/repo");
    expect(result.kind).toBe("listing failed");
    expect(result).toHaveProperty("reason", expect.stringContaining("not the JSON file list"));
  });

  it("fails when the JSON has no file list", async () => {
    const runner = repository(
      { output: JSON.stringify([{ id: "moarch-web@0.1.1" }]) },
      TRACKED_OUTPUT,
    );
    expect((await checkPackage(runner, "/repo")).kind).toBe("listing failed");
  });

  it("fails when npm pack lists no files", async () => {
    const runner = repository({ output: packJson([]) }, TRACKED_OUTPUT);
    const result = await checkPackage(runner, "/repo");
    expect(result).toHaveProperty("reason", expect.stringContaining("npm pack listed no files"));
  });

  it("fails when git ls-files exits non-zero", async () => {
    const runner = repository(
      { output: packJson(FULL_PACKAGE) },
      { exitCode: 128, output: "fatal: not a git repository" },
    );
    const result = await checkPackage(runner, "/repo");
    expect(result).toHaveProperty("reason", expect.stringContaining("fatal: not a git repository"));
  });

  it("fails when git tracks no templates, instead of passing an empty list", async () => {
    const runner = repository({ output: packJson(ALWAYS_PACKED) }, { output: "" });
    const result = await checkPackage(runner, "/repo");
    expect(result).toHaveProperty("reason", expect.stringContaining("no files under templates/"));
  });
});

describe("formatResult", () => {
  it("names the file count of a complete package", () => {
    expect(formatResult({ kind: "complete", fileCount: 136 })).toContain("136 files");
  });

  it("lists each missing and unexpected file", () => {
    const text = formatResult({
      kind: "wrong files",
      missing: ["templates/vite/vite.config.ts.eta"],
      unexpected: ["dist/chunk-old.mjs"],
    });
    expect(text).toMatch(/missing[\s\S]*templates\/vite\/vite\.config\.ts\.eta/);
    expect(text).toMatch(/unexpected[\s\S]*dist\/chunk-old\.mjs/);
  });
});

describe("isEntryPoint", () => {
  const moduleUrl = pathToFileURL(join(tmpdir(), "repo", "scripts", "package-check.ts")).href;

  it("is false when a test runner imports the module", () => {
    expect(
      isEntryPoint(moduleUrl, join(tmpdir(), "repo", "node_modules", "vitest", "vitest.mjs")),
    ).toBe(false);
  });

  it("is false when there is no script path", () => {
    expect(isEntryPoint(moduleUrl, undefined)).toBe(false);
  });

  it("is true when node runs the file itself", () => {
    expect(isEntryPoint(moduleUrl, join(tmpdir(), "repo", "scripts", "package-check.ts"))).toBe(
      true,
    );
  });
});

// EDITH: the expected set and the real entry, checked against the spec rather
// than against the module's own constants.
const SCRIPT = fileURLToPath(new URL("../scripts/package-check.ts", import.meta.url));

/** This process's environment with an empty PATH: any process the script starts is "not found". */
function environmentWithoutPath(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (name.toUpperCase() !== "PATH") {
      env[name] = value;
    }
  }
  env["PATH"] = "";
  return env;
}

/** Runs node on [script] from the temporary folder [cwd] with no PATH, so no real pack can run. */
function runNodeWithoutPath(script: string, cwd: string): SpawnSyncReturns<string> {
  return spawnSync(process.execPath, [script], {
    cwd,
    env: environmentWithoutPath(),
    encoding: "utf8",
  });
}

describe("the package check against the spec", () => {
  it("expects exactly dist/cli.mjs, package.json, README.md, CHANGELOG.md and LICENSE besides the templates", () => {
    expect([...ALWAYS_PACKED].sort()).toEqual(
      ["CHANGELOG.md", "LICENSE", "README.md", "dist/cli.mjs", "package.json"].sort(),
    );
  });

  it("starts nothing and prints nothing when another script imports the module", () => {
    const folder = mkdtempSync(join(tmpdir(), "package-check-import-"));
    try {
      const importer = join(folder, "importer.mjs");
      writeFileSync(importer, `await import(${JSON.stringify(pathToFileURL(SCRIPT).href)});\n`);
      const run = runNodeWithoutPath(importer, folder);
      expect(run.stdout + run.stderr).toBe("");
      expect(run.status).toBe(0);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it("run directly from another folder, exits 1 and prints the reason when npm cannot run", () => {
    const folder = mkdtempSync(join(tmpdir(), "package-check-entry-"));
    try {
      const run = runNodeWithoutPath(SCRIPT, folder);
      expect(run.stdout).toContain("The package could not be checked: npm pack failed");
      expect(run.stdout).toContain("npm: command not found");
      expect(run.status).toBe(1);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});
