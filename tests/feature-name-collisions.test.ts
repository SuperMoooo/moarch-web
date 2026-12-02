// A feature's files sit beside files every project already has. A valid
// feature name must never make `create feature` write over one of them.
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { runCreateFeature } from "../src/commands/create-feature.ts";
import { runInit } from "../src/commands/init.ts";
import type { Framework } from "../src/options.ts";
import { RecordedOutput } from "../src/output.ts";
import { RecordingRunner, noTerminal, outsideAnyRepository } from "./fakes.ts";
import { ORDERS_API } from "./fixtures/orders-api.ts";

/** A project made by `init --no-install`, with the orders API as its description. */
async function project(framework: Framework): Promise<string> {
  const cwd = mkdtempSync(join(tmpdir(), "moarch-web-collision-"));
  await runInit(
    { name: "shop", framework, all: true, dryRun: false, install: false },
    {
      cwd,
      output: new RecordedOutput(),
      runner: new RecordingRunner(outsideAnyRepository),
      terminal: noTerminal,
    },
  );
  const root = join(cwd, "shop");
  writeFileSync(join(root, "openapi.json"), JSON.stringify(ORDERS_API));
  return root;
}

describe("create feature with a name that matches a file the project already has", () => {
  it.each<Framework>(["vite", "start", "next"])(
    "never turns the mock API's handler index into an import of itself (%s, `create feature index`)",
    async (framework) => {
      const root = await project(framework);
      const indexPath = join(root, "src/testing/handlers/index.ts");

      await runCreateFeature(
        { name: "index", project: undefined, dryRun: false },
        { cwd: root, output: new RecordedOutput(), runner: new RecordingRunner() },
      );

      const handlerIndex = readFileSync(indexPath, "utf8");
      expect(handlerIndex).toContain("export const handlers: HttpHandler[] = [");
      expect(handlerIndex).toContain("...healthHandlers,");
      expect(handlerIndex).not.toContain('from "./index"');
    },
  );
});
