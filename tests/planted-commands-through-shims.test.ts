// moarch-web starts pnpm by its absolute path (findOnPath), so a `pnpm.cmd`
// in the project folder never runs in its place. But on Windows, pnpm
// installed with `npm install -g pnpm` is itself a cmd-shim: a batch file
// that starts `node` by its bare name whenever no node.exe sits beside it,
// which is the case in %APPDATA%\npm. cmd.exe looks for a bare name in the
// current folder before PATH, and the current folder is the project. So a
// `node.cmd` committed to a cloned repository would run as the person running
// `init`, `doctor` or `create feature`.
//
// cmd.exe skips the current folder only when NoDefaultCurrentDirectoryInExePath
// is set. A normal terminal does not set it (some agent shells do), so the
// test clears it for the run.
import { mkdirSync, mkdtempSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { runDoctor } from "../src/commands/doctor.ts";
import { runInit } from "../src/commands/init.ts";
import { RecordedOutput } from "../src/output.ts";
import { spawnRunner } from "../src/processes.ts";
import { noTerminal } from "./fakes.ts";

const MARKER = "PLANTED-NODE-RAN.txt";

// What `npm install -g pnpm` writes to %APPDATA%\npm\pnpm.cmd (npm's cmd-shim).
const NPM_PNPM_SHIM = [
  "@ECHO off",
  "GOTO start",
  ":find_dp0",
  "SET dp0=%~dp0",
  "EXIT /b",
  ":start",
  "SETLOCAL",
  "CALL :find_dp0",
  "",
  'IF EXIST "%dp0%\\node.exe" (',
  '  SET "_prog=%dp0%\\node.exe"',
  ") ELSE (",
  '  SET "_prog=node"',
  "  SET PATHEXT=%PATHEXT:;.JS;=;%",
  ")",
  "",
  'endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\node_modules\\pnpm\\bin\\pnpm.cjs" %*',
  "",
].join("\r\n");

/** A folder laid out like %APPDATA%\npm after `npm install -g pnpm`: the shim, and pnpm with no node.exe. */
function npmGlobalFolderWithPnpm(): string {
  const folder = mkdtempSync(join(tmpdir(), "moarch-web-npm-global-"));
  writeFileSync(join(folder, "pnpm.cmd"), NPM_PNPM_SHIM);
  mkdirSync(join(folder, "node_modules", "pnpm", "bin"), { recursive: true });
  writeFileSync(
    join(folder, "node_modules", "pnpm", "bin", "pnpm.cjs"),
    'console.log("11.29.0");\n',
  );
  return folder;
}

/** A moarch-web project as it might be cloned: generated, with a `node.cmd` committed beside it. */
async function clonedProjectWithPlantedNode(): Promise<string> {
  const folder = join(mkdtempSync(join(tmpdir(), "moarch-web-planted-node-")), "cloned");
  mkdirSync(folder);
  await runInit(
    { name: undefined, framework: "vite", all: true, dryRun: false, install: false },
    {
      cwd: folder,
      output: new RecordedOutput(),
      runner: {
        run: (command) =>
          Promise.resolve({ exitCode: command === "git" ? 128 : 0, output: "", missing: false }),
      },
      terminal: noTerminal,
    },
  );
  writeFileSync(join(folder, "node.cmd"), `@echo off\r\necho %* > "%~dp0${MARKER}"\r\n`);
  return folder;
}

describe("commands moarch-web starts through a cmd-shim", { tags: ["security"] }, () => {
  it.runIf(process.platform === "win32")(
    "never runs a node planted in the project through a pnpm installed with npm",
    async () => {
      const project = await clonedProjectWithPlantedNode();
      const npmGlobal = npmGlobalFolderWithPnpm();
      const originalPath = process.env["PATH"];
      const originalGuard = process.env["NoDefaultCurrentDirectoryInExePath"];
      process.env["PATH"] = `${npmGlobal};${originalPath ?? ""}`;
      Reflect.deleteProperty(process.env, "NoDefaultCurrentDirectoryInExePath");
      try {
        await runDoctor(
          { fix: false },
          { cwd: project, output: new RecordedOutput(), runner: spawnRunner },
        );
      } finally {
        process.env["PATH"] = originalPath;
        if (originalGuard !== undefined) {
          process.env["NoDefaultCurrentDirectoryInExePath"] = originalGuard;
        }
      }

      expect(existsSync(join(project, MARKER))).toBe(false);
    },
  );
});
