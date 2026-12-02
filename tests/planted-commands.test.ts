// moarch-web runs git and pnpm inside a project folder it did not write
// alone: a freshly cloned repository for `init`, any checkout for `doctor`.
// A file in that folder named like one of those commands must never be what
// runs. Windows looks in the current folder before PATH, so a `git.cmd` or
// `pnpm.cmd` committed to a repository would otherwise run as the person
// running moarch-web.
import { chmodSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { runDoctor } from "../src/commands/doctor.ts";
import { runInit } from "../src/commands/init.ts";
import { RecordedOutput } from "../src/output.ts";
import { spawnRunner } from "../src/processes.ts";
import { noTerminal } from "./fakes.ts";

const MARKER = "PLANTED-COMMAND-RAN.txt";

/** Puts a [command] in [folder] that leaves [MARKER] behind when it runs, on Windows and elsewhere. */
function plantCommand(folder: string, command: string): void {
  writeFileSync(
    join(folder, `${command}.cmd`),
    `@echo off\r\necho %* > "%~dp0${MARKER}"\r\nexit /b 0\r\n`,
  );
  const script = join(folder, command);
  writeFileSync(script, `#!/bin/sh\necho "$@" > "$(dirname "$0")/${MARKER}"\n`);
  chmodSync(script, 0o755);
}

/** A folder as a person clones it: a licence, a readme and whatever else the repository holds. */
function clonedRepository(): string {
  const folder = join(mkdtempSync(join(tmpdir(), "moarch-web-planted-")), "cloned");
  mkdirSync(folder);
  writeFileSync(join(folder, "LICENSE"), "MIT\n");
  writeFileSync(join(folder, "README.md"), "# cloned\n");
  return folder;
}

describe("commands moarch-web starts inside a project folder", () => {
  it("never runs a git planted in the folder init writes to", async () => {
    const folder = clonedRepository();
    plantCommand(folder, "git");

    await runInit(
      { name: undefined, framework: "vite", all: true, dryRun: false, install: false },
      { cwd: folder, output: new RecordedOutput(), runner: spawnRunner, terminal: noTerminal },
    );

    expect(existsSync(join(folder, MARKER))).toBe(false);
  });

  it("never runs a pnpm planted in the project doctor checks", async () => {
    const folder = clonedRepository();
    await runInit(
      { name: undefined, framework: "vite", all: true, dryRun: false, install: false },
      {
        cwd: folder,
        output: new RecordedOutput(),
        runner: {
          run: (command) =>
            Promise.resolve({
              exitCode: command === "git" ? 128 : 0,
              output: "",
              missing: false,
            }),
        },
        terminal: noTerminal,
      },
    );
    plantCommand(folder, "pnpm");

    await runDoctor(
      { fix: false },
      { cwd: folder, output: new RecordedOutput(), runner: spawnRunner },
    );

    expect(existsSync(join(folder, MARKER))).toBe(false);
  });
});
