// `node scripts/package-check.ts`: checks that the package npm would build
// from this checkout holds exactly the files moarch-web needs at run time.
//
// The CLI reads its templates from disk next to `dist/cli.mjs`, so a template
// left out of `package.json`'s `files` breaks the published package while
// every test of the checkout still passes. The expected set is `dist/cli.mjs`,
// the files npm always packs, and every file git tracks under `templates/`
// (`templates/feature/` and `ui-plain/` included, though `init --dry-run`
// never reaches them). A file in the package that is not expected fails too,
// so a stray local file or an old build output never reaches npm.
//
// Run after `pnpm build`. Exits 0 when the package is complete, 1 otherwise.
import { fileURLToPath } from "node:url";

import { spawnRunner, type ProcessRunner } from "../src/processes.ts";

/** Files every package holds besides the templates: the build and what npm always adds. */
export const ALWAYS_PACKED: readonly string[] = [
  "CHANGELOG.md",
  "LICENSE",
  "README.md",
  "dist/cli.mjs",
  "package.json",
];

/** The repository this script belongs to, wherever it is run from. */
export const REPOSITORY_ROOT = fileURLToPath(new URL("..", import.meta.url));

/** Files the package lacks, and files it holds that nobody expects; both sorted. */
export interface PackageProblems {
  readonly missing: readonly string[];
  readonly unexpected: readonly string[];
}

/** What the check found. */
export type PackageCheckResult =
  | { readonly kind: "complete"; readonly fileCount: number }
  | ({ readonly kind: "wrong files" } & PackageProblems)
  | { readonly kind: "listing failed"; readonly reason: string };

/** Compares the [packed] paths with [ALWAYS_PACKED] plus the [trackedTemplates]. */
export function comparePackage(
  packed: readonly string[],
  trackedTemplates: readonly string[],
): PackageProblems {
  const packedSet = new Set(packed);
  const expectedSet = new Set([...ALWAYS_PACKED, ...trackedTemplates]);
  return {
    missing: [...expectedSet].filter((path) => !packedSet.has(path)).sort(),
    unexpected: [...packedSet].filter((path) => !expectedSet.has(path)).sort(),
  };
}

/** Thrown when npm or git cannot give a usable file list. */
class ListingError extends Error {}

/** True when [value] is an object with a string `path`, as each of npm's file entries is. */
function isPackedFile(value: unknown): value is { readonly path: string } {
  return (
    typeof value === "object" && value !== null && "path" in value && typeof value.path === "string"
  );
}

/** True when [value] is npm's `files` list: an array of entries with a `path`. */
function isPackedFileList(value: unknown): value is readonly { readonly path: string }[] {
  return Array.isArray(value) && (value as unknown[]).every(isPackedFile);
}

/** The paths in `npm pack --json` output: an array whose first entry has `files`. */
function packedPaths(output: string): string[] {
  let report: unknown;
  try {
    report = JSON.parse(output);
  } catch {
    throw new ListingError(`npm pack printed something that is not the JSON file list:\n${output}`);
  }
  // npm prints one entry per packed package; this repository packs one.
  const firstPackage: unknown = Array.isArray(report) ? (report as unknown[])[0] : undefined;
  const files: unknown =
    typeof firstPackage === "object" && firstPackage !== null && "files" in firstPackage
      ? firstPackage.files
      : undefined;
  if (!isPackedFileList(files)) {
    throw new ListingError(`npm pack printed JSON without its file list:\n${output}`);
  }
  return files.map((file) => file.path);
}

/** Every file npm would pack from [root]. */
async function listPacked(runner: ProcessRunner, root: string): Promise<string[]> {
  // `--loglevel=error`: the runner mixes stderr into the output, and an npm
  // notice or warning there would break the JSON. Errors come only with a
  // non-zero exit, which is reported before anything is parsed.
  const result = await runner.run("npm", ["pack", "--dry-run", "--json", "--loglevel=error"], {
    cwd: root,
  });
  if (result.exitCode !== 0) {
    throw new ListingError(`npm pack failed (exit ${result.exitCode}):\n${result.output}`);
  }
  const paths = packedPaths(result.output);
  if (paths.length === 0) {
    throw new ListingError("npm pack listed no files");
  }
  return paths;
}

/** Every file git tracks under `templates/` in [root]. */
async function listTrackedTemplates(runner: ProcessRunner, root: string): Promise<string[]> {
  // `-z`: without it git quotes paths with unusual characters, and a quoted
  // path would never equal npm's.
  const result = await runner.run("git", ["ls-files", "-z", "templates"], { cwd: root });
  if (result.exitCode !== 0) {
    throw new ListingError(`git ls-files failed (exit ${result.exitCode}):\n${result.output}`);
  }
  const paths = result.output.split("\0").filter((path) => path !== "");
  if (paths.length === 0) {
    // An empty expected list would let a package without templates pass.
    throw new ListingError("git tracks no files under templates/");
  }
  return paths;
}

/** Lists the package npm would build from [root] and compares it with what git tracks. */
export async function checkPackage(
  runner: ProcessRunner,
  root: string,
): Promise<PackageCheckResult> {
  try {
    const packed = await listPacked(runner, root);
    const problems = comparePackage(packed, await listTrackedTemplates(runner, root));
    if (problems.missing.length === 0 && problems.unexpected.length === 0) {
      return { kind: "complete", fileCount: packed.length };
    }
    return { kind: "wrong files", ...problems };
  } catch (error) {
    if (error instanceof ListingError) {
      return { kind: "listing failed", reason: error.message };
    }
    throw error;
  }
}

/** The report a person reads in the CI log. */
export function formatResult(result: PackageCheckResult): string {
  switch (result.kind) {
    case "complete":
      return `The package holds the expected ${result.fileCount} files.`;
    case "listing failed":
      return `The package could not be checked: ${result.reason}`;
    case "wrong files": {
      const lines = ["The package does not hold the expected files."];
      if (result.missing.length > 0) {
        lines.push("missing:", ...result.missing.map((path) => `  ${path}`));
      }
      if (result.unexpected.length > 0) {
        lines.push("unexpected:", ...result.unexpected.map((path) => `  ${path}`));
      }
      return lines.join("\n");
    }
  }
}

/** True when the file at [moduleUrl] is the script node was started with ([scriptPath]). */
export function isEntryPoint(moduleUrl: string, scriptPath: string | undefined): boolean {
  return scriptPath !== undefined && fileURLToPath(moduleUrl) === scriptPath;
}

// Run only as the script, not when a test imports the functions above.
if (isEntryPoint(import.meta.url, process.argv[1])) {
  const result = await checkPackage(spawnRunner, REPOSITORY_ROOT);
  console.log(formatResult(result));
  process.exitCode = result.kind === "complete" ? 0 : 1;
}
