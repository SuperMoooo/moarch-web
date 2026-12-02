import { describe, expect, it } from "vitest";

import { inspectProject, type Finding, type ProjectFacts } from "../src/doctor.ts";
import { FEATURE_ANCHORS } from "../src/feature.ts";
import type { Manifest } from "../src/manifest.ts";
import { defaultChecklist, type Framework } from "../src/options.ts";
import {
  PNPM_VERSION,
  PRETTIER_TAILWIND_PLUGIN_VERSION,
  PRETTIER_VERSION,
} from "../src/package-versions.ts";
import { packagesFor, renderCatalog } from "../src/scaffold.ts";

/** The facts of a healthy, installed project on [framework]. */
function healthy(framework: Framework = "vite"): ProjectFacts {
  const options = { name: "shop", framework, checklist: defaultChecklist() };
  const manifest: Manifest = {
    name: "shop",
    framework,
    options: [...defaultChecklist()],
    features: [],
    generatedWith: "0.1.0",
    hashes: {},
  };
  const packages = packagesFor(options);
  const declared = new Map([
    ...Object.entries(packages.dependencies),
    ...Object.entries(packages.devDependencies),
  ]);
  const rendered = new Map(renderCatalog(options).map((file) => [file.path, file.content]));
  return {
    manifest,
    moarchWebVersion: "0.1.0",
    packageJson: packages,
    lockedSpecifiers: declared,
    resolvedVersions: new Map(
      [...declared].map(([name, range]) => [name, range.replace(/^[\^~]/, "")]),
    ),
    hasNodeModules: true,
    hasGeneratedClient: true,
    isClientCurrent: true,
    pnpmVersion: PNPM_VERSION,
    pinnedPnpm: PNPM_VERSION,
    nodeVersion: "v24.21.0",
    nvmrc: "24\n",
    anchorFiles: new Map(
      Object.values(FEATURE_ANCHORS).map(({ path }) => [path, rendered.get(path)]),
    ),
    installedPrettier: PRETTIER_VERSION,
    installedTailwindPlugin: PRETTIER_TAILWIND_PLUGIN_VERSION,
    missingGeneratedFiles: [],
  };
}

function only(findings: readonly Finding[]): Finding {
  expect(findings).toHaveLength(1);
  const [finding] = findings;
  if (finding === undefined) {
    throw new Error("no finding");
  }
  return finding;
}

describe("doctor on a healthy project", () => {
  it.each(["vite", "start", "next"] as const)("finds nothing wrong on %s", (framework) => {
    expect(inspectProject(healthy(framework))).toEqual([]);
  });
});

describe("each finding doctor reports (AC30)", () => {
  it("notes a manifest a newer moarch-web wrote", () => {
    const facts = healthy();
    const finding = only(
      inspectProject({ ...facts, manifest: { ...facts.manifest, generatedWith: "0.2.0" } }),
    );

    expect(finding.kind).toBe("note");
    expect(finding.message).toContain("0.2.0");
  });

  it("fails when the recorded framework disagrees with package.json", () => {
    const facts = healthy("start");
    const finding = only(
      inspectProject({ ...facts, manifest: { ...facts.manifest, framework: "next" } }).filter(
        (candidate) => candidate.message.includes("framework"),
      ),
    );

    expect(finding.kind).toBe("failure");
  });

  it("fails, fixable by installing, when node_modules is missing", () => {
    const finding = only(inspectProject({ ...healthy(), hasNodeModules: false }));

    expect(finding).toMatchObject({ kind: "failure", fix: "install" });
  });

  it("fails, fixable by installing, when package.json and the lockfile disagree", () => {
    const facts = healthy();
    const locked = new Map(facts.lockedSpecifiers);
    locked.set("zod", "^3.0.0");

    expect(only(inspectProject({ ...facts, lockedSpecifiers: locked }))).toMatchObject({
      kind: "failure",
      fix: "install",
    });
    expect(only(inspectProject({ ...facts, lockedSpecifiers: undefined }))).toMatchObject({
      fix: "install",
    });
  });

  it("fails, fixable by generating, when the API client is missing or stale", () => {
    expect(only(inspectProject({ ...healthy(), hasGeneratedClient: false }))).toMatchObject({
      kind: "failure",
      fix: "generate-client",
    });
    expect(only(inspectProject({ ...healthy(), isClientCurrent: false }))).toMatchObject({
      fix: "generate-client",
    });
  });

  it("fails, fixable by adding it at moarch-web's range, when a needed package is missing", () => {
    const facts = healthy();
    const dependencies = Object.fromEntries(
      Object.entries(facts.packageJson?.dependencies ?? {}).filter(([name]) => name !== "zod"),
    );
    const packageJson = { dependencies, devDependencies: facts.packageJson?.devDependencies ?? {} };
    const findings = inspectProject({
      ...facts,
      packageJson,
      lockedSpecifiers: new Map([
        ...Object.entries(dependencies),
        ...Object.entries(packageJson.devDependencies),
      ]),
    });

    const finding = only(findings);
    expect(finding).toMatchObject({ kind: "failure", fix: "add-packages" });
    expect(finding.packages?.dependencies).toEqual([expect.stringMatching(/^zod@\^4/) as unknown]);
  });

  it("fails, saying how to install it, when pnpm is missing or another major", () => {
    expect(only(inspectProject({ ...healthy(), pnpmVersion: undefined })).message).toContain(
      "corepack enable pnpm",
    );
    expect(only(inspectProject({ ...healthy(), pnpmVersion: "12.0.0" })).kind).toBe("failure");
  });

  it("fails when Node's major differs from .nvmrc", () => {
    expect(only(inspectProject({ ...healthy(), nodeVersion: "v22.3.0" })).message).toContain(
      ".nvmrc",
    );
  });

  it("fails, printing the line to restore, when an anchor is missing", () => {
    const facts = healthy();
    const anchorFiles = new Map(facts.anchorFiles);
    const navLinks = FEATURE_ANCHORS.navLinks.path;
    anchorFiles.set(navLinks, (anchorFiles.get(navLinks) ?? "").replace("// moarch:nav", ""));

    const finding = only(inspectProject({ ...facts, anchorFiles }));
    expect(finding.kind).toBe("failure");
    expect(finding.message).toContain("// moarch:nav");
  });

  it("fails, naming the safe version and minimumReleaseAgeExclude, for a vulnerable version", () => {
    const facts = healthy("next");
    const resolvedVersions = new Map(facts.resolvedVersions);
    resolvedVersions.set("next", "16.0.9");

    const finding = only(inspectProject({ ...facts, resolvedVersions }));
    expect(finding.kind).toBe("failure");
    expect(finding.message).toContain("16.0.10");
    expect(finding.message).toContain("minimumReleaseAgeExclude");
  });

  it("notes a Prettier or Tailwind plugin that differs from the pinned version", () => {
    expect(only(inspectProject({ ...healthy(), installedPrettier: "3.9.0" })).kind).toBe("note");
    expect(only(inspectProject({ ...healthy(), installedTailwindPlugin: "0.7.0" })).kind).toBe(
      "note",
    );
  });

  it("notes a generated file missing from disk, pointing at update <name>", () => {
    const finding = only(
      inspectProject({ ...healthy(), missingGeneratedFiles: ["src/lib/cn.ts"] }),
    );

    expect(finding.kind).toBe("note");
    expect(finding.message).toContain("moarch-web update <name>");
  });
});
