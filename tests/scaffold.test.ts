import { existsSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { CATALOG, entriesFor } from "../src/catalog.ts";
import { allChecklistCombinations, defaultChecklist, type Framework } from "../src/options.ts";
import { PACKAGE_VERSIONS } from "../src/package-versions.ts";
import { TEMPLATES_DIRECTORY } from "../src/render.ts";
import { planProject, renderCatalog } from "../src/scaffold.ts";

const FRAMEWORK_IDS: readonly Framework[] = ["vite", "start", "next"];

describe("the catalog", () => {
  it("gives every file of a project its own slug and path", () => {
    for (const framework of FRAMEWORK_IDS) {
      for (const checklist of allChecklistCombinations()) {
        const entries = entriesFor({ name: "shop", framework, checklist });
        const slugs = entries.map((entry) => entry.slug);
        const paths = entries.map((entry) => entry.path);
        expect(new Set(slugs).size, framework).toBe(slugs.length);
        expect(new Set(paths).size, framework).toBe(paths.length);
      }
    }
  });

  it("points every entry at a template that exists", () => {
    for (const entry of CATALOG) {
      expect(existsSync(join(TEMPLATES_DIRECTORY, entry.template)), entry.template).toBe(true);
    }
  });

  it("names only packages the version table reviews", () => {
    for (const entry of CATALOG) {
      for (const name of entry.packages) {
        expect(PACKAGE_VERSIONS[name], `${entry.slug} needs ${name}`).toBeDefined();
      }
    }
  });
});

describe("planning a project", () => {
  it.each(FRAMEWORK_IDS)("renders every combination of options for %s", (framework) => {
    for (const checklist of allChecklistCombinations()) {
      const project = planProject({ name: "shop", framework, checklist });
      expect(project.plan.files.size).toBeGreaterThan(10);
    }
  });

  it.each(FRAMEWORK_IDS)("writes package.json with the reviewed ranges for %s", (framework) => {
    const project = planProject({ name: "shop", framework, checklist: defaultChecklist() });
    const packageJson = JSON.parse(project.plan.files.get("package.json") ?? "{}") as {
      name: string;
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
      scripts: Record<string, string>;
      packageManager: string;
    };

    expect(packageJson.name).toBe("shop");
    expect(packageJson.packageManager).toMatch(/^pnpm@11\./);
    expect(packageJson.dependencies["react"]).toBe(PACKAGE_VERSIONS["react"]?.range);
    expect(packageJson.devDependencies["prettier"]).toBe(PACKAGE_VERSIONS["prettier"]?.range);
    for (const script of [
      "dev",
      "build",
      "check",
      "api:pull",
      "api:generate",
      "api:check",
      "e2e",
    ]) {
      expect(packageJson.scripts[script], script).toBeDefined();
    }
  });

  it("leaves out what an unticked option would write", () => {
    const project = planProject({ name: "shop", framework: "vite", checklist: new Set() });
    const paths = [...project.plan.files.keys()];

    expect(paths).not.toContain("Dockerfile");
    expect(paths).not.toContain(".github/workflows/ci.yml");
    expect(paths).not.toContain("lefthook.yml");
    expect(paths).not.toContain("AGENTS.md");
    expect(paths).not.toContain("playwright.config.ts");
    expect(paths).not.toContain("components.json");
    expect(paths).toContain("src/components/ui/card.tsx");
  });

  it("keeps openapi.json, package.json and .env out of the catalog", () => {
    const rendered = renderCatalog({
      name: "shop",
      framework: "next",
      checklist: defaultChecklist(),
    });
    const paths = rendered.map((file) => file.path);

    expect(paths).not.toContain("openapi.json");
    expect(paths).not.toContain("package.json");
    expect(paths).not.toContain(".env");
  });

  it("renders the same bytes every time", () => {
    const options = { name: "shop", framework: "start", checklist: defaultChecklist() } as const;
    const first = planProject(options).plan.files;
    const second = planProject(options).plan.files;

    expect([...second.entries()]).toEqual([...first.entries()]);
  });
});
