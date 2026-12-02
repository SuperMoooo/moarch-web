// AC11 and AC30's --fix: a project whose install failed is finished by
// `doctor --fix`, and on a broken project --fix repairs what it can and leaves
// the rest listed.
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { MANIFEST_FILE } from "../../src/manifest.ts";
import { defaultChecklist } from "../../src/options.ts";
import { renderCatalog } from "../../src/scaffold.ts";
import { FRAMEWORK, moarchWeb, mustRun, workspace } from "./support.ts";

// pnpm 11 reads its settings from `pnpm_config_*` variables. Port 9 (discard)
// has nothing listening, and with no retries the install fails at once.
const UNREACHABLE_REGISTRY = {
  pnpm_config_registry: "http://127.0.0.1:9/",
  pnpm_config_fetch_retries: "0",
};

describe(`doctor on ${FRAMEWORK}`, () => {
  const parent = workspace();
  const root = join(parent, "shop");
  const navLinks = join(root, "src/components/layout/nav-links.ts");

  it("init with the registry unreachable keeps every file and points at doctor --fix (AC11)", async () => {
    const init = await moarchWeb(
      parent,
      ["init", "shop", "--framework", FRAMEWORK, "--all"],
      UNREACHABLE_REGISTRY,
    );

    expect(init.exitCode).toBe(1);
    expect(init.output).toContain("moarch-web doctor --fix");
    const catalogPaths = renderCatalog({
      name: "shop",
      framework: FRAMEWORK,
      checklist: defaultChecklist(),
    }).map((file) => file.path);
    const missing = [...catalogPaths, ".env", MANIFEST_FILE].filter(
      (path) => !existsSync(join(root, path)),
    );
    expect(missing).toEqual([]);
  });

  it("doctor --fix finishes the setup, and then the project passes its check (AC11)", async () => {
    const fix = await moarchWeb(root, ["doctor", "--fix"]);
    expect(fix.exitCode, fix.output).toBe(0);

    const doctor = await moarchWeb(root, ["doctor"]);
    expect(doctor.exitCode, doctor.output).toBe(0);
    await mustRun(root, "pnpm", ["check"]);
  });

  it("--fix restores the client and a removed package, and leaves a deleted anchor listed (AC30)", async () => {
    rmSync(join(root, "src/lib/api/generated"), { recursive: true });
    const packageJsonPath = join(root, "package.json");
    const packageJson = JSON.parse(readFileSync(packageJsonPath, "utf8")) as {
      dependencies: Record<string, string>;
    };
    delete packageJson.dependencies["zod"];
    writeFileSync(packageJsonPath, `${JSON.stringify(packageJson, null, 2)}\n`);
    const links = readFileSync(navLinks, "utf8");
    writeFileSync(navLinks, links.replace("// moarch:nav", ""));

    const fix = await moarchWeb(root, ["doctor", "--fix"]);
    writeFileSync(navLinks, links);

    expect(fix.exitCode).toBe(1);
    const afterFix = fix.output.split("Checking again:")[1] ?? "";
    expect(afterFix).toContain("// moarch:nav");
    expect(afterFix).not.toContain("zod");
    expect(existsSync(join(root, "src/lib/api/generated/sdk.gen.ts"))).toBe(true);
    const repaired = JSON.parse(readFileSync(packageJsonPath, "utf8")) as {
      dependencies: Record<string, string>;
    };
    expect(repaired.dependencies["zod"]).toMatch(/^\^4\./);
  });
});
