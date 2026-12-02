// `moarch-web doctor [--fix]`: checks a project, and repairs what needs no
// decision: the install (with the API client, the route tree and
// formatting), a stale API client, and missing packages. Then it checks again.
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { parse } from "yaml";

import {
  inspectProject,
  type DeclaredPackages,
  type Finding,
  type ProjectFacts,
} from "../doctor.ts";
import { readIfExists } from "../disk.ts";
import { FEATURE_ANCHORS } from "../feature.ts";
import { isRecord } from "../json-values.ts";
import {
  ManifestError,
  hashContent,
  readManifest,
  writeManifest,
  type Manifest,
} from "../manifest.ts";
import { printable, type Output } from "../output.ts";
import type { ProcessRunner } from "../processes.ts";
import { MOARCH_WEB_VERSION } from "../version.ts";
import { describeFailure, runSteps, setupSteps, type SetupStep } from "./project-steps.ts";

/** What the person asked for, from the command line. */
export interface DoctorRequest {
  readonly fix: boolean;
}

/** What `doctor` reaches outside itself. */
export interface DoctorEnvironment {
  readonly cwd: string;
  readonly output: Output;
  readonly runner: ProcessRunner;
  /** The running Node's version, `v24.1.0`. */
  readonly nodeVersion?: string;
}

function stringRecord(value: unknown): Record<string, string> {
  if (!isRecord(value)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
}

function readPackageJson(
  root: string,
): { packages: DeclaredPackages; pinnedPnpm: string | undefined } | undefined {
  const text = readIfExists(join(root, "package.json"));
  if (text === undefined) {
    return undefined;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isRecord(parsed)) {
    return undefined;
  }
  const packageManager = parsed["packageManager"];
  return {
    packages: {
      dependencies: stringRecord(parsed["dependencies"]),
      devDependencies: stringRecord(parsed["devDependencies"]),
    },
    pinnedPnpm:
      typeof packageManager === "string" && packageManager.startsWith("pnpm@")
        ? packageManager.slice("pnpm@".length)
        : undefined,
  };
}

/** The lockfile's direct dependencies: what each was asked for, and what was resolved. */
function readLockfile(
  root: string,
): { specifiers: Map<string, string>; versions: Map<string, string> } | undefined {
  const text = readIfExists(join(root, "pnpm-lock.yaml"));
  if (text === undefined) {
    return undefined;
  }
  let parsed: unknown;
  try {
    parsed = parse(text);
  } catch {
    return undefined;
  }
  const importers = isRecord(parsed) ? parsed["importers"] : undefined;
  const project = isRecord(importers) ? importers["."] : undefined;
  const specifiers = new Map<string, string>();
  const versions = new Map<string, string>();
  for (const section of ["dependencies", "devDependencies"]) {
    const entries = isRecord(project) ? project[section] : undefined;
    for (const [name, locked] of Object.entries(isRecord(entries) ? entries : {})) {
      if (
        isRecord(locked) &&
        typeof locked["specifier"] === "string" &&
        typeof locked["version"] === "string"
      ) {
        specifiers.set(name, locked["specifier"]);
        // `5.108.4(@types/react@19.3.3)`: the peers pnpm resolved it with follow the version.
        versions.set(name, locked["version"].split("(")[0] ?? locked["version"]);
      }
    }
  }
  return { specifiers, versions };
}

function installedVersion(root: string, name: string): string | undefined {
  const text = readIfExists(join(root, "node_modules", name, "package.json"));
  if (text === undefined) {
    return undefined;
  }
  const parsed: unknown = JSON.parse(text);
  return isRecord(parsed) && typeof parsed["version"] === "string" ? parsed["version"] : undefined;
}

async function gatherFacts(
  root: string,
  manifest: Manifest,
  environment: DoctorEnvironment,
): Promise<ProjectFacts> {
  const packageJson = readPackageJson(root);
  const lockfile = readLockfile(root);
  const hasNodeModules = existsSync(join(root, "node_modules"));
  const hasGeneratedClient = existsSync(join(root, "src/lib/api/generated/sdk.gen.ts"));
  const pnpm = await environment.runner.run("pnpm", ["--version"], { cwd: root });
  const canCheckClient = hasNodeModules && hasGeneratedClient && !pnpm.missing;
  const clientCheck = canCheckClient
    ? await environment.runner.run("pnpm", ["api:check"], { cwd: root })
    : undefined;
  return {
    manifest,
    moarchWebVersion: MOARCH_WEB_VERSION,
    packageJson: packageJson?.packages,
    lockedSpecifiers: lockfile?.specifiers,
    resolvedVersions: lockfile?.versions ?? new Map(),
    hasNodeModules,
    hasGeneratedClient,
    isClientCurrent: clientCheck === undefined ? undefined : clientCheck.exitCode === 0,
    pnpmVersion: pnpm.missing || pnpm.exitCode !== 0 ? undefined : pnpm.output.trim(),
    pinnedPnpm: packageJson?.pinnedPnpm,
    nodeVersion: environment.nodeVersion ?? process.version,
    nvmrc: readIfExists(join(root, ".nvmrc")),
    anchorFiles: new Map(
      Object.values(FEATURE_ANCHORS).map(({ path }) => [path, readIfExists(join(root, path))]),
    ),
    installedPrettier: installedVersion(root, "prettier"),
    installedTailwindPlugin: installedVersion(root, "prettier-plugin-tailwindcss"),
    missingGeneratedFiles: Object.keys(manifest.hashes).filter(
      (path) => !existsSync(join(root, path)),
    ),
  };
}

function report(findings: readonly Finding[], output: Output): void {
  if (findings.length === 0) {
    output.line("No problems found.");
    return;
  }
  for (const finding of findings) {
    // A message can quote a cloned project's package.json or lockfile, so its
    // control characters are shown, never sent as escape codes.
    const line = `${finding.kind === "failure" ? "✗" : "•"} ${printable(finding.message)}${
      finding.fix === undefined ? "" : " (`doctor --fix` repairs this)"
    }`;
    if (finding.kind === "failure") {
      output.problem(line);
    } else {
      output.line(line);
    }
  }
}

/** The commands that repair [findings], in the order they must run. */
function repairSteps(findings: readonly Finding[], manifest: Manifest): SetupStep[] {
  const steps: SetupStep[] = [];
  for (const finding of findings.filter((candidate) => candidate.fix === "add-packages")) {
    if ((finding.packages?.dependencies.length ?? 0) > 0) {
      steps.push({ command: "pnpm", args: ["add", ...(finding.packages?.dependencies ?? [])] });
    }
    if ((finding.packages?.devDependencies.length ?? 0) > 0) {
      steps.push({
        command: "pnpm",
        args: ["add", "--save-dev", ...(finding.packages?.devDependencies ?? [])],
      });
    }
  }
  if (findings.some((finding) => finding.fix === "install")) {
    // The rest of the setup `init` would have run after the install.
    steps.push(...setupSteps(manifest.framework, false));
  } else if (findings.some((finding) => finding.fix === "generate-client")) {
    steps.push({ command: "pnpm", args: ["api:generate"] });
  }
  return steps;
}

/** The recorded files still exactly as moarch-web wrote them. */
function untouchedFiles(root: string, manifest: Manifest): string[] {
  return Object.entries(manifest.hashes)
    .filter(([path, hash]) => {
      const content = readIfExists(join(root, path));
      return content !== undefined && hashContent(content) === hash;
    })
    .map(([path]) => path);
}

/** Runs `doctor`; returns the exit code. */
export async function runDoctor(
  request: DoctorRequest,
  environment: DoctorEnvironment,
): Promise<number> {
  const { output } = environment;
  const root = resolve(environment.cwd);
  let manifest: Manifest;
  try {
    manifest = readManifest(root);
  } catch (error) {
    if (error instanceof ManifestError) {
      output.problem(`✗ ${error.message}`);
      return 1;
    }
    throw error;
  }
  let findings = inspectProject(await gatherFacts(root, manifest, environment));
  report(findings, output);

  const steps = request.fix ? repairSteps(findings, manifest) : [];
  if (steps.length > 0) {
    const untouched = untouchedFiles(root, manifest);
    output.line("Repairing:");
    const failure = await runSteps(steps, environment.runner, root, output);
    if (failure !== undefined) {
      for (const line of describeFailure(failure)) {
        output.problem(line);
      }
      return 1;
    }
    // Formatting may have changed a file moarch-web wrote; record it as formatted.
    const hashes = { ...manifest.hashes };
    for (const path of untouched) {
      hashes[path] = hashContent(readFileSync(join(root, path), "utf8"));
    }
    manifest = { ...manifest, hashes };
    writeManifest(root, manifest);
    output.line("Checking again:");
    findings = inspectProject(await gatherFacts(root, manifest, environment));
    report(findings, output);
  }
  return findings.some((finding) => finding.kind === "failure") ? 1 : 0;
}
