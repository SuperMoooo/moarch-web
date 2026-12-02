// The steps that bring a generated project to life after its files are
// written: shared by `init` and `doctor --fix`, which repairs a project whose
// setup stopped partway.
import { realpathSync } from "node:fs";
import { resolve } from "node:path";

import type { Output } from "../output.ts";
import type { Framework } from "../options.ts";
import type { ProcessResult, ProcessRunner } from "../processes.ts";

/** One command the setup runs, with the words used to name it when it fails. */
export interface SetupStep {
  readonly command: string;
  readonly args: readonly string[];
}

/** How a step ended when it did not succeed. */
export interface StepFailure {
  readonly step: SetupStep;
  readonly result: ProcessResult;
}

function pnpm(...args: string[]): SetupStep {
  return { command: "pnpm", args };
}

/** The command line a person would type for [step]. */
export function stepLine(step: SetupStep): string {
  return [step.command, ...step.args].join(" ");
}

/**
 * The setup after the files exist, in order: install, generate the API client,
 * generate the route tree (TanStack only), install the git hooks (only when
 * asked), then format everything so the recorded hashes are of formatted files.
 */
export function setupSteps(framework: Framework, installGitHooks: boolean): SetupStep[] {
  return [
    pnpm("install"),
    pnpm("api:generate"),
    ...(framework === "next" ? [] : [pnpm("routes")]),
    ...(installGitHooks ? [pnpm("exec", "lefthook", "install")] : []),
    pnpm("exec", "prettier", "--write", "."),
  ];
}

/** Runs [steps] in order in [root], stopping at the first that fails. */
export async function runSteps(
  steps: readonly SetupStep[],
  runner: ProcessRunner,
  root: string,
  output: Output,
): Promise<StepFailure | undefined> {
  for (const step of steps) {
    output.line(`  ${stepLine(step)}`);
    const result = await runner.run(step.command, step.args, { cwd: root });
    if (result.missing || result.exitCode !== 0) {
      return { step, result };
    }
  }
  return undefined;
}

// The last lines of a failing command's output are where its reason is.
const OUTPUT_LINES_SHOWN = 20;

/** What to tell the person when [failure] stopped the setup. */
export function describeFailure(failure: StepFailure): string[] {
  const line = stepLine(failure.step);
  if (failure.result.missing) {
    return [
      `\`${line}\` could not run: ${failure.step.command} is not installed.`,
      ...(failure.step.command === "pnpm"
        ? [
            "Install pnpm with `corepack enable pnpm` (Node's corepack), or see https://pnpm.io/installation.",
          ]
        : []),
      "Then finish the setup with `moarch-web doctor --fix`.",
    ];
  }
  const outputTail = failure.result.output.trimEnd().split(/\r?\n/).slice(-OUTPUT_LINES_SHOWN);
  return [
    `\`${line}\` failed (exit code ${String(failure.result.exitCode)}):`,
    ...outputTail.map((outputLine) => `  ${outputLine}`),
    "The files are in place. Fix the cause, then finish the setup with `moarch-web doctor --fix`.",
  ];
}

/** Where a folder sits relative to git. */
export type RepositoryPlace =
  | { readonly kind: "no-repository" }
  | { readonly kind: "repository-root" }
  | { readonly kind: "inside-repository"; readonly root: string }
  | { readonly kind: "git-missing" };

/** [path] as one spelling, so two names for the same folder compare equal. */
function canonicalPath(path: string): string {
  let real: string;
  try {
    real = realpathSync.native(resolve(path));
  } catch {
    real = resolve(path);
  }
  const forward = real.replaceAll("\\", "/").replace(/\/+$/, "");
  // Windows paths ignore case; git may print a drive letter in either.
  return process.platform === "win32" ? forward.toLowerCase() : forward;
}

/** Whether [folder] is in a git repository, and whether it is that repository's root. */
export async function findRepository(
  runner: ProcessRunner,
  folder: string,
): Promise<RepositoryPlace> {
  const result = await runner.run("git", ["rev-parse", "--show-toplevel"], { cwd: folder });
  if (result.missing) {
    return { kind: "git-missing" };
  }
  if (result.exitCode !== 0) {
    return { kind: "no-repository" };
  }
  const repositoryRoot = result.output.trim();
  return canonicalPath(repositoryRoot) === canonicalPath(folder)
    ? { kind: "repository-root" }
    : { kind: "inside-repository", root: repositoryRoot };
}
