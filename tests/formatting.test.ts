// AC4: for each framework and every combination of the six options, every
// rendered file passes `prettier --check --ignore-unknown` with the project's
// own configuration. A template that drifts from Prettier's output would make
// `pnpm check` fail in a fresh project, and `update` see formatting as edits.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import * as prettier from "prettier";
import { describe, expect, it } from "vitest";

import { FRAMEWORKS, allChecklistCombinations, type Framework } from "../src/options.ts";
import { planProject } from "../src/scaffold.ts";

const MOARCH_WEB_MODULES = fileURLToPath(new URL("../node_modules", import.meta.url));

/**
 * A folder holding the project's Prettier configuration and stylesheet (the
 * Tailwind plugin reads it), with moarch-web's own pinned Prettier and plugin.
 */
function formattingRoot(files: ReadonlyMap<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "moarch-web-format-"));
  for (const path of [".prettierrc", ".prettierignore", "src/styles.css"]) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), files.get(path) ?? "");
  }
  symlinkSync(MOARCH_WEB_MODULES, join(root, "node_modules"), "junction");
  return root;
}

/** The files of every combination on [framework], each distinct path and content once. */
function distinctFiles(framework: Framework): {
  files: Map<string, string>;
  contents: Map<string, Set<string>>;
} {
  const contents = new Map<string, Set<string>>();
  let files = new Map<string, string>();
  for (const checklist of allChecklistCombinations()) {
    const plan = planProject({ name: "shop", framework, checklist }).plan;
    files = plan.files;
    for (const [path, content] of plan.files) {
      const seen = contents.get(path) ?? new Set<string>();
      seen.add(content);
      contents.set(path, seen);
    }
  }
  return { files, contents };
}

describe("every rendered file is already formatted (AC4)", () => {
  it.each(FRAMEWORKS.map((framework) => framework.id))(
    "on %s, for all 64 combinations of options",
    async (framework) => {
      const { files, contents } = distinctFiles(framework);
      const root = formattingRoot(files);
      const ignorePath = join(root, ".prettierignore");
      const unformatted: string[] = [];
      for (const [path, variants] of contents) {
        const filepath = join(root, path);
        const info = await prettier.getFileInfo(filepath, { ignorePath, resolveConfig: true });
        if (info.ignored || info.inferredParser === null) {
          continue;
        }
        const options = (await prettier.resolveConfig(filepath)) ?? {};
        for (const content of variants) {
          if (!(await prettier.check(content, { ...options, filepath }))) {
            unformatted.push(path);
          }
        }
      }
      expect(unformatted).toEqual([]);
    },
    120_000,
  );
});
