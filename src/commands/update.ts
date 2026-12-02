// `moarch-web update [name|group…]`: brings a project's generated files up to
// this moarch-web's templates without overwriting the owner's work.
//
// It renders the catalog for the project's recorded answers, formats it with
// the project's own Prettier, classifies each file (src/refresh.ts), then
// writes only what is safe: untouched files whose template changed, plus what
// the person names. Files `create feature` adds lines to are never rendered
// here, so their features' lines can never be lost.
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

import { entriesFor } from "../catalog.ts";
import { readIfExists } from "../disk.ts";
import { FilePlan, WriteFailedError, checkPlan, writePlan } from "../file-plan.ts";
import {
  MANIFEST_FILE,
  ManifestError,
  hashContent,
  isWrittenByNewerVersion,
  readManifest,
  recordedOptions,
  serializeManifest,
  type Manifest,
} from "../manifest.ts";
import type { ProjectOptions } from "../options.ts";
import type { Output } from "../output.ts";
import {
  ProjectPrettierMissingError,
  loadProjectPrettier,
  type Formatter,
} from "../project-prettier.ts";
import {
  classifyFiles,
  type ClassifiedFile,
  type GeneratedFile,
  type RefreshKind,
} from "../refresh.ts";
import { renderCatalog, type RenderedFile } from "../scaffold.ts";
import { textDiff } from "../text-diff.ts";
import { MOARCH_WEB_VERSION } from "../version.ts";

/** What the person asked for, from the command line. */
export interface UpdateRequest {
  /** Names or groups to act on; empty means every file. */
  readonly names: readonly string[];
  readonly list: boolean;
  readonly diff: boolean;
  readonly dryRun: boolean;
  readonly force: boolean;
}

/** What `update` reaches outside itself; tests replace the templates and the formatter. */
export interface UpdateEnvironment {
  readonly cwd: string;
  readonly output: Output;
  /** The catalog as this moarch-web renders it. */
  readonly renderCatalog?: (options: ProjectOptions) => RenderedFile[];
  readonly formatter?: Formatter;
  /** Replaces the file write, so a test can make one fail. */
  readonly writeFile?: (path: string, content: string) => void;
}

/** How each kind is headed in the report, in the order it is printed. */
const REPORT_HEADINGS: readonly [RefreshKind, string][] = [
  [
    "needs-review",
    "Needs review (you edited it and its template changed; `--force <name>` overwrites it)",
  ],
  ["new", "New in this version (`update <name>` adds it)"],
  ["new-conflict", "Conflict (new in this version, but the path holds your own file)"],
  ["deleted", "Deleted by you (`update <name>` restores it)"],
  ["no-longer-generated", "No longer generated (delete it if you no longer need it)"],
];

/** The manifest, or undefined after saying why `update` cannot use it. */
function usableManifest(root: string, output: Output): Manifest | undefined {
  let manifest: Manifest;
  try {
    manifest = readManifest(root);
  } catch (error) {
    if (error instanceof ManifestError) {
      output.problem(error.message);
      return undefined;
    }
    throw error;
  }
  if (isWrittenByNewerVersion(manifest, MOARCH_WEB_VERSION)) {
    output.problem(
      `moarch-web ${manifest.generatedWith} last updated this project, and this is ${MOARCH_WEB_VERSION}. ` +
        "Upgrade moarch-web (`npm install -g moarch-web@latest`) before updating.",
    );
    return undefined;
  }
  return manifest;
}

/** Whether [file] is one of [names], by its name or its group. */
function isNamed(file: ClassifiedFile, names: readonly string[]): boolean {
  return names.some((name) => name === file.slug || name === file.group);
}

/** Whether `update` writes [file], given what was asked. */
function shouldWrite(file: ClassifiedFile, request: UpdateRequest): boolean {
  const isInScope = request.names.length === 0 || isNamed(file, request.names);
  const isNamedHere = isNamed(file, request.names);
  switch (file.kind) {
    case "refresh":
      return isInScope;
    case "needs-review":
      return request.force && isInScope;
    case "new":
    case "deleted":
      // Never on a bare `update`: the owner may have deleted it on purpose.
      return isNamedHere;
    default:
      return false;
  }
}

function printList(files: readonly RenderedFile[], output: Output): void {
  output.line("Names:");
  for (const file of files) {
    output.line(`  ${file.slug.padEnd(28)} ${file.group.padEnd(12)} ${file.path}`);
  }
  output.line("Groups:");
  for (const group of [...new Set(files.map((file) => file.group))].sort()) {
    output.line(`  ${group}`);
  }
}

function packageJsonNames(root: string): ReadonlySet<string> {
  const text = readIfExists(join(root, "package.json"));
  if (text === undefined) {
    return new Set();
  }
  const parsed: unknown = JSON.parse(text);
  const names = new Set<string>();
  if (typeof parsed === "object" && parsed !== null) {
    for (const field of ["dependencies", "devDependencies"]) {
      const section: unknown = (parsed as Record<string, unknown>)[field];
      if (typeof section === "object" && section !== null) {
        for (const name of Object.keys(section)) {
          names.add(name);
        }
      }
    }
  }
  return names;
}

/** Says which written files need packages `package.json` lacks. */
function reportMissingPackages(
  root: string,
  options: ProjectOptions,
  written: readonly ClassifiedFile[],
  output: Output,
): void {
  const installed = packageJsonNames(root);
  const writtenPaths = new Set(written.map((file) => file.path));
  const missing = new Set(
    entriesFor(options)
      .filter((entry) => writtenPaths.has(entry.path))
      .flatMap((entry) => entry.packages)
      .filter((name) => !installed.has(name)),
  );
  if (missing.size > 0) {
    output.problem(
      `The updated files need packages package.json lacks: ${[...missing].sort().join(", ")}. ` +
        "Run `moarch-web doctor --fix` to add them.",
    );
  }
}

/**
 * [files] as the project's Prettier would leave them. A rendering that still
 * hashes to what was recorded is skipped: its template has not changed, and
 * what was recorded had already been formatted. So only changed templates
 * cost a format, which with the Tailwind plugin is the slow part of update.
 */
async function formatted(
  files: readonly RenderedFile[],
  recordedHashes: Readonly<Record<string, string>>,
  formatter: Formatter,
): Promise<GeneratedFile[]> {
  return Promise.all(
    files.map(async (file) => ({
      slug: file.slug,
      path: file.path,
      group: file.group,
      rendered:
        hashContent(file.content) === recordedHashes[file.path]
          ? file.content
          : await formatter.format(file.path, file.content),
    })),
  );
}

/**
 * Prints, for each file in scope, what a refresh would change: on a bare
 * `--diff` the files `update` would refresh or asks to review, otherwise the
 * files named.
 */
function printDiffs(
  classified: readonly ClassifiedFile[],
  contentByPath: ReadonlyMap<string, string>,
  names: readonly string[],
  root: string,
  output: Output,
): void {
  for (const file of classified) {
    const isShown =
      names.length === 0
        ? file.kind === "refresh" || file.kind === "needs-review"
        : isNamed(file, names);
    const next = contentByPath.get(file.path);
    if (isShown && next !== undefined) {
      output.line(`--- ${file.path}`);
      for (const line of textDiff(readIfExists(join(root, file.path)) ?? "", next)) {
        output.line(line);
      }
    }
  }
}

/** A file as the report lists it: its name, when it has one, then its path. */
function describeFile(file: ClassifiedFile): string {
  return file.slug === undefined ? file.path : `${file.slug}  ${file.path}`;
}

/** Prints what is (or would be) written, then every file left for the owner, by kind. */
function printReport(
  toWrite: readonly ClassifiedFile[],
  unwritten: readonly ClassifiedFile[],
  classified: readonly ClassifiedFile[],
  isDryRun: boolean,
  output: Output,
): void {
  for (const file of toWrite) {
    output.line(`${isDryRun ? "Would write" : "Wrote"} ${file.path} (${file.kind})`);
  }
  for (const [kind, heading] of REPORT_HEADINGS) {
    const files = unwritten.filter((file) => file.kind === kind);
    if (files.length > 0) {
      output.line(`${heading}:`);
      for (const file of files) {
        output.line(`  ${describeFile(file)}`);
      }
    }
  }
  const isAllCurrent = classified.every(
    (file) => file.kind === "up-to-date" || file.kind === "edited",
  );
  if (isAllCurrent) {
    output.line("Everything generated is up to date.");
  }
}

/**
 * Writes [toWrite] through a `FilePlan`, so a missing folder is created and a
 * write that fails partway undoes the run's writes (`WriteFailedError`).
 */
function writeRefreshed(
  toWrite: readonly ClassifiedFile[],
  contentByPath: ReadonlyMap<string, string>,
  manifest: Manifest,
  root: string,
  writeFile: ((path: string, content: string) => void) | undefined,
): void {
  const plan = new FilePlan();
  for (const file of toWrite) {
    // An edit, never a conflict: classifying the file already decided it may be written.
    plan.edit(file.path, contentByPath.get(file.path) ?? "");
  }
  // Last, in the same plan: a manifest that cannot be written undoes the
  // refreshed files, so the hashes never disagree with what is on disk.
  plan.edit(MANIFEST_FILE, serializeManifest(manifest));
  writePlan(checkPlan(plan, root), root, writeFile === undefined ? {} : { writeFile });
}

/** The manifest's hashes after [written]: theirs, new files that already match, minus retired files the owner deleted. */
function updatedHashes(
  recorded: Readonly<Record<string, string>>,
  written: readonly ClassifiedFile[],
  classified: readonly ClassifiedFile[],
  contentByPath: ReadonlyMap<string, string>,
  root: string,
): Record<string, string> {
  const hashes: Record<string, string> = { ...recorded };
  for (const file of written) {
    hashes[file.path] = hashContent(contentByPath.get(file.path) ?? "");
  }
  for (const file of classified) {
    // A new file that already matches is moarch-web's now; a retired one the owner deleted is gone.
    if (file.kind === "up-to-date" && hashes[file.path] === undefined) {
      hashes[file.path] = hashContent(contentByPath.get(file.path) ?? "");
    }
    if (file.kind === "no-longer-generated" && !existsSync(join(root, file.path))) {
      Reflect.deleteProperty(hashes, file.path);
    }
  }
  return hashes;
}

/** Runs `update`; returns the exit code. */
export async function runUpdate(
  request: UpdateRequest,
  environment: UpdateEnvironment,
): Promise<number> {
  const { output } = environment;
  const root = resolve(environment.cwd);
  const manifest = usableManifest(root, output);
  if (manifest === undefined) {
    return 1;
  }
  const options = recordedOptions(manifest);
  // Files `create feature` grows are the owner's from the first feature on.
  const rendered = (environment.renderCatalog ?? renderCatalog)(options).filter(
    (file) => !file.growsWithFeatures,
  );
  if (request.list) {
    printList(rendered, output);
    return 0;
  }
  const unknownNames = request.names.filter(
    (name) => !rendered.some((file) => file.slug === name || file.group === name),
  );
  if (unknownNames.length > 0) {
    output.problem(
      `Unknown name or group: ${unknownNames.join(", ")}. \`moarch-web update --list\` prints them.`,
    );
    return 1;
  }
  if (!existsSync(join(root, "node_modules"))) {
    output.problem("Run `pnpm install` first: update formats with the project's own Prettier.");
    return 1;
  }
  let formatter: Formatter;
  try {
    formatter = environment.formatter ?? (await loadProjectPrettier(root));
  } catch (error) {
    if (error instanceof ProjectPrettierMissingError) {
      output.problem(error.message);
      return 1;
    }
    throw error;
  }

  const generated = await formatted(rendered, manifest.hashes, formatter);
  const growing = new Set(
    (environment.renderCatalog ?? renderCatalog)(options)
      .filter((file) => file.growsWithFeatures)
      .map((file) => file.path),
  );
  const recordedHashes = Object.fromEntries(
    Object.entries(manifest.hashes).filter(([path]) => !growing.has(path)),
  );
  const classified = classifyFiles(generated, recordedHashes, (path) =>
    readIfExists(join(root, path)),
  );
  const contentByPath = new Map(generated.map((file) => [file.path, file.rendered]));

  if (request.diff) {
    printDiffs(classified, contentByPath, request.names, root, output);
    return 0;
  }

  const toWrite = classified.filter((file) => shouldWrite(file, request));
  const unwritten = classified.filter((file) => !toWrite.includes(file));
  printReport(toWrite, unwritten, classified, request.dryRun, output);
  if (request.dryRun) {
    output.line("Dry run: nothing was written.");
    return 0;
  }

  const updatedManifest: Manifest = {
    ...manifest,
    generatedWith: MOARCH_WEB_VERSION,
    hashes: updatedHashes(manifest.hashes, toWrite, classified, contentByPath, root),
  };
  try {
    writeRefreshed(toWrite, contentByPath, updatedManifest, root, environment.writeFile);
  } catch (error) {
    if (error instanceof WriteFailedError) {
      output.problem(error.message);
      return 1;
    }
    throw error;
  }
  reportMissingPackages(root, options, toWrite, output);

  const needsReview = unwritten.some((file) => file.kind === "needs-review");
  const refusedConflict = unwritten.some(
    (file) => file.kind === "new-conflict" && isNamed(file, request.names),
  );
  return needsReview || refusedConflict ? 1 : 0;
}
