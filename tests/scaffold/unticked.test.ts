// AC3: with every checklist option unticked (no CI, Docker, hooks, agent
// guide, e2e, and the plain UI kit in place of shadcn/ui), the project still
// passes its own check and builds. The wizard is answered in-process, since
// no flag unticks options.
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { runInit } from "../../src/commands/init.ts";
import { RecordedOutput } from "../../src/output.ts";
import { answeringTerminal } from "../fakes.ts";
import { FRAMEWORK, mustRun, projectRunner, workspace } from "./support.ts";

describe(`a project with every option unticked on ${FRAMEWORK}`, () => {
  it("passes check and build (AC3)", async () => {
    const parent = workspace();
    const output = new RecordedOutput();

    const exitCode = await runInit(
      { name: "plain", framework: undefined, all: false, dryRun: false, install: true },
      {
        cwd: parent,
        output,
        runner: projectRunner,
        terminal: answeringTerminal(FRAMEWORK, new Set()),
      },
    );

    expect(exitCode, output.text).toBe(0);
    const root = join(parent, "plain");
    await mustRun(root, "pnpm", ["check"]);
    await mustRun(root, "pnpm", ["build"]);
  });
});
