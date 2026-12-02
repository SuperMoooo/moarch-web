// What `doctor` finds wrong with a project, decided purely from facts the
// command gathers (src/commands/doctor.ts): files, the lockfile, versions.
// Each finding is a failure (exit 1) or a note, and may name the fix
// `doctor --fix` can apply without a decision.

import { entriesFor } from "./catalog.ts";
import { FEATURE_ANCHORS } from "./feature.ts";
import { anchorLine, hasAnchor } from "./file-plan.ts";
import { isWrittenByNewerVersion, recordedOptions, type Manifest } from "./manifest.ts";
import type { Framework } from "./options.ts";
import {
  PRETTIER_TAILWIND_PLUGIN_VERSION,
  PRETTIER_VERSION,
  packageVersion,
} from "./package-versions.ts";
import { findVulnerableVersions } from "./version-floors.ts";

/** What `doctor --fix` can do about a finding without asking anyone. */
export type DoctorFix = "install" | "generate-client" | "add-packages";

/** One problem `doctor` reports. */
export interface Finding {
  readonly kind: "failure" | "note";
  readonly message: string;
  readonly fix?: DoctorFix;
  /** For `add-packages`: `pnpm add` arguments, `name@range`. */
  readonly packages?: {
    readonly dependencies: readonly string[];
    readonly devDependencies: readonly string[];
  };
}

/** `package.json`'s dependencies, both kinds, by name. */
export interface DeclaredPackages {
  readonly dependencies: Readonly<Record<string, string>>;
  readonly devDependencies: Readonly<Record<string, string>>;
}

/** Everything `doctor` reads, gathered by the command. */
export interface ProjectFacts {
  readonly manifest: Manifest;
  readonly moarchWebVersion: string;
  /** Undefined when package.json is missing or not JSON. */
  readonly packageJson: DeclaredPackages | undefined;
  /** The lockfile's specifier for each direct dependency; undefined when there is no lockfile. */
  readonly lockedSpecifiers: ReadonlyMap<string, string> | undefined;
  /** The lockfile's resolved version for each direct dependency. */
  readonly resolvedVersions: ReadonlyMap<string, string>;
  readonly hasNodeModules: boolean;
  readonly hasGeneratedClient: boolean;
  /** Whether `pnpm api:check` passed; undefined when it could not run (no node_modules). */
  readonly isClientCurrent: boolean | undefined;
  /** `pnpm --version`, or undefined when pnpm is missing. */
  readonly pnpmVersion: string | undefined;
  /** The pnpm version `packageManager` pins, or undefined. */
  readonly pinnedPnpm: string | undefined;
  readonly nodeVersion: string;
  /** `.nvmrc`'s content, or undefined when missing. */
  readonly nvmrc: string | undefined;
  /** The anchor files' content by path; undefined when the file is missing. */
  readonly anchorFiles: ReadonlyMap<string, string | undefined>;
  readonly installedPrettier: string | undefined;
  readonly installedTailwindPlugin: string | undefined;
  /** Every recorded generated file that is missing from disk. */
  readonly missingGeneratedFiles: readonly string[];
}

function majorOf(version: string): string {
  return version.replace(/^v/, "").split(".")[0] ?? "";
}

function hasPackage(packages: DeclaredPackages, name: string): boolean {
  return name in packages.dependencies || name in packages.devDependencies;
}

/** The packages that mark each framework, as the spec's framework check reads them. */
function frameworkDisagrees(framework: Framework, packages: DeclaredPackages): boolean {
  const hasStart = hasPackage(packages, "@tanstack/react-start");
  switch (framework) {
    case "vite":
      return (
        !hasPackage(packages, "vite") || !hasPackage(packages, "@tanstack/react-router") || hasStart
      );
    case "start":
      return !hasStart;
    case "next":
      return !hasPackage(packages, "next");
  }
}

function lockfileDisagrees(
  packages: DeclaredPackages,
  locked: ReadonlyMap<string, string>,
): boolean {
  const declared = new Map([
    ...Object.entries(packages.dependencies),
    ...Object.entries(packages.devDependencies),
  ]);
  if (declared.size !== locked.size) {
    return true;
  }
  return [...declared].some(([name, range]) => locked.get(name) !== range);
}

function missingPackages(facts: ProjectFacts, packages: DeclaredPackages): Finding | undefined {
  const needed = new Set(
    entriesFor(recordedOptions(facts.manifest)).flatMap((entry) => entry.packages),
  );
  const missing = [...needed].filter((name) => !hasPackage(packages, name)).sort();
  if (missing.length === 0) {
    return undefined;
  }
  const withRange = (name: string): string => `${name}@${packageVersion(name).range}`;
  return {
    kind: "failure",
    message: `package.json lacks packages the generated files need: ${missing.join(", ")}.`,
    fix: "add-packages",
    packages: {
      dependencies: missing
        .filter((name) => packageVersion(name).kind === "dependency")
        .map(withRange),
      devDependencies: missing
        .filter((name) => packageVersion(name).kind === "devDependency")
        .map(withRange),
    },
  };
}

function installFindings(facts: ProjectFacts, packages: DeclaredPackages): Finding[] {
  if (!facts.hasNodeModules) {
    return [
      {
        kind: "failure",
        message: "The project is not installed (no node_modules).",
        fix: "install",
      },
    ];
  }
  if (facts.lockedSpecifiers === undefined || lockfileDisagrees(packages, facts.lockedSpecifiers)) {
    return [
      {
        kind: "failure",
        message: "package.json and pnpm-lock.yaml disagree, so the install is out of date.",
        fix: "install",
      },
    ];
  }
  return [];
}

function clientFindings(facts: ProjectFacts): Finding[] {
  if (!facts.hasGeneratedClient) {
    return [
      {
        kind: "failure",
        message: "The API client (src/lib/api/generated) is missing.",
        fix: "generate-client",
      },
    ];
  }
  if (facts.isClientCurrent === false) {
    return [
      {
        kind: "failure",
        message: "The API client is not what openapi.json generates (`pnpm api:check` fails).",
        fix: "generate-client",
      },
    ];
  }
  return [];
}

function toolFindings(facts: ProjectFacts): Finding[] {
  const findings: Finding[] = [];
  const pinnedMajor = facts.pinnedPnpm === undefined ? undefined : majorOf(facts.pinnedPnpm);
  if (facts.pnpmVersion === undefined) {
    findings.push({
      kind: "failure",
      message:
        "pnpm is not installed. Install it with `corepack enable pnpm` (or see https://pnpm.io/installation).",
    });
  } else if (pinnedMajor !== undefined && majorOf(facts.pnpmVersion) !== pinnedMajor) {
    findings.push({
      kind: "failure",
      message: `pnpm ${facts.pnpmVersion} is installed, but the project pins pnpm ${facts.pinnedPnpm ?? ""}. Run \`corepack enable pnpm\` so the pinned one is used.`,
    });
  }
  const nvmrcMajor = facts.nvmrc === undefined ? undefined : majorOf(facts.nvmrc.trim());
  if (nvmrcMajor !== undefined && majorOf(facts.nodeVersion) !== nvmrcMajor) {
    findings.push({
      kind: "failure",
      message: `Node ${facts.nodeVersion} is running, but .nvmrc asks for Node ${nvmrcMajor}.`,
    });
  }
  return findings;
}

function anchorFindings(facts: ProjectFacts): Finding[] {
  return Object.values(FEATURE_ANCHORS).flatMap(({ path, anchor }) => {
    const source = facts.anchorFiles.get(path);
    if (source !== undefined && hasAnchor(source, anchor)) {
      return [];
    }
    return [
      {
        kind: "failure" as const,
        message: `${path} has lost the line \`create feature\` adds to. Restore it: ${anchorLine(anchor)}`,
      },
    ];
  });
}

function versionFindings(facts: ProjectFacts): Finding[] {
  const findings: Finding[] = findVulnerableVersions(facts.resolvedVersions).map((vulnerable) => ({
    kind: "failure",
    message:
      `${vulnerable.name} ${vulnerable.resolved} has a known vulnerability (${vulnerable.advisory}). ` +
      `Upgrade to ${vulnerable.safe} or later. A patch younger than a day is held back by ` +
      `minimumReleaseAge: add ${vulnerable.name} to minimumReleaseAgeExclude in pnpm-workspace.yaml.`,
  }));
  if (facts.installedPrettier !== undefined && facts.installedPrettier !== PRETTIER_VERSION) {
    findings.push({
      kind: "note",
      message: `Prettier ${facts.installedPrettier} is installed; moarch-web pins ${PRETTIER_VERSION}, so formatting may differ from the recorded files.`,
    });
  }
  if (
    facts.installedTailwindPlugin !== undefined &&
    facts.installedTailwindPlugin !== PRETTIER_TAILWIND_PLUGIN_VERSION
  ) {
    findings.push({
      kind: "note",
      message: `prettier-plugin-tailwindcss ${facts.installedTailwindPlugin} is installed; moarch-web pins ${PRETTIER_TAILWIND_PLUGIN_VERSION}.`,
    });
  }
  return findings;
}

/** Everything wrong with the project [facts] describe, failures first. */
export function inspectProject(facts: ProjectFacts): Finding[] {
  const findings: Finding[] = [];
  if (isWrittenByNewerVersion(facts.manifest, facts.moarchWebVersion)) {
    findings.push({
      kind: "note",
      message: `moarch-web ${facts.manifest.generatedWith} last wrote .moarch-web.yaml; this is ${facts.moarchWebVersion}.`,
    });
  }
  const packages = facts.packageJson;
  if (packages === undefined) {
    findings.push({ kind: "failure", message: "package.json is missing or is not valid JSON." });
  } else {
    if (frameworkDisagrees(facts.manifest.framework, packages)) {
      findings.push({
        kind: "failure",
        message: `.moarch-web.yaml records the ${facts.manifest.framework} framework, but package.json does not depend on it as that framework does.`,
      });
    }
    findings.push(...installFindings(facts, packages));
    const missing = missingPackages(facts, packages);
    if (missing !== undefined) {
      findings.push(missing);
    }
  }
  findings.push(
    ...clientFindings(facts),
    ...toolFindings(facts),
    ...anchorFindings(facts),
    ...versionFindings(facts),
  );
  for (const path of facts.missingGeneratedFiles) {
    findings.push({
      kind: "note",
      message: `${path} is missing; if you did not delete it on purpose, \`moarch-web update <name>\` restores it.`,
    });
  }
  return [
    ...findings.filter((finding) => finding.kind === "failure"),
    ...findings.filter((finding) => finding.kind === "note"),
  ];
}
