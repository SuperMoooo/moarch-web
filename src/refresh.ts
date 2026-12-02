// How `update` sees each generated file, decided purely from three things:
// what the current templates render (formatted), what moarch-web recorded
// when it last wrote the file, and what is on disk now.
//
// "Untouched" means the file on disk still has the recorded hash; "the
// template changed" means the new rendering differs from what was recorded.

import { hashContent } from "./manifest.ts";

/** A catalog file as the current templates render it, after the project's Prettier. */
export interface GeneratedFile {
  readonly slug: string;
  readonly path: string;
  readonly group: string;
  readonly rendered: string;
}

/** What `update` does with a file. */
export type RefreshKind =
  /** Untouched, and its template changed: written. */
  | "refresh"
  /** Nothing to do. */
  | "up-to-date"
  /** Edited by the owner, and its template changed: listed, written only with --force. */
  | "needs-review"
  /** Edited by the owner, template unchanged: left alone. */
  | "edited"
  /** New in this moarch-web version: listed, added by `update <name>`. */
  | "new"
  /** New, but its path holds other content: listed, never written. */
  | "new-conflict"
  /** Recorded and generated, but missing from disk: listed, restored by `update <name>`. */
  | "deleted"
  /** Recorded, but the templates no longer generate it: listed for the owner to delete. */
  | "no-longer-generated";

/** One file and what `update` makes of it. */
export interface ClassifiedFile {
  readonly kind: RefreshKind;
  readonly path: string;
  /** Undefined only for a file no longer generated. */
  readonly slug: string | undefined;
  readonly group: string | undefined;
}

function sameContent(left: string, right: string): boolean {
  return hashContent(left) === hashContent(right);
}

function classifyGenerated(
  file: GeneratedFile,
  recordedHash: string | undefined,
  onDisk: string | undefined,
): RefreshKind {
  if (recordedHash === undefined) {
    if (onDisk === undefined) {
      return "new";
    }
    return sameContent(onDisk, file.rendered) ? "up-to-date" : "new-conflict";
  }
  if (onDisk === undefined) {
    return "deleted";
  }
  const isUntouched = hashContent(onDisk) === recordedHash;
  const templateChanged = hashContent(file.rendered) !== recordedHash;
  if (!templateChanged || sameContent(onDisk, file.rendered)) {
    return isUntouched || sameContent(onDisk, file.rendered) ? "up-to-date" : "edited";
  }
  return isUntouched ? "refresh" : "needs-review";
}

/**
 * What `update` makes of each of [files], plus every path in [recordedHashes]
 * the templates no longer generate. [readDisk] returns a file's content, or
 * undefined when it is missing.
 */
export function classifyFiles(
  files: readonly GeneratedFile[],
  recordedHashes: Readonly<Record<string, string>>,
  readDisk: (path: string) => string | undefined,
): ClassifiedFile[] {
  const classified: ClassifiedFile[] = files.map((file) => ({
    kind: classifyGenerated(file, recordedHashes[file.path], readDisk(file.path)),
    path: file.path,
    slug: file.slug,
    group: file.group,
  }));
  const generatedPaths = new Set(files.map((file) => file.path));
  for (const path of Object.keys(recordedHashes).sort()) {
    if (!generatedPaths.has(path)) {
      classified.push({ kind: "no-longer-generated", path, slug: undefined, group: undefined });
    }
  }
  return classified;
}
