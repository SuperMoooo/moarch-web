// `moarch-web create feature <name>`: adds a business area to a project.
//
// Every refusal comes before the first write: the manifest, the name, an
// existing feature, the API description and every anchor are checked, and
// the whole plan is rendered, so a refused run leaves the project untouched.
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

import { NotAFileError, readIfExists } from "../disk.ts";
import { planFeature, type FeaturePlan } from "../feature.ts";
import {
  AnchorFileMissingError,
  AnchorNotFoundError,
  WriteFailedError,
  anchorLine,
  checkPlan,
  writePlan,
} from "../file-plan.ts";
import {
  MANIFEST_FILE,
  ManifestError,
  readManifest,
  serializeManifest,
  type Manifest,
} from "../manifest.ts";
import { checkFeatureName, featureNameForms } from "../naming.ts";
import { OpenApiError, readOpenApi, type OpenApiDocument } from "../openapi.ts";
import { printable, type Output } from "../output.ts";
import type { ProcessRunner } from "../processes.ts";
import { describeFailure, runSteps, type SetupStep } from "./project-steps.ts";

/** What the person asked for, from the command line. */
export interface CreateFeatureRequest {
  readonly name: string;
  /** `-p <project>`: the project's folder, when it is not the current one. */
  readonly project: string | undefined;
  readonly dryRun: boolean;
}

/** What the command reaches outside itself. */
export interface CreateFeatureEnvironment {
  readonly cwd: string;
  readonly output: Output;
  readonly runner: ProcessRunner;
}

/**
 * The existing feature whose names in code [name]'s would repeat, if any:
 * `orders2` and `orders-2` are different folders but both `orders2Handlers`,
 * so the second would be imported twice and the project would not compile.
 */
function featureWithSameCodeNames(
  existingFeatures: readonly string[],
  name: string,
): string | undefined {
  const { camel } = featureNameForms(name);
  return existingFeatures.find((existing) => featureNameForms(existing).camel === camel);
}

/** The manifest, the API description and the plan, or undefined after saying what stops it. */
function prepare(
  request: CreateFeatureRequest,
  root: string,
  output: Output,
): { manifest: Manifest; plan: FeaturePlan } | undefined {
  let manifest: Manifest;
  let document: OpenApiDocument;
  try {
    manifest = readManifest(root);
  } catch (error) {
    if (error instanceof ManifestError) {
      output.problem(error.message);
      return undefined;
    }
    throw error;
  }
  const nameProblem = checkFeatureName(request.name);
  if (nameProblem !== undefined) {
    output.problem(nameProblem);
    return undefined;
  }
  if (
    manifest.features.includes(request.name) ||
    existsSync(join(root, "src/features", request.name))
  ) {
    output.problem(`The feature ${request.name} already exists (src/features/${request.name}).`);
    return undefined;
  }
  const twin = featureWithSameCodeNames(manifest.features, request.name);
  if (twin !== undefined) {
    output.problem(
      `The feature ${request.name} would have the same names in code as the feature ${twin} ` +
        `(${featureNameForms(twin).camel}). Choose a name that differs in more than its hyphens.`,
    );
    return undefined;
  }
  try {
    document = readOpenApi(root);
  } catch (error) {
    if (error instanceof OpenApiError) {
      output.problem(error.message);
      return undefined;
    }
    throw error;
  }
  try {
    const plan = planFeature({
      manifest,
      name: request.name,
      document,
      readProjectFile: (relativePath) => readIfExists(join(root, relativePath)),
    });
    return { manifest, plan };
  } catch (error) {
    if (error instanceof AnchorNotFoundError || error instanceof AnchorFileMissingError) {
      output.problem(error.message);
      output.problem(`The line to restore in ${error.relativePath}: ${anchorLine(error.anchor)}`);
      return undefined;
    }
    if (error instanceof NotAFileError) {
      output.problem(error.message);
      return undefined;
    }
    throw error;
  }
}

function reportOperations(name: string, plan: FeaturePlan, output: Output): void {
  for (const skipped of plan.skipped) {
    output.problem(
      `Warning: Skipped ${skipped.method.toUpperCase()} ${printable(skipped.path)}: ${printable(skipped.reason)}.`,
    );
  }
  if (plan.operations.length === 0) {
    output.line(`No operations are tagged ${name} in openapi.json, so the page has no data yet.`);
  } else if (plan.listable === undefined) {
    output.line(
      `${String(plan.operations.length)} operations are tagged ${name}; none lists items without parameters, ` +
        "so the page shows no table yet. Their hooks are in api/.",
    );
  } else {
    output.line(
      `${String(plan.operations.length)} operations are tagged ${name}; the page lists the first read.`,
    );
  }
}

/** Runs `create feature`; returns the exit code. */
export async function runCreateFeature(
  request: CreateFeatureRequest,
  environment: CreateFeatureEnvironment,
): Promise<number> {
  const { output } = environment;
  const root = resolve(environment.cwd, request.project ?? ".");
  const prepared = prepare(request, root, output);
  if (prepared === undefined) {
    return 1;
  }
  const { manifest, plan } = prepared;
  // The manifest is written last, as part of the plan, so a manifest that
  // cannot be written undoes the feature's files instead of leaving them
  // behind unrecorded, where a second run would call the feature existing.
  plan.plan.edit(
    MANIFEST_FILE,
    serializeManifest({ ...manifest, features: [...manifest.features, request.name] }),
  );
  const checked = checkPlan(plan.plan, root);
  if (checked.conflicts.length > 0) {
    output.problem("These files already exist with other content:");
    for (const path of checked.conflicts) {
      output.problem(`  ${path}`);
    }
    output.problem("Nothing was written.");
    return 1;
  }
  if (request.dryRun) {
    output.line(`Would write:`);
    for (const path of plan.newFiles) {
      output.line(`  ${path}`);
    }
    output.line(`Would add lines to:`);
    for (const path of plan.editedFiles) {
      output.line(`  ${path}`);
    }
    reportOperations(request.name, plan, output);
    output.line("Dry run: nothing was written.");
    return 0;
  }

  try {
    writePlan(checked, root);
  } catch (error) {
    if (error instanceof WriteFailedError) {
      output.problem(error.message);
      return 1;
    }
    throw error;
  }
  output.line(`Wrote the ${request.name} feature:`);
  for (const path of plan.newFiles) {
    output.line(`  ${path}`);
  }
  reportOperations(request.name, plan, output);

  if (!existsSync(join(root, "node_modules"))) {
    output.line("Run `pnpm install`, then `pnpm api:generate` and `pnpm check`, to finish.");
    return 0;
  }
  const steps: SetupStep[] = [
    { command: "pnpm", args: ["api:generate"] },
    ...(manifest.framework === "next" ? [] : [{ command: "pnpm", args: ["routes"] }]),
    {
      command: "pnpm",
      args: ["exec", "prettier", "--write", ...plan.newFiles, ...plan.editedFiles],
    },
  ];
  const failure = await runSteps(steps, environment.runner, root, output);
  if (failure !== undefined) {
    for (const line of describeFailure(failure)) {
      output.problem(line);
    }
    return 1;
  }
  return 0;
}
