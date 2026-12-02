// `pnpm upstream:watch`: runs today's official initializers (create-vite,
// TanStack's CLI, create-next-app) and fetches today's shadcn/ui components,
// then compares the files moarch-web's templates were modelled on with
// `upstream/`, the copy of the same files taken at the last review.
//
// It never compares upstream with `templates/`: moarch-web's own adjustments
// (return types, the security headers, the lint rules) would show up as
// differences every week (ADR 0007). A difference here means upstream moved
// since the last review, which is what a person should look at.
//
// Prints a Markdown report. Exits 0 when nothing changed, 1 when something did
// (CI opens an issue with the report), 2 when the watch itself failed.
// `--update` replaces the snapshot with today's files after a review.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { SHADCN_COMPONENTS } from "../src/catalog.ts";
import { spawnRunner } from "../src/processes.ts";
import { textDiff } from "../src/text-diff.ts";

/** Where the snapshot lives: `upstream/<source>/<file>`, plus `versions.json`. */
export const SNAPSHOT_ROOT = fileURLToPath(new URL("../upstream", import.meta.url));

/** One upstream project, and the files of its output that moarch-web follows. */
export interface UpstreamSource {
  /** The folder under `upstream/`. */
  readonly id: string;
  /** The npm package whose version the report names. */
  readonly packageName: string;
  /** Paths inside its output, compared one by one. */
  readonly files: readonly string[];
  /** Writes the source's output into [folder], at [version]. */
  generate(folder: string, version: string): Promise<void>;
}

/** How a watched file differs from the snapshot. */
export type Change = "changed" | "added" | "removed";

/** One watched file that is not what it was at the last review. */
export interface UpstreamDifference {
  readonly source: string;
  readonly path: string;
  readonly change: Change;
  /** `-` lines from the snapshot, `+` lines from today. */
  readonly diff: string;
}

/** What one run found. */
export interface WatchResult {
  readonly differences: readonly UpstreamDifference[];
  /** Today's version of each source's package. */
  readonly versions: Readonly<Record<string, string>>;
}

/**
 * A version range reduced to what can break a project: the major, or the
 * minor below 1.0. A patch release is not worth a review; a new major is.
 */
function breakingPart(range: string): string {
  const match = /^([~^]?)(\d+)\.(\d+)/.exec(range);
  if (match === null) {
    return range;
  }
  const [, , major = "", minor = ""] = match;
  return major === "0" ? `0.${minor}` : major;
}

function sortedRecord(record: unknown): Record<string, string> {
  if (typeof record !== "object" || record === null) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(record)
      .filter((entry): entry is [string, string] => typeof entry[1] === "string")
      .sort(([left], [right]) => left.localeCompare(right)),
  );
}

/**
 * The parts of a package.json worth comparing: its scripts, and which
 * packages it depends on at which major. Versions move every week; a package
 * added, dropped or bumped a major is what a template may need to follow.
 */
export function normalisePackageJson(text: string): string {
  const packageJson = JSON.parse(text) as Record<string, unknown>;
  const majors = (section: unknown): Record<string, string> =>
    Object.fromEntries(
      Object.entries(sortedRecord(section)).map(([name, range]) => [name, breakingPart(range)]),
    );
  return `${JSON.stringify(
    {
      scripts: sortedRecord(packageJson["scripts"]),
      dependencies: majors(packageJson["dependencies"]),
      devDependencies: majors(packageJson["devDependencies"]),
    },
    null,
    2,
  )}\n`;
}

/** A file as the snapshot stores it: LF line endings, a package.json reduced to what matters. */
export function snapshotForm(path: string, content: string): string {
  const lf = content.replace(/\r\n/g, "\n");
  return path.endsWith("package.json") ? normalisePackageJson(lf) : lf;
}

function readIfPresent(path: string): string | undefined {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}

/** Compares one source's watched files, today's against the snapshot's. */
export function compareSource(
  source: string,
  files: readonly string[],
  stored: (path: string) => string | undefined,
  today: (path: string) => string | undefined,
): UpstreamDifference[] {
  const differences: UpstreamDifference[] = [];
  for (const path of files) {
    const before = stored(path);
    const after = today(path);
    if (before === after) {
      continue;
    }
    const change: Change =
      before === undefined ? "added" : after === undefined ? "removed" : "changed";
    const diff = textDiff(before ?? "", after ?? "").join("\n");
    differences.push({ source, path, change, diff });
  }
  return differences;
}

/** Where and how to run the watch. */
export interface WatchOptions {
  readonly sources: readonly UpstreamSource[];
  readonly snapshotRoot: string;
  /** Today's version of an npm package. */
  readonly latestVersion: (packageName: string) => Promise<string>;
  /** Replace the snapshot with today's files instead of only comparing. */
  readonly update: boolean;
}

function writeSnapshot(
  folder: string,
  files: readonly string[],
  today: (path: string) => string | undefined,
): void {
  rmSync(folder, { recursive: true, force: true });
  for (const path of files) {
    const content = today(path);
    if (content !== undefined) {
      mkdirSync(dirname(join(folder, path)), { recursive: true });
      writeFileSync(join(folder, path), content);
    }
  }
}

/** Generates every source in a temporary folder and compares it with the snapshot. */
export async function watchUpstream(options: WatchOptions): Promise<WatchResult> {
  const workRoot = mkdtempSync(join(tmpdir(), "moarch-web-upstream-"));
  const differences: UpstreamDifference[] = [];
  const versions: Record<string, string> = {};
  try {
    for (const source of options.sources) {
      const version = await options.latestVersion(source.packageName);
      versions[source.packageName] = version;
      const output = join(workRoot, source.id);
      await source.generate(output, version);
      const today = (path: string): string | undefined => {
        const content = readIfPresent(join(output, path));
        return content === undefined ? undefined : snapshotForm(path, content);
      };
      const snapshotFolder = join(options.snapshotRoot, source.id);
      if (options.update) {
        writeSnapshot(snapshotFolder, source.files, today);
        continue;
      }
      differences.push(
        ...compareSource(
          source.id,
          source.files,
          (path) => readIfPresent(join(snapshotFolder, path)),
          today,
        ),
      );
    }
    if (options.update) {
      writeFileSync(
        join(options.snapshotRoot, "versions.json"),
        `${JSON.stringify(versions, null, 2)}\n`,
      );
    }
  } finally {
    rmSync(workRoot, { recursive: true, force: true });
  }
  return { differences, versions };
}

/** The report CI files as an issue: what moved, by source, with each diff. */
export function formatReport(
  result: WatchResult,
  reviewedVersions: Readonly<Record<string, string>>,
): string {
  const versionLines = Object.entries(result.versions).map(
    ([name, version]) =>
      `- \`${name}\`: ${reviewedVersions[name] ?? "not recorded"} at the last review, ${version} today`,
  );
  if (result.differences.length === 0) {
    return ["# Upstream: no changes since the last review", "", ...versionLines, ""].join("\n");
  }
  const sections = result.differences.map((difference) =>
    [
      `## ${difference.source}: \`${difference.path}\` ${difference.change}`,
      "",
      "```diff",
      difference.diff.trimEnd(),
      "```",
      "",
    ].join("\n"),
  );
  return [
    "# Upstream changed since the last review",
    "",
    "The official initializers or shadcn/ui now write these files differently. For each one, decide",
    "whether moarch-web's template should follow, then run `pnpm upstream:watch --update` and commit",
    "`upstream/` with the template change.",
    "",
    ...versionLines,
    "",
    ...sections,
  ].join("\n");
}

/** Runs pnpm in [cwd], failing with its output unless it exits 0. */
async function pnpm(cwd: string, args: readonly string[]): Promise<string> {
  const result = await spawnRunner.run("pnpm", args, { cwd });
  if (result.exitCode !== 0) {
    throw new Error(
      `\`pnpm ${args.join(" ")}\` exited ${String(result.exitCode)}:\n${result.output}`,
    );
  }
  return result.output;
}

/**
 * Runs an initializer from [folder]'s parent, naming [folder] as the project:
 * the initializers take a project name, not a path.
 */
async function runInitializer(
  folder: string,
  args: (name: string) => readonly string[],
): Promise<void> {
  const parent = dirname(folder);
  mkdirSync(parent, { recursive: true });
  await pnpm(parent, args(basename(folder)));
}

/** The sources moarch-web's templates follow, with the options closest to what it generates. */
export const UPSTREAM_SOURCES: readonly UpstreamSource[] = [
  {
    id: "create-vite",
    packageName: "create-vite",
    files: [
      "package.json",
      "vite.config.ts",
      "tsconfig.json",
      "tsconfig.app.json",
      "tsconfig.node.json",
      "eslint.config.js",
      "index.html",
    ],
    generate: (folder, version) =>
      runInitializer(folder, (name) => [
        ...["dlx", `create-vite@${version}`, name, "--template", "react-ts"],
        ...["--no-interactive", "--no-immediate", "--eslint"],
      ]),
  },
  {
    id: "tanstack-router",
    packageName: "@tanstack/cli",
    files: [
      "package.json",
      "vite.config.ts",
      "tsconfig.json",
      "tsr.config.json",
      "eslint.config.js",
      "index.html",
      "src/main.tsx",
      "src/router.tsx",
      "src/routes/__root.tsx",
    ],
    generate: (folder, version) =>
      runInitializer(folder, (name) => [
        ...[
          "dlx",
          `@tanstack/cli@${version}`,
          "create",
          name,
          "--router-only",
          "--framework",
          "React",
          "--blank",
        ],
        ...[
          "--no-install",
          "--no-git",
          "--no-intent",
          "--package-manager",
          "pnpm",
          "--toolchain",
          "eslint",
        ],
        "--non-interactive",
      ]),
  },
  {
    id: "tanstack-start",
    packageName: "@tanstack/cli",
    files: [
      "package.json",
      "vite.config.ts",
      "tsconfig.json",
      "tsr.config.json",
      "eslint.config.js",
      "src/router.tsx",
      "src/routes/__root.tsx",
    ],
    generate: (folder, version) =>
      runInitializer(folder, (name) => [
        ...["dlx", `@tanstack/cli@${version}`, "create", name, "--framework", "React", "--blank"],
        ...[
          "--no-install",
          "--no-git",
          "--no-intent",
          "--package-manager",
          "pnpm",
          "--toolchain",
          "eslint",
        ],
        "--non-interactive",
      ]),
  },
  {
    id: "create-next-app",
    packageName: "create-next-app",
    files: [
      "package.json",
      "next.config.ts",
      "tsconfig.json",
      "eslint.config.mjs",
      "AGENTS.md",
      "src/app/layout.tsx",
    ],
    generate: (folder, version) =>
      runInitializer(folder, (name) => [
        ...[
          "dlx",
          `create-next-app@${version}`,
          name,
          "--ts",
          "--tailwind",
          "--eslint",
          "--app",
          "--src-dir",
        ],
        ...["--import-alias", "@/*", "--use-pnpm", "--skip-install", "--disable-git", "--yes"],
      ]),
  },
  {
    // The registry serves each component's source, the same text `shadcn add`
    // writes; the templates vendor the new-york style.
    id: "shadcn",
    packageName: "shadcn",
    files: SHADCN_COMPONENTS.map((component) => `ui/${component}.tsx`),
    generate: async (folder): Promise<void> => {
      mkdirSync(join(folder, "ui"), { recursive: true });
      for (const component of SHADCN_COMPONENTS) {
        const url = `https://ui.shadcn.com/r/styles/new-york-v4/${component}.json`;
        const response = await fetch(url);
        if (!response.ok) {
          throw new Error(`${url} answered ${String(response.status)}.`);
        }
        const item = (await response.json()) as { files?: { content?: unknown }[] };
        const content = item.files?.[0]?.content;
        if (typeof content !== "string") {
          throw new Error(`${url} holds no component source.`);
        }
        writeFileSync(join(folder, "ui", `${component}.tsx`), content);
      }
    },
  },
];

async function latestVersion(packageName: string): Promise<string> {
  return (await pnpm(tmpdir(), ["view", packageName, "version"])).trim().split("\n").at(-1) ?? "";
}

function reviewedVersions(): Record<string, string> {
  const text = readIfPresent(join(SNAPSHOT_ROOT, "versions.json"));
  return text === undefined ? {} : (JSON.parse(text) as Record<string, string>);
}

async function main(): Promise<number> {
  const update = process.argv.includes("--update");
  const reviewed = reviewedVersions();
  const result = await watchUpstream({
    sources: UPSTREAM_SOURCES,
    snapshotRoot: SNAPSHOT_ROOT,
    latestVersion,
    update,
  });
  if (update) {
    console.log(`upstream/ now holds today's files: ${JSON.stringify(result.versions)}`);
    return 0;
  }
  console.log(formatReport(result, reviewed));
  return result.differences.length === 0 ? 0 : 1;
}

// Run only as the script, not when a test imports the functions above.
if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    process.exitCode = await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 2;
  }
}
