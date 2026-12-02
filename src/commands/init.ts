// `moarch-web init [name]`: creates a project.
//
// The order matters. Everything is rendered and checked against the disk
// before the first write, so a conflict or a bad name leaves the folder as it
// was. The manifest is written before anything that needs the network, so a
// failed install leaves a project that `doctor --fix` can finish.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

import { WriteFailedError, checkPlan, writePlan, type CheckedPlan } from "../file-plan.ts";
import { hashContent, writeManifest, type Manifest } from "../manifest.ts";
import { checkProjectName } from "../naming.ts";
import {
  defaultChecklist,
  hasOption,
  parseFramework,
  type ChecklistOptionId,
  type Framework,
  type ProjectOptions,
} from "../options.ts";
import type { Output } from "../output.ts";
import type { ProcessRunner } from "../processes.ts";
import { planProject, type ProjectPlan, type RenderedFile } from "../scaffold.ts";
import type { Terminal } from "../terminal.ts";
import { MOARCH_WEB_VERSION } from "../version.ts";
import {
  describeFailure,
  findRepository,
  runSteps,
  setupSteps,
  type RepositoryPlace,
} from "./project-steps.ts";

/** What the person asked `init` for, from the command line. */
export interface InitRequest {
  /** The project's name and folder; undefined uses the current folder. */
  readonly name: string | undefined;
  /** `--framework`, as typed; undefined when not given. */
  readonly framework: string | undefined;
  /** `--all`: take every default without asking. */
  readonly all: boolean;
  /** `--dry-run`: print the plan, write nothing. */
  readonly dryRun: boolean;
  /** False with `--no-install`: write the files and stop before pnpm. */
  readonly install: boolean;
}

/** What `init` reaches outside itself: the disk, processes and the person. */
export interface InitEnvironment {
  readonly cwd: string;
  readonly output: Output;
  readonly runner: ProcessRunner;
  readonly terminal: Terminal;
  /** Replaces the file write, so a test can make one fail. */
  readonly writeFile?: (path: string, content: string) => void;
}

const FRAMEWORK_FLAG = "--framework vite|start|next";

/** The folder the project goes in, and its name. */
interface Target {
  readonly root: string;
  readonly name: string;
  /** Whether `init` creates a new folder (a name was given) rather than using the current one. */
  readonly isNewFolder: boolean;
}

function targetFor(name: string | undefined, cwd: string): Target {
  return name === undefined
    ? { root: resolve(cwd), name: basename(resolve(cwd)), isNewFolder: false }
    : { root: resolve(cwd, name), name, isNewFolder: true };
}

/** The framework from the flag or the wizard, or undefined after saying why there is none. */
async function chooseFramework(
  request: InitRequest,
  environment: InitEnvironment,
): Promise<Framework | undefined> {
  if (request.framework !== undefined) {
    const framework = parseFramework(request.framework);
    if (framework === undefined) {
      environment.output.problem(
        `'${request.framework}' is not a framework moarch-web knows. Use ${FRAMEWORK_FLAG}.`,
      );
    }
    return framework;
  }
  // The framework is never assumed: it decides the whole project's shape.
  if (request.all || !environment.terminal.isInteractive) {
    environment.output.problem(
      `Choose the framework with ${FRAMEWORK_FLAG}: light (vite), medium (start) or heavy (next).`,
    );
    return undefined;
  }
  const framework = await environment.terminal.chooseFramework();
  if (framework === undefined) {
    environment.output.problem("Cancelled. Nothing was written.");
  }
  return framework;
}

/** The ticked options from the wizard, or every default without a terminal or with `--all`. */
async function chooseOptions(
  request: InitRequest,
  environment: InitEnvironment,
): Promise<ReadonlySet<ChecklistOptionId> | undefined> {
  if (request.all || !environment.terminal.isInteractive) {
    return defaultChecklist();
  }
  const options = await environment.terminal.chooseOptions(defaultChecklist());
  if (options === undefined) {
    environment.output.problem("Cancelled. Nothing was written.");
  }
  return options;
}

function printPackages(project: ProjectPlan, output: Output): void {
  for (const [label, packages] of [
    ["dependencies", project.dependencies],
    ["devDependencies", project.devDependencies],
  ] as const) {
    output.line(`${label}:`);
    for (const [name, range] of Object.entries(packages)) {
      output.line(`  ${name}@${range}`);
    }
  }
}

function printDryRun(
  checked: CheckedPlan,
  project: ProjectPlan,
  target: Target,
  output: Output,
): void {
  output.line(`Would write ${String(checked.toWrite.size)} files in ${target.root}:`);
  for (const path of checked.toWrite.keys()) {
    output.line(`  ${path}`);
  }
  for (const path of checked.identical) {
    output.line(`  ${path} (already identical)`);
  }
  for (const path of checked.skipped) {
    output.line(`  ${path} (skipped: yours is kept)`);
  }
  output.line("Would also write .env (from .env.example) and .moarch-web.yaml.");
  output.line("Would install:");
  printPackages(project, output);
  output.line("Dry run: nothing was written.");
}

/**
 * The catalog files written exactly as moarch-web rendered them, or found
 * identical: those it owns. The rest are a fresh repository's README and
 * .gitignore, kept or merged: the owner's.
 */
function ownedFiles(catalogFiles: readonly RenderedFile[], checked: CheckedPlan): RenderedFile[] {
  const identical = new Set(checked.identical);
  return catalogFiles.filter(
    (file) => identical.has(file.path) || checked.toWrite.get(file.path) === file.content,
  );
}

/**
 * The hash of moarch-web's own rendering for each catalog file it does not
 * own. Recorded like that, `update` reads the owner's README or .gitignore as
 * a file the owner edited: left alone, and only listed for review once its
 * template changes. With no hash at all, `update` would call it a new file
 * whose path is taken, a conflict on every run.
 */
function keptFileHashes(
  catalogFiles: readonly RenderedFile[],
  owned: readonly RenderedFile[],
): Record<string, string> {
  const ownedPaths = new Set(owned.map((file) => file.path));
  return Object.fromEntries(
    catalogFiles
      .filter((file) => !ownedPaths.has(file.path))
      .map((file) => [file.path, hashContent(file.content)]),
  );
}

function manifestFor(options: ProjectOptions, hashes: Readonly<Record<string, string>>): Manifest {
  return {
    name: options.name,
    framework: options.framework,
    options: [...options.checklist],
    features: [],
    generatedWith: MOARCH_WEB_VERSION,
    hashes,
  };
}

function hashesOnDisk(root: string, paths: readonly string[]): Record<string, string> {
  const hashes: Record<string, string> = {};
  for (const path of paths) {
    const absolutePath = join(root, path);
    if (existsSync(absolutePath)) {
      hashes[path] = hashContent(readFileSync(absolutePath, "utf8"));
    }
  }
  return hashes;
}

/** `.env` from `.env.example`, unless the owner already has one. */
function writeLocalEnvironment(root: string): void {
  const localEnvironment = join(root, ".env");
  if (!existsSync(localEnvironment)) {
    writeFileSync(localEnvironment, readFileSync(join(root, ".env.example"), "utf8"));
  }
}

async function prepareRepository(
  runner: ProcessRunner,
  root: string,
  output: Output,
): Promise<RepositoryPlace> {
  const place = await findRepository(runner, root);
  if (place.kind === "git-missing") {
    output.problem(
      "Warning: git is not installed, so no repository was created. Run `git init` later.",
    );
  } else if (place.kind === "no-repository") {
    const result = await runner.run("git", ["init"], { cwd: root });
    if (result.exitCode !== 0) {
      output.problem(`Warning: \`git init\` failed: ${result.output.trim()}`);
    }
  }
  return place;
}

function printNextSteps(
  target: Target,
  options: ProjectOptions,
  place: RepositoryPlace,
  output: Output,
): void {
  output.line("");
  output.line("Next steps:");
  if (target.isNewFolder) {
    output.line(`  cd ${target.name}`);
  }
  output.line("  pnpm dev");
  if (hasOption(options, "e2e")) {
    output.line("  pnpm exec playwright install chromium   (once, before the first `pnpm e2e`)");
  }
  output.line(
    "  pnpm api:pull                           (once the API runs: its description, then `pnpm api:generate`)",
  );
  output.line("  moarch-web create feature <name>");
  if (place.kind === "inside-repository") {
    output.line("");
    output.line(
      `This project is inside the repository at ${place.root}, so git hooks were not installed ` +
        "(they would replace that repository's). GitHub only runs workflows from the repository's root .github/: " +
        "move .github/workflows there to use them.",
    );
  }
}

/** Runs `init`; returns the exit code. */
export async function runInit(request: InitRequest, environment: InitEnvironment): Promise<number> {
  const { output } = environment;
  const target = targetFor(request.name, environment.cwd);
  const nameProblem = checkProjectName(target.name);
  if (nameProblem !== undefined) {
    output.problem(nameProblem);
    return 1;
  }
  const framework = await chooseFramework(request, environment);
  if (framework === undefined) {
    return 1;
  }
  const checklist = await chooseOptions(request, environment);
  if (checklist === undefined) {
    return 1;
  }
  const options: ProjectOptions = { name: target.name, framework, checklist };

  const project = planProject(options);
  const checked = checkPlan(project.plan, target.root, { welcomeRepository: true });
  if (checked.conflicts.length > 0) {
    output.problem(`These files already exist in ${target.root} with other content:`);
    for (const path of checked.conflicts) {
      output.problem(`  ${path}`);
    }
    output.problem("Nothing was written. Move them, or run init in an empty folder.");
    return 1;
  }
  if (request.dryRun) {
    printDryRun(checked, project, target, output);
    return 0;
  }

  try {
    writePlan(
      checked,
      target.root,
      environment.writeFile === undefined ? {} : { writeFile: environment.writeFile },
    );
  } catch (error) {
    if (error instanceof WriteFailedError) {
      output.problem(error.message);
      return 1;
    }
    throw error;
  }
  for (const path of checked.skipped) {
    output.line(`Kept your ${path}; moarch-web's was not written.`);
  }
  writeLocalEnvironment(target.root);
  const owned = ownedFiles(project.catalogFiles, checked);
  const keptHashes = keptFileHashes(project.catalogFiles, owned);
  const renderedHashes = Object.fromEntries(
    owned.map((file) => [file.path, hashContent(file.content)]),
  );
  writeManifest(target.root, manifestFor(options, { ...renderedHashes, ...keptHashes }));
  output.line(
    `Wrote ${String(checked.toWrite.size)} files, .env and .moarch-web.yaml in ${target.root}.`,
  );

  const place = await prepareRepository(environment.runner, target.root, output);
  if (request.install) {
    // Only in the project's own repository (just created, or one it is the
    // root of): inside another, the hooks would replace that repository's.
    const isOwnRepository = place.kind === "repository-root" || place.kind === "no-repository";
    output.line("Setting up:");
    const failure = await runSteps(
      setupSteps(framework, hasOption(options, "git-hooks") && isOwnRepository),
      environment.runner,
      target.root,
      output,
    );
    if (failure !== undefined) {
      for (const line of describeFailure(failure)) {
        output.problem(line);
      }
      return 1;
    }
    // Formatting may have changed a file; record what is on disk now, so
    // `update` never mistakes formatting for an owner's edit.
    const formattedHashes = hashesOnDisk(
      target.root,
      owned.map((file) => file.path),
    );
    writeManifest(target.root, manifestFor(options, { ...formattedHashes, ...keptHashes }));
  }
  printNextSteps(target, options, place, output);
  return 0;
}
