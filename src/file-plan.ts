// Files to write, collected in memory and checked before anything touches disk.
//
// Every command builds a `FilePlan` first and writes it last. A conflict is
// found while nothing has been written, and a write that fails partway (a full
// disk, a Windows file lock) is undone, so a command never leaves a
// half-written project behind.

import { existsSync, mkdirSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { readIfExists } from "./disk.ts";

/** Raised when the plan would leave the project folder or use a malformed path. */
export class UnsafePathError extends Error {}

/** Project-relative path → content, in the order the files were planned. */
export class FilePlan {
  readonly files = new Map<string, string>();
  /** Paths planned as edits of an existing file (an anchor insert), never a conflict. */
  readonly edits = new Set<string>();

  /** Plans a new file: [content] at [relativePath] (forward slashes on every OS). */
  add(relativePath: string, content: string): void {
    assertInsideProject(relativePath);
    this.files.set(relativePath, content);
  }

  /**
   * Plans the new [content] of a file that exists and is meant to change.
   * A path already planned as a new file is a bug in the plan, not an edit:
   * the edit would silently replace the file the plan meant to add.
   */
  edit(relativePath: string, content: string): void {
    if (this.files.has(relativePath) && !this.edits.has(relativePath)) {
      throw new UnsafePathError(`${relativePath} is planned both as a new file and as an edit`);
    }
    this.add(relativePath, content);
    this.edits.add(relativePath);
  }
}

// Forward-slash segments only: no absolute path, no drive letter, no `..` or
// `.` segment, no backslash. Paths come from templates and checked names, so
// this is a second line of defence, not the first.
function assertInsideProject(relativePath: string): void {
  const segments = relativePath.split("/");
  const isSafe =
    relativePath.length > 0 &&
    !relativePath.includes("\\") &&
    !relativePath.includes(":") &&
    segments.every((segment) => segment !== "" && segment !== "." && segment !== "..");
  if (!isSafe) {
    throw new UnsafePathError(`Refusing to write outside the project: ${relativePath}`);
  }
}

/** How `checkPlan` treats files a fresh GitHub repository already has. */
export interface CheckOptions {
  /**
   * `init`'s rule for a freshly created repository: an existing `README.md` is
   * kept and moarch-web's skipped, and an existing `.gitignore` gains the lines
   * it lacks. Without it, both are conflicts like any other file.
   */
  readonly welcomeRepository?: boolean;
}

/** A plan checked against the disk: what to write, and what stands in the way. */
export interface CheckedPlan {
  /** Path → content to write, after the identical and skipped files are taken out. */
  readonly toWrite: ReadonlyMap<string, string>;
  /** Existing files with other content: any one stops the command. */
  readonly conflicts: readonly string[];
  /** Existing files that already hold exactly the planned content. */
  readonly identical: readonly string[];
  /** Planned files left out because the owner's own copy is kept (`README.md`). */
  readonly skipped: readonly string[];
}

/** [existing], followed by the lines of [planned] it does not have yet. */
function mergeGitignore(existing: string, planned: string): string {
  const present = new Set(existing.split(/\r?\n/).map((line) => line.trim()));
  const missing = planned
    .split("\n")
    .filter((line) => line.trim() !== "" && !present.has(line.trim()));
  if (missing.length === 0) {
    return existing;
  }
  const base = existing.endsWith("\n") ? existing : `${existing}\n`;
  return `${base}\n${missing.join("\n")}\n`;
}

/** Sorts each planned file into written, identical, skipped or conflicting. */
export function checkPlan(plan: FilePlan, root: string, options: CheckOptions = {}): CheckedPlan {
  const toWrite = new Map<string, string>();
  const conflicts: string[] = [];
  const identical: string[] = [];
  const skipped: string[] = [];

  for (const [relativePath, content] of plan.files) {
    const existing = readIfExists(join(root, relativePath));
    if (existing === undefined || plan.edits.has(relativePath)) {
      toWrite.set(relativePath, content);
    } else if (existing === content) {
      identical.push(relativePath);
    } else if (options.welcomeRepository === true && relativePath === "README.md") {
      skipped.push(relativePath);
    } else if (options.welcomeRepository === true && relativePath === ".gitignore") {
      const merged = mergeGitignore(existing, content);
      if (merged !== existing) {
        toWrite.set(relativePath, merged);
      }
    } else {
      conflicts.push(relativePath);
    }
  }
  return { toWrite, conflicts, identical, skipped };
}

/** Raised when a write failed partway; every file the run wrote has been undone. */
export class WriteFailedError extends Error {
  readonly relativePath: string;

  constructor(relativePath: string, cause: unknown) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    super(`Could not write ${relativePath} (${reason}). Nothing from this run was kept.`, {
      cause,
    });
    this.relativePath = relativePath;
  }
}

/** The file system calls `writePlan` makes, replaceable in tests. */
export interface WriteOptions {
  readonly writeFile?: (path: string, content: string) => void;
}

/** One change `writePlan` made, kept so it can be undone. */
interface UndoStep {
  readonly path: string;
  /** The file's content before the write, or undefined when the write created it. */
  readonly previous: string | undefined;
}

function undo(steps: readonly UndoStep[], createdDirectories: readonly string[]): void {
  for (const step of [...steps].reverse()) {
    if (step.previous === undefined) {
      unlinkSync(step.path);
    } else {
      writeFileSync(step.path, step.previous);
    }
  }
  // Deepest first, so a parent is empty by the time it is removed.
  for (const directory of [...createdDirectories].reverse()) {
    rmdirSync(directory);
  }
}

function createParentDirectories(path: string, created: string[]): void {
  const missing: string[] = [];
  let directory = dirname(path);
  while (!existsSync(directory)) {
    missing.unshift(directory);
    directory = dirname(directory);
  }
  for (const folder of missing) {
    mkdirSync(folder);
    created.push(folder);
  }
}

/**
 * Writes every file in [checked] under [root], with LF line endings as given.
 * If any write fails, the files written so far are removed (or restored, for
 * a file that existed), the folders this run created are removed, and
 * `WriteFailedError` is thrown.
 */
export function writePlan(checked: CheckedPlan, root: string, options: WriteOptions = {}): void {
  const writeFile =
    options.writeFile ??
    ((path: string, content: string): void => {
      writeFileSync(path, content);
    });
  const steps: UndoStep[] = [];
  const createdDirectories: string[] = [];

  for (const [relativePath, content] of checked.toWrite) {
    const path = join(root, relativePath);
    try {
      const previous = readIfExists(path);
      createParentDirectories(path, createdDirectories);
      writeFile(path, content);
      steps.push({ path, previous });
    } catch (error) {
      undo(steps, createdDirectories);
      throw new WriteFailedError(relativePath, error);
    }
  }
}

/** The line that marks [anchor] in a TypeScript file. */
export function anchorLine(anchor: string): string {
  return `// moarch:${anchor}`;
}

/** Raised when a file no longer has the `// moarch:<name>` line to insert at. */
export class AnchorNotFoundError extends Error {
  readonly relativePath: string;
  readonly anchor: string;

  constructor(relativePath: string, anchor: string) {
    super(
      `${relativePath} has lost its \`${anchorLine(anchor)}\` line. ` +
        `Put \`${anchorLine(anchor)}\` back where moarch-web should add its lines ` +
        "(the end of the list it belonged to), then run the command again.",
    );
    this.relativePath = relativePath;
    this.anchor = anchor;
  }
}

/** Raised when a file that holds a `// moarch:<name>` anchor is not in the project at all. */
export class AnchorFileMissingError extends Error {
  readonly relativePath: string;
  readonly anchor: string;

  constructor(relativePath: string, anchor: string) {
    super(
      `${relativePath} is missing, and moarch-web adds its lines to it. ` +
        `Restore the file with a \`${anchorLine(anchor)}\` line where moarch-web should add its lines ` +
        "(the end of the list it held), then run the command again.",
    );
    this.relativePath = relativePath;
    this.anchor = anchor;
  }
}

/** Whether [source] still has the `// moarch:<anchor>` line. */
export function hasAnchor(source: string, anchor: string): boolean {
  return source.split(/\r?\n/).some((line) => line.trim() === anchorLine(anchor));
}

/**
 * [source] with [snippet] inserted on the lines above `// moarch:<anchor>`,
 * indented like the anchor. Inserting the same snippet twice changes nothing,
 * so a command that is run again is harmless.
 */
export function insertAtAnchor(
  source: string,
  anchor: string,
  snippet: string,
  relativePath: string,
): string {
  const lines = source.split("\n");
  const index = lines.findIndex((line) => line.trim() === anchorLine(anchor));
  const anchorText = lines[index];
  if (anchorText === undefined) {
    throw new AnchorNotFoundError(relativePath, anchor);
  }
  const indent = anchorText.slice(0, anchorText.length - anchorText.trimStart().length);
  const snippetLines = snippet
    .replace(/\n$/, "")
    .split("\n")
    .map((line) => (line === "" ? "" : `${indent}${line}`));
  const before = lines.slice(0, index).join("\n");
  if (before.includes(snippetLines.join("\n"))) {
    return source;
  }
  return [...lines.slice(0, index), ...snippetLines, ...lines.slice(index)].join("\n");
}
